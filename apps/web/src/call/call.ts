// The video call: one for everything. The home page, both games and the controls on the streaming
// sites use this file, so it runs without React and without anything else from this app: whatever
// differs comes in as CallHost. scripts/build-party-overlay.mjs packs it for the streaming sites.
//
// What it learned on iPads: the microphone is only captured while it is on, and the camera is never
// stopped in the middle of a call. It also looks after itself: whatever freezes, drops or echoes is
// started again, so that nobody has to load the page anew.

import type { RemoteParticipant, RemoteTrackPublication, Room } from "livekit-client";
import { Camera } from "./camera.ts";
import { EchoGuard } from "./echo-guard.ts";
import { Microphone } from "./microphone.ts";
import { Pictures } from "./pictures.ts";
import { listenToApp, type AppSound } from "./sound-mode.ts";
import { Store } from "./store.ts";
import { Voices } from "./voices.ts";
import type { Wire } from "./wire.ts";

export interface CallPerson {
  id: string;
  name: string;
  video: MediaStream | null;
  isSpeaking: boolean;
  /** The picture has stopped, and is being brought back. */
  isFrozen: boolean;
}

export interface CallState {
  /** "elsewhere" when this device joined again in another tab. */
  status: "off" | "connecting" | "on" | "retrying" | "elsewhere";
  people: CallPerson[];
  myVideo: MediaStream | null;
  isMicOn: boolean;
  isCamOn: boolean;
  /** The browser wants a tap before it plays the others' voices. */
  needsTap: boolean;
  problem: string | null;
  /** It hung up by itself, because nobody came. */
  hasGivenUp: boolean;
}

export interface CallHost {
  /** Where to ask for access to the call. */
  tokenUrl: string;
  loadKit(): Promise<LiveKit>;
  /** For calls without a server, in development. */
  isLocal?: boolean;
  /** An iPad or iPhone, which have their own ideas about sound. */
  isApple: boolean;
  /** A phone or tablet, which stops the camera behind other apps. */
  isMobile: boolean;
  /** What the iPad app says about its sound. */
  onAppSound?(sound: AppSound): void;
}

/** Who is calling. The party's ID is the room, and each tab has an ID of its own. */
export interface Caller {
  partyId: string;
  myId: string;
  name: string;
}

const HELP_TOPIC = "paw-call"; // between the calls themselves
const LEFT = "left:"; // somebody closed a game, but not the call
const LOST_MS = 10000; // the library tries to get a lost line back; after this we start afresh
const AWAY_MS = 15000;
const REJOIN_EVERY_MS = 60000;
type LiveKit = typeof import("livekit-client");

/** Only the camera, not a shared screen. */
const cameraOf = (person: RemoteParticipant) => [...person.trackPublications.values()].find(({ kind, source }) => kind === "video" && !source.startsWith("screen")) as RemoteTrackPublication | undefined;

const pictureOf = (publication: RemoteTrackPublication | undefined) =>
  publication?.track && !publication.isMuted ? new MediaStream([publication.track.mediaStreamTrack]) : null;

export class Call extends Store<CallState> {
  /** After this long alone it hangs up, unless a game is open. */
  aloneLimitMs = Infinity;
  readonly voices: Voices;
  private readonly host: CallHost;
  private caller: Caller | null = null;
  private readonly lines = new Map<string, Line>();
  private kit: LiveKit | null = null;
  private room: Room | null = null;
  private attempt = 0; // the newest try to connect; older ones stop when they see it changed
  private failures = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private readonly camera: Camera;
  private readonly pictures: Pictures;
  private care: ReturnType<typeof setInterval> | undefined;
  private isCaring = false;
  private seconds = 0;
  private connectedAt = 0;
  private lineAt = 0; // when the line was last fine
  private heardAt = 0; // when something last came from anybody
  private hiddenAt = 0;
  private rejoinedAt = -Infinity;
  private aloneSince = 0;
  private listeners: AbortController | null = null;
  private readonly mic: Microphone;
  private readonly echo: EchoGuard;
  private readonly encoder = new TextEncoder();
  private readonly decoder = new TextDecoder();

