// The land, the level ground beside the roads and the trees as one file, so that nobody has to wait while their
// device works them out (models/drive/world/land-pack.mjs makes it from the same rules).

import { TREE_NAMES, type Tree } from "./forest.ts";
import type { Ground, HeightMap } from "./ground.ts";
import type { Shape } from "./shapes.ts";

export interface BakedLand { lands: Shape[][]; runOffs: Shape[]; trees: Tree[]; /** For each piece of land with grass. */ heights: HeightMap[] }

/** What meshoptimizer's decoder does. */
export interface Decoder {
  ready: Promise<void>;
  decodeVertexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array): void;
  decodeIndexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array): void;
}

/** A block of the file: where it starts, how long it is, and how many things of which size it holds. */
export type Block = [start: number, long: number, count: number, size: number];
export interface PackedShape { points: Block; index: Block; /** The corner that places count from. */ from?: [x: number, y: number, z: number] }
export interface Contents { stamp: string; lands: PackedShape[][]; runOffs: PackedShape[]; heights: { points: Block; wide: number; from: number }[]; trees: { spots: Block; from: [x: number, y: number, z: number] } }

/** Parts of a metre that places in the land are counted in. */
export const PART = { flat: 1 / 32, high: 1 / 128 };
export const TREE_PART = { flat: 1 / 16, high: 1 / 64, size: 1 / 128 };

/** A number that changes when the land does, so that a test can tell whether the file is still the right one. */
export function stampOf(ground: Ground): string {
  let hash = 0x811c9dc5;
  const add = (value: number) => { hash = Math.imul(hash ^ Math.round(value * 100), 0x01000193) >>> 0; };
  for (const { x, z, reach } of ground.place.lands) for (let k = 0; k < 160; k++) {
    const px = x + (((k * 0.618034) % 1) * 2 - 1) * reach, pz = z + (((k * 0.754878) % 1) * 2 - 1) * reach;
    add(ground.landAt(px, pz));
    add(ground.place.wood?.(px, pz) ?? 0);
  }
  for (const { x, z, wide, deep } of ground.place.clearings ?? []) { add(x); add(z); add(wide); add(deep); }
  for (const road of ground.roads) for (let along = 0; along < road.length; along += 31) { const { x, y, z } = road.at(along, 9); add(x + y + z); add(ground.heightAt(x, z)); }
  return hash.toString(16);
}

export async function readLand(file: ArrayBuffer, decoder: Decoder): Promise<BakedLand> {
  await decoder.ready;
  const long = new DataView(file).getUint32(0, true), { lands, runOffs, trees, heights } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, long))) as Contents, base = 4 + long;
  const read = ([start, bytes, count, size]: Block, isIndex = false): ArrayBuffer => {
    const target = new Uint8Array(count * size), source = new Uint8Array(file, base + start, bytes);
    if (isIndex) decoder.decodeIndexBuffer(target, count, size, source);
    else decoder.decodeVertexBuffer(target, count, size, source);
    return target.buffer as ArrayBuffer;
  };
  const shape = ({ points, index, from }: PackedShape): Shape => {
    const buffer = read(points), triangles = new Uint32Array(read(index, true)), count = points[2];
    if (!from) return { positions: new Float32Array(buffer), index: triangles };
    // Three places of two bytes, and which way it faces as two single bytes
    const places = new Uint16Array(buffer), ways = new Int8Array(buffer), positions = new Float32Array(count * 3), normals = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = from[0] + places[i * 4] * PART.flat;
      positions[i * 3 + 1] = from[1] + places[i * 4 + 1] * PART.high;
      positions[i * 3 + 2] = from[2] + places[i * 4 + 2] * PART.flat;
      const nx = ways[i * 8 + 6] / 127, nz = ways[i * 8 + 7] / 127;
      normals[i * 3] = nx;
      normals[i * 3 + 1] = Math.sqrt(Math.max(0.0001, 1 - nx * nx - nz * nz));
      normals[i * 3 + 2] = nz;
    }
    return { positions, normals, index: triangles };
  };
  const spots = read(trees.spots), places = new Uint16Array(spots), more = new Uint8Array(spots), [x0, y0, z0] = trees.from;
  return {
    lands: lands.map((tiles) => tiles.map(shape)), runOffs: runOffs.map(shape),
    heights: heights.map(({ points, wide, from }) => {
      // Fifteen bits for the height, and one for the holes
      const list = new Uint16Array(read(points)), both = new Float32Array(list.length * 2);
      list.forEach((value, i) => { both[i * 2] = from + (value >> 1) * PART.high; both[i * 2 + 1] = value & 1; });
      return { heights: both, wide, deep: list.length / wide };
    }),
    trees: Array.from({ length: trees.spots[2] }, (_, i) => ({
      x: x0 + places[i * 6] * TREE_PART.flat, y: y0 + places[i * 6 + 1] * TREE_PART.high, z: z0 + places[i * 6 + 2] * TREE_PART.flat,
      kind: Math.min(TREE_NAMES.length - 1, more[i * 12 + 6]), size: more[i * 12 + 7] * TREE_PART.size, turn: (more[i * 12 + 8] / 256) * 2 * Math.PI, own: (more[i * 12 + 9] + more[i * 12 + 10] / 256) / 256,
    })),
  };
}
