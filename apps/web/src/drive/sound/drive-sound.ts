// Everything you hear: the engines, tyres, wind, kerbs, crashes and the horn. The engines are recordings of
// real cars, which public/drive/engine-voice.js plays at any engine speed. All the rest is worked out here.

import type { CarBody } from "../physics/car";
import type { CarId } from "../rules/cars";
import type { ViewId } from "../view/cameras";
import type { SeenCar } from "../net/seen-car";
import type * as THREE from "three";
import { Recordings } from "./recordings";
import type { Recording } from "./recordings";

const HEARD_M = 260;
const SOUND_SPEED = 343;

/** What an engine does at the moment. */
interface Running { rpm: number; gas: number; boost: number; redline: number; idle: number; isFar: boolean }

class Engine {
  readonly level: GainNode;
  private readonly soft: BiquadFilterNode;
  private readonly side: StereoPannerNode;
  private readonly voice: AudioWorkletNode;
  private readonly horn: GainNode;
  private readonly tones: OscillatorNode[];

  constructor(private readonly context: AudioContext, out: AudioNode, recording: Recording) {
    this.voice = new AudioWorkletNode(context, "engine-voice", { numberOfInputs: 0, outputChannelCount: [2], processorOptions: recording });
    this.level = context.createGain();
    this.level.gain.value = 0;
    this.soft = context.createBiquadFilter();
    this.soft.type = "lowpass";
    this.side = context.createStereoPanner();
    this.voice.connect(this.level).connect(this.soft).connect(this.side).connect(out);
    // Two tones, as in a real horn
    this.horn = context.createGain();
    this.horn.gain.value = 0;
    this.tones = [415, 520].map((hz) => {
      const tone = context.createOscillator();
      tone.type = "sawtooth";
      tone.frequency.value = hz;
      tone.connect(this.horn);
      tone.start();
      return tone;
    });
    this.horn.connect(this.soft);
  }

  update(running: Running, { loud, tone, side, hasHorn }: { loud: number; tone: number; side: number; hasHorn: boolean }) {
    const now = this.context.currentTime;
    this.voice.port.postMessage(running);
    this.level.gain.setTargetAtTime(loud, now, 0.05);
    this.soft.frequency.setTargetAtTime(tone, now, 0.06);
    this.side.pan.setTargetAtTime(side, now, 0.05);
    this.horn.gain.setTargetAtTime(hasHorn ? Math.min(0.09, loud * 0.12) : 0, now, 0.012);
  }

  stop() {
    this.voice.port.postMessage("stop");
    this.tones.forEach((tone) => tone.stop());
    for (const node of [this.voice, this.level, this.soft, this.side, this.horn]) node.disconnect();
  }
}

export class DriveSound {
  private context: AudioContext | null = null;
  private out: GainNode | null = null;
  private echo: GainNode | null = null;
  /** How deep in a tunnel you are, from 0 to 1. */
  shelter = 0;
  /** How close the sea is, from 0 to 1. */
  shore = 0;
  private isReady = false;
  private recordings: Recordings | null = null;
  private noise: AudioBuffer | null = null;
  private mine: { car: CarId; engine: Engine } | null = null;
  private readonly others = new Map<SeenCar, { car: CarId; engine: Engine; distance: number }>();
  private hiss: Record<"squeal" | "squealHigh" | "road" | "wind" | "stones" | "waves" | "surf", { gain: GainNode; tone: BiquadFilterNode }> | null = null;
  private readonly listeners = new AbortController();
  private lastHitAt = 0;

