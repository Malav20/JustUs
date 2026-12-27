// Pictures of the island for the graphics card: how high the ground is, and what is on it.

import * as THREE from "three";
import { CELLS, ISLAND_SIZE, heightGrid, natureAt } from "../rules/terrain";

const DETAIL = 512;

export interface LandMaps {
  uniforms: { uHeights: { value: THREE.Texture }; uNature: { value: THREE.Texture } };
  /** Bare ground instead of grass, for example under a house. */
  clear(x: number, z: number, width: number, depth: number, yaw: number): void;
  dispose(): void;
}

export function drawMaps(): LandMaps {
  const heights = Uint16Array.from(heightGrid(), (h) => THREE.DataUtils.toHalfFloat(h));
  const heightMap = new THREE.DataTexture(heights, CELLS + 1, CELLS + 1, THREE.RedFormat, THREE.HalfFloatType);
  const nature = new Uint8Array(DETAIL * DETAIL * 4);
  const metres = ISLAND_SIZE / DETAIL;
  const middleOf = (i: number) => (i + 0.5) * metres - ISLAND_SIZE / 2;
  for (let j = 0; j < DETAIL; j++) {
    for (let i = 0; i < DETAIL; i++) {
      const { path, sand, forest, flowers } = natureAt(middleOf(i), middleOf(j));
      nature.set([path * 255, sand * 255, forest * 255, flowers * 255], (j * DETAIL + i) * 4);
    }
  }
  const natureMap = new THREE.DataTexture(nature, DETAIL, DETAIL, THREE.RGBAFormat, THREE.UnsignedByteType);
  for (const map of [heightMap, natureMap]) {
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
  }

  return {
    uniforms: { uHeights: { value: heightMap }, uNature: { value: natureMap } },
    clear(x, z, width, depth, yaw) {
      const reach = Math.hypot(width, depth) / 2 + 1;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const index = (v: number) => Math.floor((v + ISLAND_SIZE / 2) / metres);
      for (let j = index(z - reach); j <= index(z + reach); j++) {
        for (let i = index(x - reach); i <= index(x + reach); i++) {
          const dx = middleOf(i) - x, dz = middleOf(j) - z;
          if (Math.abs(dx * cos - dz * sin) < width / 2 && Math.abs(dx * sin + dz * cos) < depth / 2) nature[(j * DETAIL + i) * 4] = 255;
        }
      }
      natureMap.needsUpdate = true;
    },
    dispose() {
      heightMap.dispose();
      natureMap.dispose();
    },
  };
}

/** For shaders of everything that lies on or grows from the ground. */
export const LAND_SHADER = /* glsl */ `
uniform sampler2D uHeights;
uniform sampler2D uNature;
uniform float uSnow;
uniform float uAutumn;
float landHeight(vec2 at) {
  return texture2D(uHeights, ((at / ${ISLAND_SIZE.toFixed(1)} + 0.5) * ${CELLS.toFixed(1)} + 0.5) / ${(CELLS + 1).toFixed(1)}).r;
}
/** Path, sand, forest, flowers. */
vec4 landNature(vec2 at) {
  return texture2D(uNature, at / ${ISLAND_SIZE.toFixed(1)} + 0.5);
}
float landHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float landNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(landHash(i), landHash(i + vec2(1, 0)), f.x), mix(landHash(i + vec2(0, 1)), landHash(i + vec2(1, 1)), f.x), f.y);
}
/** The green of the grass, from the soil (0) to the tips (1). */
vec3 grassColor(vec2 at, float forest, float up) {
  float patches = landNoise(at * 0.09) * 0.65 + landNoise(at * 0.31 + 9.0) * 0.35;
  vec3 soil = mix(vec3(0.115, 0.32, 0.05), vec3(0.2, 0.42, 0.07), patches);
  vec3 tips = mix(vec3(0.27, 0.53, 0.09), vec3(0.45, 0.66, 0.15), patches);
  soil = mix(soil, vec3(0.07, 0.2, 0.06), forest);
  tips = mix(tips, vec3(0.13, 0.34, 0.08), forest * 0.85);
  tips = mix(tips, mix(vec3(0.5, 0.42, 0.12), vec3(0.62, 0.5, 0.16), patches), uAutumn * 0.62);
  soil = mix(soil, vec3(0.24, 0.24, 0.07), uAutumn * 0.45);
  return mix(soil, tips, up);
}
`;
