// Works out the land, the ground beside the roads and the trees, leaves out triangles that nobody would miss, and
// writes them into one small file. Beside the roads, where cars drive, all of them stay.
//
//     node models/drive/world/land-pack.mjs [public/drive/ground/land.bin]

import { writeFileSync } from "node:fs";
import { MeshoptEncoder } from "meshoptimizer/encoder";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { CIRCUIT } from "../../../src/drive/rules/circuit.ts";
import { plantForest } from "../../../src/drive/rules/forest.ts";
import { Ground } from "../../../src/drive/rules/ground.ts";
import { heightMap } from "../../../src/drive/rules/height-map.ts";
import { PART, TREE_PART, stampOf } from "../../../src/drive/rules/land-file.ts";
import { runOff } from "../../../src/drive/rules/roads.ts";
import { landShapes, runOffShape } from "../../../src/drive/rules/shapes.ts";

const DEEP = 15; // metres under water where the ground isn't seen any more
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const ground = new Ground(CIRCUIT), blobs = [];
let size = 0;
const keep = (bytes) => { const start = size; blobs.push(bytes); size += bytes.length; return [start, bytes.length]; };

/** Leaves out corners, puts the rest into a good order, and packs them. pack: writes the corner k to place i. */
function pack({ positions, normals, index }, { allowed, locked, stride, make }) {
  const count = positions.length / 3, flat = normals ?? new Float32Array(count * 3);
  const lock = Uint8Array.from({ length: count }, (_, k) => (locked?.(positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2]) ? 1 : 0));
  const [fewer] = MeshoptSimplifier.simplifyWithAttributes(index, positions, 3, flat, 3, normals ? [0.45, 0.45, 0.45] : [0, 0, 0], lock, 0, allowed, ["ErrorAbsolute", "LockBorder"]);
  const list = new Uint32Array(fewer), [order, used] = MeshoptEncoder.reorderMesh(list, true, true), bytes = new Uint8Array(used * stride), view = new DataView(bytes.buffer);
  order.forEach((to, k) => { if (to !== 0xffffffff) make(view, to * stride, k); });
  return {
    points: [...keep(MeshoptEncoder.encodeVertexBuffer(bytes, used, stride)), used, stride],
    index: [...keep(MeshoptEncoder.encodeIndexBuffer(new Uint8Array(list.buffer), list.length, 4)), list.length, 4],
  };
}

let before = 0, after = 0;
const nearRoad = (x, z) => { const spot = ground.nearest(x, z); return !!spot && Math.abs(spot.across) - spot.half < runOff(spot.road, spot.road.step(Math.round(spot.along / spot.road.spacing), 0), spot.across > 0 ? 1 : 0) + 7; };
const lands = CIRCUIT.lands.map((land) => landShapes(ground, land).flatMap((tile) => {
  const { positions: p, normals: n } = tile, isDeep = (k) => p[k * 3 + 1] < CIRCUIT.sea - DEEP;
  const index = [];
  for (let i = 0; i < tile.index.length; i += 3) if (!(isDeep(tile.index[i]) && isDeep(tile.index[i + 1]) && isDeep(tile.index[i + 2]))) index.push(tile.index[i], tile.index[i + 1], tile.index[i + 2]);
  before += tile.index.length / 3;
  if (!index.length) return [];
  // Each tile counts from its own corner, as two bytes reach no further than 2 km. Whole metres, so that neighbours meet
  const from = [0, 1, 2].map((axis) => { let low = Infinity; for (let k = axis; k < p.length; k += 3) low = Math.min(low, p[k]); return Math.floor(low); });
  const packed = pack({ ...tile, index: new Uint32Array(index) }, {
    allowed: 0.14, stride: 8, locked: (x, y, z) => nearRoad(x, z) || ground.outsidePads(x, z) < 6,
    make: (view, at, k) => {
      view.setUint16(at, Math.round((p[k * 3] - from[0]) / PART.flat), true);
      view.setUint16(at + 2, Math.round((p[k * 3 + 1] - from[1]) / PART.high), true);
      view.setUint16(at + 4, Math.round((p[k * 3 + 2] - from[2]) / PART.flat), true);
      view.setInt8(at + 6, Math.round(n[k * 3] * 127));
      view.setInt8(at + 7, Math.round(n[k * 3 + 2] * 127));
    },
  });
  after += packed.index[2] / 3;
  return [{ ...packed, from }];
}));
console.log(`land: ${before} triangles, now ${after}, ${(size / 1024).toFixed(0)} KB`);

