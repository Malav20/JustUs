// Reads plants.bin and villa.bin, which models/world/*.py write: a JSON header, and then the points
// and triangles of every shape.

import * as THREE from "three";

interface Entry { name: string; size: number; points: number; corners: number; from: number }

/** The bytes of one point: where it is (3 int16, 2 spare bytes), its normal and whether it is a leaf (4 int8), its place on the picture (2 uint16). */
const STEP = 16;

/** normalLeaf is 1 for leaves and 0 for anything solid. */
export function readShapes(file: ArrayBuffer): Map<string, THREE.BufferGeometry> {
  const long = new DataView(file).getUint32(0, true);
  const entries = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, long))) as Entry[];
  return new Map(entries.map(({ name, size, points, corners, from }) => {
    const start = 4 + long + from;
    const words = new Int16Array(file, start, (points * STEP) / 2), places = new Uint16Array(file, start, (points * STEP) / 2), bytes = new Int8Array(file, start, points * STEP);
    const position = new Float32Array(points * 3), normal = new Int8Array(points * 4), leaf = new Uint8Array(points * 4), uv = new Uint16Array(points * 2);
    for (let i = 0; i < points; i++) {
      for (let k = 0; k < 3; k++) position[i * 3 + k] = (words[i * 8 + k] / 32767) * size;
      for (let k = 0; k < 3; k++) normal[i * 4 + k] = bytes[i * STEP + 8 + k];
      leaf[i * 4] = bytes[i * STEP + 11] > 64 ? 1 : 0;
      for (let k = 0; k < 2; k++) uv[i * 2 + k] = places[i * 8 + 6 + k];
    }
    const after = start + points * STEP;
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.BufferAttribute(position, 3));
    shape.setAttribute("normal", new THREE.BufferAttribute(normal, 4, true));
    shape.setAttribute("normalLeaf", new THREE.BufferAttribute(leaf, 4)); // graphics cards like steps of four bytes
    shape.setAttribute("uv", new THREE.BufferAttribute(uv, 2, true));
    shape.setIndex(new THREE.BufferAttribute(points > 65535 ? new Uint32Array(file, after, corners) : new Uint16Array(file, after, corners), 1));
    return [name, shape];
  }));
}
