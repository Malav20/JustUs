// The steps of a dance: who does what when, and how the body moves with it. Worked out from the
// same numbers on both devices, so that you are in time with each other whatever the line does.

import { scoreOf, type Song } from "./songs.ts";

export interface DanceStep {
  id: "sway" | "twirl" | "hop" | "five";
  name: string;
  icon: string;
}

export const DANCE_STEPS: DanceStep[] = [
  { id: "sway", name: "Sway", icon: "🌙" },
  { id: "twirl", name: "Twirl", icon: "🌀" },
  { id: "hop", name: "Hop", icon: "⬆️" },
  { id: "five", name: "High five", icon: "🐾" },
];

/** Time is counted in pulses, one for each move of the body. Four of them are a figure. */
export const FIGURE = 4;
export const pulseAt = (song: Song, seconds: number) => (seconds * song.bpm) / 60 / song.pulse;
export const introOf = (song: Song) => (song.intro * song.beats) / song.pulse;
export const lengthOf = (song: Song) => scoreOf(song).beats / song.pulse;
/** The bow at the end takes this many pulses. */
export const BOW = 3;

/** Since this pulse, somebody does this step. The list is in order. */
export interface Change {
  from: number;
  step: number;
}

/** What somebody does at this pulse, and since when. */
export function stepAt(changes: readonly Change[], pulse: number): { now: Change; before: Change | null } {
  let i = changes.length - 1;
  while (i > 0 && changes[i].from > pulse) i--;
  return { now: changes[i], before: i > 0 ? changes[i - 1] : null };
}

/** When a new step can begin: on the next pulse, but a twirl is always finished first. */
export function nextStart(changes: readonly Change[], pulse: number): number {
  const { now } = stepAt(changes, pulse);
  if (DANCE_STEPS[now.step].id !== "twirl") return Math.ceil(pulse + 0.05);
  return now.from + Math.ceil((pulse + 0.05 - now.from) / FIGURE) * FIGURE;
}

/** Puts a change into the list, and takes out what was meant to come after it. */
export const withChange = (changes: readonly Change[], change: Change): Change[] => [...changes.filter(({ from }) => from < change.from), change];

// ── the band calls ──────────────────────────────────────────────────────────
const CALLS = [1, 3, 2, 1, 2, 3];
const CALL_EVERY = 3;
const CALL_FROM = 2;

/** The step that the band calls for this figure, counted from the end of the intro, or null. */
export function callFor(song: number, figure: number): number | null {
  if (figure < CALL_FROM || (figure - CALL_FROM) % CALL_EVERY) return null;
  return CALLS[(song * 2 + (figure - CALL_FROM) / CALL_EVERY) % CALLS.length];
}

export const figuresOf = (song: Song) => Math.floor((lengthOf(song) - introOf(song) - BOW) / FIGURE);

/** Whether both did the same step for most of a figure. */
export function isInStep(a: readonly Change[], b: readonly Change[], song: Song, figure: number): boolean {
  const from = introOf(song) + figure * FIGURE;
  return [1.4, 2.4, 3.4].every((at) => stepAt(a, from + at).now.step === stepAt(b, from + at).now.step);
}

// ── the body ────────────────────────────────────────────────────────────────
/** How far a dancer is from just standing there. Angles in radians, lengths for a cat of size 1. */
export interface Body {
  /** To the dancer's own right, towards the partner, and up. */
  side: number;
  near: number;
  up: number;
  turn: number;
  pitch: number;
  roll: number;
  /** Sits up instead of standing on all fours. */
  isUpright: boolean;
  isBowing: boolean;
}

const STILL: Body = { side: 0, near: 0, up: 0, turn: 0, pitch: 0, roll: 0, isUpright: false, isBowing: false };
const soft = (t: number) => { const s = Math.max(0, Math.min(1, t)); return s * s * (3 - 2 * s); };

function moveOf(step: number, pulse: number, since: number, hand: number): Body {
  const swing = Math.sin(Math.PI * pulse), lift = Math.abs(swing);
  switch (DANCE_STEPS[step].id) {
    // Both lean the same way across the floor, so one to its left and the other to its right
    case "sway": return { ...STILL, side: 0.09 * swing * hand, roll: 0.36 * swing * hand, up: 0.035 * lift, near: 0.03 };
    case "twirl": {
      const at = (((pulse - since) % FIGURE) + FIGURE) % FIGURE;
      return { ...STILL, turn: Math.PI * 2 * soft(at / 3.2) * hand, up: 0.06 * lift, roll: 0.13 * Math.sin(Math.PI * soft(at / 3.2)) * hand, near: -0.05 };
    }
    case "hop": return { ...STILL, up: 0.42 * lift ** 0.8, pitch: 0.2 * Math.sin(2 * Math.PI * pulse), near: 0.02 };
    case "five": {
      const rise = Math.sin((Math.PI * (((pulse % 2) + 2) % 2)) / 2) ** 2;
      return { ...STILL, pitch: 0.14 + 0.56 * rise, near: 0.08 + 0.24 * rise, isUpright: true };
    }
  }
}

/** The whole body at this pulse. hand is 1 for one of the two and -1 for the other. */
export function bodyAt(changes: readonly Change[], pulse: number, end: number, hand: number): Body {
  if (pulse > end - BOW) {
    const down = soft((pulse - end + BOW) / 0.8);
    return { ...STILL, near: -0.1 * down, isBowing: true };
  }
  const { now, before } = stepAt(changes, pulse);
  const b = moveOf(now.step, pulse, now.from, hand);
  const share = soft((pulse - now.from) / 0.55);
  if (!before || share >= 1) return b;
  const a = moveOf(before.step, pulse, before.from, hand);
  const mix = (from: number, to: number) => from + (to - from) * share;
  return {
    side: mix(a.side, b.side), near: mix(a.near, b.near), up: mix(a.up, b.up), pitch: mix(a.pitch, b.pitch), roll: mix(a.roll, b.roll),
    // A whole turn is no turn, so a finished twirl fades out without spinning back
    turn: mix(Math.atan2(Math.sin(a.turn), Math.cos(a.turn)), b.turn), isUpright: share > 0.35 ? b.isUpright : a.isUpright, isBowing: false,
  };
}
