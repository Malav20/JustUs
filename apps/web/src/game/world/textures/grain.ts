// Works out how the pictures of surfaces.ts lie on a shape: along the grain of a plank, round a post,
// in rows on a roof.

import * as THREE from "three";
import { sizeOf } from "./dress";
import { layerOf, type Stuff } from "./surfaces";

/** The layer and how strong it shows, in one number. */
const packed = (stuff: Stuff, strong: number) => layerOf(stuff) + Math.min(0.9, Math.max(0, strong) * 0.9);
const FIBRES: ReadonlySet<Stuff> = new Set(["wood", "bark", "straw"]);
/** Somewhere else on the picture for every piece. */
const shift = (seed: number, stuff: Stuff) => {
  const part = (n: number) => (((Math.sin(n) * 43758.5453) % 1) + 1) % 1;
  return [part(seed * 12.9 + 1) * sizeOf(stuff), part(seed * 7.3 + 4) * sizeOf(stuff)];
};

/** For a box that isn't turned yet. */
export function boxGrain(box: THREE.BoxGeometry, [width, height, depth]: [number, number, number], stuff: Stuff, strong: number, seed: number, pitch: number): THREE.BufferGeometry {
  const part = box.toNonIndexed();
  const uv = part.getAttribute("uv");
  const grain = new Float32Array(uv.count * 3), face = new Float32Array(uv.count * 4);
  const [du, dv] = shift(seed, stuff);
  const layer = packed(stuff, strong);
  const longest = Math.max(width, height, depth);
  for (let i = 0; i < uv.count; i++) {
    const side = Math.floor(i / 6); // +x, -x, +y, -y, +z, -z
    const [across, up] = side < 2 ? [depth, height] : side < 4 ? [width, depth] : [width, height];
    const [a, b] = [(uv.getX(i) - 0.5) * across, (uv.getY(i) - 0.5) * up];
    face.set([a, b, across / 2, up / 2], i * 4);
    if (stuff === "roof") {
      // Two rows of tiles on every step of the roof, beginning at its lower edge
      const fromEdge = side === 2 ? (pitch > 0 ? b + up / 2 : up / 2 - b) : 0.02;
      grain.set([a + du, (fromEdge / Math.max(0.1, up - 0.09)) * 0.75, layer], i * 3);
      continue;
    }
    const isLying = FIBRES.has(stuff) && across > up * 1.05 && across > longest * 0.3;
    grain.set(isLying ? [b + du, a + dv, layer] : [a + du, b + dv, layer], i * 3);
  }
  part.setAttribute("grain", new THREE.BufferAttribute(grain, 3));
  part.setAttribute("face", new THREE.BufferAttribute(face, 4));
  return part;
}

/** For an upright cylinder or cone. */
export function tubeGrain(tube: THREE.CylinderGeometry, radius: number, stuff: Stuff, strong: number, seed: number): THREE.BufferGeometry {
  const part = tube.toNonIndexed();
  const [position, normal, uv] = [part.getAttribute("position"), part.getAttribute("normal"), part.getAttribute("uv")];
  const grain = new Float32Array(position.count * 3);
  const [du, dv] = shift(seed, stuff);
  const layer = packed(stuff, strong);
  for (let i = 0; i < position.count; i++) {
    const isEnd = Math.abs(normal.getY(i)) > 0.999;
    grain.set(isEnd ? [position.getX(i) + du, position.getZ(i) + dv, layer] : [uv.getX(i) * Math.PI * 2 * radius + du, position.getY(i) + dv, layer], i * 3);
  }
  part.setAttribute("grain", new THREE.BufferAttribute(grain, 3));
  return part;
}

/** For any other shape: seen straight from whichever side each of its faces looks to. */
export function wrapGrain(part: THREE.BufferGeometry, stuff: Stuff, strong: number, seed: number) {
  const position = part.getAttribute("position");
  const grain = new Float32Array(position.count * 3);
  const [du, dv] = shift(seed, stuff);
  const layer = packed(stuff, strong);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1).sub(a);
    c.fromBufferAttribute(position, i + 2).sub(a);
    b.cross(c);
    const [nx, ny, nz] = [Math.abs(b.x), Math.abs(b.y), Math.abs(b.z)];
    for (let k = i; k < i + 3; k++) {
      const [x, y, z] = [position.getX(k), position.getY(k), position.getZ(k)];
      const [u, v] = nx >= ny && nx >= nz ? [z, y] : ny >= nz ? [x, z] : [x, y];
      grain.set([u + du, v + dv, layer], k * 3);
    }
  }
  part.setAttribute("grain", new THREE.BufferAttribute(grain, 3));
}

/** Soft light over all edges: every corner looks the way that the faces round it look together. */
export function smoothNormals(part: THREE.BufferGeometry) {
  const position = part.getAttribute("position");
  const sums = new Map<string, THREE.Vector3>();
  const keys: string[] = [];
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1).sub(a);
    c.fromBufferAttribute(position, i + 2).sub(a);
    b.cross(c);
    for (let k = i; k < i + 3; k++) {
      const key = `${Math.round(position.getX(k) * 2000)} ${Math.round(position.getY(k) * 2000)} ${Math.round(position.getZ(k) * 2000)}`;
      keys.push(key);
      const sum = sums.get(key);
      if (sum) sum.add(b);
      else sums.set(key, b.clone());
    }
  }
  sums.forEach((sum) => sum.normalize());
  const normals = new Float32Array(position.count * 3);
  keys.forEach((key, i) => sums.get(key)!.toArray(normals, i * 3));
  part.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
}
