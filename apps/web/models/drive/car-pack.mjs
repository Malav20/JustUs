// Makes the car files of the game from what car.py took apart, in three levels of detail.
//
//     node car-pack.mjs <folder with the raw cars> <apps/web/public/drive/cars> porsche bmw
//
// "trim" is everything with one plain colour: the colour stands in the corners, and in place of a
// position in a picture each corner has how rough and how metallic it is. So all of it is drawn at once.

import fs from "node:fs";
import { MeshoptEncoder } from "meshoptimizer/encoder";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { makeGlb } from "./glb.mjs";

const [, , SOURCE, TARGET, ...CARS] = process.argv;
const WIDTH = 14, SCALE = 3; // numbers for each corner; metres that the largest whole number stands for
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);

// Metres that a surface may move, for the outside, the cabin and the wheels
const LEVELS = {
  pc: { body: 0.0003, cabin: 0.0006, wheel: 0.0003, pictures: true },
  tablet: { body: 0.0016, cabin: 0.004, wheel: 0.0014, pictures: false },
  phone: { body: 0.004, cabin: 0.009, wheel: 0.0035, pictures: false },
};
// Pictures that say something stay everywhere
const ALWAYS = ["tail", "roundel", "plate", "map", "dials", "signs1", "signs2", "signs3"];
// Where the driver's eyes are
const EYES = { porsche: { x: 0.34, y: 1.09, z: -0.38 }, bmw: { x: 0.386, y: 1.17, z: -0.36 } };
const SHINY = ["paint", "glass", "lens"];

/** Corners that agree in all these columns, rounded to the step, become one. */
function weld(rows, count, columns) {
  const width = columns.length, key = new Int32Array(count * width);
  columns.forEach(([c, step], k) => { for (let i = 0; i < count; i++) key[i * width + k] = Math.round(rows[i * WIDTH + c] / step); });
  const size = 2 ** Math.ceil(Math.log2(count * 2 + 2)), table = new Int32Array(size).fill(-1), remap = new Uint32Array(count);
  let unique = 0;
  for (let i = 0; i < count; i++) {
    let hash = 0;
    for (let k = 0; k < width; k++) hash = Math.imul(hash ^ key[i * width + k], 0x5bd1e995) ^ (hash >>> 15);
    let at = hash & (size - 1);
    for (;;) {
      const other = table[at];
      if (other < 0) { table[at] = i; remap[i] = unique++; break; }
      let k = 0;
      while (k < width && key[other * width + k] === key[i * width + k]) k++;
      if (k === width) { remap[i] = remap[other]; break; }
      at = (at + 1) & (size - 1);
    }
  }
  return { remap, unique };
}

