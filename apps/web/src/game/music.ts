// The band: plays the songs of rules/songs.ts with voices made of plain oscillators. Notes are
// handed to the browser a few seconds ahead, so a slow frame is never heard.

import { hertz, scoreOf, timeAt, tonesOf, type Song } from "./rules/songs";

const AHEAD_S = 5;

type Voice = Song["voice"] | "guitar" | "harp" | "bass";

interface Timbre {
  /** Waves that sound together: shape, how many cents off, how loud, and octaves up. */
  waves: [type: OscillatorType, cents: number, share: number, octave?: number][];
  attack: number;
  /** Share of the loudness that is held, and seconds to fade after the note. */
  hold: number;
  fade: number;
  /** How bright it is, as a multiple of the tone, at the start and once it is held. */
  bright: [number, number];
  /** Trembles on long notes: cents, and times a second. */
  vibrato?: [number, number];
  loud: number;
}

const TIMBRES: Record<Voice, Timbre> = {
  // Two reeds that are not quite in tune, as in an old accordion
  accordion: { waves: [["sawtooth", -7, 0.5], ["sawtooth", 7, 0.5], ["square", 0, 0.16, -1], ["triangle", 2, 0.4, 1]], attack: 0.045, hold: 0.82, fade: 0.12, bright: [2.6, 3.6], vibrato: [7, 5.4], loud: 0.135 },
  clarinet: { waves: [["square", 0, 0.6], ["triangle", 4, 0.6], ["square", -5, 0.18]], attack: 0.022, hold: 0.72, fade: 0.07, bright: [5, 3.2], vibrato: [9, 5.8], loud: 0.115 },
  flute: { waves: [["triangle", 0, 0.8], ["sine", 3, 0.6], ["sine", -4, 0.16, 1]], attack: 0.09, hold: 0.9, fade: 0.28, bright: [3, 4.5], vibrato: [11, 4.8], loud: 0.19 },
  // Plucked strings: loud at once, and dying away by themselves
  guitar: { waves: [["sawtooth", -4, 0.5], ["triangle", 4, 0.7]], attack: 0.006, hold: 0, fade: 0.1, bright: [9, 1.6], loud: 0.075 },
  harp: { waves: [["triangle", 0, 0.9], ["sine", 2, 0.3, 1]], attack: 0.008, hold: 0, fade: 0.9, bright: [7, 2], loud: 0.11 },
  bass: { waves: [["triangle", 0, 0.9], ["sine", 0, 0.7], ["sawtooth", 3, 0.12]], attack: 0.012, hold: 0.25, fade: 0.09, bright: [5, 2], loud: 0.24 },
};

/** Something to play: when it sounds, in seconds from the start of the song. */
interface Event {
  at: number;
  play(when: number): void;
}

export class Music {
  private events: Event[] = [];
  private next = 0;
  private startedAt = 0;
  private readonly all: GainNode;
  private readonly room: ConvolverNode;
  private readonly brush: AudioBuffer;

  constructor(private readonly context: BaseAudioContext, out: AudioNode) {
    this.all = context.createGain();
    const press = context.createDynamicsCompressor();
    press.threshold.value = -16;
    press.ratio.value = 3;
    // A small hall: echoes that die away within two seconds
    this.room = context.createConvolver();
    const hall = context.createBuffer(2, context.sampleRate * 1.9, context.sampleRate);
    this.brush = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const hiss = this.brush.getChannelData(0);
    for (let i = 0; i < hiss.length; i++) hiss[i] = Math.random() * 2 - 1;
    for (let side = 0; side < 2; side++) {
      const samples = hall.getChannelData(side);
      let last = 0;
      for (let i = 0; i < samples.length; i++) {
        last += ((Math.random() * 2 - 1) - last) * 0.45; // the highest tones are lost first
        samples[i] = last * (1 - i / samples.length) ** 3.2;
      }
    }
    this.room.buffer = hall;
    const wet = context.createGain();
    wet.gain.value = 0.2;
    this.room.connect(wet).connect(this.all);
    this.all.connect(press).connect(out);
  }

  /** since: how many seconds of the song are over already. */
  start(song: Song, since = 0) {
    this.events = arrange(song, this).sort((a, b) => a.at - b.at);
    this.startedAt = this.context.currentTime + 0.06 - since;
    this.next = this.events.findIndex((event) => event.at >= since);
    if (this.next < 0) this.next = this.events.length;
    this.all.gain.cancelScheduledValues(0);
    this.all.gain.value = 1;
    this.update();
  }

