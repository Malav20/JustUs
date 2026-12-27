// Bramble's island, the far shore: its shape, its paths and where things are. It lies south of
// your island, and its harbour looks north, across the sea, to the lighthouse.
// The numbers here are world coordinates; the middle of the island is at SHORE.

import { noise, ramp } from "./random.ts";
import type { Nature } from "./terrain.ts";

export const SHORE = { x: 0, z: 500 };
const SEA_FLOOR = -6;

export const SHORE_PLACES = {
  harbour: { x: 0, z: 418 },
  /** Where the planks begin; it runs north from here to about z 372. */
  pier: { x: 0, z: 400 },
  boathouse: { x: 27, z: 411 },
  beacon: { x: 70, z: 434 },
  tree: { x: -44, z: 470 },
  lavender: { x: 46, z: 480 },
  camp: { x: 4, z: 500 },
  falls: { x: -60, z: 528 },
  /** The dry hollow behind the falling water, and the flat rock that the water comes from. */
  hollow: { x: -68.5, z: 528 },
  source: { x: -73.5, z: 528 },
  spring: { x: 42, z: 546 },
  gorge: { x: -8, z: 560 },
} as const;

export const HARBOUR_HEIGHT = 2.4;
export const BEACON_HEIGHT = 11;
export const CAMP_HEIGHT = 4.2;
export const SOURCE_HEIGHT = 11.5;

export const SHORE_PATHS: [number, number][][] = [
  [[0, 400], [0, 418], [2, 444], [2, 470], [4, 500]], // from the pier to the camp fire
  [[0, 418], [16, 412], [27, 412]], // to the boathouse
  [[2, 444], [24, 442], [46, 440], [62, 436]], // up to the beacon
  [[2, 470], [-20, 468], [-36, 470]], // to the great tree
  [[4, 500], [22, 492], [36, 484]], // to the lavender
  [[4, 500], [-22, 514], [-44, 522], [-52, 525]], // to the waterfall
  [[-44, 522], [-46, 532], [-51, 540], [-60, 543.4], [-68, 539], [-73.6, 533.4]], // and up behind it
  [[4, 500], [20, 520], [32, 538]], // to the hot spring
  [[4, 500], [-4, 524], [-8, 542], [-8, 560], [-8, 578]], // through the gorge
];

/**
 * Exact spots that the story, the villagers and the finds use by name. Whoever builds a landmark
 * keeps these in step with it. Things lie on top of whatever stands there unless they say y.
 */
export const SHORE_SPOTS = {
  mailbox: { x: -9, z: 411 },
  /** Bramble's unfinished boat, and the bench where it is worked on. */
  boat: { x: 27, z: 406.4 },
  workbench: { x: 24.6, z: 413.2 },
  /** Four planks: at the foot of the great tree and up its platforms. */
  planks: [{ x: -36, z: 476 }, { x: -44, z: 462.6 }, { x: -50.6, z: 473.8 }, { x: -44, z: 470 }],
  lookout: { x: -44, z: 470 },
  /** Lavender bushes that a bee visits one after the other, and its hive. */
  blossoms: [{ x: 38, z: 474 }, { x: 52, z: 470 }, { x: 58, z: 486 }, { x: 44, z: 490 }],
  hive: { x: 47, z: 480 },
  /** Three pieces of sailcloth: by the falls, on the cliff above them, and at the spring. */
  cloths: [{ x: -52, z: 532 }, { x: -75.5, z: 530.4 }, { x: 47, z: 553 }],
  /** Crystals in the gorge, in the order in which they answer. */
  crystals: [{ x: -11.2, z: 546 }, { x: -4.8, z: 552 }, { x: -11.2, z: 558 }, { x: -4.8, z: 564 }, { x: -11.2, z: 570 }],
  heart: { x: -8, z: 578 },
  beacon: { x: 70, z: 434 },
  villagers: {
    moss: { x: -0.9, z: 389, heading: 2.7 },
    barnaby: { x: 23.4, z: 408.6, heading: 2 },
    thistle: { x: -36.5, z: 472, heading: 1.6 },
    juniper: { x: 36.5, z: 482.5, heading: -1.6 },
    miso: { x: 34, z: 541.5, heading: -2.4 },
    twig: { x: 8, z: 494, heading: 2.8 },
  },
  bells: [
    { x: -11.6, z: 423.4 }, { x: 36, z: 420 }, { x: 76, z: 444 }, { x: -60, z: 452 }, { x: -28, z: 492 },
    { x: 64, z: 500 }, { x: -84, z: 512 }, { x: 20, z: 566 }, { x: -34, z: 578 }, { x: 60, z: 566 },
  ],
} as const;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const gap = (x: number, z: number, place: { x: number; z: number }) => Math.hypot(x - place.x, z - place.z);

type Line = readonly (readonly [number, number])[];

/** How far a point is from a line with corners, and how far along it that is, from 0 to 1. */
function nearLine(x: number, z: number, line: Line): { away: number; along: number } {
  let away = Infinity, along = 0, length = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i];
    const dx = bx - ax, dz = bz - az;
    const part = Math.hypot(dx, dz);
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (part * part)));
    const distance = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (distance < away) [away, along] = [distance, length + t * part];
    length += part;
  }
  return { away, along: along / length };
}

/** Where a path climbs, the ground is levelled for it: from one height to another. */
const CLIMBS: { line: Line; from: number; to: number }[] = [
  { line: [[-43, 521.7], [-52.5, 525.4]], from: 3.6, to: 0.95 },
  { line: [[-44, 522], [-46, 532], [-51, 540], [-60, 543.4], [-68, 539], [-73.6, 533.4]], from: 3.6, to: 11.5 },
];

