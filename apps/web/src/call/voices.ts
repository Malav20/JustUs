// The others' voices, and how loud they are.
//
// iPhones ignore the volume of a page's sounds. There the voices go through Web Audio.

import type { RemoteTrack } from "livekit-client";

interface Voice {
  track: RemoteTrack;
  element: HTMLMediaElement;
  gain: GainNode | null;
  source: AudioNode | null;
  isDucked: boolean;
}

const DUCKED = 0.12;
const MOST = 3; // Web Audio can also make them louder than they are

export class Voices {
  readonly all = new Map<string, Voice>();
  /** Whether this device ignores the volume of a page's sounds. */
  isLocked = false;
  /** Called when that is found out. */
  onLocked: () => void = () => {};
  private context: AudioContext | null = null;
  private level = 1;

  constructor(isApple: boolean) {
    if (!isApple) return;
    const lock = () => {
      this.isLocked = true;
      this.adjust();
      this.onLocked();
    };
    const probe = document.createElement("audio");
    let isKnown = false;
    try { isKnown = probe.matches(":volume-locked"); } catch {}
    // Others take the value, then put it back a moment later
    probe.volume = 0.5;
    setTimeout(() => { if (isKnown || probe.volume !== 0.5) lock(); }, isKnown ? 0 : 100);
  }

  play(id: string, track: RemoteTrack) {
    this.stop(id);
    const element = track.attach();
    this.all.set(id, { track, element, gain: null, source: null, isDucked: false });
    document.body.appendChild(element); // there it goes on, whatever happens to the window with the faces
    this.adjust();
  }

  stop(id: string, track?: RemoteTrack) {
    const voice = this.all.get(id);
    if (!voice || (track && track !== voice.track)) return;
    this.all.delete(id);
    voice.source?.disconnect();
    voice.gain?.disconnect();
    voice.track.detach(voice.element);
    voice.element.remove();
  }

  /** 1 is as loud as they come in. */
  setLevel(level: number) {
    this.level = Math.max(0, Math.min(MOST, level));
    this.adjust();
  }

  /** Much quieter, while my own echo comes with it. */
  duck(id: string, isDucked: boolean) {
    const voice = this.all.get(id);
    if (!voice || voice.isDucked === isDucked) return;
    voice.isDucked = isDucked;
    this.adjust();
  }

  /** From a tap: only then do iPhones start Web Audio. */
  unlock() {
    if (!this.isLocked) return;
    try {
      if (!this.context) {
        const context = new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        context.onstatechange = () => {
          this.adjust();
          if (this.all.size && context.state !== "running") context.resume().catch(() => {});
        };
        this.context = context;
      }
      if (this.context.state !== "running") this.context.resume().catch(() => {});
    } catch {}
  }

  rest() {
    this.context?.suspend().catch(() => {});
  }

  /** Chrome measures how loud a voice comes in after turning it up or down here. Others measure it before. */
  measuredThrough(id: string): number {
    return /Chrom(e|ium)\//.test(navigator.userAgent) ? this.all.get(id)?.element.volume ?? 1 : 1;
  }

  private adjust() {
    for (const voice of this.all.values()) {
      const level = voice.isDucked ? this.level * DUCKED : this.level;
      if (!this.isLocked) {
        voice.element.muted = false;
        voice.element.volume = Math.min(1, level);
        continue;
      }
      const isConnected = this.connect(voice);
      if (isConnected) voice.gain!.gain.value = level;
      // Without Web Audio the element plays by itself, so that nobody goes unheard
      voice.element.muted = isConnected || level === 0;
    }
  }

  private connect(voice: Voice): boolean {
    const { context } = this;
    if (context?.state !== "running") return false;
    if (voice.gain) return true;
    try {
      voice.source = context.createMediaStreamSource(new MediaStream([voice.track.mediaStreamTrack]));
      voice.gain = context.createGain();
      voice.source.connect(voice.gain).connect(context.destination);
      return true;
    } catch (error) {
      console.warn("[JustUS] Volume of the call:", error);
      voice.source = voice.gain = null;
      return false;
    }
  }
}