  constructor(host: CallHost) {
    super({ status: "off", people: [], myVideo: null, isMicOn: true, isCamOn: true, needsTap: false, problem: null, hasGivenUp: false });
    this.host = host;
    this.voices = new Voices(host.isApple);
    this.camera = new Camera({
      kit: () => this.kit,
      room: () => this.room,
      isWanted: () => this.read().isCamOn,
      show: (myVideo) => { if (myVideo !== this.read().myVideo) this.show({ myVideo }); },
      onRefused: (error) => {
        console.warn("[JustUS] Camera:", error);
        this.show({ isCamOn: false, problem: "Can't use the camera. Allow it in the settings, then switch it on again." });
      },
    });
    this.pictures = new Pictures({
      cameras: () => [...(this.room?.state === "connected" ? this.room.remoteParticipants.values() : [])].flatMap((person) => {
        const publication = cameraOf(person);
        return publication ? [[person.identity, publication] as [string, RemoteTrackPublication]] : [];
      }),
      ask: (id) => this.askForCamera(id),
      rejoin: (id, isArriving) => {
        if (!isArriving && performance.now() - this.heardAt < 12000) this.askForCamera(id); // the line is fine
        else this.rejoin();
      },
      onFrozen: (id, isFrozen) => {
        if (this.read().people.some((person) => person.id === id && person.isFrozen !== isFrozen)) this.change(id, { isFrozen });
      },
    });
    this.mic = new Microphone({
      kit: () => this.kit,
      room: () => this.room,
      isWanted: () => this.read().isMicOn,
      isApple: host.isApple,
      onRefused: () => this.show({ isMicOn: false, problem: "Can't use the microphone. Allow it in the settings, then switch it on again." }),
      onSoundChange: () => { if (host.isApple) this.camera.afterSoundChange(); },
    });
    this.echo = new EchoGuard({
      mine: () => (this.read().isMicOn ? this.mic.sender : undefined),
      others: () => [...this.voices.all].flatMap(([id, { track }]) => (track.receiver ? [[id, track.receiver] as [string, RTCRtpReceiver]] : [])),
      duck: (id, isDucked) => this.voices.duck(id, isDucked),
      volume: (id) => this.voices.measuredThrough(id),
      ask: (id) => this.tell("echo", id),
    });
    if (host.isApple) listenToApp((sound) => {
      host.onAppSound?.(sound);
      this.mic.setHeadphones(sound.headphones);
    });
  }

  // ── lines for the games ───────────────────────────────────────────────────
  /** A game's own line to the others who have it open. It works for as long as the call does. */
  line(topic: string): Line {
    const line = new Line({
      send: (text, isReliable) => this.publish(text, topic, isReliable),
      open: () => {
        this.lines.set(topic, line);
        this.read().people.forEach(({ id }) => line.onJoin(id));
      },
      close: () => {
        if (this.lines.get(topic) !== line) return;
        this.lines.delete(topic);
        this.tell(LEFT + topic);
      },
    });
    return line;
  }

  private publish(text: string, topic: string, isReliable: boolean, to?: string) {
    const { room } = this;
    if (room?.state !== "connected") return;
    room.localParticipant.publishData(this.encoder.encode(text), { reliable: isReliable, topic, ...(to && { destinationIdentities: [to] }) }).catch(() => {});
  }

  /** From call to call, to one or to all. */
  private tell(what: string, to?: string) {
    this.publish(what, HELP_TOPIC, true, to);
  }

  private hear(from: string, topic: string | undefined, text: string) {
    this.heardAt = performance.now();
    if (topic !== HELP_TOPIC) return this.lines.get(topic ?? "")?.onText(from, text);
    if (text === "camera") this.camera.answerRequest();
    if (text === "echo") this.mic.cureEcho();
    if (text === "ping" || text === "camera") this.tell("pong", from);
    if (text.startsWith(LEFT)) this.lines.get(text.slice(LEFT.length))?.onLeave(from);
  }