/** A ledge along the pool that leads in behind the falls. */
const LEDGE = [[-58.5, 537], [-63.6, 535.6], [-67.6, 532]] as const;

/** Metres to the coast: above zero on land, below zero at sea. */
export function shoreInland(x: number, z: number): number {
  const lx = x - SHORE.x, lz = z - SHORE.z;
  const r = Math.hypot(lx, lz) || 1;
  const cx = lx / r, cz = lz / r;
  const coast = 104 + 24 * (noise(cx * 1.7 + 130, cz * 1.7 + 130) - 0.5) + 10 * (noise(cx * 5 + 160, cz * 5 + 160) - 0.5);
  return coast - r;
}

export function shoreHeight(x: number, z: number): number {
  const { harbour, boathouse, beacon, tree, lavender, camp, falls, hollow, source, spring, gorge } = SHORE_PLACES;
  const edge = shoreInland(x, z);
  let h = mix(SEA_FLOOR, 3.2, ramp(-22, 20, edge));
  const solid = ramp(4, 34, edge);
  h += solid * (5.5 * (noise(x / 30 + 140, z / 30 + 140) - 0.4) + 1 * (noise(x / 10 + 107, z / 10 + 107) - 0.5));
  // High ground in the south and west, cut by the gorge
  const heights = Math.max(ramp(40, 18, gap(x, z, { x: -80, z: 540 })), ramp(30, 16, gap(x, z, { x: -8, z: 562 })));
  h += solid * 11 * heights;
  const alongGorge = Math.max(0, Math.abs(z - gorge.z) - 19);
  h = mix(h, 3.4, ramp(7.2, 4.4, Math.hypot(x - gorge.x, alongGorge) + 1.4 * (noise(z / 4 + 9, x / 4 + 9) - 0.5)));
  h = mix(h, BEACON_HEIGHT, ramp(22, 9, gap(x, z, beacon)));
  h = mix(h, HARBOUR_HEIGHT, ramp(34, 22, gap(x, z, harbour)) * ramp(-1, 8, edge));
  h = mix(h, HARBOUR_HEIGHT, ramp(14, 8.5, gap(x, z, boathouse)));
  h = mix(h, CAMP_HEIGHT, ramp(24, 14.5, gap(x, z, camp))); // room for a tent and a hammock, too
  h = mix(h, 5, ramp(16, 9, gap(x, z, tree)));
  h = mix(h, 4 + 0.6 * (noise(x / 9 + 4, z / 9 + 4) - 0.5), ramp(30, 20, gap(x, z, lavender)));
  if (edge > 6) h = Math.max(h, 0.8);
  // Two pools that the sea fills: a deep one under the falls and a shallow, warm one
  h = mix(h, SOURCE_HEIGHT, ramp(9.5, 5.5, gap(x, z, source)));
  h = mix(h, 1, ramp(14, 9, gap(x, z, falls)) * ramp(-67, -63.5, x));
  for (const { line, from, to } of CLIMBS) {
    const { away, along } = nearLine(x, z, line);
    if (away < 5) h = mix(h, mix(from, to, along), ramp(5, 1.9, away));
  }
  h = mix(h, 0.45, Math.max(ramp(2.7, 1.7, nearLine(x, z, LEDGE).away), ramp(4.1, 3, Math.hypot((x - hollow.x) * 1.1, z - hollow.z))));
  h = mix(h, -1.8, ramp(6.6, 3.4, Math.hypot(x - falls.x, z - falls.z)) * ramp(-66.6, -65, x));
  h = mix(h, 1, ramp(15, 9, gap(x, z, spring)));
  h = mix(h, -0.55, ramp(8, 5.5, gap(x, z, spring) + 2 * (noise(x / 4, z / 4) - 0.5)));
  return h;
}

export const shorePathDistance = (x: number, z: number): number => SHORE_PATHS.reduce((nearest, path) => Math.min(nearest, nearLine(x, z, path).away), Infinity);

/** What the ground is like here, each from 0 to 1. h is the height of the ground. */
export function shoreNature(x: number, z: number, h: number): Nature {
  const { harbour, tree, lavender, camp, falls, spring, beacon } = SHORE_PLACES;
  const wobble = noise(x / 3 + 111, z / 3 + 111) - 0.5;
  const path = Math.max(
    ramp(1.8, 1.1, shorePathDistance(x, z) + wobble * 0.9), ramp(9.5, 8, gap(x, z, harbour) + wobble),
    ramp(6.5, 5.5, gap(x, z, camp) + wobble), ramp(6, 5, gap(x, z, beacon)),
  );
  const isByWater = Math.max(ramp(30, 20, shoreInland(x, z)), ramp(12, 10, gap(x, z, falls)), ramp(13, 11, gap(x, z, spring)));
  const sand = ramp(1.35, 0.85, h + wobble * 0.5) * isByWater;
  const woods = Math.max(ramp(34, 20, gap(x, z, tree) + (noise(x / 12 + 103, z / 12 + 103) - 0.5) * 20), ramp(0.6, 0.75, noise(x / 24 + 170, z / 24 + 170)) * 0.8) * ramp(24, 30, gap(x, z, lavender)) * ramp(12, 18, gap(x, z, camp));
  const flowers = Math.max(ramp(28, 22, gap(x, z, lavender)), ramp(0.55, 0.7, noise(x / 14 + 180, z / 14 + 180)) * 0.5);
  return { path, sand: sand * (1 - path * 0.4), forest: woods * (1 - sand), flowers: flowers * (1 - woods) * (1 - sand) * (1 - path) };
}
