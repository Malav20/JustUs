// Writes down the place for Blender (map.py): land, trees, what stands along the track, and where grass
// grows how high.
//
//     node map.mjs <folder for raw data> <number of the piece of land>

import fs from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const RAW = process.argv[2], NUMBER = Number(process.argv[3] ?? 0), rules = path.resolve(import.meta.dirname, "../../../src/drive/rules");
const use = (file) => import(pathToFileURL(`${rules}/${file}.ts`));
const [{ CIRCUIT }, { Ground }, { landShapes, railLines }, { furnish }, { plantForest, TREE_NAMES }, { SURFACES }, { VERGE }, { cityShapes }, { furnishWild }] = await Promise.all(["circuit", "ground", "shapes", "trackside", "forest", "surfaces", "roads", "city-shapes", "roadside"].map(use));
const ground = new Ground(CIRCUIT), land = CIRCUIT.lands[NUMBER], { reach, fine } = land, prefix = `map${NUMBER}`;
const isHere = ({ x, z }, more = 150) => Math.abs(x - land.x) < reach + more && Math.abs(z - land.z) < reach + more;

const points = [], index = [];
let count = 0;
const shapes = landShapes(ground, land);
if (NUMBER === 1) {
  // Streets and pavements are all one level here
  const { floor } = cityShapes(ground.city);
  shapes.push({ ...floor, positions: floor.positions.map((v, i) => (i % 3 === 1 ? v + 0.1 : v)) });
}
const isWild = NUMBER > 1;
for (const { positions, index: own } of shapes) {
  // The light on the sea, not on the ground below it
  if (isWild) for (let i = 1; i < positions.length; i += 3) positions[i] = Math.max(positions[i], CIRCUIT.sea);
  points.push(positions);
  index.push(Uint32Array.from(own, (i) => i + count));
  count += positions.length / 3;
}
const save = (name, lists) => fs.writeFileSync(`${RAW}/${name}`, Buffer.concat(lists.map((list) => Buffer.from(list.buffer, list.byteOffset, list.byteLength))));
save(`${prefix}-points.bin`, points);
save(`${prefix}-index.bin`, index);
save(`${prefix}-trees.bin`, [Float32Array.from(plantForest(ground).filter((tree) => isHere(tree, 40)).flatMap(({ x, y, z, kind, size, turn }) => [x, y, z, kind, size, turn]))]);

// Grass: mown beside the track, long further out. 255 is half a metre.
const STEP = isWild ? 1 : 0.5, wide = (fine.x[1] - fine.x[0]) / STEP, deep = (fine.z[1] - fine.z[0]) / STEP, grass = new Uint8Array(wide * deep);
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const isSteep = (x, z) => Math.hypot(ground.landAt(x + 1.5, z) - ground.landAt(x - 1.5, z), ground.landAt(x, z + 1.5) - ground.landAt(x, z - 1.5)) / 3 > 0.62;
for (let i = 0; i < deep; i++) for (let j = 0; j < wide; j++) {
  const x = fine.x[0] + (j + 0.5) * STEP, z = fine.z[0] + (i + 0.5) * STEP;
  const spot = ground.nearest(x, z), out = Math.min(ground.outsidePads(x, z), spot ? Math.abs(spot.across) - spot.half : 99);
  if (isWild && (out > 60 || CIRCUIT.cover(x, z) || ground.deckAt(x, z) !== null || isSteep(x, z))) continue;
  // The tufts lean and are wide, so they stand well away from the asphalt
  const edge = spot && ground.roads.some((road) => road.kind === "track" && Math.abs(road.find(x, z)?.across ?? 99) < (road.find(x, z)?.half ?? 0) + VERGE + 0.9);
  if (edge || out < 0.8 || (out < 25 && ground.surfaceAt(x, z) !== SURFACES.grass)) continue;
  grass[i * wide + j] = Math.round((0.13 + 0.62 * smooth(6, 24, out)) * 255);
}
save(`${prefix}-grass.bin`, [grass]);
// Where wheels and mowers wear the grass away, right beside the roads
const CELLS = 1024, worn = new Uint8Array(CELLS * CELLS);
for (let i = 0; i < CELLS; i++) for (let j = 0; j < CELLS; j++) {
  const x = land.x + ((j + 0.5) / CELLS * 2 - 1) * reach, z = land.z + ((i + 0.5) / CELLS * 2 - 1) * reach, spot = ground.nearest(x, z);
  if (spot) worn[i * CELLS + j] = Math.round((1 - smooth(0.4, 4.6, Math.abs(spot.across) - spot.half - (spot.road.kind === "track" ? VERGE : 0))) * 255);
}
save(`${prefix}-worn.bin`, [worn]);
fs.writeFileSync(`${RAW}/${prefix}.json`, JSON.stringify({ x: land.x, z: land.z, reach, trees: TREE_NAMES, grass: [wide, deep], things: [...furnish(ground, ground.roads.flatMap((road) => railLines(ground, road))).things, ...furnishWild(ground).things].filter((thing) => isHere(thing)) }));
console.log(count, "points", grass.filter(Boolean).length / grass.length);
