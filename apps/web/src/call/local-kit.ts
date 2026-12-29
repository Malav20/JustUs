// For development only: stands in for LiveKit, so that tabs and frames of one browser can call each
// other without a server or keys. Real WebRTC, with the parts of the library that call.ts uses.

type Listener = (...args: never[]) => void;
type Note = { from: string; to?: string; type: string; [key: string]: unknown };

const RoomEvent = {
  ParticipantConnected: "in", ParticipantDisconnected: "out", TrackMuted: "muted", TrackUnmuted: "unmuted", TrackSubscribed: "got", TrackUnsubscribed: "lost",
  ActiveSpeakersChanged: "speakers", AudioPlaybackStatusChanged: "playback", DataReceived: "data", Disconnected: "off",
} as const;
const Track = { Kind: { Audio: "audio", Video: "video" }, Source: { Camera: "camera", Microphone: "microphone" } } as const;

class LocalTrack {
  sender: RTCRtpSender | undefined;
  isMuted = false;
  onMuted = () => {};
  readonly stream = new MediaStream();

  constructor(readonly mediaStreamTrack: MediaStreamTrack) {
    this.stream.addTrack(mediaStreamTrack);
  }
  async mute() { this.isMuted = true; this.onMuted(); }
  async unmute() { this.isMuted = false; this.onMuted(); }
  stop() { this.mediaStreamTrack.stop(); }
  async getSenderStats() {
    const all: { framesSent?: number }[] = [];
    (await this.sender?.getStats())?.forEach((entry) => { if (entry.type === "outbound-rtp") all.push(entry); });
    return all;
  }
}

class RemoteTrack {
  constructor(readonly kind: string, readonly mediaStreamTrack: MediaStreamTrack, readonly receiver: RTCRtpReceiver) {}
  attach() {
    const element = document.createElement(this.kind as "audio");
    element.srcObject = new MediaStream([this.mediaStreamTrack]);
    element.autoplay = true;
    return element;
  }
  detach(element: HTMLMediaElement) { element.srcObject = null; }
  async getReceiverStats() {
    let found = {};
    (await this.receiver.getStats()).forEach((entry) => { if (entry.type === "inbound-rtp") found = entry; });
    return found;
  }
}

interface Publication { kind: string; source: string; isMuted: boolean; track?: RemoteTrack; setSubscribed(isOn: boolean): void }

class Participant {
  readonly trackPublications = new Map<string, Publication>();
  readonly peer = new RTCPeerConnection();
  isOffering = false;
  constructor(readonly identity: string, readonly name: string) {}
}

class Room {
  state = "disconnected";
  canPlaybackAudio = true;
  readonly remoteParticipants = new Map<string, Participant>();
  private readonly listeners = new Map<string, Listener[]>();
  private readonly mine = new Map<LocalTrack, string>();
  private channel: BroadcastChannel | null = null;
  private me = "";
  private name = "";

