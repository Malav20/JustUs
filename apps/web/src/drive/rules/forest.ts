// Where the trees and bushes stand: the same on every device, and in Blender, which works out their shadows.

import type { Ground, Land } from "./ground.ts";

/** The same "random" numbers on every device. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TREE_NAMES = ["spruce-a", "spruce-b", "beech-a", "beech-b", "oak-a", "bush-a"] as const;
export const BUSH = 5;

export interface Tree {
  x: number;
  y: number;
  z: number;
  /** Its number in TREE_NAMES. */
  kind: number;
  /** How large, compared with the model. */
  size: number;
  turn: number;
  /** A number from 0 to 1 of its own. Devices that draw fewer trees leave out the ones above their share. */
  own: number;
}

const GAP = 7.6; // metres between two trees in a wood, about
const EDGE = 21; // metres from a road to the first tree
const NEAR_EDGE: Record<string, number> = { pass: 6.5, coast: 9, highway: 13 }; // in the north they come closer

/** How much of a wood is here: above 0 trees grow. */
function wood(x: number, z: number): number {
  const wave = (long: number, turn: number, shift: number) => Math.sin(((x * Math.cos(turn) + z * Math.sin(turn)) / long) * 2 * Math.PI + shift);
  const outside = Math.min(1, Math.max(0, (Math.hypot(x / 1.35, z) - 330) / 160));
  return 0.75 * wave(370, 0.3, 0.6) * wave(310, 1.8, 1.2) + 0.45 * wave(150, 2.4, 0.2) * wave(170, 0.9, 2) + 0.2 * wave(61, 1.3, 1) + outside * 1.05 - 0.42;
}

export function plantForest(ground: Ground): Tree[] {
  return [...ground.place.lands.flatMap((land, i) => woods(ground, land, 77 + i)), ...ground.streetTrees.map(({ x, z, kind, size }, i) => ({ x, y: ground.heightAt(x, z) - 0.05, z, kind, size, turn: (i * 2.39996) % 6.28, own: ((i * 0.618) % 1) * 0.55 }))];
}

function woods(ground: Ground, land: Land, seed: number): Tree[] {
  const { place, city } = ground, roll = dice(seed), trees: Tree[] = [];
  const steps = Math.floor((land.reach * 1.96) / GAP), inClearing = (x: number, z: number, more: number) =>
    (place.clearings ?? []).some((c) => Math.abs(x - c.x) < c.wide / 2 + more && Math.abs(z - c.z) < c.deep / 2 + more);
  for (let i = 0; i < steps; i++) for (let j = 0; j < steps; j++) {
    // Always the same number of throws, so that a change here doesn't move the trees there
    const [a, b, own, which, big, turn] = [roll(), roll(), roll(), roll(), roll(), roll()];
    const x = land.x - land.reach * 0.98 + (j + a) * GAP, z = land.z - land.reach * 0.98 + (i + b) * GAP;
    const density = place.wood?.(x, z) ?? wood(x, z);
    if (density < -0.13) continue;
    const isEdge = density < 0.1;
    if (own > (isEdge ? 0.3 : Math.min(0.94, 0.55 + density))) continue;
    if (city && city.outside(x, z) < 26) continue;
    if (ground.outsidePads(x, z) < 14 || inClearing(x, z, 5)) continue;
    const spot = ground.nearest(x, z), away = spot ? Math.abs(spot.across) - spot.half : 99;
    const edge = (spot && NEAR_EDGE[spot.road.id]) ?? EDGE;
    if (away < edge + 5 * big || ground.deckAt(x, z) !== null) continue;
    // Spruces keep together, and so do beeches
    const isSpruce = Math.sin(x * 0.0068 + 2.1) + Math.cos(z * 0.0081 + x * 0.002) + (which - 0.5) * 1.1 > 0.12;
    const kind = isEdge || (away < edge + 16 && which < 0.35) ? BUSH : isSpruce ? (which < 0.55 ? 0 : 1) : which < 0.45 ? 2 : which < 0.8 ? 3 : 4;
    const size = kind === BUSH ? 0.55 + 0.75 * big : 0.72 + 0.55 * big;
    trees.push({ x, y: ground.heightAt(x, z) - 0.12, z, kind, size, turn: turn * 2 * Math.PI, own: roll() });
  }
  return trees;
}
