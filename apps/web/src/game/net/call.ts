// The video call, and the line the game talks over. LiveKit carries both.
//
// It keeps to what the movie player learned on iPads (see party-overlay/modules/livekit.js and
// call-audio.js): the microphone is only captured while it is on. It also looks after itself:
// whatever freezes or drops is started again, so that nobody has to load the page anew.

import type { LocalAudioTrack, RemoteParticipant, RemoteTrack, RemoteTrackPublication, Room } from "livekit-client";
import { isPhoneOrTablet } from "@/lib/party";
import { Store } from "../store";
import { Camera } from "./camera";
import { Pictures } from "./pictures";
import type { Wire } from "./wire";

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
}

const ISLAND = "paw"; // the topic of each game keeps their messages apart
const HELP_TOPIC = "paw-call"; // between the calls themselves
const LOST_MS = 10000; // the library tries to get a lost line back; after this we start afresh
const AWAY_MS = 15000;
const REJOIN_EVERY_MS = 60000;
type LiveKit = typeof import("livekit-client");
type AppWindow = Window & {
  webkit?: { messageHandlers?: Record<string, { postMessage(message: object): void } | undefined> };
  __JUSTUS_ON_AUDIO_STATE__?: (state: { headphones?: boolean }) => void;
};

const isApple = () => isPhoneOrTablet() && !/Android/.test(navigator.userAgent);

/** Only the camera, not a shared screen. */
const cameraOf = (person: RemoteParticipant) => [...person.trackPublications.values()].find(({ kind, source }) => kind === "video" && !source.startsWith("screen")) as RemoteTrackPublication | undefined;

const pictureOf = (publication: RemoteTrackPublication | undefined) =>
  publication?.track && !publication.isMuted ? new MediaStream([publication.track.mediaStreamTrack]) : null;

function tellApp(name: string, message: object) {
  try { (window as AppWindow).webkit?.messageHandlers?.[name]?.postMessage(message); } catch {}
}

export class Call extends Store<CallState> implements Wire {
  onText: Wire["onText"] = () => {};
  onJoin: Wire["onJoin"] = () => {};
  onLeave: Wire["onLeave"] = () => {};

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
  private micMutedFor = 0;
  private micRepairs = 0;
  private listeners: AbortController | null = null;
  private mic: LocalAudioTrack | null = null;
  private micRoom: Room | null = null;
  private isMicBusy = false;
  private hasHeadphones = false;
  private volume = 1;
  private readonly voices = new Map<string, { track: RemoteTrack; element: HTMLMediaElement }>();
  private readonly encoder = new TextEncoder();
  private readonly decoder = new TextDecoder();

  constructor(private readonly partyId: string, private readonly myId: string, private readonly myName: string, private readonly topic = ISLAND) {
    super({ status: "off", people: [], myVideo: null, isMicOn: true, isCamOn: true, needsTap: false, problem: null });
    this.camera = new Camera({
      kit: () => this.kit,
      room: () => this.room,
      isWanted: () => this.read().isCamOn,
      show: (myVideo) => { if (myVideo !== this.read().myVideo) this.show({ myVideo }); },
      onRefused: (error) => {
        console.warn("[Paw Island] Camera:", error);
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
        if (!isArriving && performance.now() - this.heardAt < 4000) this.askForCamera(id); // the line is fine
        else this.rejoin();
      },
      onFrozen: (id, isFrozen) => {
        if (this.read().people.some((person) => person.id === id && person.isFrozen !== isFrozen)) this.change(id, { isFrozen });
      },
    });
    if (!isApple()) return;
    (window as AppWindow).__JUSTUS_ON_AUDIO_STATE__ = ({ headphones }) => { this.hasHeadphones = Boolean(headphones); };
    tellApp("callAudio", { action: "ready" });
  }

  // ── the line for the game ─────────────────────────────────────────────────
  send(text: string, isReliable: boolean) {
    const { room } = this;
    if (room?.state !== "connected") return;
    room.localParticipant.publishData(this.encoder.encode(text), { reliable: isReliable, topic: this.topic }).catch(() => {});
  }

  // ── joining and leaving ───────────────────────────────────────────────────
  join(options: { isMicOn: boolean; isCamOn: boolean }) {
    this.show({ isMicOn: options.isMicOn, isCamOn: options.isCamOn });
    this.failures = 0;
    this.lookAfterIt();
    this.connect();
  }