  on(event: string, listener: Listener) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }
  private emit(event: string, ...args: unknown[]) {
    this.listeners.get(event)?.forEach((listener) => (listener as (...all: unknown[]) => void)(...args));
  }
  async startAudio() {}

  async connect(place: string, me: string) {
    const [room, ...name] = place.split(" ");
    this.me = me;
    this.name = name.join(" ");
    this.channel = new BroadcastChannel(`justus-local-${room}`);
    this.channel.onmessage = ({ data }: MessageEvent<Note>) => { if (!data.to || data.to === me) this.hear(data); };
    this.state = "connected";
    this.post({ type: "hi", name: this.name });
    window.addEventListener("pagehide", () => this.disconnect());
    await new Promise((done) => setTimeout(done, 150));
  }

  async disconnect() {
    if (this.state !== "connected") return;
    this.post({ type: "bye" });
    this.state = "disconnected";
    this.remoteParticipants.forEach(({ peer }) => peer.close());
    this.remoteParticipants.clear();
    this.channel?.close();
    this.emit(RoomEvent.Disconnected);
  }

  private post(note: Omit<Note, "from">) {
    try { this.channel?.postMessage({ ...note, from: this.me }); } catch {}
  }

  private async hear(note: Note) {
    const { from, type } = note;
    if (type === "hi" || type === "here") {
      if (type === "hi") this.post({ type: "here", to: from, name: this.name });
      if (!this.remoteParticipants.has(from)) this.meet(from, String(note.name));
      return;
    }
    const person = this.remoteParticipants.get(from);
    if (!person) return;
    if (type === "bye") {
      person.peer.close();
      this.remoteParticipants.delete(from);
      person.trackPublications.forEach((publication) => { if (publication.track) this.emit(RoomEvent.TrackUnsubscribed, publication.track, publication, person); });
      this.emit(RoomEvent.ParticipantDisconnected, person);
    } else if (type === "data") this.emit(RoomEvent.DataReceived, note.data, person, 0, note.topic);
    else if (type === "track") {
      const id = String(note.id), known = person.trackPublications.get(id);
      const publication = known ?? { kind: String(note.kind), source: String(note.source), isMuted: false, setSubscribed() {} };
      const hasChanged = publication.isMuted !== note.isMuted;
      publication.isMuted = Boolean(note.isMuted);
      person.trackPublications.set(id, publication);
      if (known && hasChanged) this.emit(publication.isMuted ? RoomEvent.TrackMuted : RoomEvent.TrackUnmuted, publication, person);
    } else if (type === "gone") {
      const publication = person.trackPublications.get(String(note.id));
      person.trackPublications.delete(String(note.id));
      if (publication?.track) this.emit(RoomEvent.TrackUnsubscribed, publication.track, publication, person);
    } else if (type === "ice") await person.peer.addIceCandidate(note.ice as RTCIceCandidateInit).catch(() => {});
    else if (type === "sdp") {
      const sdp = note.sdp as RTCSessionDescriptionInit, { peer } = person;
      if (sdp.type === "offer" && (person.isOffering || peer.signalingState !== "stable") && this.me < from) return; // both at once: theirs has to wait
      await peer.setRemoteDescription(sdp);
      if (sdp.type !== "offer") return;
      await peer.setLocalDescription();
      this.post({ type: "sdp", to: from, sdp: peer.localDescription!.toJSON() });
    }
  }

  private meet(id: string, name: string) {
    const person = new Participant(id, name), { peer } = person;
    this.remoteParticipants.set(id, person);
    peer.onicecandidate = ({ candidate }) => { if (candidate) this.post({ type: "ice", to: id, ice: candidate.toJSON() }); };
    peer.onnegotiationneeded = async () => {
      person.isOffering = true;
      try {
        await peer.setLocalDescription();
        this.post({ type: "sdp", to: id, sdp: peer.localDescription!.toJSON() });
      } finally {
        person.isOffering = false;
      }
    };
    peer.ontrack = ({ track, streams, receiver }) => {
      const publication = person.trackPublications.get(streams[0]?.id);
      if (!publication) return;
      publication.track = new RemoteTrack(track.kind, track, receiver);
      this.emit(RoomEvent.TrackSubscribed, publication.track, publication, person);
    };
    this.mine.forEach((source, track) => this.give(person, track, source));
    this.emit(RoomEvent.ParticipantConnected, person);
  }

  private tell(track: LocalTrack, source: string, to?: string) {
    this.post({ type: "track", to, id: track.stream.id, kind: track.mediaStreamTrack.kind, source, isMuted: track.isMuted });
  }

  private give(person: Participant, track: LocalTrack, source: string) {
    this.tell(track, source, person.identity);
    track.sender = person.peer.addTrack(track.mediaStreamTrack, track.stream);
  }

  readonly localParticipant = {
    publishTrack: async (track: LocalTrack, { source }: { source: string }) => {
      this.mine.set(track, source);
      track.onMuted = () => this.tell(track, source);
      this.remoteParticipants.forEach((person) => this.give(person, track, source));
    },
    unpublishTrack: async (track: LocalTrack) => {
      this.mine.delete(track);
      this.remoteParticipants.forEach(({ peer }) => {
        const sender = peer.getSenders().find((one) => one.track === track.mediaStreamTrack);
        if (sender) peer.removeTrack(sender);
      });
      this.post({ type: "gone", id: track.stream.id });
    },
    publishData: async (data: Uint8Array, { topic, destinationIdentities }: { topic?: string; destinationIdentities?: string[] }) => {
      this.post({ type: "data", to: destinationIdentities?.[0], data, topic });
    },
  };
}

class VideoPreset {}

export const localKit = { Room, RoomEvent, Track, LocalVideoTrack: LocalTrack, LocalAudioTrack: LocalTrack, VideoPreset, DisconnectReason: { DUPLICATE_IDENTITY: 2 } } as unknown as typeof import("livekit-client");
