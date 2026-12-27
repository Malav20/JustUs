// Pictures of the world for the graphics card: how high the ground is, and what is on it. The three
// tiles (your island, the reef, Bramble's island) lie below each other in one picture.

import * as THREE from "three";
import { CELLS, ISLAND_SIZE, STEP, TILES, heightGrid, natureAt, tileAt } from "../rules/terrain";

const DETAIL = 512; // pixels across an island
const METRES = ISLAND_SIZE / DETAIL;

/** Where each tile starts in both pictures, in rows from the top. */
const ROWS = TILES.map((tile, i) => {
  const above = TILES.slice(0, i);
  return {
    tile, points: tile.size / STEP + 1, pixels: Math.round(tile.size / METRES),
    heightsFrom: above.reduce((sum, t) => sum + t.size / STEP + 1, 0),
    natureFrom: above.reduce((sum, t) => sum + Math.round(t.size / METRES), 0),
  };
});
const HEIGHT_ROWS = ROWS.reduce((sum, row) => sum + row.points, 0);
const NATURE_ROWS = ROWS.reduce((sum, row) => sum + row.pixels, 0);

export interface LandMaps {
  uniforms: { uHeights: { value: THREE.Texture }; uNature: { value: THREE.Texture } };
  /** Bare ground instead of grass, for example under a house. */
  clear(x: number, z: number, width: number, depth: number, yaw: number): void;
  dispose(): void;
}

export function drawMaps(): LandMaps {
  const side = CELLS + 1;
  const heights = new Uint16Array(side * HEIGHT_ROWS).fill(THREE.DataUtils.toHalfFloat(-6));
  const nature = new Uint8Array(DETAIL * NATURE_ROWS * 4);
  for (const { tile, points, pixels, heightsFrom, natureFrom } of ROWS) {
    const grid = heightGrid(tile);
    for (let j = 0; j < points; j++) for (let i = 0; i < points; i++) heights[(heightsFrom + j) * side + i] = THREE.DataUtils.toHalfFloat(grid[j * points + i]);
    for (let j = 0; j < pixels; j++) {
      for (let i = 0; i < pixels; i++) {
        const { path, sand, forest, flowers } = natureAt(tile.x - tile.size / 2 + (i + 0.5) * METRES, tile.z - tile.size / 2 + (j + 0.5) * METRES);
        nature.set([path * 255, sand * 255, forest * 255, flowers * 255], ((natureFrom + j) * DETAIL + i) * 4);
      }
    }
  }
  const heightMap = new THREE.DataTexture(heights, side, HEIGHT_ROWS, THREE.RedFormat, THREE.HalfFloatType);
  const natureMap = new THREE.DataTexture(nature, DETAIL, NATURE_ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
  for (const map of [heightMap, natureMap]) {
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
  }

  return {
    uniforms: { uHeights: { value: heightMap }, uNature: { value: natureMap } },
    clear(x, z, width, depth, yaw) {
      const reach = Math.hypot(width, depth) / 2 + 1;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const { tile, pixels, natureFrom } = ROWS.find((row) => row.tile === tileAt(z))!;
      const [left, top] = [tile.x - tile.size / 2, tile.z - tile.size / 2];
      for (let j = Math.max(0, Math.floor((z - reach - top) / METRES)); j <= Math.min(pixels - 1, Math.floor((z + reach - top) / METRES)); j++) {
        for (let i = Math.max(0, Math.floor((x - reach - left) / METRES)); i <= Math.min(pixels - 1, Math.floor((x + reach - left) / METRES)); i++) {
          const dx = left + (i + 0.5) * METRES - x, dz = top + (j + 0.5) * METRES - z;
          if (Math.abs(dx * cos - dz * sin) < width / 2 && Math.abs(dx * sin + dz * cos) < depth / 2) nature[((natureFrom + j) * DETAIL + i) * 4] = 255;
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

const f = (v: number) => v.toFixed(4);
/** Looks a place up in the tile it is on. find gets the metres from the tile's corner as "from". */
const inTile = (type: string, outside: string, find: (row: (typeof ROWS)[number]) => string) => /* glsl */ `
  ${type} found = ${outside};
  ${ROWS.map((row, i) => `${i ? "else " : ""}${row === ROWS[ROWS.length - 1] ? "" : `if (at.y <= ${f(row.tile.z + row.tile.size / 2)}) `}{
    vec2 from = at - vec2(${f(row.tile.x - row.tile.size / 2)}, ${f(row.tile.z - row.tile.size / 2)});
    vec2 near = clamp(from, 0.0, ${f(row.tile.size)});
    ${row.tile.id === "reef" ? "if (from.x == near.x) " : ""}found = ${find(row)};
  }`).join("\n  ")}
  return found;`;

/** For shaders of everything that lies on or grows from the ground. */
export const LAND_SHADER = /* glsl */ `
uniform sampler2D uHeights;
uniform sampler2D uNature;
uniform float uSnow;
uniform float uAutumn;
float landHeight(vec2 at) {${inTile("float", "-6.0", ({ heightsFrom }) => `texture2D(uHeights, (near / ${f(STEP)} + vec2(0.5, ${f(heightsFrom + 0.5)})) / vec2(${f(CELLS + 1)}, ${f(HEIGHT_ROWS)})).r`)}
}
/** Path, sand, forest, flowers. */
vec4 landNature(vec2 at) {${inTile("vec4", "vec4(0.0, 1.0, 0.0, 0.0)", ({ natureFrom, pixels }) => `texture2D(uNature, (clamp(near / ${f(METRES)}, 0.5, ${f(pixels - 0.5)}) + vec2(0.0, ${f(natureFrom)})) / vec2(${f(DETAIL)}, ${f(NATURE_ROWS)}))`)}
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
  vec3 soil = mix(vec3(0.055, 0.115, 0.026), vec3(0.095, 0.165, 0.036), patches);
  vec3 tips = mix(vec3(0.215, 0.4, 0.085), vec3(0.4, 0.53, 0.15), patches);
  soil = mix(soil, vec3(0.045, 0.085, 0.028), forest);
  tips = mix(tips, vec3(0.13, 0.28, 0.07), forest * 0.85);
  // The far shore is drier and more golden, with heather in the hollows
  float isFar = step(330.0, at.y);
  float heather = isFar * (1.0 - forest) * smoothstep(0.56, 0.72, landNoise(at * 0.055 + 31.0) * 0.8 + landNoise(at * 0.4) * 0.2);
  soil = mix(soil, vec3(0.14, 0.15, 0.04), isFar * 0.6);
  tips = mix(tips, mix(vec3(0.52, 0.55, 0.13), vec3(0.72, 0.68, 0.24), patches), isFar * 0.72);
  tips = mix(tips, vec3(0.62, 0.28, 0.6), heather * 0.72);
  soil = mix(soil, vec3(0.15, 0.13, 0.06), heather * 0.6);
  tips = mix(tips, mix(vec3(0.5, 0.42, 0.12), vec3(0.62, 0.5, 0.16), patches), uAutumn * 0.62);
  soil = mix(soil, vec3(0.13, 0.12, 0.04), uAutumn * 0.45);
  return mix(soil, tips, up);
}
`;