  constructor(private volume: number) {
    // Browsers only allow sound after a tap or a key
    const start = () => this.start();
    for (const type of ["pointerdown", "keydown", "touchend", "click"]) window.addEventListener(type, start, { signal: this.listeners.signal });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.context?.suspend().catch(() => {});
      else this.context?.resume().catch(() => {});
    }, { signal: this.listeners.signal });
  }

  setVolume(volume: number) {
    this.volume = volume;
    if (this.context && this.out) this.out.gain.setTargetAtTime(volume, this.context.currentTime, 0.05);
  }

  private async start() {
    if (this.context) {
      if (this.context.state !== "running" && !document.hidden) this.context.resume().catch(() => {});
      return;
    }
    try {
      const context = new AudioContext();
      this.context = context;
      this.recordings = new Recordings(context);
      const press = context.createDynamicsCompressor(); // two engines, tyres and a crash at once stay clean
      press.threshold.value = -14;
      press.ratio.value = 5;
      this.out = context.createGain();
      this.out.gain.value = this.volume;
      this.out.connect(press).connect(context.destination);
      this.echo = this.makeEcho(context, this.out, press);
      const noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate), samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      this.noise = noise;
      this.hiss = { squeal: this.rush("bandpass", 880, 9), squealHigh: this.rush("bandpass", 1320, 12), road: this.rush("lowpass", 240, 0.5), wind: this.rush("bandpass", 600, 0.45), stones: this.rush("bandpass", 1900, 0.8), waves: this.rush("lowpass", 320, 0.4), surf: this.rush("bandpass", 2300, 0.35) };
      await context.audioWorklet.addModule("/drive/engine-voice.js");
      if (!this.listeners.signal.aborted) this.isReady = true;
    } catch (error) {
      console.warn("No engine sound on this device:", error); // the game goes on without it
    }
  }

  /** Everything once more, as it comes back from the walls of a tunnel: many times, ever softer and duller. */
  private makeEcho(context: AudioContext, from: AudioNode, to: AudioNode): GainNode {
    const long = 2.1, length = Math.floor(context.sampleRate * long), walls = context.createBuffer(2, length, context.sampleRate);
    for (let side = 0; side < 2; side++) {
      const samples = walls.getChannelData(side);
      for (let i = 0, last = 0; i < length; i++) {
        const t = i / length;
        last += (Math.random() * 2 - 1 - last) * (0.75 - 0.6 * t);
        samples[i] = last * (1 - t) ** 3.2;
      }
    }
    const echo = context.createConvolver(), gain = context.createGain();
    echo.buffer = walls;
    gain.gain.value = 0;
    from.connect(gain).connect(echo).connect(to);
    return gain;
  }

  private rush(type: BiquadFilterType, hz: number, sharp: number) {
    const context = this.context!, source = context.createBufferSource(), tone = context.createBiquadFilter(), gain = context.createGain();
    source.buffer = this.noise;
    source.loop = true;
    tone.type = type;
    tone.frequency.value = hz;
    tone.Q.value = sharp;
    gain.gain.value = 0;
    source.connect(tone).connect(gain).connect(this.out!);
    source.start(0, Math.random() * 2);
    return { gain, tone };
  }

  /** A short tone: the countdown, and how well you shifted. */
  beep(hz: number, seconds = 0.16, loud = 0.16) {
    const { context, out } = this;
    if (!context || !out || context.state !== "running") return;
    const tone = context.createOscillator(), gain = context.createGain(), now = context.currentTime;
    tone.type = "triangle";
    tone.frequency.value = hz;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(loud, now + 0.008);
    gain.gain.setValueAtTime(loud, now + seconds * 0.6);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + seconds);
    tone.connect(gain).connect(out);
    tone.start(now);
    tone.stop(now + seconds);
  }

  /** Metal and plastic. strength: the change of speed in m/s. */
  hit(strength: number) {
    const { context, out, noise } = this, now = context?.currentTime ?? 0;
    if (!context || !out || !noise || strength < 0.6 || now - this.lastHitAt < 0.09) return;
    this.lastHitAt = now;
    const loud = Math.min(1, strength / 9);
    for (const [hz, sharp, long, share] of [[130, 0.8, 0.22, 1.5], [900, 1.2, 0.16, 0.5], [2900, 2, 0.32, 0.22]]) {
      const source = context.createBufferSource(), tone = context.createBiquadFilter(), gain = context.createGain();
      source.buffer = noise;
      tone.type = "bandpass";
      tone.frequency.value = hz * (0.85 + Math.random() * 0.3);
      tone.Q.value = sharp;
      gain.gain.setValueAtTime(loud * share, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + long * (0.6 + loud));
      source.connect(tone).connect(gain).connect(out);
      source.start(now, Math.random() * 2, long * 2);
    }
  }

  /** Once a frame. car: which one the body is. */
  update(dt: number, body: CarBody, view: ViewId, isDriving: boolean, hasHorn: boolean, camera: THREE.Camera, drivers: Iterable<SeenCar>) {
    const { context, out, hiss, recordings } = this;
    if (!context || !out || !this.isReady || !hiss || !recordings || context.state !== "running") return;
    const id = body.spec.id, now = context.currentTime, { redline, idle } = body.spec.engine;
    if (this.mine?.car !== id) {
      this.mine?.engine.stop();
      const recording = recordings.of(id);
      this.mine = recording && { car: id, engine: new Engine(context, out, recording) };
    }
    const isInside = view === "inside";
    this.echo?.gain.setTargetAtTime(this.shelter * 0.55, now, 0.15);
    this.mine?.engine.update(
      { rpm: body.rpm, gas: body.gas, boost: body.gas * Math.min(1, body.rpm / 3200), redline, idle, isFar: false },
      { loud: (isDriving ? 0.85 : 0.3) * (isInside ? 0.8 : 1), tone: isInside ? 1700 : 7500, side: 0, hasHorn },
    );

    // ── tyres and wind ──────────────────────────────────────────────────────
    const speed = body.velocity.length();
    let slide = 0, stones = 0, rough = 0;
    for (const wheel of body.wheels) {
      if (!wheel.hasContact) continue;
      const isHard = wheel.surface.dry > 0.8, over = Math.max(0, Math.min(1, (wheel.sliding - 0.88) / 0.7));
      if (isHard) slide = Math.max(slide, over * Math.min(1, speed / 6) * Math.min(1.2, wheel.load / 4000));
      else stones += Math.min(1, speed / 18) * wheel.surface.rough * 0.25 + over * 0.12;
      rough = Math.max(rough, wheel.surface.rough);
    }
    const muffled = isInside ? 0.55 : 1, set = (what: keyof typeof hiss, loud: number, hz: number) => {
      hiss[what].gain.gain.setTargetAtTime(loud * muffled, now, 0.04);
      hiss[what].tone.frequency.setTargetAtTime(hz, now, 0.05);
    };
    set("squeal", slide * 1.5, 760 + speed * 5 + slide * 120);
    set("squealHigh", slide * slide * 0.8, 1180 + speed * 7);
    set("road", Math.min(1, speed / 45) * 0.3 + rough * Math.min(1, speed / 14) * 0.5, 170 + speed * 5);
    set("wind", Math.min(1, speed / 80) ** 2 * 0.5, 420 + speed * 9);
    // Waves break one after the other, a deep roar first, and then the hiss of the foam
    const roll = (at: number) => Math.max(0, Math.sin((Date.now() / 1000) * at)) ** 2;
    set("waves", this.shore * (0.16 + 0.42 * Math.max(roll(0.42), roll(0.31) * 0.8)), 260 + 160 * roll(0.42));
    set("surf", this.shore * (0.025 + 0.11 * Math.max(roll(0.42) * roll(0.4), roll(0.31) * 0.7)), 1900 + 900 * roll(0.36));
    set("stones", Math.min(0.6, stones), 1500 + speed * 12);

    // ── the others ──────────────────────────────────────────────────────────
    const here = new Set(drivers);
    for (const [driver, { engine }] of this.others) {
      if (here.has(driver)) continue;
      engine.stop();
      this.others.delete(driver);
    }
    const right = camera.position.clone();
    for (const driver of here) {
      const { state } = driver;
      if (!state) continue;
      const theirs = driver.view.spec;
      let known = this.others.get(driver);
      if (known?.car !== theirs.id) {
        known?.engine.stop();
        this.others.delete(driver);
        const recording = recordings.of(theirs.id);
        if (!recording) continue; // still loading
        this.others.set(driver, (known = { car: theirs.id, engine: new Engine(context, out, recording), distance: 0 }));
      }
      const distance = camera.position.distanceTo(driver.position);
      // Higher when it comes, lower when it goes
      const comes = dt > 0 ? Math.max(-90, Math.min(90, (known.distance - distance) / dt)) : 0;
      const bent = known.distance ? SOUND_SPEED / (SOUND_SPEED - comes) : 1;
      known.distance = distance;
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      const side = right.dot(driver.position.clone().sub(camera.position)) / Math.max(3, distance);
      const isFar = distance > HEARD_M || driver.isAway;
      known.engine.update(
        { rpm: state.rpm * bent, gas: state.gas, boost: state.gas * Math.min(1, state.rpm / 3200), redline: theirs.engine.redline, idle: theirs.engine.idle, isFar },
        { loud: isFar ? 0 : (0.8 / (1 + (distance / 9) ** 1.4)) * muffled, tone: Math.max(700, (isInside ? 2200 : 8000) / (1 + distance / 60)), side: Math.max(-0.8, Math.min(0.8, side)), hasHorn: state.hasHorn },
      );
    }
  }

  dispose() {
    this.listeners.abort();
    this.mine?.engine.stop();
    this.others.forEach(({ engine }) => engine.stop());
    this.context?.close().catch(() => {});
    this.context = null;
  }
}