  // ── joining and leaving ───────────────────────────────────────────────────
  join(caller: Caller, options: { isMicOn: boolean; isCamOn: boolean }) {
    const { status } = this.read();
    const isSame = this.caller?.partyId === caller.partyId && this.caller.myId === caller.myId;
    if (isSame && status !== "off" && status !== "elsewhere") return; // it goes on, as it is
    if (status !== "off") this.leave();
    this.caller = caller;
    this.show({ isMicOn: options.isMicOn, isCamOn: options.isCamOn, problem: null, hasGivenUp: false });
    this.failures = 0;
    this.aloneSince = 0;
    this.lookAfterIt();
    this.connect();
  }

  /** Another tab of this browser has taken over the call. */
  giveAway() {
    if (this.read().status === "off") return;
    this.leave();
    this.show({ status: "elsewhere" });
  }

  /** From "elsewhere": this one takes the call back. */
  joinAgain() {
    const { isMicOn, isCamOn } = this.read();
    if (this.caller) this.join(this.caller, { isMicOn, isCamOn });
  }

  private async connect() {
    clearTimeout(this.retry);
    const attempt = ++this.attempt, caller = this.caller!;
    const isOld = () => attempt !== this.attempt;
    this.show({ status: this.failures ? "retrying" : "connecting" });
    try {
      const kit = (this.kit ??= await this.host.loadKit());
      const access = this.host.isLocal ? { token: caller.myId, wsUrl: `${caller.partyId} ${caller.name}` } : await this.askForAccess(caller);
      if (isOld()) return;

      const room = new kit.Room({ adaptiveStream: false, dynacast: false, stopLocalTrackOnUnpublish: false, publishDefaults: { videoCodec: "vp8" } });
      this.room = room;
      this.listen(kit, room);
      await room.connect(access.wsUrl, access.token);
      if (isOld()) {
        room.disconnect(true);
        return;
      }
      this.failures = 0;
      this.connectedAt = this.lineAt = this.heardAt = performance.now();
      this.show({ status: "on", problem: null });
      room.remoteParticipants.forEach((participant) => this.welcome(participant));
      this.mic.sync();
      if (this.read().isCamOn) await this.camera.start();
    } catch (error) {
      if (isOld()) return;
      console.warn("[JustUS] Call:", error);
      this.room = null;
      this.tryAgainLater("Can't reach the call. Trying again…");
    }
  }