  /** Call it often: hands on what is played next. */
  update(ahead = AHEAD_S) {
    while (this.next < this.events.length) {
      const { at, play } = this.events[this.next];
      const when = this.startedAt + at;
      if (when > this.context.currentTime + ahead) return;
      if (when > this.context.currentTime - 0.05) play(Math.max(when, this.context.currentTime));
      this.next++;
    }
  }

  /** Fades out within a second. */
  stop() {
    this.next = this.events.length;
    const { gain } = this.all, now = this.context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(0, now + 0.9);
  }

  dispose() {
    this.stop();
    this.all.disconnect();
  }

  /** One note. long is how many seconds it is held. */
  tone(voice: Voice, pitch: number, when: number, long: number, loud: number) {
    const { waves, attack, hold, fade, bright, vibrato, loud: own } = TIMBRES[voice];
    const { context } = this;
    const high = hertz(pitch), end = when + long, power = own * loud;
    const level = context.createGain(), filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 0.6;
    // Louder is brighter, too
    filter.frequency.setValueAtTime(Math.min(9000, high * bright[0] * (0.6 + 0.5 * loud)), when);
    filter.frequency.exponentialRampToValueAtTime(Math.min(9000, high * bright[1] * (0.6 + 0.5 * loud)), when + Math.min(long, 0.35));
    level.gain.setValueAtTime(0, when);
    level.gain.linearRampToValueAtTime(power, when + attack);
    if (hold) {
      level.gain.exponentialRampToValueAtTime(power * hold, when + Math.max(attack + 0.02, Math.min(long * 0.6, 0.3)));
      level.gain.setValueAtTime(power * hold, Math.max(when + attack + 0.03, end - 0.02));
      level.gain.exponentialRampToValueAtTime(0.0004, end + fade);
    } else level.gain.exponentialRampToValueAtTime(0.0004, end + fade);
    let tremble: GainNode | null = null;
    if (vibrato && long > 0.45) {
      const wave = context.createOscillator();
      wave.frequency.value = vibrato[1];
      tremble = context.createGain();
      tremble.gain.setValueAtTime(0, when + 0.2);
      tremble.gain.linearRampToValueAtTime(vibrato[0], when + 0.5);
      wave.connect(tremble);
      wave.start(when);
      wave.stop(end + fade);
    }
    for (const [type, cents, share, octave = 0] of waves) {
      const wave = context.createOscillator(), part = context.createGain();
      wave.type = type;
      wave.frequency.value = high * 2 ** octave;
      wave.detune.value = cents;
      tremble?.connect(wave.detune);
      part.gain.value = share;
      wave.connect(part).connect(filter);
      wave.start(when);
      wave.stop(end + fade + 0.05);
    }
    filter.connect(level);
    level.connect(this.all);
    if (voice !== "bass") level.connect(this.room);
  }

  /** A brush over a drum, or a soft tick. */
  sweep(when: number, long: number, tone: number, loud: number) {
    const { context } = this;
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), level = context.createGain();
    source.buffer = this.brush;
    filter.type = "bandpass";
    filter.frequency.value = tone;
    filter.Q.value = 0.8;
    level.gain.setValueAtTime(0, when);
    level.gain.linearRampToValueAtTime(loud, when + Math.min(0.02, long * 0.3));
    level.gain.exponentialRampToValueAtTime(0.0003, when + long);
    source.connect(filter).connect(level).connect(this.all);
    source.start(when, Math.random() * 0.5, long + 0.02);
  }
}

/** Puts the tones of a chord into one octave from this pitch up. */
const spread = (chord: string, from: number): number[] => tonesOf(chord).tones.map((tone) => from + ((((tone - from) % 12) + 12) % 12)).sort((a, b) => a - b);
const low = (tone: number) => 40 + ((((tone - 40) % 12) + 12) % 12); // from the E of a bass

