// A small picture of random hills that repeats without a seam. Clouds, their shadows on the land
// and the ripples of the sea are all read from it.

import * as THREE from "three";
import { randomFrom } from "../rules/random";

const SIZE = 256;

/** Smooth random hills, repeating after so many cells. */
function hills(cells: number, random: () => number): Float32Array {
  const grid = Float32Array.from({ length: cells * cells }, random);
  const out = new Float32Array(SIZE * SIZE);
  const soft = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let j = 0; j < SIZE; j++) {
    const v = (j / SIZE) * cells, y = Math.floor(v), fy = soft(v - y);
    const [a, b] = [y * cells, ((y + 1) % cells) * cells];
    for (let i = 0; i < SIZE; i++) {
      const u = (i / SIZE) * cells, x = Math.floor(u), fx = soft(u - x), x2 = (x + 1) % cells;
      const top = grid[a + x] + (grid[a + x2] - grid[a + x]) * fx, low = grid[b + x] + (grid[b + x2] - grid[b + x]) * fx;
      out[j * SIZE + i] = top + (low - top) * fy;
    }
  }
  return out;
}

/** Several sizes of hills on top of each other, stretched to fill 0 to 1. billow makes round heaps. */
function layered(cells: number, layers: number, random: () => number, billow: boolean): Float32Array {
  const sum = new Float32Array(SIZE * SIZE);
  let share = 1;
  for (let k = 0; k < layers; k++) {
    const layer = hills(cells * 2 ** k, random);
    for (let i = 0; i < sum.length; i++) sum[i] += share * (billow ? 1 - Math.abs(layer[i] * 2 - 1) : layer[i]);
    share *= 0.52;
  }
  let [low, high] = [Infinity, -Infinity];
  for (const v of sum) { low = Math.min(low, v); high = Math.max(high, v); }
  return sum.map((v) => (v - low) / (high - low));
}

/** Red: wide soft heaps. Green: finer ones. Blue: round, billowing. Alpha: fine grain. */
export function cloudMap(): THREE.DataTexture {
  const random = randomFrom(4711);
  const parts = [layered(4, 5, random, false), layered(9, 4, random, false), layered(6, 4, random, true), layered(24, 3, random, false)];
  const data = new Uint8Array(SIZE * SIZE * 4);
  parts.forEach((part, k) => { for (let i = 0; i < part.length; i++) data[i * 4 + k] = part[i] * 255; });
  const map = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}
