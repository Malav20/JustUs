// The way of the hot-air balloon: over the nicest places of both islands, from one pad to the
// other. Where it is follows only from the pad and the time since it left, so it is the same on
// every device.

import { PADS } from "./date.ts";
import { groundHeight } from "./terrain.ts";

export interface Spot3 {
  x: number;
  y: number;
  z: number;
}

/** Said on the way, when the balloon is at this point of the path. */
export interface Remark {
  at: number;
  icon: string;
  text: string;
}

const SPEED = 5.8; // metres a second
const START_S = 16; // until it goes at full speed
const LAND_S = 20;

const [HOME, SHORE] = PADS;
const pad = ({ x, z }: { x: number; z: number }, up: number): [number, number, number] => [x, groundHeight(x, z) + up, z];

// Points that the path goes through: x, height above the sea, and z
const POINTS: [number, number, number][][] = [
  [
    pad(HOME, 0), pad(HOME, 8), [11, 22, 22], [38, 33, -16], [74, 38, -42], [98, 38, -8], [90, 35, 44], [48, 32, 84], [14, 31, 110],
    [4, 31, 152], [10, 34, 216], [22, 38, 290], [42, 39, 362], [54, 39, 414], [30, 37, 448], [-10, 38, 456], [-28, 39, 484], [-46, 34, 518],
    [-24, 31, 542], [10, 25, 526], pad(SHORE, 9), pad(SHORE, 0),
  ],
  [
    pad(SHORE, 0), pad(SHORE, 8), [28, 21, 495], [50, 31, 482], [72, 38, 460], [88, 38, 424], [64, 36, 380], [26, 34, 326], [-16, 36, 262],
    [-42, 35, 198], [-62, 32, 138], [-74, 31, 96], [-62, 32, 50], [-60, 37, -6], [-40, 37, -44], [-2, 34, -62], [32, 36, -48], [42, 32, -16],
    [24, 23, 16], pad(HOME, 9), pad(HOME, 0),
  ],
];

export const REMARKS: Remark[][] = [
  [
    { at: 2, icon: "🎈", text: "Up we go! Hold on to each other" },
    { at: 4, icon: "🌸", text: "The hill, with its cherry tree and the singing stones" },
    { at: 5, icon: "🗼", text: "Hello, lighthouse! From up here it looks like a toy" },
    { at: 8, icon: "🏘️", text: "Your village. Somebody down there is waving" },
    { at: 10, icon: "🌅", text: "Look, the sun is saying goodnight" },
    { at: 12, icon: "🏝️", text: "And there it is, the other shore" },
    { at: 16, icon: "🌳", text: "The great tree. You could almost pick a leaf" },
    { at: 18, icon: "✨", text: "The first stars are coming out to see you" },
  ],
  [
    { at: 2, icon: "🎈", text: "Up we go! Hold on to each other" },
    { at: 3, icon: "🪻", text: "Smell that? The lavender says goodbye" },
    { at: 5, icon: "🔥", text: "Bramble's tower, looking out for you" },
    { at: 8, icon: "🌅", text: "Look, the sun is saying goodnight" },
    { at: 10, icon: "🌊", text: "All that sea, and none of it between you two" },
    { at: 12, icon: "🏡", text: "There's your cottage!" },
    { at: 15, icon: "🪷", text: "The pond has caught the first star" },
    { at: 17, icon: "✨", text: "Nearly home. Make a wish before you land" },
  ],
];

/** Which way the basket looks while it is moored. */
export const PAD_HEADINGS = [2.4, 2.1];

interface Way {
  /** Points along the path, and how far each is from the start. */
  points: Spot3[];
  far: number[];
  length: number;
  seconds: number;
  /** When it passes each of the points above, as a share of the flight. */
  passes: number[];
}

/** A smooth curve through all points, a little rounder where they are far apart. */
function between(a: number[], b: number[], c: number[], d: number[], t: number): Spot3 {
  const knot = (p: number[], q: number[]) => Math.max(0.001, Math.sqrt(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])));
  const t1 = knot(a, b), t2 = t1 + knot(b, c), t3 = t2 + knot(c, d), at = t1 + (t2 - t1) * t;
  const [x, y, z] = [0, 1, 2].map((k) => {
    const a1 = ((t1 - at) * a[k] + at * b[k]) / t1;
    const a2 = ((t2 - at) * b[k] + (at - t1) * c[k]) / (t2 - t1);
    const a3 = ((t3 - at) * c[k] + (at - t2) * d[k]) / (t3 - t2);
    const b1 = ((t2 - at) * a1 + at * a2) / t2;
    const b2 = ((t3 - at) * a2 + (at - t1) * a3) / (t3 - t1);
    return ((t2 - at) * b1 + (at - t1) * b2) / (t2 - t1);
  });
  return { x, y, z };
}

