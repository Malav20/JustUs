// The stars in the southern sky, the lines that make constellations of them, and shooting stars.
// The same on every device, so you both see one sky.

import { randomFrom } from "./random.ts";
import type { SkyValue } from "./records.ts";
import { groundHeight } from "./terrain.ts";

const RAD = Math.PI / 180;

export interface Star {
  /** Degrees to the east of south, and up from the horizon. */
  side: number;
  up: number;
  /** From 0 to 1, for a small one and a bright one. */
  bright: number;
  color: string;
}

export const STAR_COUNT = 50;
export const SKY = { side: 38, low: 20, high: 62 };
export const APART = 5; // degrees at least, so that a finger finds the right one
const COLORS = ["#ffffff", "#dfe9ff", "#bcd4ff", "#fff3d6", "#ffe0b0", "#ffd0bd"];

type Point = [x: number, y: number, z: number];

/** Which way something in the sky is; south is +z and east +x. */
export function directionOf({ side, up }: { side: number; up: number }): Point {
  const flat = Math.cos(up * RAD);
  return [Math.sin(side * RAD) * flat, Math.sin(up * RAD), Math.cos(side * RAD) * flat];
}

export function degreesBetween(a: { side: number; up: number }, b: { side: number; up: number }): number {
  const [p, q] = [directionOf(a), directionOf(b)];
  return Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])) / RAD;
}

export const STARS: readonly Star[] = scatter();

function scatter(): Star[] {
  const random = randomFrom(1907);
  const stars: Star[] = [];
  while (stars.length < STAR_COUNT) {
    const star = { side: (random() * 2 - 1) * SKY.side, up: SKY.low + random() * (SKY.high - SKY.low), bright: random() ** 1.7, color: COLORS[Math.floor(random() * COLORS.length)] };
    if (stars.every((other) => degreesBetween(star, other) >= APART)) stars.push(star);
  }
  return stars;
}

// ── the deck that the blanket lies on ───────────────────────────────────────
export const DECK = { width: 4.1, depth: 2.9 };
const ABOVE = 0.24; // above the grass

/** How high its planks are. On a slope it reaches out over it, and you step on from the hill. */
export function deckHeight({ x, z }: { x: number; z: number }): number {
  let top = -Infinity;
  for (const dx of [-0.5, -0.25, 0, 0.25, 0.5]) for (const dz of [-0.5, 0, 0.5]) top = Math.max(top, groundHeight(x + dx * DECK.width, z + dz * DECK.depth));
  return top + ABOVE;
}

// ── drawing ─────────────────────────────────────────────────────────────────
export type Line = [from: number, to: number];

export const MOST_LINES = 24;
export const FEWEST_LINES = 2;
export const MOST_SKIES = 14;
export const NAME_LENGTH = 30;

const isStar = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < STAR_COUNT;
const isSame = ([a, b]: Line, [c, d]: Line) => (a === c && b === d) || (a === d && b === c);

export const hasLine = (lines: readonly Line[], line: Line) => lines.some((other) => isSame(other, line));

/** The drawing with one more line, or the same one if that line can't be drawn. */
export function addLine(lines: Line[], line: Line): Line[] {
  const [a, b] = line;
  return !isStar(a) || !isStar(b) || a === b || lines.length >= MOST_LINES || hasLine(lines, line) ? lines : [...lines, [a, b]];
}

export const dropLine = (lines: Line[], line: Line): Line[] => (hasLine(lines, line) ? lines.filter((other) => !isSame(other, line)) : lines);

export const packLines = (lines: readonly Line[]): number[] => lines.flat();

/** Reads the lines of a saved constellation. Stars that don't exist are left out. */
export function readLines(packed: readonly number[]): Line[] {
  let lines: Line[] = [];
  for (let i = 0; i + 1 < packed.length; i += 2) lines = addLine(lines, [packed[i], packed[i + 1]]);
  return lines;
}

