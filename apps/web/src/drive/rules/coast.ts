// The wild north: a mountain between the circuit and the sea, cliffs, a beach, and a bay. Three roads go
// through it: the highway from the city to the coast, the coast road, and the pass back to the circuit.
// Together with the way through the tunnel they make one large loop.

import type { RoadPlan, RoadPoint } from "./roads.ts";
import { HEIGHTS, WILD } from "./wild-land.ts";
import { WILD_LINES } from "./wild-roads.ts";

export const SEA = -12; // metres, the height of the water

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (v: number) => (Math.abs(v) >= 1 ? 0 : (1 - v * v) ** 2);

/** A number from 0 to 1 for a place on a grid, the same on every device. */
const dice = (i: number, j: number) => { let a = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1)) | 0; a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d); a = Math.imul(a ^ (a >>> 12), 0x297a2d39); return ((a ^ (a >>> 15)) >>> 0) / 4294967296; };
/** Soft bumps from -1 to 1 that repeat nowhere, with this many metres between them. */
export function noise(x: number, z: number, long: number): number {
  const u = x / long, v = z / long, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, a = s * s * (3 - 2 * s), b = t * t * (3 - 2 * t);
  return 2 * ((dice(i, j) * (1 - a) + dice(i + 1, j) * a) * (1 - b) + (dice(i, j + 1) * (1 - a) + dice(i + 1, j + 1) * a) * b) - 1;
}

/** Sharp crests with round hollows between them, from -1 to 1. */
const ridge = (x: number, z: number, long: number) => 1 - 3.4 * Math.abs(noise(x, z, long));

const heights = (() => {
  const text = atob(HEIGHTS), list = new Float32Array(WILD.wide * WILD.deep);
  for (let i = 0; i < list.length; i++) list[i] = (text.charCodeAt(i * 2) + text.charCodeAt(i * 2 + 1) * 256) * WILD.unit;
  return list;
})();

/** The land that rain and rivers have carved: a soft curve through the map of heights. */
function carved(x: number, z: number): number {
  const { wide, deep, step } = WILD, u = Math.max(0, Math.min(wide - 1.001, (x - WILD.x) / step)), v = Math.max(0, Math.min(deep - 1.001, (z - WILD.z) / step));
  const i = Math.floor(v), j = Math.floor(u), s = u - j, t = v - i;
  const share = (t: number) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6], a = share(s), b = share(t);
  let sum = 0;
  for (let k = 0; k < 4; k++) for (let l = 0; l < 4; l++) sum += b[k] * a[l] * heights[Math.max(0, Math.min(deep - 1, i + k - 1)) * wide + Math.max(0, Math.min(wide - 1, j + l - 1))];
  return sum;
}

/** Where the open sea begins: z of the shore at each x. North of it is water. rough: with its small bays and points. */
const shoreAt = (x: number, rough = 1): number =>
  -1905 + 24 * noise(x, 0, 210) + rough * (14 * noise(x, 50, 61) + 5 * noise(x, 90, 23)) - 135 * bump((x - 1190) / 170) + 105 * bump((x - 640) / 330) + 60 * smooth(100, -400, x)
  - 430 * bump((x + 850) / 260) - 330 * bump((x - 2530) / 250); // and a cape at both ends

/** Metres from the water, negative in it. The highway crosses the bay on its bridge. */
export function inlandAt(x: number, z: number, rough = 1): number {
  const lean = Math.hypot(1, (shoreAt(x + 8, rough) - shoreAt(x - 8, rough)) / 16), open = (z - shoreAt(x, rough)) / lean;
  const middle = 2075 + 50 * Math.sin((z + 1500) / 150), wide = 128 + 34 * smooth(-1600, -1900, z) - 60 * smooth(-1420, -1250, z) + rough * (16 * noise(x, z, 90) + 6 * noise(x, z, 31));
  const bay = Math.hypot(x - middle, Math.max(0, z + 1270)) - wide;
  // A soft corner where the two meet
  const near = Math.max(0, 1 - Math.abs(open - bay) / 60);
  return Math.min(open, bay) - near * near * 15;
}

/** How sandy the shore is, from cliffs (0) to a beach (1). */
export const beachAt = (x: number): number => smooth(215, 480, x) * (1 - smooth(815, 1020, x));

/** What lies there instead of grass. */
export function coverAt(x: number, z: number): "sand" | "rock" | null {
  if (z > -1150) return null;
  const inland = inlandAt(x, z), beach = beachAt(x);
  return beach > 0.5 ? (inland < 48 + 8 * noise(x, z, 14) ? "sand" : null) : inland < 24 ? "rock" : null;
}

