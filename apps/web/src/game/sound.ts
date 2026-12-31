// All sounds are made here, without recordings: voices, chimes, sea, wind and crickets.

import { Music } from "./music";
import { scoreOf, timeAt, type Song } from "./rules/songs";
import { Clips, isSafariEngine, PORTION_S, type Draw } from "./sound-clips";

export type Tune = "find" | "heart" | "letter" | "talk" | "level" | "wake" | "jump" | "splash" | "finale" | "bell" | "fireside" | "birds" | "yum" | "buoy" | "night" | "twinkle";

const NOTES: Record<Exclude<Tune, "splash">, { notes: number[]; gap: number; long: number; loud: number; wave: OscillatorType }> = {
  find: { notes: [659, 880, 1319], gap: 0.07, long: 0.35, loud: 0.16, wave: "triangle" },
  bell: { notes: [1568, 2093, 1568], gap: 0.16, long: 1.2, loud: 0.09, wave: "sine" },
  heart: { notes: [523, 784], gap: 0.09, long: 0.4, loud: 0.15, wave: "sine" },
  letter: { notes: [392, 494, 587, 784], gap: 0.16, long: 0.9, loud: 0.12, wave: "sine" },
  talk: { notes: [440], gap: 0, long: 0.12, loud: 0.07, wave: "triangle" },
  level: { notes: [523, 659, 784, 1047, 1319], gap: 0.1, long: 0.7, loud: 0.17, wave: "triangle" },
  wake: { notes: [262, 392, 523, 659, 784, 1047], gap: 0.13, long: 1.1, loud: 0.14, wave: "sine" },
  jump: { notes: [330, 440], gap: 0.04, long: 0.1, loud: 0.035, wave: "sine" },
  night: { notes: [196, 0, 0, 294, 0, 392, 0, 0, 0, 494, 0, 440, 0, 0, 0, 294, 0, 370, 0, 0, 392], gap: 0.55, long: 3.4, loud: 0.04, wave: "sine" },
  twinkle: { notes: [1319, 1976], gap: 0.07, long: 1.1, loud: 0.035, wave: "sine" },
  fireside: { notes: [262, 330, 392, 494, 392, 330, 294, 349, 440, 523, 440, 392], gap: 0.42, long: 1.9, loud: 0.05, wave: "sine" },
  birds: { notes: [2093, 2637, 2349, 0, 2637, 3136, 2794, 0, 2093, 2349, 2637, 3136], gap: 0.13, long: 0.14, loud: 0.045, wave: "sine" },
  yum: { notes: [392, 523, 494, 659], gap: 0.12, long: 0.4, loud: 0.12, wave: "triangle" },
  buoy: { notes: [523, 1047], gap: 0.01, long: 2.2, loud: 0.03, wave: "sine" },
  finale: { notes: [392, 523, 659, 784, 659, 784, 1047, 1319, 1568], gap: 0.2, long: 1.4, loud: 0.17, wave: "triangle" },
};

const OPEN_HZ = 20000, UNDER_HZ = 520;
/** During a call the game stays behind the voices, and so out of the other's microphone. */
const CALL_SHARE = 0.45;

const makeNoise = (context: BaseAudioContext) => {
  const noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate), samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return noise;
};
/** A few steps will do, so that a sound drawn ahead can be used again. */
const inSteps = (value: number, step: number) => Math.round(value / step) * step;

export class Sound {
  private context: AudioContext | null = null;
  private out: GainNode | null = null;
  private water: BiquadFilterNode | null = null;
  private isMuffled = false;
  private noise: AudioBuffer | null = null;
  private sea: GainNode | null = null;
  private wind: GainNode | null = null;
  private crickets: GainNode | null = null;
  private fire: GainNode | null = null;
  private band: Music | null = null;
  private hasSong = false;
  private volume: number;
  private isCalling = false;
  private readonly clips = new Clips();
  private singing: { player: HTMLAudioElement | null; isOver: boolean } | null = null;
  private readonly listeners = new AbortController();

  constructor(volume: number) {
    this.volume = volume;
    // Browsers only allow sound after a tap or a key
    const start = () => this.start();
    for (const type of ["pointerdown", "keydown", "touchend"]) window.addEventListener(type, start, { signal: this.listeners.signal });
  }

