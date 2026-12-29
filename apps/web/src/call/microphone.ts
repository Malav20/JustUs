// My microphone. It is only captured while it is on: on iPads, everything else gets quieter meanwhile.

import type { LocalAudioTrack, Room } from "livekit-client";
import { inTime } from "./patience.ts";
import { setPageSound, type SoundMode } from "./sound-mode.ts";

type LiveKit = typeof import("livekit-client");

export interface MicrophoneHost {
  kit(): LiveKit | null;
  room(): Room | null;
  isWanted(): boolean;
  isApple: boolean;
  /** There is no microphone, or it may not be used. */
  onRefused(error: unknown): void;
  /** On iPads, this can end the camera. */
  onSoundChange(): void;
}

const MOST_REPAIRS = 4;

/** Which microphones and loudspeakers there are. */
async function soundDevices(): Promise<string> {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter(({ kind }) => kind !== "videoinput").map(({ kind, deviceId, groupId }) => `${kind} ${deviceId} ${groupId}`).sort().join("\n");
  } catch {
    return "";
  }
}

export class Microphone {
  private readonly host: MicrophoneHost;
  private track: LocalAudioTrack | null = null;
  private sentTo: Room | null = null;
  private isBusy = false;
  private isStale = false; // take it anew at the next chance
  private hasEchoCancelling = true;
  private isEchoHeard = false;
  private hasHeadphones = false;
  private mutedFor = 0;
  private repairs = 0;
  private devices = "";
  private mode: SoundMode = "idle";

  constructor(host: MicrophoneHost) {
    this.host = host;
  }

  /** What is sent right now, to measure how loud it is. */
  get sender(): RTCRtpSender | undefined {
    return this.track?.sender;
  }

  /**
   * On iPads, echo cancelling turns every other sound down, and headphones don't need it. But a
   * loudspeaker on Bluetooth looks like headphones. If somebody has heard their echo, it stays on.
   */
  private get needsEchoCancelling(): boolean {
    return !this.host.isApple || !this.hasHeadphones || this.isEchoHeard;
  }

  setHeadphones(isOn: boolean) {
    this.hasHeadphones = isOn;
    this.sync();
  }

  /** Somebody hears themselves through this device: cancelling the echo has to start afresh. */
  cureEcho() {
    this.isEchoHeard = true;
    this.renew();
  }

  private renew() {
    if (!this.track) return;
    this.isStale = true;
    this.sync();
  }

  /** Silent at once. sync() then lets go of it. */
  silence() {
    if (this.track) this.track.mediaStreamTrack.enabled = false;
  }

  /** Brings the microphone in line with what is wanted, however often that changes meanwhile. */
  async sync() {
    if (this.isBusy) return; // the running loop looks again
    this.isBusy = true;
    const { host } = this;
    try {
      for (;;) {
        const room = host.room();
        const isWanted = host.isWanted() && room?.state === "connected";
        const raw = this.track?.mediaStreamTrack;
        if (isWanted && raw?.readyState === "live" && this.sentTo === room && !this.isStale && this.hasEchoCancelling === this.needsEchoCancelling) {
          raw.enabled = true;
          break;
        }
        if (this.track) await this.release();
        else if (isWanted) await this.take(room!);
        else break;
      }
    } finally {
      this.isBusy = false;
    }
    this.setMode(this.track ? "talk" : host.room() ? "listen" : "idle");
  }

  private async take(room: Room) {
    const { host } = this;
    const isWanted = () => host.isWanted() && host.room() === room && room.state === "connected";
    const echo = this.needsEchoCancelling;
    let raw: MediaStreamTrack | null = null;
    this.isStale = false;
    try {
      this.setMode("talk");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: echo, noiseSuppression: echo, autoGainControl: true }, video: false });
      raw = stream.getAudioTracks()[0];
      if (!isWanted()) {
        raw.stop();
        return;
      }
      const kit = host.kit()!;
      // Its own microphone, as the library sees it: or it would take a lost one back without asking us
      const track = new kit.LocalAudioTrack(raw, undefined, true);
      this.hasEchoCancelling = echo;
      await room.localParticipant.publishTrack(track, { source: kit.Track.Source.Microphone });
      this.track = track;
      this.sentTo = room;
      raw.addEventListener("ended", () => { if (this.track === track) this.sync(); });
      host.onSoundChange();
      this.devices = await soundDevices();
    } catch (error) {
      raw?.stop();
      if (!isWanted()) return; // switched off or hung up meanwhile
      console.warn("[JustUS] Microphone:", error);
      host.onRefused(error);
    }
  }

  private async release() {
    const { track, sentTo, host } = this;
    this.track = null;
    this.sentTo = null;
    if (!track) return;
    track.mediaStreamTrack.stop();
    track.stop();
    if (!host.isWanted()) this.setMode(host.room() ? "listen" : "idle"); // everything else is loud again right away
    if (sentTo && sentTo === host.room() && sentTo.state === "connected") {
      await inTime(sentTo.localParticipant.unpublishTrack(track), 2);
      host.onSoundChange();
    }
  }

  /** Every two seconds: iPads take the microphone away for other apps, and don't always give it back. */
  check() {
    const isTaken = this.host.isApple && !document.hidden && this.host.isWanted() && Boolean(this.track?.mediaStreamTrack.muted);
    this.mutedFor = isTaken ? this.mutedFor + 1 : 0;
    if (this.mutedFor < 3 || this.repairs >= MOST_REPAIRS) return;
    this.mutedFor = 0;
    this.repairs++;
    this.renew();
  }

  /** Another loudspeaker or microphone. What the browser knew about the echo no longer holds. */
  async onDevices() {
    if (this.host.isApple || !this.track || this.isBusy) return;
    const { track, devices } = this, now = await soundDevices();
    if (track === this.track && devices && now && now !== devices) this.renew();
  }

  private setMode(mode: SoundMode) {
    if (this.host.isApple) setPageSound(mode, this.mode);
    this.mode = mode;
  }
}