  private async connect() {
    clearTimeout(this.retry);
    const attempt = ++this.attempt;
    const isOld = () => attempt !== this.attempt;
    this.show({ status: this.failures ? "retrying" : "connecting" });
    try {
      const kit = (this.kit ??= await import("livekit-client"));
      const answer = await fetch("/api/livekit/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomName: this.partyId, identity: this.myId, name: this.myName || "Someone" }),
        signal: AbortSignal.timeout?.(10000), // older iPads don't have it
      });
      const access = answer.ok ? await answer.json() : null;
      if (!access?.token || !access.wsUrl) throw new Error(`No access to the call (HTTP ${answer.status})`);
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
      this.syncMic();
      if (this.read().isCamOn) await this.camera.start();
    } catch (error) {
      if (isOld()) return;
      console.warn("[Paw Island] Call:", error);
      this.room = null;
      this.tryAgainLater("Can't reach the call. Trying again…");
    }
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
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    window.addEventListener("online", () => this.hurry(), { signal });
    document.addEventListener("visibilitychange", () => this.onVisibility(), { signal });
    // Browsers let a video or a voice start from a tap, and a player taps all the time
    for (const type of ["pointerup", "touchend", "keydown"]) window.addEventListener(type, () => this.nudge(), { signal, capture: true, passive: true });
  }

  private nudge() {
    this.pictures.nudge();
    this.voices.forEach(({ element }) => { if (element.paused) element.play().then(() => this.show({ needsTap: false }), () => {}); });
  }

  private async check() {
    if (this.isCaring) return;
    this.isCaring = true;
    try {
      const { room } = this;
      const now = performance.now();
      if (!room || room.state === "connected") this.lineAt = now;
      else if (this.read().status === "on" && now - this.lineAt > LOST_MS) return this.rejoin(true);
      this.voices.forEach(({ element }) => { if (element.paused) element.play().catch((error) => { if (error?.name === "NotAllowedError") this.show({ needsTap: true }); }); });
      if (++this.seconds % 2 === 0) {
        this.checkMic();
        await this.camera.check();
      }
      await this.pictures.check();
    } finally {
      this.isCaring = false;
    }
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
      if (isPhoneOrTablet()) this.camera.mute();
      return;
    }
    this.nudge();
    this.hurry();
    if (this.room?.state !== "connected") return;
    if (this.read().isCamOn) this.camera.start();
    if (performance.now() - this.hiddenAt < AWAY_MS || !this.read().people.length) return;
    // After a long time the line may be dead without anybody having noticed
    const { room } = this, backAt = performance.now();
    setTimeout(() => { if (this.room === room && this.heardAt < backAt) this.rejoin(); }, 3500);
  }

  private askForCamera(id: string) {
    const { room } = this;
    if (room?.state !== "connected") return;
    room.localParticipant.publishData(this.encoder.encode("camera"), { reliable: true, topic: HELP_TOPIC, destinationIdentities: [id] }).catch(() => {});
  }

  /** Everything afresh, as if the page had been loaded again, but without anybody noticing much. */
  private rejoin(isLost = false) {
    const now = performance.now();
    if (!isLost && now - Math.max(this.rejoinedAt, this.connectedAt) < REJOIN_EVERY_MS) return;
    console.warn("[Paw Island] Call: coming back with a new connection");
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
    people.forEach((person) => this.onLeave(person.id));
  }

  private listen(kit: LiveKit, room: Room) {
    const { RoomEvent, Track, DisconnectReason } = kit;
    const isMine = () => this.room === room;
    room.on(RoomEvent.ParticipantConnected, (participant) => { if (isMine()) this.welcome(participant); });
    room.on(RoomEvent.ParticipantDisconnected, ({ identity }) => {
      if (!isMine()) return;
      this.stopVoice(identity);
      this.pictures.forget(identity);
      this.show({ people: this.read().people.filter((person) => person.id !== identity) });
      this.onLeave(identity);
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
      else this.playVoice(participant.identity, track);
    });
    room.on(RoomEvent.TrackUnsubscribed, (track, _publication, participant) => {
      if (!isMine()) return;
      if (track.kind === Track.Kind.Audio) this.stopVoice(participant.identity, track);
      else if (this.read().people.find((p) => p.id === participant.identity)?.video?.getVideoTracks()[0] === track.mediaStreamTrack) this.change(participant.identity, { video: null });
    });
    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      if (!isMine()) return;
      const speaking = new Set(speakers.map((speaker) => speaker.identity));
      this.show({ people: this.read().people.map((person) => (person.isSpeaking === speaking.has(person.id) ? person : { ...person, isSpeaking: speaking.has(person.id) })) });
    });
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => { if (isMine()) this.show({ needsTap: !room.canPlaybackAudio }); });
    room.on(RoomEvent.DataReceived, (data, participant, _kind, topic) => {
      if (!isMine() || !participant) return;
      this.heardAt = performance.now();
      if (topic === this.topic) this.onText(participant.identity, this.decoder.decode(data));
      else if (topic === HELP_TOPIC && this.decoder.decode(data) === "camera") this.camera.answerRequest();
    });
    room.on(RoomEvent.Disconnected, (reason) => {
      if (!isMine()) return;
      this.dropRoom();
      // Joined again from another tab: coming back would throw that one out, and so on for ever
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
        this.attempt++;
        this.camera.stop();
        this.syncMic();
        this.show({ status: "elsewhere" });
      } else this.tryAgainLater(null);
    });
  }

  private welcome(participant: RemoteParticipant) {
    const { people } = this.read();
    if (!people.some((person) => person.id === participant.identity)) {
      // Joining second, their picture arrives before this: TrackSubscribed had nobody to give it to
      const video = pictureOf(cameraOf(participant));
      this.show({ people: [...people, { id: participant.identity, name: participant.name || "", video, isSpeaking: false, isFrozen: false }] });
    }
    this.onJoin(participant.identity);
  }

  private change(id: string, changes: Partial<CallPerson>) {
    this.show({ people: this.read().people.map((person) => (person.id === id ? { ...person, ...changes } : person)) });
  }

  private forgetEveryone() {
    [...this.voices.keys()].forEach((id) => this.stopVoice(id));
    this.read().people.forEach(({ id }) => this.pictures.forget(id));
    this.show({ people: [] });
  }

  leave() {
    this.attempt++;
    clearTimeout(this.retry);
    clearInterval(this.care);
    this.care = undefined;
    this.listeners?.abort();
    const { room } = this;
    this.room = null;
    this.camera.stop();
    this.releaseMic();
    this.forgetEveryone();
    room?.disconnect(true);
    this.setAppAudio(false);
    this.show({ status: "off" });
  }

  // ── the others' voices ────────────────────────────────────────────────────
  private playVoice(id: string, track: RemoteTrack) {
    this.stopVoice(id);
    const element = track.attach();
    element.volume = this.volume;
    document.body.appendChild(element);
    this.voices.set(id, { track, element });
  }

  private stopVoice(id: string, track?: RemoteTrack) {
    const voice = this.voices.get(id);
    if (!voice || (track && track !== voice.track)) return;
    this.voices.delete(id);
    voice.track.detach(voice.element);
    voice.element.remove();
  }

  setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1, volume));
    this.voices.forEach(({ element }) => { element.volume = this.volume; });
  }

  /** Call this from a tap. */
  allowSound() {
    this.show({ needsTap: false });
    this.room?.startAudio().catch(() => {});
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

  // ── my microphone ─────────────────────────────────────────────────────────
  toggleMic() {
    const isMicOn = !this.read().isMicOn;
    if (!isMicOn && this.mic) this.mic.mediaStreamTrack.enabled = false; // silent at once
    this.show({ isMicOn });
    this.syncMic();
  }

  /** Brings the microphone in line with what is wanted, however often that changes meanwhile. */
  private async syncMic() {
    if (this.isMicBusy) return; // the running loop looks again
    this.isMicBusy = true;
    try {
      for (;;) {
        const { room } = this;
        const isWanted = this.read().isMicOn && room?.state === "connected";
        const raw = this.mic?.mediaStreamTrack;
        if (isWanted && raw?.readyState === "live" && this.micRoom === room) {
          raw.enabled = true;
          break;
        }
        if (this.mic) this.releaseMic();
        else if (isWanted) await this.acquireMic(room!);
        else break;
      }
    } finally {
      this.isMicBusy = false;
    }
    this.setAppAudio(Boolean(this.mic));
  }

  private async acquireMic(room: Room) {
    const isWanted = () => this.read().isMicOn && this.room === room && room.state === "connected";
    let raw: MediaStreamTrack | null = null;
    try {
      this.setAppAudio(true);
      // On iPads, echo cancelling turns every other sound down; headphones don't need it
      const echo = !isApple() || !this.hasHeadphones;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: echo, noiseSuppression: echo, autoGainControl: true }, video: false });
      raw = stream.getAudioTracks()[0];
      if (!isWanted()) {
        raw.stop();
        return;
      }
      const kit = this.kit!;
      const track = new kit.LocalAudioTrack(raw, undefined, true);
      this.mic = track;
      this.micRoom = room;
      await room.localParticipant.publishTrack(track, { source: kit.Track.Source.Microphone });
      raw.addEventListener("ended", () => { if (this.mic === track) this.syncMic(); });
    } catch (error) {
      raw?.stop();
      this.mic = null;
      if (!isWanted()) return;
      console.warn("[Paw Island] Microphone:", error);
      this.show({ isMicOn: false, problem: "Can't use the microphone. Allow it in the settings, then switch it on again." });
    }
  }

  private releaseMic() {
    const { mic, micRoom } = this;
    this.mic = null;
    this.micRoom = null;
    if (!mic) return;
    mic.mediaStreamTrack.stop();
    mic.stop();
    if (micRoom && micRoom === this.room && micRoom.state === "connected") micRoom.localParticipant.unpublishTrack(mic).catch(() => {});
  }

  /** iPads take the microphone away for other apps, and don't always give it back. */
  private checkMic() {
    const isTaken = isApple() && !document.hidden && this.read().isMicOn && Boolean(this.mic?.mediaStreamTrack.muted);
    this.micMutedFor = isTaken ? this.micMutedFor + 1 : 0;
    if (this.micMutedFor < 3 || this.micRepairs >= 4) return;
    this.micMutedFor = 0;
    this.micRepairs++;
    this.releaseMic();
    this.syncMic();
  }

  /** The iPad app and Safari play everything quieter in "talk" mode, so only while the mic is on. */
  private setAppAudio(isTalking: boolean) {
    if (!isApple()) return;
    if (isTalking) tellApp("prepareCallAudio", {});
    try {
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = isTalking ? "play-and-record" : "playback";
    } catch {}
    if (!isTalking) tellApp("callAudio", { action: "release" });
  }

  dismissProblem() {
    this.show({ problem: null });
  }
}