  setVolume(volume: number) {
    this.volume = volume;
    if (this.context && this.out) this.out.gain.setTargetAtTime(this.loudness, this.context.currentTime, 0.05);
  }

  private get loudness(): number {
    return this.volume * (this.isCalling ? CALL_SHARE : 1);
  }

  /** On iPhones and iPads the sounds come from recordings meanwhile: see sound-clips.ts. */
  private get hasOnlyClips(): boolean {
    return this.isCalling && isSafariEngine();
  }

  /** A call begins or ends. */
  setCalling(isCalling: boolean) {
    if (this.isCalling === isCalling) return;
    if (this.hasSong) this.stopSong(); // it goes on with the next frame, the other way
    this.isCalling = isCalling;
    this.setVolume(this.volume);
    if (this.hasOnlyClips) this.context?.suspend().catch(() => {});
    else if (this.context?.state === "suspended") this.context.resume().catch(() => {});
  }

  /** Draws a sound now, or takes it from a recording. */
  private sketch(key: string, seconds: number, draw: Draw) {
    if (!this.hasOnlyClips) {
      if (this.context && this.out) draw(this.context, this.out);
      return;
    }
    const loud = inSteps(this.loudness, 0.05);
    if (loud > 0) this.clips.play(`${key} ${loud.toFixed(2)}`, seconds, (context, out) => {
      const level = context.createGain();
      level.gain.value = loud;
      level.connect(out);
      draw(context, level);
    });
  }

  private start() {
    if (this.hasOnlyClips) return this.clips.unlock();
    if (this.context) {
      if (this.context.state === "suspended") this.context.resume().catch(() => {});
      return;
    }
    try {
      const context = new AudioContext();
      this.context = context;
      this.out = context.createGain();
      this.out.gain.value = this.loudness;
      this.water = context.createBiquadFilter();
      this.water.type = "lowpass";
      this.water.frequency.value = this.isMuffled ? UNDER_HZ : OPEN_HZ;
      this.out.connect(this.water).connect(context.destination);
      this.noise = makeNoise(context);
      this.sea = this.murmur(420, 0.11);
      this.wind = this.murmur(900, 0.23, 0.6);
      this.crickets = this.chirping();
      this.fire = this.murmur(260, 0.9);
    } catch {
      this.context = null; // no sound on this device; the game goes on
    }
  }

  /** Noise that swells and fades, for waves and wind. */
  private murmur(tone: number, pace: number, sharpness = 0.3): GainNode {
    const context = this.context!, out = this.out!;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = sharpness > 0.5 ? "bandpass" : "lowpass";
    filter.frequency.value = tone;
    filter.Q.value = sharpness;
    const swell = context.createGain();
    swell.gain.value = 0.6;
    const wave = context.createOscillator();
    wave.frequency.value = pace;
    const depth = context.createGain();
    depth.gain.value = 0.4;
    wave.connect(depth).connect(swell.gain);
    const level = context.createGain();
    level.gain.value = 0;
    source.connect(filter).connect(swell).connect(level).connect(out);
    source.start();
    wave.start();
    return level;
  }

  private chirping(): GainNode {
    const context = this.context!, out = this.out!;
    const level = context.createGain();
    level.gain.value = 0;
    for (const [pitch, pace] of [[4300, 17], [4700, 21]]) {
      const tone = context.createOscillator();
      tone.frequency.value = pitch;
      const gate = context.createGain();
      gate.gain.value = 0;
      const trill = context.createOscillator();
      trill.type = "square";
      trill.frequency.value = pace;
      const depth = context.createGain();
      depth.gain.value = 0.5;
      const rest = context.createOscillator();
      rest.type = "square";
      rest.frequency.value = pace / 24;
      const pause = context.createGain();
      pause.gain.value = 0.5;
      trill.connect(depth).connect(gate.gain);
      rest.connect(pause).connect(gate.gain);
      tone.connect(gate).connect(level);
      [tone, trill, rest].forEach((o) => o.start());
    }
    level.connect(out);
    return level;
  }