function shape(rows, { kind, place, level, hasPicture, isColored }) {
  const count = rows.length / WIDTH;
  const { remap, unique } = weld(rows, count, [[0, 1e-5], [1, 1e-5], [2, 1e-5], [3, 0.02], [4, 0.02], [5, 0.02], ...(hasPicture ? [[6, 1e-4], [7, 1e-4]] : [[12, 0.01], [13, 0.01], [8, 0.004], [9, 0.004], [10, 0.004]])]);
  const vertices = new Float32Array(unique * WIDTH), shade = new Float32Array(unique), times = new Float32Array(unique);
  for (let i = 0; i < count; i++) {
    vertices.set(rows.subarray(i * WIDTH, (i + 1) * WIDTH), remap[i] * WIDTH);
    shade[remap[i]] += rows[i * WIDTH + 11];
    times[remap[i]]++;
  }
  let index = remap;
  const position = new Float32Array(unique * 3), extra = new Float32Array(unique * 6);
  for (let i = 0; i < unique; i++) {
    position.set(vertices.subarray(i * WIDTH, i * WIDTH + 3), i * 3);
    extra.set([vertices[i * WIDTH + 3], vertices[i * WIDTH + 4], vertices[i * WIDTH + 5], shade[i] / times[i], hasPicture ? vertices[i * WIDTH + 6] : 0, hasPicture ? vertices[i * WIDTH + 7] : 0], i * 6);
  }
  const isWheel = /^(turn|still)/.test(place), allowed = LEVELS[level][isWheel ? "wheel" : /cabin|steering/.test(place) ? "cabin" : "body"] * (SHINY.includes(kind) ? 0.6 : 1);
  // On paint and glass a wrong direction shows in the reflection long before a wrong place does
  const straight = allowed / (SHINY.includes(kind) ? 0.05 : 0.18);
  const [fewer] = MeshoptSimplifier.simplifyWithAttributes(index, position, 3, extra, 6, [straight, straight, straight, allowed / 0.4, allowed / 0.02, allowed / 0.02], null, 0, allowed, ["ErrorAbsolute", "Prune", ...(level === "pc" ? [] : ["Permissive"])]);
  index = new Uint32Array(fewer);
  const [order, used] = MeshoptEncoder.reorderMesh(index, true, true);
  const POSITION = new Int16Array(used * 3), NORMAL = new Int8Array(used * 3), COLOR_0 = new Uint8Array(used * 4), uv = hasPicture ? new Float32Array(used * 2) : new Uint16Array(used * 2);
  const dark = isWheel ? 0.5 : /cabin|steering/.test(place) ? 0.42 : 0.2;
  for (let i = 0; i < unique; i++) {
    const to = order[i];
    if (to === 0xffffffff) continue;
    const v = vertices.subarray(i * WIDTH, (i + 1) * WIDTH);
    const light = kind === "glass" || kind === "lens" ? 1 : dark + (1 - dark) * Math.min(1, (shade[i] / times[i]) * 1.15) ** 0.65;
    for (let k = 0; k < 3; k++) {
      POSITION[to * 3 + k] = Math.round((v[k] / SCALE) * 32767);
      NORMAL[to * 3 + k] = Math.round(v[3 + k] * 127);
      // The colour of a picture comes from the picture itself. Its root, so that dark tones stay apart
      COLOR_0[to * 4 + k] = Math.round(Math.sqrt(Math.min(1, isColored || kind === "paint" ? 1 : v[8 + k])) * 255);
    }
    COLOR_0[to * 4 + 3] = Math.round(light * 85) * 3;
    if (hasPicture) uv.set([v[6], v[7]], to * 2);
    else uv.set([Math.round(v[12] * 65535), Math.round(v[13] * 65535)], to * 2);
  }
  return {
    name: `${place}/${kind}`, index, scale: SCALE, attributes: {
      POSITION: { array: POSITION, size: 3, type: 5122, normalized: true, stride: 8 }, NORMAL: { array: NORMAL, size: 3, type: 5120, normalized: true, stride: 4 },
      COLOR_0: { array: COLOR_0, size: 4, type: 5121, normalized: true, stride: 4 }, TEXCOORD_0: { array: uv, size: 2, type: hasPicture ? 5126 : 5123, normalized: !hasPicture, stride: hasPicture ? 8 : 4 },
    },
  };
}

for (const car of CARS) {
  const info = JSON.parse(fs.readFileSync(`${SOURCE}/${car}.json`)), file = fs.readFileSync(`${SOURCE}/${car}.bin`);
  const parts = info.parts.map(({ place, kind, start, corners }) => ({ place, kind, rows: new Float32Array(file.buffer.slice(file.byteOffset + start, file.byteOffset + start + corners * WIDTH * 4)) }));
  const join = (list) => { const all = new Float32Array(list.reduce((sum, { rows }) => sum + rows.length, 0)); let at = 0; for (const { rows } of list) { all.set(rows, at); at += rows.length; } return all; };
  fs.mkdirSync(`${TARGET}/${car}`, { recursive: true });
  for (const level of Object.keys(LEVELS)) {
    const groups = new Map();
    for (const part of parts) {
      const hasPicture = part.kind in info.pictures && (LEVELS[level].pictures || ALWAYS.includes(part.kind));
      let kind = part.kind, { rows } = part;
      if (kind in info.pictures && !hasPicture) {
        // The picture becomes its average colour
        kind = "trim";
        rows = rows.slice();
        const count = rows.length / WIDTH;
        for (let k = 8; k < 11; k++) { let sum = 0; for (let i = 0; i < count; i++) sum += rows[i * WIDTH + k]; for (let i = 0; i < count; i++) rows[i * WIDTH + k] = sum / count; }
      }
      const key = `${part.place}/${kind}`;
      if (!groups.has(key)) groups.set(key, { place: part.place, kind, hasPicture, isColored: hasPicture && !!info.pictures[kind].color && !(car === "porsche" && kind === "carbon"), list: [] });
      groups.get(key).list.push({ rows });
    }
    const meshes = [...groups.values()].map(({ list, ...rest }) => shape(join(list), { ...rest, level })).filter(({ index }) => index.length);
    const glb = await makeGlb(meshes, { hubs: info.hubs, radius: info.radius, steering: info.steering, eyes: EYES[car] });
    fs.writeFileSync(`${TARGET}/${car}/${level}.glb`, glb);
    const of = (test) => Math.round(meshes.filter(({ name }) => test.test(name)).reduce((sum, { name, index }) => sum + (index.length / 3) * (/^(turn|still)/.test(name) ? 2 : 1), 0));
    console.log(car, level, (glb.length / 1e6).toFixed(2), "MB; triangles all", of(/./), "paint", of(/paint/), "body trim", of(/^body\/trim/), "cabin", of(/^(cabin|steering)/), "wheels", of(/^(turn|still)/), "parts", meshes.length);
  }
}