/** One drawing has one key, however and by whom it was drawn. So two names for it don't make two of it. */
export function keyOf(lines: readonly Line[]): string {
  const sorted = lines.map(([a, b]) => (a < b ? a * STAR_COUNT + b : b * STAR_COUNT + a)).sort((a, b) => a - b);
  let hash = 2166136261;
  for (const n of sorted) hash = Math.imul(hash ^ n, 16777619) >>> 0;
  return `s${hash.toString(36)}`;
}

/** What is saved, or null if there is something missing. */
export function finish(lines: readonly Line[], name: string): SkyValue | null {
  const words = name.trim().slice(0, NAME_LENGTH);
  return words && lines.length >= FEWEST_LINES ? { name: words, lines: packLines(lines) } : null;
}

const SKY_COLORS = ["#ffd98a", "#9fd0ff", "#ffb3c7", "#b8f0c8", "#d3b8ff", "#ffc49a", "#a5f0ee"];

/** Every constellation keeps its own colour. */
export function colorOf(id: string): string {
  let sum = 0;
  for (const c of id) sum = (sum * 31 + c.charCodeAt(0)) >>> 0;
  return SKY_COLORS[sum % SKY_COLORS.length];
}

/** Where its name goes: under its lowest star, in the middle. */
export function namePlace(lines: readonly Line[]): { side: number; up: number } {
  const stars = [...new Set(lines.flat())].map((n) => STARS[n]);
  return { side: stars.reduce((sum, { side }) => sum + side, 0) / (stars.length || 1), up: Math.min(...stars.map(({ up }) => up)) - 2.2 };
}

// ── shooting stars ──────────────────────────────────────────────────────────
const SLOT_MS = 22_000;
export const FALL_MS = 1500;
export const WISH_MS = 5200; // from when it lights up

export interface ShootingStar {
  /** The same number on both devices. */
  id: number;
  /** When it lights up, by the clock. */
  at: number;
  from: { side: number; up: number };
  to: { side: number; up: number };
}

/** The one that falls in this stretch of time. */
export function shootingStarAt(now: number): ShootingStar {
  const id = Math.floor(now / SLOT_MS);
  const random = randomFrom(id * 7919 + 13);
  random();
  const from = { side: (random() * 2 - 1) * 26, up: 44 + random() * 14 };
  const way = random() < 0.5 ? -1 : 1;
  return { id, at: id * SLOT_MS + 1000 + random() * 8000, from, to: { side: from.side + way * (15 + random() * 11), up: from.up - 11 - random() * 9 } };
}

// ── quiet words ─────────────────────────────────────────────────────────────
export const WORDS = [
  "Some of these stars have been on their way to you for a hundred years.",
  "Whoever looks up now, looks at the same sky.",
  "It's quiet up there. It can be quiet down here, too.",
  "Far apart is only a long way of being under one sky.",
  "The stars were here all day. They just waited for the dark.",
  "You don't have to say anything. This counts as talking.",
  "Somewhere up there, somebody may be pointing at you two.",
  "Every star is somebody's favourite. Which one is yours?",
  "A night like this can't be saved. Only remembered.",
  "The moon keeps an eye on the island. You can close yours for a moment.",
  "Join up any stars you like. Nobody can say it's wrong.",
  "The brightest one isn't the biggest. It's the one that is near.",
  "If you listen closely, you can hear the grass growing.",
  "Pip once counted to nine hundred here, and then fell asleep.",
  "Bramble was sure that stars are lamps, and that somebody lights them.",
  "Tomorrow can wait outside for a while.",
];
const WORDS_MS = 26_000, READ_MS = 9500;

/** Something to read now and then, the same for both. */
export function wordsAt(now: number): string | null {
  const turn = Math.floor(now / WORDS_MS);
  return now % WORDS_MS < READ_MS ? WORDS[(turn * 7) % WORDS.length] : null;
}