/** Gives every player of the band their notes. */
function arrange(song: Song, band: Music): Event[] {
  const { melody, second, chords, beats } = scoreOf(song);
  const beat = 60 / song.bpm;
  const events: Event[] = [];
  const add = (at: number, long: number, play: (when: number, seconds: number) => void) => {
    const from = timeAt(song, at), seconds = timeAt(song, at + long) - from;
    // Nobody in a band plays like a clock
    const late = ((at * 7.3) % 1) * 0.012;
    events.push({ at: from + late, play: (when) => play(when, seconds) });
  };
  const last = chords[chords.length - 1];

  for (const { at, long, pitch, loud } of melody) add(at, long, (when, s) => band.tone(song.voice, pitch, when, long >= 1 ? s * 0.94 : s * (song.swings ? 0.72 : 0.92), loud));
  for (const { at, long, pitch, loud } of second) add(at, long, (when, s) => band.tone(song.voice, pitch, when + 0.012, s * 0.92, loud));

  chords.forEach(({ at, long, chord, loud }, i) => {
    const { root, tones } = tonesOf(chord);
    const middle = spread(chord, 55);
    if (at + long === beats) return; // the last bar is played below
    if (song.comp === "waltz") {
      // The deep one goes from the root to the fifth and back; the chord answers on two and three
      const deep = low(i % 2 ? tones[2] : root);
      add(at, 1, (when, s) => band.tone("bass", deep, when, s * 1.5, 0.8 * loud));
      for (const b of [1, 2]) middle.slice(-3).forEach((pitch, k) => add(at + b, 0.6, (when, s) => band.tone("guitar", pitch, when + k * 0.007, s, (b === 1 ? 0.95 : 0.75) * loud)));
      for (const b of [1, 2]) add(at + b, 0.4, (when) => band.sweep(when, 0.11, 5200, (b === 1 ? 0.028 : 0.02) * loud));
    } else if (song.comp === "swing") {
      // The bass walks: along the chord, and on the last beat next to where it goes
      const goal = low(tonesOf(chords[(i + 1) % chords.length].chord).root);
      const walk = long === 4 ? [root, tones[1], tones[2], null] : [root, null];
      walk.forEach((tone, b) => {
        const pitch = tone === null ? goal + (i % 2 ? 1 : -1) : low(tone);
        add(at + b, 0.9, (when, s) => band.tone("bass", pitch, when, s * 0.8, (b % 2 ? 0.75 : 0.9) * loud));
      });
      for (let b = 0; b < long; b++) {
        const isBack = (at + b) % 2 === 1;
        if (isBack) middle.slice(-3).forEach((pitch, k) => add(at + b, 0.4, (when, s) => band.tone("guitar", pitch, when + k * 0.006, s * 0.7, 0.95 * loud)));
        add(at + b, 0.5, (when) => band.sweep(when, isBack ? 0.13 : 0.2, isBack ? 6800 : 3600, (isBack ? 0.045 : 0.022) * loud));
        if (isBack) add(at + b + 0.5, 0.3, (when) => band.sweep(when, 0.07, 6200, 0.02 * loud));
      }
      // And now and then the chord pushes ahead of the beat
      if (i % 4 === 2) middle.slice(-3).forEach((pitch) => add(at + long - 0.5, 0.4, (when, s) => band.tone("guitar", pitch, when, s, 0.7 * loud)));
    } else {
      // Broken chords, up and down again like slow water
      add(at, long, (when, s) => band.tone("bass", low(root), when, s * 0.95, 0.75 * loud));
      const up = [low(root) + 12, ...middle, ...middle.map((pitch) => pitch + 12)].sort((a, b) => a - b).filter((pitch, k, all) => pitch !== all[k - 1]);
      for (let e = 0; e < long * 2; e++) {
        const turn = long * 2 - 1, step = e <= turn * 0.62 ? e : Math.max(0, Math.round(turn * 1.24) - e);
        add(at + e / 2, 0.5, (when, s) => band.tone("harp", up[Math.min(up.length - 1, step)], when, s * 2.2, (e % 2 ? 0.62 : 0.85) * loud));
      }
      for (const b of [1, 3]) if (b < long) add(at + b, 0.5, (when) => band.sweep(when, 0.32, 2600, 0.014 * loud));
    }
  });

  // The end: the chord is rolled from the bottom up, and rings
  const chord = [low(tonesOf(last.chord).root), ...spread(last.chord, 55), ...spread(last.chord, 67)];
  const from = last.at + (song.comp === "swing" ? 2.5 : 0);
  chord.forEach((pitch, k) => events.push({ at: timeAt(song, from) + k * 0.05, play: (when) => band.tone(k ? "harp" : "bass", pitch, when, Math.max(1.6, last.long * beat), 0.85 * last.loud) }));
  if (song.comp === "swing") {
    [0, 1].forEach((b) => add(last.at + b, 0.6, (when, s) => band.tone("bass", low(tonesOf(last.chord).tones[b ? 2 : 0]), when, s, 0.8 * last.loud)));
  }
  return events;
}
