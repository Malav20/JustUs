// The video call, and the line the game talks over. LiveKit carries both.
//
// It keeps to what the movie player learned on iPads (see party-overlay/modules/livekit.js and
// call-audio.js): the camera comes straight from getUserMedia and is switched off without being
// stopped, and the microphone is only captured while it is on.

import type { LocalAudioTrack, LocalVideoTrack, RemoteParticipant, RemoteTrack, Room } from "livekit-client";
import { isPhoneOrTablet } from "@/lib/party";
import { Store } from "../store";
import type { Wire } from "./wire";

export interface CallPerson {
  id: string;
  name: string;
  video: MediaStream | null;
  isSpeaking: boolean;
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

const TOPIC = "paw";
type LiveKit = typeof import("livekit-client");
type AppWindow = Window & {
  webkit?: { messageHandlers?: Record<string, { postMessage(message: object): void } | undefined> };
  __JUSTUS_ON_AUDIO_STATE__?: (state: { headphones?: boolean }) => void;
};

const isApple = () => isPhoneOrTablet() && !/Android/.test(navigator.userAgent);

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
  private camera: LocalVideoTrack | null = null;
  private cameraRequest = 0;
  private mic: LocalAudioTrack | null = null;
  private micRoom: Room | null = null;
  private isMicBusy = false;
  private hasHeadphones = false;
  private volume = 1;
  private readonly voices = new Map<string, { track: RemoteTrack; element: HTMLMediaElement }>();
  private readonly encoder = new TextEncoder();
  private readonly decoder = new TextDecoder();

  constructor(private readonly partyId: string, private readonly myId: string, private readonly myName: string) {
    super({ status: "off", people: [], myVideo: null, isMicOn: true, isCamOn: true, needsTap: false, problem: null });
    if (!isApple()) return;
    (window as AppWindow).__JUSTUS_ON_AUDIO_STATE__ = ({ headphones }) => { this.hasHeadphones = Boolean(headphones); };
    tellApp("callAudio", { action: "ready" });
  }

  // ── the line for the game ─────────────────────────────────────────────────
  send(text: string, isReliable: boolean) {
    const { room } = this;
    if (room?.state !== "connected") return;
    room.localParticipant.publishData(this.encoder.encode(text), { reliable: isReliable, topic: TOPIC }).catch(() => {});
  }