  private async askForAccess({ partyId, myId, name }: Caller): Promise<{ token: string; wsUrl: string }> {
    const answer = await fetch(this.host.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomName: partyId, identity: myId, name: name || "Someone" }),
      signal: AbortSignal.timeout?.(10000), // older iPads don't have it
    });
    const access = answer.ok ? await answer.json() : null;
    if (!access?.token || !access.wsUrl) throw new Error(`No access to the call (HTTP ${answer.status})`);
    return access;
  }

  private tryAgainLater(problem: string | null) {
    this.failures++;
    this.show({ status: "retrying", problem });
    this.retry = setTimeout(() => this.connect(), Math.min(20000, 1000 * 2 ** (this.failures - 1)));
  }

  // ── looking after it ──────────────────────────────────────────────────────
  private lookAfterIt() {
    if (this.care !== undefined) return;
    this.care = setInterval(() => this.check(), 1000);
    this.echo.start();
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    window.addEventListener("online", () => this.hurry(), { signal });
    document.addEventListener("visibilitychange", () => this.onVisibility(), { signal });
    navigator.mediaDevices?.addEventListener?.("devicechange", () => this.mic.onDevices(), { signal });
    // Browsers let a video or a voice start from a tap, and a player taps all the time
    for (const type of ["pointerup", "touchend", "keydown"]) window.addEventListener(type, () => this.nudge(), { signal, capture: true, passive: true });
  }

  private nudge() {
    this.pictures.nudge();
    this.voices.unlock();
    this.voices.all.forEach(({ element }) => { if (element.paused) element.play().then(() => this.show({ needsTap: false }), () => {}); });
  }

  private async check() {
    if (this.isCaring) return;
    this.isCaring = true;
    try {
      const { room } = this;
      const now = performance.now();
      if (!room || room.state === "connected") this.lineAt = now;
      else if (this.read().status === "on" && now - this.lineAt > LOST_MS) return this.rejoin(true);
      if (this.isAloneTooLong(now)) {
        this.leave();
        this.show({ hasGivenUp: true });
        return;
      }
      this.voices.all.forEach(({ element }) => { if (element.paused) element.play().catch((error) => { if (error?.name === "NotAllowedError") this.show({ needsTap: true }); }); });
      if (++this.seconds % 2 === 0) {
        this.mic.check();
        await this.camera.check();
      }
      await this.pictures.check();
    } finally {
      this.isCaring = false;
    }
  }

  private isAloneTooLong(now: number): boolean {
    if (this.read().people.length || this.lines.size) this.aloneSince = 0;
    else this.aloneSince ||= now;
    return this.aloneSince > 0 && now - this.aloneSince > this.aloneLimitMs;
  }

  /** Waiting for the next try to connect: do it now. */
  private hurry() {
    if (this.read().status !== "retrying" || this.room) return;
    this.failures = Math.min(this.failures, 1);
    this.connect();
  }

  private onVisibility() {
    if (document.hidden) {
      this.hiddenAt = performance.now();
      // A tablet stops the camera behind other apps: better no picture than a frozen one
      if (this.host.isMobile) this.camera.mute();
      return;
    }
    this.nudge();
    this.hurry();
    if (this.room?.state !== "connected") return;
    if (this.read().isCamOn) this.camera.start();
    if (performance.now() - this.hiddenAt < AWAY_MS || !this.read().people.length) return;
    // After a long time the line may be dead without anybody having noticed. If not, somebody answers
    const { room } = this, backAt = performance.now();
    this.tell("ping");
    setTimeout(() => { if (this.room === room && this.heardAt < backAt) this.rejoin(); }, 3500);
  }

  private askForCamera(id: string) {
    this.tell("camera", id);
  }

  /** Everything afresh, as if the page had been loaded again, but without anybody noticing much. */
  private rejoin(isLost = false) {
    const now = performance.now();
    if (!isLost && now - Math.max(this.rejoinedAt, this.connectedAt) < REJOIN_EVERY_MS) return;
    console.warn("[JustUS] Call: coming back with a new connection");
    this.rejoinedAt = now;
    const { room } = this;
    this.dropRoom();
    room?.disconnect(false);
    this.failures = 0;
    this.connect();
  }

  private dropRoom() {
    const { people } = this.read();
    this.room = null;
    this.camera.forgetRoom();
    this.forgetEveryone();
    people.forEach(({ id }) => this.lines.forEach((line) => line.onLeave(id)));
  }

  private listen(kit: LiveKit, room: Room) {
    const { RoomEvent, Track, DisconnectReason } = kit;
    const isMine = () => this.room === room;
    room.on(RoomEvent.ParticipantConnected, (participant) => { if (isMine()) this.welcome(participant); });
    room.on(RoomEvent.ParticipantDisconnected, ({ identity }) => {
      if (!isMine()) return;
      this.voices.stop(identity);
      this.pictures.forget(identity);
      this.show({ people: this.read().people.filter((person) => person.id !== identity) });
      this.lines.forEach((line) => line.onLeave(identity));
    });
    const showPicture = (publication: { kind: string }, participant: { identity: string }) => {
      const person = room.remoteParticipants.get(participant.identity);
      if (isMine() && person && publication.kind === Track.Kind.Video) this.change(person.identity, { video: pictureOf(cameraOf(person)), isFrozen: false });
    };
    room.on(RoomEvent.TrackMuted, showPicture);
    room.on(RoomEvent.TrackUnmuted, showPicture);
    room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
      if (!isMine()) return;
      if (track.kind === Track.Kind.Video) showPicture(publication, participant);
      else this.voices.play(participant.identity, track);
    });
    room.on(RoomEvent.TrackUnsubscribed, (track, _publication, participant) => {
      if (!isMine()) return;
      if (track.kind === Track.Kind.Audio) this.voices.stop(participant.identity, track);
      else if (this.read().people.find((p) => p.id === participant.identity)?.video?.getVideoTracks()[0] === track.mediaStreamTrack) this.change(participant.identity, { video: null });
    });
    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      if (!isMine()) return;
      const speaking = new Set(speakers.map((speaker) => speaker.identity));
      this.show({ people: this.read().people.map((person) => (person.isSpeaking === speaking.has(person.id) ? person : { ...person, isSpeaking: speaking.has(person.id) })) });
    });
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => { if (isMine()) this.show({ needsTap: !room.canPlaybackAudio }); });
    room.on(RoomEvent.DataReceived, (data, participant, _kind, topic) => {
      if (isMine() && participant) this.hear(participant.identity, topic, this.decoder.decode(data));
    });
    room.on(RoomEvent.Disconnected, (reason) => {
      if (!isMine()) return;
      this.dropRoom();
      // Joined again from another tab: coming back would throw that one out, and so on for ever
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
        this.attempt++;
        this.camera.stop();
        this.mic.sync();
        this.show({ status: "elsewhere" });
      } else {
        this.mic.sync();
        this.tryAgainLater(null);
      }
    });
  }

  private welcome(participant: RemoteParticipant) {
    const { people } = this.read();
    if (!people.some((person) => person.id === participant.identity)) {
      // Joining second, their picture arrives before this: TrackSubscribed had nobody to give it to
      const video = pictureOf(cameraOf(participant));
      this.show({ people: [...people, { id: participant.identity, name: participant.name || "", video, isSpeaking: false, isFrozen: false }] });
    }
    this.lines.forEach((line) => line.onJoin(participant.identity));
  }

  private change(id: string, changes: Partial<CallPerson>) {
    this.show({ people: this.read().people.map((person) => (person.id === id ? { ...person, ...changes } : person)) });
  }

  private forgetEveryone() {
    [...this.voices.all.keys()].forEach((id) => this.voices.stop(id));
    this.read().people.forEach(({ id }) => this.pictures.forget(id));
    this.show({ people: [] });
  }

  leave() {
    this.attempt++;
    clearTimeout(this.retry);
    clearInterval(this.care);
    this.care = undefined;
    this.listeners?.abort();
    this.echo.stop();
    const { room } = this;
    this.room = null;
    this.camera.stop();
    this.forgetEveryone();
    this.show({ status: "off", needsTap: false });
    this.mic.silence();
    this.mic.sync();
    this.voices.rest();
    room?.disconnect(true);
  }

  /** Call this from a tap. */
  allowSound() {
    this.show({ needsTap: false });
    this.voices.unlock();
    this.room?.startAudio().catch(() => {});
    this.voices.all.forEach(({ element }) => { element.play().catch(() => {}); });
  }

  // ── the pictures ──────────────────────────────────────────────────────────
  /** This element shows somebody's picture, or mine without an id. Returns how to let go of it. */
  mountPicture(id: string | null, element: HTMLVideoElement): () => void {
    return this.pictures.mount(id ?? "me", element);
  }

  toggleCamera() {
    const isCamOn = !this.read().isCamOn;
    this.show({ isCamOn });
    if (!isCamOn) this.camera.mute();
    else if (this.room?.state === "connected") this.camera.start();
  }

  /** To the camera on the other side of a phone or tablet. */
  flipCamera() {
    this.camera.flip();
  }

  toggleMic() {
    const isMicOn = !this.read().isMicOn;
    if (!isMicOn) this.mic.silence();
    this.show({ isMicOn });
    this.mic.sync();
  }

  dismissProblem() {
    this.show({ problem: null });
  }
}

interface Ends {
  send(text: string, isReliable: boolean): void;
  open(): void;
  close(): void;
}

export class Line implements Wire {
  onText: Wire["onText"] = () => {};
  onJoin: Wire["onJoin"] = () => {};
  onLeave: Wire["onLeave"] = () => {};
  readonly send: Ends["send"];
  /** Once the game listens. It then hears of everybody who is there. */
  readonly start: () => void;
  /** Closes the game's line. The call goes on. */
  readonly close: () => void;

  constructor(ends: Ends) {
    this.send = ends.send;
    this.start = ends.open;
    this.close = ends.close;
  }
}
