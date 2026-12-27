// Three songs to dance to, written out as notes. music.ts plays them.
// A bar of the melody is a row of notes and how many beats each lasts, "-" is a rest. A bar of
// chords holds one, or two that share it. In a swinging song, notes off the beat come late.

export interface Song {
  id: string;
  name: string;
  icon: string;
  /** How fast it goes, and beats in a bar. */
  bpm: number;
  beats: number;
  swings: boolean;
  /** What carries the tune, and how the chords are played. */
  voice: "accordion" | "clarinet" | "flute";
  comp: "waltz" | "swing" | "harp";
  /** Bars before the tune begins, and before you dance. */
  intro: number;
  /** Beats to one move of the body. Four moves are a figure, see dancing.ts. */
  pulse: number;
  parts: Part[];
}

interface Part {
  chords: string;
  melody: string;
  /** From 0 to 1. */
  loud: number;
  /** A second voice sings along below the tune: for the two of you. */
  isDuet?: boolean;
}

const WALTZ_A = "B4 2 D5 1 | G5 2 E5 1 | E5 1 D5 1 C5 1 | A4 3";
const SWING_RIFF = "C5 .5 D5 .5 F5 1 - .5 D5 .5 C5 1";

export const SONGS: Song[] = [
  {
    id: "waltz", name: "Under the Lanterns", icon: "🏮", bpm: 138, beats: 3, swings: false, voice: "accordion", comp: "waltz", intro: 4, pulse: 1.5,
    parts: [
      { loud: 0.55, chords: "G | Em | Am | D7", melody: "- 3 | - 3 | - 3 | D4 1 F#4 1 A4 1" },
      { loud: 0.7, chords: "G | Em | Am | D7 | Bm | Em | Am | D7", melody: `${WALTZ_A} | B4 1 D5 1 F#5 1 | G5 2 F#5 1 | E5 1 C5 1 A4 1 | D5 2 F#4 1` },
      { loud: 0.76, chords: "G | Em | Am | D7 | G | C | D7 | G", melody: "B4 2 D5 1 | G5 2 E5 1 | E5 1 D5 1 C5 1 | A4 2 B4 .5 C5 .5 | D5 1.5 B4 .5 G4 1 | E5 2 C5 1 | A4 1 C5 1 F#4 1 | G4 3" },
      { loud: 0.92, chords: "C | G | Am | Em | C | G | A7 | D7", melody: "G5 1 E5 1 G5 1 | B5 2 G5 1 | A5 1.5 G5 .5 E5 1 | G5 2 E5 1 | E5 1 F#5 .5 G5 .5 E5 1 | D5 2 B4 1 | C#5 1 E5 1 A5 1 | A5 1 F#5 1 D5 1" },
      { loud: 1, isDuet: true, chords: "G | Em | Am | D7 | G | C | D7 | G", melody: "B4 1 C5 .5 B4 .5 D5 1 | G5 1.5 F#5 .5 E5 1 | E5 1 D5 1 C5 1 | A4 2 D5 1 | D5 1 G5 1 B5 1 | G5 1 E5 1 C5 1 | A4 1 C5 1 F#5 1 | G5 3" },
      { loud: 0.6, isDuet: true, chords: "C | Cm | G | G", melody: "E5 1 G5 1 E5 1 | Eb5 2 G4 1 | D5 1 B4 1 G4 1 | G4 3" },
    ],
  },
  {
    id: "swing", name: "Tail Swing", icon: "🎷", bpm: 144, beats: 4, swings: true, voice: "clarinet", comp: "swing", intro: 2, pulse: 2,
    parts: [
      { loud: 0.6, chords: "F6 | C7", melody: "- 4 | - 2 E5 .5 D5 .5 C5 .5 Bb4 .5" },
      { loud: 0.75, chords: "F6 | D7 | Gm7 | C7 | F6 | D7 | Gm7 C7 | F6", melody: `${SWING_RIFF} | A4 .5 C5 .5 D5 1 - .5 C5 .5 A4 1 | Bb4 1 D5 1 F5 1 D5 1 | E5 1.5 D5 .5 C5 1 - 1 | ${SWING_RIFF} | A4 .5 C5 .5 F#5 1 - .5 F#5 .5 D5 1 | G5 .5 F5 .5 D5 1 E5 .5 D5 .5 C5 1 | F4 1 - 1 F5 .5 - .5 F4 1` },
      { loud: 0.85, isDuet: true, chords: "F6 | D7 | Gm7 | C7 | F6 | D7 | Gm7 C7 | F6", melody: `${SWING_RIFF} | A4 .5 C5 .5 D5 1 - .5 F#5 .5 A5 1 | Bb5 1 G5 .5 F5 .5 D5 1 F5 1 | E5 1 G5 1 E5 .5 D5 .5 C5 1 | - .5 C5 .5 D5 .5 F5 .5 A5 1 F5 1 | F#5 1.5 E5 .5 D5 1 C5 1 | Bb4 .5 D5 .5 G5 1 E5 .5 G5 .5 Bb5 1 | A5 1 F5 1 - 2` },
      { loud: 0.7, chords: "Bb6 | Bb6 | F6 | F6 | G7 | G7 | C7 | C7", melody: "D5 1 F5 1 G5 1.5 F5 .5 | D5 2 - 1 Bb4 .5 C5 .5 | C5 1 F5 1 A5 1.5 F5 .5 | D5 1 C5 2 - 1 | D5 1 G5 1 B5 1.5 G5 .5 | F5 1 D5 1 B4 2 | C5 .5 E5 .5 G5 1 Bb5 1 G5 1 | E5 1 C5 1 - .5 C5 .5 C5 .5 C5 .5" },
      { loud: 1, isDuet: true, chords: "F6 | D7 | Gm7 | C7 | F6 | D7 | Gm7 C7 | F6", melody: `${SWING_RIFF} | A4 .5 C5 .5 F#5 1 - .5 A5 .5 F#5 1 | G5 1 D5 1 Bb4 .5 C5 .5 D5 1 | E5 1.5 D5 .5 C5 1 - 1 | ${SWING_RIFF} | F#5 .5 A5 .5 F#5 1 - .5 D5 .5 C5 1 | D5 1 G5 1 G5 .5 E5 .5 C5 1 | A5 1 F5 1 F4 .5 - 1.5` },
    ],
  },
  {
    id: "slow", name: "One More Before We Go", icon: "🌙", bpm: 76, beats: 4, swings: false, voice: "flute", comp: "harp", intro: 2, pulse: 1,
    parts: [
      { loud: 0.55, chords: "D | A7", melody: "- 4 | - 2 C#5 1 E5 1" },
      { loud: 0.75, chords: "D | F#m | G | A7 | Bm | G | Em A7 | D", melody: "F#5 2 E5 1 D5 1 | C#5 3 A4 1 | B4 1.5 C#5 .5 D5 1 G5 1 | E5 3 - 1 | F#5 2 G5 .5 F#5 .5 E5 1 | D5 3 B4 1 | G4 1 B4 1 C#5 1 E5 1 | D5 3 - 1" },
      { loud: 0.95, chords: "G | A | F#m Bm | Em7 A7", melody: "B4 1 D5 1 G5 2 | A5 1.5 G5 .5 E5 2 | F#5 1 A5 1 F#5 1 D5 1 | E5 1 G5 1 E5 1 C#5 1" },
      { loud: 0.8, isDuet: true, chords: "D | G | Em A7 | D", melody: "F#5 2 E5 1 D5 1 | B4 2 D5 1 B4 1 | B4 1 G4 1 A4 1 C#5 1 | D5 4" },
    ],
  },
];