let mark = size;
[before, after] = [0, 0];
const runOffs = ground.roads.flatMap((road) => [0, 1].map((side) => {
  const { positions: p, index } = runOffShape(ground, road, side), packed = pack({ positions: p, index }, { allowed: 0.004, stride: 12, make: (view, at, k) => { for (let c = 0; c < 3; c++) view.setFloat32(at + c * 4, Math.round(p[k * 3 + c] * 2048) / 2048, true); } });
  before += index.length / 3;
  after += packed.index[2] / 3;
  return packed;
}));
console.log(`beside the roads: ${before} triangles, now ${after}, ${((size - mark) / 1024).toFixed(0)} KB`);

mark = size;
// Neighbours together: that packs better
const trees = plantForest(ground).sort((a, b) => Math.floor(a.z / 60) - Math.floor(b.z / 60) || a.x - b.x), low = (key) => Math.floor(trees.reduce((least, tree) => Math.min(least, tree[key]), Infinity));
const from = [low("x"), low("y"), low("z")], bytes = new Uint8Array(trees.length * 12), view = new DataView(bytes.buffer);
trees.forEach(({ x, y, z, kind, size, turn, own }, i) => {
  view.setUint16(i * 12, Math.round((x - from[0]) / TREE_PART.flat), true);
  view.setUint16(i * 12 + 2, Math.round((y - from[1]) / TREE_PART.high), true);
  view.setUint16(i * 12 + 4, Math.round((z - from[2]) / TREE_PART.flat), true);
  bytes.set([kind, Math.min(255, Math.round(size / TREE_PART.size)), Math.floor(((turn / (2 * Math.PI)) % 1) * 256), Math.min(255, Math.floor(own * 256)), Math.floor((own * 65536) % 256), 0], i * 12 + 6);
});
mark = size;
// Two neighbours at a time, as the packer wants at least four bytes each
const heights = CIRCUIT.lands.map((land) => {
  const { heights, wide, deep } = heightMap(ground, land), low = Math.floor(heights.reduce((least, value, i) => (i % 2 ? least : Math.min(least, value)), Infinity)), list = new Uint16Array(wide * deep + ((wide * deep) % 2));
  for (let i = 0; i < wide * deep; i++) list[i] = (Math.round((heights[i * 2] - low) / PART.high) << 1) | heights[i * 2 + 1];
  return { points: [...keep(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(list.buffer), list.length / 2, 4)), list.length / 2, 4], wide, from: low };
});
console.log(`heights for the grass: ${((size - mark) / 1024).toFixed(0)} KB`);

const contents = { stamp: stampOf(ground), lands, runOffs, heights, trees: { spots: [...keep(MeshoptEncoder.encodeVertexBuffer(bytes, trees.length, 12)), trees.length, 12], from } };
console.log(`${trees.length} trees, ${((size - mark) / 1024).toFixed(0)} KB`);

const head = Buffer.from(JSON.stringify(contents)), long = Buffer.alloc(4);
long.writeUInt32LE(head.length);
const file = Buffer.concat([long, head, ...blobs]);
writeFileSync(process.argv[2] ?? "public/drive/ground/land.bin", file);
console.log(`${(file.length / 1e6).toFixed(2)} MB, stamp ${contents.stamp}`);
