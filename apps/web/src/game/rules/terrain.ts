// The shape of the world: how high the ground is, where the paths run and what grows where.
// The same on every device. The sea is at height 0; +x is east and +z is south.
// The world is measured in three tiles: your island, the reef, and Bramble's island (shore.ts).

import { nearestLine } from "./lines.ts";
import { noise, ramp } from "./random.ts";
import { REEF, reefHeight } from "./reef.ts";
import { SHORE, shoreHeight, shoreNature, shorePathDistance } from "./shore.ts";

export const ISLAND_SIZE = 340;
export const STEP = 1; // metres between two measured heights
export const CELLS = ISLAND_SIZE / STEP;
const HALF = ISLAND_SIZE / 2;
const SEA_FLOOR = -6;

export type LandId = "home" | "shore";
export interface Tile {
  id: LandId | "reef";
  /** Its middle, and how long each side is. */
  x: number;
  z: number;
  size: number;
}
/** From north to south, one right after the other. */
export const TILES: readonly Tile[] = [{ id: "home", x: 0, z: 0, size: ISLAND_SIZE }, { id: "reef", ...REEF }, { id: "shore", ...SHORE, size: ISLAND_SIZE }];
const [HOME_TILE, REEF_TILE, SHORE_TILE] = TILES;

export const tileAt = (z: number): Tile => (z <= HALF ? HOME_TILE : z < SHORE_TILE.z - HALF ? REEF_TILE : SHORE_TILE);
/** Which island is nearer. */
export const landAt = (z: number): LandId => (z < REEF.z ? "home" : "shore");

/** Moves a swimmer back who strays from the islands and the reef between them. */
export function keepNear(x: number, z: number, radius = 0): [x: number, z: number] {
  const lane = { left: -76 + radius, right: 76 - radius, top: 120 + radius, bottom: 390 - radius };
  if (x > lane.left && x < lane.right && z > lane.top && z < lane.bottom) return [x, z];
  let best: [number, number] = [Math.max(lane.left, Math.min(lane.right, x)), Math.max(lane.top, Math.min(lane.bottom, z))];
  for (const [middle, reach] of [[HOME_TILE.z, 158 - radius], [SHORE_TILE.z, 134 - radius]]) {
    const out = Math.hypot(x, z - middle);
    if (out <= reach) return [x, z];
    const back: [number, number] = [(x * reach) / out, middle + ((z - middle) * reach) / out];
    if (Math.hypot(back[0] - x, back[1] - z) < Math.hypot(best[0] - x, best[1] - z)) best = back;
  }
  return best;
}

/** Reject uphill motion on a cliff but preserve the component along its contour. */
export function alongSlope(x: number, z: number, dx: number, dz: number, height = groundHeight): [number, number] {
  const base = height(x, z);
  const steep = (u: number, v: number) => height(x + u, z + v) - base > 1.45 * Math.hypot(u, v) + 1e-6;
  if (!steep(dx, dz)) return [dx, dz];
  const gx = height(x + 0.12, z) - height(x - 0.12, z);
  const gz = height(x, z + 0.12) - height(x, z - 0.12);
  const up = (gx * dx + gz * dz) / (gx * gx + gz * gz || 1);
  const u = dx - up * gx, v = dz - up * gz;
  return steep(u, v) ? [0, 0] : [u, v];
}

export const PLACES = {
  village: { x: 6, z: 82 },
  pier: { x: 6, z: 124 },
  beach: { x: -70, z: 78 },
  meadow: { x: 0, z: 14 },
  windmill: { x: 38, z: 22 },
  hill: { x: 62, z: -60 },
  lighthouse: { x: 116, z: 6 },
  forest: { x: -58, z: -36 },
  pond: { x: 4, z: -66 },
} as const;

export const VILLAGE_HEIGHT = 2.6;
export const LIGHTHOUSE_HEIGHT = 9;

const PATHS: [number, number][][] = [
  // From the harbour through the village and the meadow, winding up the hill
  [[6, 125], [6, 94], [6, 68], [3, 48], [-2, 26], [8, 2], [24, -18], [46, -26], [72, -32], [84, -48], [78, -66], [64, -62]],
  [[14, 82], [40, 74], [66, 56], [88, 36], [106, 16], [112, 9]], // to the lighthouse
  [[-2, 82], [-24, 86], [-46, 82], [-66, 78]], // to the beach
  [[-24, 86], [-29, 70], [-31, 57]], // home, to the cottage
  [[-2, 26], [-22, 8], [-40, -14], [-58, -34], [-70, -56], [-58, -76]], // into the forest
  [[8, 2], [26, 14], [36, 20]], // to the windmill
];

const homePathDistance = nearestLine(PATHS);