// ── reading the notes ───────────────────────────────────────────────────────
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const KINDS: Record<string, number[]> = { "": [0, 4, 7], m: [0, 3, 7], "7": [0, 4, 7, 10], m7: [0, 3, 7, 10], "6": [0, 4, 7, 9] };

/** Such as "F#5", as a number: one more for every half tone, 60 is the C in the middle. */
export function pitchOf(name: string): number {
  const [, letter, sign, octave] = /^([A-G])([#b]?)(\d)$/.exec(name)!;
  return 12 * (Number(octave) + 1) + LETTERS[letter] + (sign === "#" ? 1 : sign === "b" ? -1 : 0);
}

export const hertz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

/** The root of a chord and all its tones, each from 0 to 11. */
export function tonesOf(chord: string): { root: number; tones: number[] } {
  const [, letter, sign, kind] = /^([A-G])([#b]?)(.*)$/.exec(chord)!;
  const root = (LETTERS[letter] + (sign === "#" ? 1 : sign === "b" ? 11 : 0)) % 12;
  return { root, tones: KINDS[kind].map((step) => (root + step) % 12) };
}

export interface Note {
  /** In beats from the start of the song, as written. */
  at: number;
  long: number;
  pitch: number;
  loud: number;
}

export interface Harmony {
  at: number;
  long: number;
  chord: string;
  loud: number;
}

export interface Score {
  beats: number;
  melody: Note[];
  second: Note[];
  chords: Harmony[];
}

/** The tone of the chord that sings below the tune: a third to a sixth down. */
function below(pitch: number, tones: number[]): number {
  for (let down = 3; down <= 9; down++) if (tones.includes((((pitch - down) % 12) + 12) % 12)) return pitch - down;
  return pitch - 12;
}

const scores = new Map<string, Score>();

export function scoreOf(song: Song): Score {
  let score = scores.get(song.id);
  if (score) return score;
  score = { beats: 0, melody: [], second: [], chords: [] };
  for (const { chords, melody, loud, isDuet } of song.parts) {
    const bars = chords.split("|"), tunes = melody.split("|");
    bars.forEach((bar, i) => {
      const from = score!.beats;
      const names = bar.trim().split(/\s+/);
      const share = song.beats / names.length;
      // Each part grows a little towards its middle, and lets go again
      const swell = loud * (0.92 + 0.16 * Math.sin((Math.PI * (i + 0.5)) / bars.length));
      names.forEach((chord, k) => score!.chords.push({ at: from + k * share, long: share, chord, loud: swell }));
      const tokens = tunes[i].trim().split(/\s+/);
      let at = from;
      for (let t = 0; t < tokens.length; t += 2) {
        const long = Number(tokens[t + 1]);
        if (tokens[t] !== "-") {
          const pitch = pitchOf(tokens[t]);
          score!.melody.push({ at, long, pitch, loud: swell * (at === from ? 1 : 0.88) });
          const chord = names[Math.min(names.length - 1, Math.floor((at - from) / share))];
          if (isDuet && long >= 1) score!.second.push({ at, long, pitch: below(pitch, tonesOf(chord).tones), loud: swell * 0.55 });
        }
        at += long;
      }
      score!.beats += song.beats;
    });
  }
  scores.set(song.id, score);
  return score;
}

export const secondsOf = (song: Song) => (scoreOf(song).beats * 60) / song.bpm;

/** When a beat really sounds, in seconds. Swinging moves everything off the beat to two thirds of it. */
export function timeAt(song: Song, beat: number): number {
  const whole = Math.floor(beat), rest = beat - whole;
  const late = !song.swings ? rest : rest <= 0.5 ? rest * (4 / 3) : 2 / 3 + (rest - 0.5) * (2 / 3);
  return ((whole + late) * 60) / song.bpm;
}