  /** Under water everything sounds dull and far away. */
  muffle(isUnder: boolean) {
    this.isMuffled = isUnder;
    if (this.context && this.water) this.water.frequency.setTargetAtTime(isUnder ? UNDER_HZ : OPEN_HZ, this.context.currentTime, 0.12);
  }

  /** Each from 0 to 1. */
  setSurroundings(sea: number, wind: number, night: number) {
    if (!this.context) return;
    const now = this.context.currentTime;
    if (this.hasSong) [sea, wind, night] = [sea * 0.4, wind * 0.4, night * 0.5]; // so that you hear the band
    this.sea?.gain.setTargetAtTime(sea * 0.3, now, 0.6);
    this.wind?.gain.setTargetAtTime(wind * 0.045, now, 0.8);
    this.crickets?.gain.setTargetAtTime(night * 0.006, now, 1);
  }

  play(tune: Tune, pitch = 1) {
    if (tune === "splash") {
      this.hiss(700, 0.35, 0.22);
      return;
    }
    const { notes, gap, long, loud, wave } = NOTES[tune];
    this.sketch(`${tune} ${pitch.toFixed(2)}`, (notes.length - 1) * gap + long + 0.1, (context, out) => { notes.forEach((note, i) => {
      const at = context.currentTime + i * gap;
      const tone = context.createOscillator();
      tone.type = wave;
      tone.frequency.value = note * pitch;
      const level = context.createGain();
      level.gain.setValueAtTime(0, at);
      level.gain.linearRampToValueAtTime(loud, at + 0.012);
      level.gain.exponentialRampToValueAtTime(0.0008, at + long);
      tone.connect(level).connect(out);
      tone.start(at);
      tone.stop(at + long + 0.05);
    }); });
  }

  private hiss(tone: number, seconds: number, loud: number) {
    if (this.hasOnlyClips) [tone, seconds, loud] = [inSteps(tone, 400) || 200, Math.max(0.02, inSteps(seconds, 0.02)), Math.max(0.05, inSteps(loud, 0.05))];
    this.sketch(`hiss ${tone} ${seconds.toFixed(2)} ${loud.toFixed(2)}`, seconds + 0.08, (context, out) => this.rush(context, out, tone, seconds, loud));
  }

  private rush(context: BaseAudioContext, out: AudioNode, tone: number, seconds: number, loud: number) {
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = context === this.context ? this.noise : makeNoise(context);
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(tone * 2, now);
    filter.frequency.exponentialRampToValueAtTime(tone * 0.5, now + seconds);
    const level = context.createGain();
    level.gain.setValueAtTime(loud, now);
    level.gain.exponentialRampToValueAtTime(0.0008, now + seconds);
    source.connect(filter).connect(level).connect(out);
    source.start(now, Math.random() * 2, seconds + 0.05);
  }

  /** The low roar of a fire nearby, from 0 to 1. */
  setFire(level: number) {
    if (this.context) this.fire?.gain.setTargetAtTime(level * 0.16, this.context.currentTime, 0.4);
  }

  /** Dry wood that snaps, or somebody who chews. */
  crackle(loud: number, tone = 2200 + Math.random() * 2600) {
    this.hiss(tone, 0.018 + Math.random() * 0.03, loud);
  }

  /** The burner of a hot-air balloon. */
  roar(seconds: number) {
    this.hiss(330, seconds, 0.34);
  }

  /** Something wet in a hot pan. */
  sizzle(seconds: number) {
    this.hiss(3800, seconds, 0.05);
  }

  /**
   * Plays a song from this second on. Call it in every frame while there is music: it goes on by
   * itself, and starts later if the browser doesn't allow sound yet.
   */
  playSong(song: Song, since: number) {
    if (this.hasOnlyClips) return this.playRecorded(song, since);
    if (!this.context || !this.out || this.context.state !== "running") return;
    if (!this.hasSong) {
      this.band ??= new Music(this.context, this.out);
      this.band.start(song, since);
      this.hasSong = true;
    }
    this.band?.update();
  }

