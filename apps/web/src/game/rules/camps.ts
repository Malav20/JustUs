// Where fires can burn, where to sit round them, and where to sleep.

import { COTTAGE } from "./pastimes.ts";
import { timeOfDay } from "./clock.ts";

export type FireId = "home" | "beach" | "shore";

export interface FirePlace {
  id: FireId;
  name: string;
  x: number;
  z: number;
  /** Which way each log lies from the fire, and how far away. */
  logs: number[];
  distance: number;
  /** Where a plate can stand between them. */
  plates: number[];
}

const THREE_LOGS = { logs: [0.4, 2.4, 4.4], distance: 2.2, plates: [1.4, 3.4, 5.54] };

/** The camp behind your cottage, the pit on the beach, and the camp on Bramble's island. */
export const FIRES: FirePlace[] = [
  { id: "home", name: "the camp behind your cottage", x: -35, z: 36, ...THREE_LOGS },
  { id: "beach", name: "the fire pit on the beach", x: -86, z: 87, ...THREE_LOGS },
  { id: "shore", name: "the camp on Bramble's island", x: 4, z: 500, logs: [0.55, 1.32, 2.15, 3.55, 4.2, 5.55], distance: 3.7, plates: [0.93, 2.85, 4.88] },
];

export const findFire = (id: string | null | undefined): FirePlace | undefined => FIRES.find((fire) => fire.id === id);

const BESIDE = 0.43;

export interface FireSeat {
  x: number;
  z: number;
  /** Looks into the fire. */
  heading: number;
  log: number;
}

/** Every log has room for two. */
export function seatsOf({ x, z, logs, distance }: FirePlace): FireSeat[] {
  return logs.flatMap((turn, log) => [-1, 1].map((side) => {
    const seat = { x: x + Math.sin(turn) * distance + Math.cos(turn) * BESIDE * side, z: z + Math.cos(turn) * distance - Math.sin(turn) * BESIDE * side };
    return { ...seat, heading: Math.atan2(x - seat.x, z - seat.z), log };
  }));
}

/** Between two logs, where a plate is put down: the gap nearest to somebody. */
export function plateSpot(fire: FirePlace, near: { x: number; z: number }): { x: number; z: number } {
  const spots = fire.plates.map((turn) => ({ x: fire.x + Math.sin(turn) * (fire.distance - 0.1), z: fire.z + Math.cos(turn) * (fire.distance - 0.1) }));
  const gap = (spot: { x: number; z: number }) => Math.hypot(spot.x - near.x, spot.z - near.z);
  return spots.reduce((best, spot) => (gap(spot) < gap(best) ? spot : best));
}

export const WOOD_FOR_FIRE = 3;
export const FIRE_MS = 12 * 60 * 1000;
/** What one more piece of wood adds, and from when on a fire can do with it. */
export const MORE_MS = 4 * 60 * 1000;
export const LOW_MS = 4 * 60 * 1000;

// ── beds ────────────────────────────────────────────────────────────────────
export interface Bed {
  id: string;
  kind: "basket" | "tent" | "hammock";
  name: string;
  x: number;
  z: number;
  turn: number;
}

/** Tents open to the side they are turned to, and hammocks hang across it. */
export const BEDS: Bed[] = [
  { id: "tent-home", kind: "tent", name: "tent", x: -41.4, z: 33.2, turn: 1.15 },
  { id: "hammock-home", kind: "hammock", name: "hammock", x: -29.2, z: 31.4, turn: -0.9 },
  { id: "tent-shore", kind: "tent", name: "tent", x: 12, z: 507, turn: -2.3 },
  { id: "hammock-shore", kind: "hammock", name: "hammock", x: -5, z: 508, turn: 2.3 },
];
/** The basket stands in the cottage, wherever you have put it. */
export const BASKET = { id: "basket", kind: "basket", name: "basket for two" } as const;

/** Side by side, close enough to feel each other breathe. */
export function bedSlot({ x, z, turn, kind }: Pick<Bed, "x" | "z" | "turn" | "kind">, slot: number): { x: number; z: number; heading: number } {
  const side = (slot ? 1 : -1) * (kind === "hammock" ? 0.48 : 0.44);
  return { x: x + Math.cos(turn) * side, z: z - Math.sin(turn) * side, heading: turn + (slot ? -0.25 : 0.25) };
}

// ── the night ───────────────────────────────────────────────────────────────
/** After this much time the island's clock is where it was. */
export const DAY_MS = 20 * 60 * 1000;
const MORNING = [0.275, 0.31] as const;

/** Late enough to sleep through to the morning. */
export const isBedtime = (time: number) => time > 0.7 || time < 0.25;

/** How far to move the clock on so that it is morning. now already includes what it is ahead. */
export function untilMorning(now: number): number {
  for (let wait = 0; wait < DAY_MS; wait += 1000) {
    const time = timeOfDay(now + wait);
    if (time > MORNING[0] && time < MORNING[1]) return wait;
  }
  return 0;
}

/** Any number of milliseconds as one from 0 up to a whole day. */
export const withinDay = (ms: number) => ((ms % DAY_MS) + DAY_MS) % DAY_MS;

/** Trees and rocks keep away from the camps, and from the cottage's door as before. */
export const CAMP_KEEP_CLEAR = [
  ...FIRES.flatMap((fire) => [fire, ...seatsOf(fire), ...Array.from({ length: 12 }, (_, i) => ({ x: fire.x + Math.sin(i * 0.524) * (i % 2 ? 6.4 : 4.2), z: fire.z + Math.cos(i * 0.524) * (i % 2 ? 6.4 : 4.2) }))]),
  ...BEDS.flatMap(({ x, z }) => [{ x, z }, { x: x + 1.6, z }, { x: x - 1.6, z }, { x, z: z + 1.6 }, { x, z: z - 1.6 }]),
  { x: COTTAGE.x - 1, z: COTTAGE.z - 8 },
].map(({ x, z }) => ({ x, z }));