/** How far it has come after some seconds: gently off, evenly on, gently down. */
function gone(age: number, length: number, seconds: number): number {
  if (age <= 0) return 0;
  if (age >= seconds) return length;
  if (age < START_S) return (SPEED * age * age) / (2 * START_S);
  const left = seconds - age;
  if (left < LAND_S) return length - (SPEED * left * left) / (2 * LAND_S);
  return SPEED * (age - START_S / 2);
}

const FINE = 24; // measured points between two of those above

function measure(list: [number, number, number][]): Way {
  const points: Spot3[] = [], far: number[] = [];
  let length = 0;
  for (let i = 0; i < list.length - 1; i++) {
    // Straight up from the pad and straight down onto it
    const before = list[i - 1] ?? [list[i][0], list[i][1] - 8, list[i][2]];
    const after = list[i + 2] ?? [list[i + 1][0], list[i + 1][1] - 8, list[i + 1][2]];
    for (let k = i === 0 ? 0 : 1; k <= FINE; k++) {
      const spot = between(before, list[i], list[i + 1], after, k / FINE);
      const last = points[points.length - 1];
      if (last) length += Math.hypot(spot.x - last.x, spot.y - last.y, spot.z - last.z);
      points.push(spot);
      far.push(length);
    }
  }
  const seconds = length / SPEED + (START_S + LAND_S) / 2;
  const passes = list.map((_, i) => {
    // The moment when it has come that far; found by halving, as it only ever goes on
    let [from, to] = [0, seconds];
    for (let step = 0; step < 24; step++) {
      const middle = (from + to) / 2;
      if (gone(middle, length, seconds) < far[i * FINE]) from = middle;
      else to = middle;
    }
    return from / seconds;
  });
  return { points, far, length, seconds, passes };
}

const ways: Way[] = [];
const wayFrom = (from: number): Way => (ways[from] ??= measure(POINTS[from]));

export const flightSeconds = (from: number) => wayFrom(from).seconds;
/** The pad on the other side. */
export const otherPad = (from: number) => 1 - from;

/** Where the floor of the basket is, so many seconds after it left this pad. */
export function flightAt(from: number, age: number): Spot3 {
  const { points, far, length, seconds } = wayFrom(from);
  const metres = gone(age, length, seconds);
  let [low, high] = [0, far.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (far[middle] <= metres) low = middle;
    else high = middle;
  }
  const [a, b] = [points[low], points[high]];
  const t = Math.min(1, (metres - far[low]) / (far[high] - far[low] || 1));
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

const TURN_S = 22;
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Which way it looks: ahead, so that you see what is coming. It turns there and back slowly. */
export function headingAt(from: number, age: number): number {
  const { seconds } = wayFrom(from);
  const ahead = (at: number) => {
    const time = Math.max(14, Math.min(seconds - 18, at));
    const [a, b] = [flightAt(from, time - 6), flightAt(from, time + 9)];
    return Math.atan2(b.x - a.x, b.z - a.z);
  };
  const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const [left, landing] = [ahead(TURN_S), ahead(seconds - TURN_S)];
  if (age < TURN_S) return left - wrap(left - PAD_HEADINGS[from]) * (1 - ease(age / TURN_S));
  if (age > seconds - TURN_S) return landing + wrap(PAD_HEADINGS[1 - from] - landing) * ease((age - seconds + TURN_S) / TURN_S);
  return ahead(age);
}

/** What there is to say between two moments of a flight, if anything. */
export function remarkBetween(from: number, before: number, age: number): Remark | null {
  const { passes, seconds } = wayFrom(from);
  return REMARKS[from].find(({ at }) => passes[at] * seconds > before && passes[at] * seconds <= age) ?? null;
}

/** The time of day that you see: golden at first, the sunset over the sea, and the first stars. */
export function moodAt(share: number): number {
  const steps = [[0, 0.692], [0.3, 0.72], [0.75, 0.75], [1, 0.784]];
  const next = steps.findIndex(([at]) => at >= share);
  const i = next < 0 ? steps.length - 1 : Math.max(1, next);
  const [[a, from], [b, to]] = [steps[i - 1], steps[i]];
  return from + (to - from) * Math.max(0, Math.min(1, (share - a) / (b - a)));
}