  /** The whole song is drawn at once. That takes a moment, so it comes in where the dance is by then. */
  private async playRecorded(song: Song, since: number) {
    if (this.hasSong) return;
    this.hasSong = true;
    const singing = (this.singing = { player: null as HTMLAudioElement | null, isOver: false });
    const from = performance.now() - since * 1000, loud = this.loudness;
    if (loud <= 0) return;
    const player = await this.clips.play(`song ${song.id} ${loud.toFixed(2)}`, timeAt(song, scoreOf(song).beats) + 2.5, (context, out) => {
      const level = context.createGain();
      level.gain.value = loud;
      level.connect(out);
      const band = new Music(context, level);
      band.start(song);
      return () => band.update(PORTION_S + 0.3);
    });
    if (singing.isOver) return player?.pause();
    singing.player = player;
    if (player) player.currentTime = (performance.now() - from) / 1000;
  }

  stopSong() {
    if (this.singing) {
      this.singing.isOver = true;
      this.singing.player?.pause();
      this.singing = null;
    } else if (this.hasSong) this.band?.stop();
    this.hasSong = false;
  }

  /** loud is from 0 to 1, for someone further away. */
  speak(species: "cat" | "dog", loud = 1, pitch = 1) {
    if (loud < 0.02) return;
    if (this.hasOnlyClips) loud = Math.max(0.1, inSteps(loud, 0.1));
    this.sketch(`${species} ${pitch.toFixed(2)} ${loud.toFixed(1)}`, 0.75, (context, out) => {
      if (species === "dog") [0, 0.24].forEach((wait) => this.bark(context, out, context.currentTime + wait, loud, pitch));
      else this.meow(context, out, loud, pitch);
    });
  }

  private meow(context: BaseAudioContext, out: AudioNode, loud: number, pitch: number) {
    // "Mi-a-ow": a rough tone that rises and falls, through a mouth that opens and closes
    const now = context.currentTime, long = 0.62;
    const tone = context.createOscillator();
    tone.type = "sawtooth";
    tone.frequency.setValueAtTime(430 * pitch, now);
    tone.frequency.linearRampToValueAtTime(690 * pitch, now + 0.16);
    tone.frequency.linearRampToValueAtTime(600 * pitch, now + 0.32);
    tone.frequency.exponentialRampToValueAtTime(330 * pitch, now + long);
    const level = context.createGain();
    level.gain.setValueAtTime(0, now);
    level.gain.linearRampToValueAtTime(0.2 * loud, now + 0.07);
    level.gain.setValueAtTime(0.2 * loud, now + 0.3);
    level.gain.exponentialRampToValueAtTime(0.0008, now + long);
    for (const [low, high, end, share] of [[600, 1050, 520, 1], [2300, 1600, 900, 0.55]]) {
      const mouth = context.createBiquadFilter();
      mouth.type = "bandpass";
      mouth.Q.value = 4.5;
      mouth.frequency.setValueAtTime(low, now);
      mouth.frequency.linearRampToValueAtTime(high, now + 0.24);
      mouth.frequency.linearRampToValueAtTime(end, now + long);
      const part = context.createGain();
      part.gain.value = share;
      tone.connect(mouth).connect(part).connect(level);
    }
    level.connect(out);
    tone.start(now);
    tone.stop(now + long + 0.05);
  }

  private bark(context: BaseAudioContext, out: AudioNode, at: number, loud: number, pitch: number) {
    const tone = context.createOscillator();
    tone.type = "sawtooth";
    tone.frequency.setValueAtTime(300 * pitch, at);
    tone.frequency.exponentialRampToValueAtTime(420 * pitch, at + 0.03);
    tone.frequency.exponentialRampToValueAtTime(150 * pitch, at + 0.15);
    const chest = context.createBiquadFilter();
    chest.type = "bandpass";
    chest.frequency.value = 720;
    chest.Q.value = 1.1;
    const level = context.createGain();
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(0.42 * loud, at + 0.012);
    level.gain.exponentialRampToValueAtTime(0.0008, at + 0.17);
    tone.connect(chest).connect(level).connect(out);
    tone.start(at);
    tone.stop(at + 0.2);
  }

  dispose() {
    this.listeners.abort();
    this.stopSong();
    this.band?.dispose();
    this.clips.dispose();
    this.context?.close().catch(() => {});
    this.context = null;
  }
}