/** How much of a wood is there: above 0 trees grow. Null in the south, which has woods of its own. */
export function woodAt(x: number, z: number): number | null {
  if (z > (x > 1040 ? -790 : -700)) return null;
  const inland = z < -1000 ? inlandAt(x, z) : 999;
  if (inland < 30) return -1;
  const high = carved(x, z), steep = Math.hypot(carved(x + 6, z) - carved(x - 6, z), carved(x, z + 6) - carved(x, z - 6)) / 12;
  const groves = 0.8 * noise(x, z, 210) + 0.45 * noise(x + 900, z, 83) + 0.2 * noise(x, z + 700, 34);
  // Woods on the slopes of the mountain up to where it gets bare, groves in the open country, and only bushes by the sea
  const mountain = smooth(26, 50, high) * (1 - smooth(105, 150, high)), wind = 1 - smooth(60, 260, inland);
  return groves - 0.12 + 0.24 * smooth(1230, 1500, x) + 0.75 * mountain - 0.55 * wind - 1.5 * smooth(120, 165, high) - 2 * smooth(0.75, 1.1, steep) - 0.5 * beachAt(x) * (1 - smooth(60, 160, inland));
}

/** The land without roads. before: how the hills go on in the south, round the circuit and the city. */
export function wildHills(x: number, z: number, before: (x: number, z: number) => number): number {
  const east = smooth(850, 1250, x), share = smooth(-450 - 190 * east, -760 - 240 * east, z);
  if (share <= 0) return before(x, z);
  const inland = z < -1000 ? inlandAt(x, z) : 999;
  let height = inland > 0 ? carved(x, z) : 0;
  // High up, bare ridges and gullies that are too small for the map of heights
  const bare = smooth(98, 150, height);
  if (bare > 0) height += bare * (10 * ridge(x, z, 97) + 6 * ridge(x + 300, z, 43) + 2.6 * ridge(x, z + 500, 18));
  if (share < 1) { const south = before(x, z); height = south + (height - south) * share; }
  if (z > -900) return height;

  // ── down to the sea ────────────────────────────────────────────────────────
  if (inland < 300) {
    const beach = beachAt(x), jag = 7 * noise(x, z, 26) + 3.5 * noise(x, z, 11);
    const cliff = SEA + (height - SEA) * (0.12 * smooth(-3, 5, inland) + 0.88 * smooth(6 + jag, 22 + jag, inland)) + 1.4 * noise(x, z, 9) * smooth(0, 4, inland) * (1 - smooth(20, 40, inland));
    const calm = inlandAt(x, z, 0), dunes = 1.1 * (noise(x, z, 23) + 0.5 * noise(x, z, 9)) * smooth(26, 60, inland);
    const low = SEA + Math.max(0, inland) * 0.055 + dunes, sand = low + (height - low) * smooth(60, 260, calm);
    height = inland > 0 ? cliff + (sand - cliff) * beach : SEA + Math.max(-26, inland * (0.34 - 0.26 * beach)) + (1 - beach) * 1.6 * noise(x, z, 12) * Math.min(1, -inland / 8);
  }
  // Rocks in the sea
  if (inland < 0) for (const [cx, cz, wide, up] of ISLANDS) {
    const near = Math.hypot((x - cx) / wide, (z - cz) / wide / 0.75) + 0.3 * noise(x, z, 24) + 0.16 * noise(x, z, 9);
    // Steep on all sides, broken on top, and higher towards the sea
    if (near < 1.3) height = Math.max(height, SEA - 12 + (up * (0.72 + 0.34 * noise(x, z, wide * 0.42) + 0.2 * noise(x, z, 7) - (0.3 * (z - cz)) / wide) + 12) * (1 - near / 1.3) ** 0.42);
  }
  return height;
}

/** Their middle, half their width, and how far they stand out of the water. */
export const ISLANDS = [[930, -2215, 46, 24], [1012, -2265, 24, 11], [1560, -2120, 34, 17], [350, -2150, 28, 11], [2110, -1700, 26, 9], [-140, -2110, 44, 21], [-690, -2330, 40, 26], [-640, -2400, 22, 13], [2395, -2230, 34, 22]];

// ── roads ─────────────────────────────────────────────────────────────────────

/** Where each road ends, the next one begins: at the same place, as high, as wide and in the same direction. */
export function wildRoads(): RoadPlan[] {
  const { highway, coast, pass } = WILD_LINES, all = [highway, coast, pass];
  const points = (r: number): Pick<RoadPlan, "points" | "lead"> => {
    const point = (place?: [number, number, number, number]): RoadPoint | undefined => place && { x: place[0], z: place[1], y: place[2], width: place[3] };
    return { points: all[r].map((place) => point(place)!), lead: [point(all[r - 1]?.at(-2)), point(all[r + 1]?.[1])] };
  };
  return [
    { id: "highway", kind: "highway", isClosed: false, width: 25, bridge: BRIDGE, ...points(0) },
    { id: "coast", kind: "street", isClosed: false, width: 10, ...points(1) },
    { id: "pass", kind: "street", isClosed: false, width: 9, ...points(2) },
  ];
}

/** Where the highway crosses the bay: metres from its start. */
export const BRIDGE: [number, number] = [1262, 1612];