/** Metres from the middle of the nearest path; Infinity when it is more than 8. */
export function pathDistance(x: number, z: number): number {
  if (z > HALF) return tileAt(z) === SHORE_TILE ? shorePathDistance(x, z) : Infinity;
  return homePathDistance(x, z);
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const gap = (x: number, z: number, place: { x: number; z: number }) => Math.hypot(x - place.x, z - place.z);

/** Metres to the coast: above zero on land, below zero at sea. */
function inland(x: number, z: number): number {
  const r = Math.hypot(x, z) || 1;
  const cx = x / r, cz = z / r;
  const coast = 128 + 26 * (noise(cx * 1.9 + 30, cz * 1.9 + 30) - 0.5) + 10 * (noise(cx * 6 + 60, cz * 6 + 60) - 0.5);
  return coast - r;
}

function shape(x: number, z: number): number {
  const edge = inland(x, z);
  let h = mix(SEA_FLOOR, 3.4, ramp(-26, 24, edge));
  const solid = ramp(4, 40, edge);
  h += solid * (6.5 * (noise(x / 34 + 40, z / 34 + 40) - 0.42) + 1.1 * (noise(x / 11 + 7, z / 11 + 7) - 0.5));

  const { hill, village, lighthouse, beach, forest } = PLACES;
  h += 21 * Math.exp(-((gap(x, z, hill) / 25) ** 2)) + 5 * solid * Math.exp(-((gap(x, z, forest) / 42) ** 2));
  h = mix(h, 24, ramp(8, 4, gap(x, z, hill))); // level at the top
  // The headland falls off steeply to the sea
  h = mix(h, LIGHTHOUSE_HEIGHT, ramp(24, 11, gap(x, z, lighthouse)));
  h = mix(h, VILLAGE_HEIGHT, ramp(44, 29, gap(x, z, village)) * ramp(-1, 9, edge));
  h = mix(h, Math.max(SEA_FLOOR, Math.min(1.7, edge * 0.075)), ramp(44, 24, gap(x, z, beach)));
  if (edge > 6) h = Math.max(h, 0.7); // no puddles inland, except the pond
  h = mix(h, 1.1, ramp(24, 15, gap(x, z, PLACES.pond)));
  h = mix(h, -1.6, ramp(13, 5, gap(x, z, PLACES.pond) + 3 * (noise(x / 5, z / 5) - 0.5)));
  return h;
}

const SHAPES = { home: shape, reef: reefHeight, shore: shoreHeight };
const grids = new Map<Tile["id"], Float32Array>();

/** Every measured height of a tile, row by row from its north-west corner. */
export function heightGrid(tile: Tile = HOME_TILE): Float32Array {
  let grid = grids.get(tile.id);
  if (grid) return grid;
  const side = tile.size / STEP + 1;
  const measure = SHAPES[tile.id];
  grid = new Float32Array(side * side);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) grid[j * side + i] = measure(tile.x + i * STEP - tile.size / 2, tile.z + j * STEP - tile.size / 2);
  }
  grids.set(tile.id, grid);
  return grid;
}

/** The height of the ground, exactly on the triangles that are drawn. */
export function groundHeight(x: number, z: number): number {
  const tile = tileAt(z);
  const heights = heightGrid(tile);
  const cells = tile.size / STEP;
  const side = cells + 1;
  const gx = Math.max(0, Math.min(cells - 1e-6, (x - tile.x + tile.size / 2) / STEP));
  const gz = Math.max(0, Math.min(cells - 1e-6, (z - tile.z + tile.size / 2) / STEP));
  const i = Math.floor(gx), j = Math.floor(gz);
  const fx = gx - i, fz = gz - j;
  const at = j * side + i;
  const right = heights[at + 1], below = heights[at + side];
  if (fx + fz < 1) return heights[at] + fx * (right - heights[at]) + fz * (below - heights[at]);
  const corner = heights[at + side + 1];
  return corner + (1 - fx) * (below - corner) + (1 - fz) * (right - corner);
}

/** How steep the ground is: 0 is level, 1 is 45 degrees. */
export function steepness(x: number, z: number): number {
  const dx = groundHeight(x + 1, z) - groundHeight(x - 1, z);
  const dz = groundHeight(x, z + 1) - groundHeight(x, z - 1);
  return Math.hypot(dx, dz) / 2;
}

export interface Nature {
  path: number;
  sand: number;
  forest: number;
  flowers: number;
}

/** What the ground is like here, each from 0 to 1. */
export function natureAt(x: number, z: number): Nature {
  const h = groundHeight(x, z);
  const tile = tileAt(z);
  if (tile === REEF_TILE) return { path: 0, sand: 1, forest: 0, flowers: 0 };
  if (tile === SHORE_TILE) return shoreNature(x, z, h);
  const { village, forest, meadow, beach, lighthouse, hill, pond } = PLACES;
  const wobble = noise(x / 3 + 11, z / 3 + 11) - 0.5;
  const square = ramp(11.5, 10, gap(x, z, village) + wobble);
  const path = Math.max(ramp(1.9, 1.2, pathDistance(x, z) + wobble * 0.9), square, ramp(6.5, 5.5, gap(x, z, lighthouse)));
  const isByWater = Math.max(ramp(36, 26, inland(x, z)), ramp(15, 13, gap(x, z, pond)));
  const sand = Math.max(ramp(1.35, 0.85, h + wobble * 0.5) * isByWater, ramp(34, 27, gap(x, z, beach) + wobble * 5) * ramp(2.4, 1.9, h));
  const woods = ramp(50, 36, gap(x, z, forest) + (noise(x / 14 + 3, z / 14 + 3) - 0.5) * 26);
  const bend = 9 * noise(z / 13 + 5, x / 13 + 5);
  const patches = ramp(0.5, 0.68, noise((x + bend) / 15 + 70, (z - bend) / 15 + 70));
  const flowers = Math.max(patches * 0.55, ramp(38, 22, gap(x, z, meadow)), ramp(16, 8, gap(x, z, hill)) * 0.9);
  return {
    path,
    sand: sand * (1 - path * 0.4),
    forest: woods * (1 - sand),
    flowers: flowers * (1 - woods) * (1 - sand) * (1 - path),
  };
}
