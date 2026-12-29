// Makes the tree files of the game from what trees.py grew.
//
//     node tree-pack.mjs <folder with the raw data> <apps/web/public/drive/trees>

import fs from "node:fs";
import { MeshoptEncoder } from "meshoptimizer/encoder";
import { makeGlb } from "../glb.mjs";

const [, , RAW, TARGET] = process.argv;
const NAMES = ["spruce-a", "spruce-b", "beech-a", "beech-b", "oak-a", "bush-a"];
const WIDTH = 9, SCALE = 24;
await MeshoptEncoder.ready;
fs.mkdirSync(TARGET, { recursive: true });

function shape(file, name) {
  const bytes = fs.readFileSync(file), rows = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  const seen = new Map(), remap = new Uint32Array(rows.length / WIDTH), kept = [];
  for (let i = 0; i < remap.length; i++) {
    const key = Array.from(rows.subarray(i * WIDTH, (i + 1) * WIDTH), (n) => Math.round(n * 2000)).join();
    if (!seen.has(key)) { seen.set(key, kept.length); kept.push(i); }
    remap[i] = seen.get(key);
  }
  const index = new Uint32Array(remap), [order, count] = MeshoptEncoder.reorderMesh(index, true, true);
  const POSITION = new Int16Array(count * 3), NORMAL = new Int8Array(count * 3), COLOR_0 = new Uint8Array(count * 4), TEXCOORD_0 = new Float32Array(count * 2);
  kept.forEach((i, from) => {
    const to = order[from], v = rows.subarray(i * WIDTH, (i + 1) * WIDTH);
    for (let k = 0; k < 3; k++) { POSITION[to * 3 + k] = Math.round((v[k] / SCALE) * 32767); NORMAL[to * 3 + k] = Math.round(v[3 + k] * 127); }
    // The game counts pictures from the top
    TEXCOORD_0.set([v[6], 1 - v[7]], to * 2);
    COLOR_0.set([v[8], v[8], v[8], 1].map((n) => Math.round(n * 255)), to * 4);
  });
  return { name, index, scale: SCALE, attributes: {
    POSITION: { array: POSITION, size: 3, type: 5122, normalized: true, stride: 8 }, NORMAL: { array: NORMAL, size: 3, type: 5120, normalized: true, stride: 4 },
    COLOR_0: { array: COLOR_0, size: 4, type: 5121, normalized: true, stride: 4 }, TEXCOORD_0: { array: TEXCOORD_0, size: 2, type: 5126, stride: 8 },
  } };
}

const meshes = [], about = {};
for (const name of NAMES) {
  about[name] = JSON.parse(fs.readFileSync(`${RAW}/tree-${name}.json`));
  for (const level of ["near", "mid"]) for (const part of ["leaves", "bark"]) meshes.push(shape(`${RAW}/tree-${name}-${level}-${part}.bin`, `${name}/${level}/${part}`));
}
const glb = await makeGlb(meshes, { names: NAMES, about });
fs.writeFileSync(`${TARGET}/trees.glb`, glb);
console.log((glb.length / 1e6).toFixed(2), "MB", meshes.map(({ name, index }) => `${name} ${index.length / 3}`).join(", "));
