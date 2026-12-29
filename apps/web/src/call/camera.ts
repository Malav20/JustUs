// My own camera: taking the picture, sending it, and noticing when it has stopped.
//
// It comes straight from getUserMedia and is never stopped in the middle of a call, only muted: on
// iPads the picture would flash and stay black.

import type { LocalVideoTrack, Room } from "livekit-client";
import { inTime } from "./patience.ts";

type LiveKit = typeof import("livekit-client");

export interface CameraHost {
  kit(): LiveKit | null;
  room(): Room | null;
  isWanted(): boolean;
  show(stream: MediaStream | null): void;
  /** There is no camera, or it may not be used. */
  onRefused(error: unknown): void;
}

const STALLED_MS = 6000;
const MUTED_MS = 3000;
const NEW_MS = 10000; // so long it is left alone, even when the other device asks for it again
const MOST_REPAIRS = 4;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export class Camera {
  private stream: MediaStream | null = null;
  private sent: LocalVideoTrack | null = null;
  private isPublishing = false;
  private request = 0; // only the newest one counts
  // VP8 is packed by the processor, so it doesn't wait for the graphics chip that draws the game
  private codec: "vp8" | "h264" = "vp8";
  private frames = -1;
  private movedAt = 0;
  private liveAt = 0;
  private sentAt = 0;
  private repairs = 0;

  private readonly host: CameraHost;
  private facing: "user" | "environment" = "user";

  constructor(host: CameraHost) {
    this.host = host;
  }

  private get raw(): MediaStreamTrack | undefined {
    return this.stream?.getVideoTracks()[0];
  }

  private get isNeeded(): boolean {
    return this.host.isWanted() && this.host.room()?.state === "connected";
  }

  /** Takes the picture if it isn't there yet, and sends it. isForced: also if it seems to be fine. */
  async start(isForced = false) {
    let request = ++this.request;
    const { raw } = this;
    if (!isForced && raw?.readyState === "live") {
      raw.enabled = true;
      if (this.sent) await this.sent.unmute().catch(() => {});
      else await this.send(raw);
      return;
    }
    this.stop();
    request = ++this.request;
    let stream: MediaStream;
    try {
      stream = await this.take();
    } catch (error) {
      if (request === this.request) this.host.onRefused(error);
      return;
    }
    if (request !== this.request || !this.isNeeded) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.stream = stream;
    this.host.show(stream);
    await this.send(stream.getVideoTracks()[0]);
  }

  private async take(): Promise<MediaStream> {
    for (let i = 1; ; i++) {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: this.facing }, width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 } },
          audio: false,
        });
      } catch (error) {
        // Another app may only just be letting go of it
        const isBusy = error instanceof DOMException && ["NotReadableError", "AbortError"].includes(error.name);
        if (!isBusy || i === 3) throw error;
        await wait(1200);
      }
    }
  }

  private async send(raw: MediaStreamTrack) {
    const kit = this.host.kit(), room = this.host.room();
    if (!kit || !room || this.isPublishing) return;
    const track = new kit.LocalVideoTrack(raw, undefined, true);
    this.sent = track;
    this.frames = -1;
    this.sentAt = this.movedAt = this.liveAt = performance.now();
    this.isPublishing = true;
    try {
      await room.localParticipant.publishTrack(track, {
        source: kit.Track.Source.Camera,
        videoCodec: this.codec,
        videoEncoding: { maxBitrate: 420_000, maxFramerate: 24 },
        // A second, smaller picture: with a weak connection it gets coarser and doesn't stop
        simulcast: true,
        videoSimulcastLayers: [new kit.VideoPreset(240, 180, 110_000, 15)],
        degradationPreference: "maintain-framerate",
      });
    } catch (error) {
      console.warn("[JustUS] Camera: couldn't send the picture yet.", error);
      if (this.sent === track) this.sent = null; // check() tries again
    } finally {
      this.isPublishing = false;
    }
    if (this.sent === track && !this.host.isWanted()) this.mute(); // switched off meanwhile
  }

  /** Off: nothing leaves this device any more, at once. */
  mute() {
    if (this.raw) this.raw.enabled = false;
    this.sent?.mute().catch(() => {});
  }

  /** The camera on the other side of a phone or tablet. Switched off, it stays off. */
  flip() {
    this.facing = this.facing === "user" ? "environment" : "user";
    if (this.host.isWanted()) return this.start(true);
    this.stop();
  }

  /** On iPads, a change of the sound can end the camera. */
  afterSoundChange() {
    const { raw } = this;
    setTimeout(() => {
      if (raw && raw === this.raw && this.isNeeded && !document.hidden && (raw.readyState !== "live" || raw.muted)) this.start(true);
    }, 1500);
  }

  /** The other device doesn't get it, and asks to start it again. */
  answerRequest() {
    if (this.isNeeded && performance.now() - this.sentAt > NEW_MS) this.start(true);
  }

  /** The room is gone, but the picture can go on in the next one. */
  forgetRoom() {
    this.sent = null;
  }

  stop() {
    this.request++;
    const { sent } = this, room = this.host.room();
    this.sent = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.host.show(null);
    if (sent && room?.state === "connected") room.localParticipant.unpublishTrack(sent, false).catch(() => {});
  }

  /** Every two seconds or so: starts the camera again when it, or the sending of it, has stopped. */
  async check() {
    const { sent, raw } = this;
    const now = performance.now();
    if (!raw || !this.isNeeded || this.isPublishing || document.hidden) {
      this.movedAt = this.liveAt = now;
      return;
    }
    // iPads take the camera away when the sound changes, or another app is in front
    if (raw.readyState === "live" && !raw.muted) this.liveAt = now;
    else if (raw.readyState !== "live" || now - this.liveAt > MUTED_MS) return this.repair("the camera has stopped");
    if (!sent) return this.send(raw);
    const stats = await inTime(sent.getSenderStats(), 2);
    if (sent !== this.sent || !stats) return;
    const frames = stats.reduce((sum, layer) => sum + (layer.framesSent ?? 0), 0);
    if (frames !== this.frames) {
      if (now - this.sentAt > 3 * NEW_MS) this.repairs = 0;
      this.frames = frames;
      this.movedAt = now;
    } else if (now - this.movedAt > STALLED_MS) {
      this.codec = this.codec === "vp8" ? "h264" : "vp8";
      return this.repair("no pictures leave this device");
    }
  }

  private repair(why: string) {
    this.movedAt = this.liveAt = performance.now();
    if (this.repairs++ >= MOST_REPAIRS) return;
    console.warn(`[JustUS] Camera: ${why}, starting it again`);
    return this.start(true);
  }
}
