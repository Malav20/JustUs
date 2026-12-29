// Turns raw triangles from Blender into small meshes: joins corners, leaves out triangles that nobody
// would miss, and rounds the numbers.
//
// Each corner comes with 14 numbers: place (3), direction (3), place in a picture (2), colour (3), how
// much light from around reaches it, how rough and how metallic it is.

import { MeshoptEncoder } from "meshoptimizer/encoder";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";

export const WIDTH = 14;
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);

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

/**
 * rows: numbers for each corner of each triangle. allowed: metres that a surface may move. isShiny: paint
 * and glass, where a wrong direction shows. isFree: may also close gaps and seams to save triangles.
 * bend: how far off a surface may face when the place is off by as much as allowed.
 * hasOwnColors: has a picture and colours too. Returns null when nothing is left. scale: metres that the largest whole number stands for. dark: how much light the darkest corner keeps.
 */
export function shape(rows, { name, hasPicture, isColored, hasOwnColors, allowed, isShiny, isClear, isFree, scale, dark, bend = isShiny ? 0.05 : 0.18 }) {
  const count = rows.length / WIDTH;
  const { remap, unique } = weld(rows, count, [[0, 1e-5], [1, 1e-5], [2, 1e-5], [3, 0.02], [4, 0.02], [5, 0.02], ...(hasPicture ? [[6, 1e-4], [7, 1e-4], ...(hasOwnColors ? [[8, 0.002], [9, 0.002], [10, 0.002]] : [])] : [[12, 0.01], [13, 0.01], [8, 0.004], [9, 0.004], [10, 0.004]])]);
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
  // On paint and glass a wrong direction shows in the reflection long before a wrong place does
  const straight = allowed / bend;
  const [fewer] = MeshoptSimplifier.simplifyWithAttributes(index, position, 3, extra, 6, [straight, straight, straight, allowed / 0.4, allowed / 0.02, allowed / 0.02], null, 0, allowed, ["ErrorAbsolute", "Prune", ...(isFree ? ["Permissive"] : [])]);
  if (!fewer.length) return null; // too small to be seen
  index = new Uint32Array(fewer);
  const [order, used] = MeshoptEncoder.reorderMesh(index, true, true);
  const POSITION = new Int16Array(used * 3), NORMAL = new Int8Array(used * 3), COLOR_0 = new Uint8Array(used * 4), uv = hasPicture ? new Float32Array(used * 2) : new Uint16Array(used * 2);
  for (let i = 0; i < unique; i++) {
    const to = order[i];
    if (to === 0xffffffff) continue;
    const v = vertices.subarray(i * WIDTH, (i + 1) * WIDTH);
    const light = isClear ? 1 : dark + (1 - dark) * Math.min(1, (shade[i] / times[i]) * 1.15) ** 0.65;
    for (let k = 0; k < 3; k++) {
      POSITION[to * 3 + k] = Math.round((v[k] / scale) * 32767);
      NORMAL[to * 3 + k] = Math.round(v[3 + k] * 127);
      // The colour of a picture comes from the picture itself. Its root, so that dark tones stay apart
      COLOR_0[to * 4 + k] = Math.round(Math.sqrt(Math.min(1, isColored ? 1 : v[8 + k])) * 255);
    }
    COLOR_0[to * 4 + 3] = Math.round(light * 85) * 3;
    if (hasPicture) uv.set([v[6], v[7]], to * 2);
    else uv.set([Math.round(v[12] * 65535), Math.round(v[13] * 65535)], to * 2);
  }
  return {
    name, index, scale, attributes: {
      POSITION: { array: POSITION, size: 3, type: 5122, normalized: true, stride: 8 }, NORMAL: { array: NORMAL, size: 3, type: 5120, normalized: true, stride: 4 },
      COLOR_0: { array: COLOR_0, size: 4, type: 5121, normalized: true, stride: 4 }, TEXCOORD_0: { array: uv, size: 2, type: hasPicture ? 5126 : 5123, normalized: !hasPicture, stride: hasPicture ? 8 : 4 },
    },
  };
}