  // ── joining and leaving ───────────────────────────────────────────────────
  join(options: { isMicOn: boolean; isCamOn: boolean }) {
    this.show({ isMicOn: options.isMicOn, isCamOn: options.isCamOn });
    this.failures = 0;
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
      });
      const access = answer.ok ? await answer.json() : null;
      if (!access?.token || !access.wsUrl) throw new Error(`No access to the call (HTTP ${answer.status})`);
      if (isOld()) return;

      const room = new kit.Room({ adaptiveStream: false, dynacast: false, publishDefaults: { simulcast: false, videoCodec: "vp8" } });
      this.room = room;
      this.listen(kit, room);
      await room.connect(access.wsUrl, access.token);
      if (isOld()) {
        room.disconnect(true);
        return;
      }
      this.failures = 0;
      this.show({ status: "on", problem: null });
      room.remoteParticipants.forEach((participant) => this.welcome(participant));
      this.syncMic();
      if (this.read().isCamOn) await this.startCamera();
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
    this.retry = setTimeout(() => this.connect(), Math.min(60000, 2500 * 2 ** (this.failures - 1)));
  }

  private listen(kit: LiveKit, room: Room) {
    const { RoomEvent, Track, DisconnectReason } = kit;
    const isMine = () => this.room === room;
    room.on(RoomEvent.ParticipantConnected, (participant) => { if (isMine()) this.welcome(participant); });
    room.on(RoomEvent.ParticipantDisconnected, ({ identity }) => {
      if (!isMine()) return;
      this.stopVoice(identity);
      this.show({ people: this.read().people.filter((person) => person.id !== identity) });
      this.onLeave(identity);
    });
    room.on(RoomEvent.TrackSubscribed, (track, _publication, participant) => {
      if (!isMine()) return;
      if (track.kind === Track.Kind.Video) this.change(participant.identity, { video: new MediaStream([track.mediaStreamTrack]) });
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
      if (isMine() && participant && topic === TOPIC) this.onText(participant.identity, this.decoder.decode(data));
    });
    room.on(RoomEvent.Disconnected, (reason) => {
      if (!isMine()) return;
      const people = this.read().people;
      this.room = null;
      this.camera = null;
      this.forgetEveryone();
      people.forEach((person) => this.onLeave(person.id));
      // Joined again from another tab: coming back would throw that one out, and so on for ever
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
        this.attempt++;
        this.stopCamera();
        this.syncMic();
        this.show({ status: "elsewhere" });
      } else this.tryAgainLater(null);
    });
  }

  private welcome(participant: RemoteParticipant) {
    const { people } = this.read();
    if (!people.some((person) => person.id === participant.identity)) {
      // Joining second, their picture arrives before this: TrackSubscribed had nobody to give it to
      const picture = [...participant.trackPublications.values()].find(({ kind, track }) => kind === "video" && track)?.track;
      const video = picture ? new MediaStream([picture.mediaStreamTrack]) : null;
      this.show({ people: [...people, { id: participant.identity, name: participant.name || "", video, isSpeaking: false }] });
    }
    this.onJoin(participant.identity);
  }

  private change(id: string, changes: Partial<CallPerson>) {
    this.show({ people: this.read().people.map((person) => (person.id === id ? { ...person, ...changes } : person)) });
  }

  private forgetEveryone() {
    [...this.voices.keys()].forEach((id) => this.stopVoice(id));
    this.show({ people: [] });
  }

  leave() {
    this.attempt++;
    clearTimeout(this.retry);
    const { room } = this;
    this.room = null;
    this.stopCamera();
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

  // ── my camera ─────────────────────────────────────────────────────────────
  async toggleCamera() {
    const isCamOn = !this.read().isCamOn;
    this.show({ isCamOn });
    // Never stop it in the middle of a call: on iPads the picture would flash and stay black
    this.read().myVideo?.getVideoTracks().forEach((track) => { track.enabled = isCamOn; });
    if (isCamOn && this.room?.state === "connected") await this.startCamera();
  }

  private async startCamera(isForced = false) {
    let request = ++this.cameraRequest; // only the newest one counts
    try {
      const current = this.read().myVideo?.getVideoTracks()[0];
      if (!isForced && current?.readyState === "live") {
        current.enabled = true;
        if (!this.camera) await this.publishCamera(current);
        return;
      }
      this.stopCamera();
      request = ++this.cameraRequest;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "user" }, width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24 } },
        audio: false,
      });
      if (request !== this.cameraRequest || !this.read().isCamOn || this.room?.state !== "connected") {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.show({ myVideo: stream });
      await this.publishCamera(stream.getVideoTracks()[0]);
    } catch (error) {
      if (request !== this.cameraRequest) return;
      console.warn("[Paw Island] Camera:", error);
      this.show({ isCamOn: false, problem: "Can't use the camera. Allow it in the settings, then switch it on again." });
    }
  }

  private async publishCamera(raw: MediaStreamTrack) {
    const { kit, room } = this;
    if (!kit || !room) return;
    const track = new kit.LocalVideoTrack(raw, undefined, false);
    this.camera = track;
    await room.localParticipant.publishTrack(track, { videoCodec: "vp8", simulcast: false, source: kit.Track.Source.Camera });
  }

  private stopCamera() {
    this.cameraRequest++;
    const { camera, room } = this;
    this.camera = null;
    this.read().myVideo?.getTracks().forEach((track) => track.stop());
    this.show({ myVideo: null });
    if (camera && room?.state === "connected") room.localParticipant.unpublishTrack(camera, false).catch(() => {});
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
      this.checkCameraSoon();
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
    this.checkCameraSoon();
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

  /** Switching the audio can stall the camera on iPads. */
  private checkCameraSoon() {
    if (!isApple()) return;
    setTimeout(() => {
      const track = this.read().myVideo?.getVideoTracks()[0];
      const isStuck = !track || track.readyState !== "live" || track.muted;
      if (this.read().isCamOn && this.room?.state === "connected" && isStuck) this.startCamera(true);
    }, 1500);
  }

  dismissProblem() {
    this.show({ problem: null });
  }
}
