// The meadow: tall grass, poppies and sage, cut out of photos (models/world/meadow.py).
// Like world/grass.ts it uses the same few plants over and over round whoever is looking.

import * as THREE from "three";
import type { Grass } from "../grass";
import { THIN } from "../../render/through";
import { LAND_SHADER, type LandMaps } from "../maps";
import type { Sky } from "../sky";
import { mattMaterial, withoutReflections } from "../snow";
import type { RealWorld } from "./assets";
import { realLook } from "./mode";
import { MEADOW } from "./land";
import { growPoppies } from "./poppies";

/** How wide and high the sixteen pictures are in metres, as meadow.py prints them. */
const SIZES = [[0.95, 0.52], [0.95, 0.52], [0.95, 0.46], [0.95, 0.6], [0.8, 0.78], [0.8, 0.72], [0.7, 0.82], [0.9, 0.4], [0.86, 0.8], [0.8, 0.86], [0.8, 0.84], [0.7, 0.88], [0.6, 0.8], [0.6, 0.8], [0.7, 0.34], [0.8, 0.36]];

/** Cards that stand round one root and lean outwards a little, so that they also cover the ground from above. */
function clump(cards: number, rows: number): THREE.InstancedBufferGeometry {
  const points: number[] = [], which: number[] = [], index: number[] = [];
  for (let card = 0; card < cards; card++) {
    const first = points.length / 3;
    for (let row = 0; row <= rows; row++) {
      points.push(-0.5, row / rows, 0, 0.5, row / rows, 0);
      which.push(card, card);
      if (row) {
        const v = first + row * 2;
        index.push(v - 2, v - 1, v, v, v - 1, v + 1);
      }
    }
  }
  const shape = new THREE.InstancedBufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  shape.setAttribute("normal", new THREE.Float32BufferAttribute(points.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  shape.setAttribute("card", new THREE.Float32BufferAttribute(which, 1));
  shape.setIndex(index);
  return shape;
}

interface Layer {
  cards: number;
  rows: number;
  /** Metres across, and how many clumps grow on a square metre. */
  patch: number;
  density: number;
  /** GLSL that picks one of the pictures, and how large it is. It may use: spot, nature, dry, luck (vec4). */
  pick: string;
}

/** For vertex shaders: where the clump with this seed stands, and what grows there. Needs LAND_SHADER, MEADOW and the uniforms uCenter and uPatch. */
export const MEADOW_SPOT = /* glsl */ `
          vec2 at = uCenter.xz + mod(seed.xy - uCenter.xz + uPatch * 0.5, uPatch) - uPatch * 0.5;
          vec3 spot = vec3(at.x, landHeight(at), at.y);
          float far = length(at - uCenter.xz) / (uPatch * 0.5), toLens = distance(cameraPosition, spot);
          vec4 nature = landNature(at);`;
/** It thins out and gets shorter towards paths and sand, in the wood and on rock. */
export const MEADOW_GROWS = /* glsl */ `
          float slope = length(vec2(landHeight(at + vec2(0.7, 0.0)) - spot.y, landHeight(at + vec2(0.0, 0.7)) - spot.y)) / 0.7;
          float grows = smoothstep(0.52 - 0.34 * seed.w, 0.1, nature.r) * smoothstep(0.5, 0.25, nature.g) * smoothstep(0.55, 0.95, spot.y) * smoothstep(0.85, 0.55, slope);
          grows *= mix(1.0, 0.55 * step(0.5 + 0.5 * uSnow, seed.z), step(0.3, nature.b)) * mix(1.0, 0.75 * step(0.3, fract(seed.z * 17.0)), uSnow);`;
/** Gusts run over the meadow in waves, and every clump trembles on its own. */
export const MEADOW_WIND = /* glsl */ `
          float wave = sin(at.x * 0.23 + at.y * 0.31 - uTime * 1.25) * 0.6 + sin(at.x * 0.71 - at.y * 0.4 - uTime * 2.3) * 0.4;
          float gust = landNoise(at * 0.08 - vec2(0.31, 0.18) * uTime);
          wave *= 0.25 + 1.45 * gust;
          vec2 wind = vec2(0.82, 0.5) * (0.1 + 0.13 * wave) + vec2(sin(uTime * 3.7 + seed.z * 40.0), cos(uTime * 3.1 + seed.w * 40.0)) * 0.018;`;
/** Poppies grow in drifts. */
export const POPPY_DRIFT = "landNoise(spot.xz * 0.075 + 40.0) * 0.75 + landNoise(spot.xz * 0.34 + 8.0) * 0.4 + 0.2 * nature.a";

const GRASS = /* glsl */ `
  float wish = dry * 0.75 + luck.x * 0.5 + 0.12 * lush;
  float cell = wish < 0.42 ? (luck.y < 0.4 ? 1.0 : luck.y < 0.75 ? 15.0 : 2.0) : wish < 0.72 ? (luck.y < 0.4 ? 0.0 : luck.y < 0.7 ? 2.0 : 3.0) : wish < 0.98 ? (luck.y < 0.5 ? 3.0 : luck.y < 0.8 ? 5.0 : 7.0) : (luck.y < 0.4 ? 4.0 : luck.y < 0.75 ? 5.0 : 6.0);
  float size = (0.62 + 0.42 * luck.z) * (0.62 + 0.52 * lush);`;

const FLOWERS = /* glsl */ `
  // Poppies grow in drifts, sage in others
  float drift = ${POPPY_DRIFT};
  float sage = landNoise(spot.xz * 0.09 + 90.0) * 0.8 + landNoise(spot.xz * 0.4) * 0.35;
  bool isSage = luck.x < 0.3;
  float cell = isSage ? 12.0 + step(0.5, luck.y) : 8.0 + floor(luck.y * 3.99);
  float size = (isSage ? 0.72 : 0.7) + 0.26 * luck.z;
  size *= isSage ? step(0.71 - 0.18 * luck.w, sage) : step(0.68 - 0.22 * luck.w, drift);
  size *= (1.0 - nature.b) * step(uSnow, 0.5) * (1.0 - 0.75 * uAutumn * step(0.3, luck.w));`;

export function growMeadow(scene: THREE.Scene, maps: LandMaps, sky: Sky, real: RealWorld, density = 1): Grass {
  const shared = {
    ...maps.uniforms, uSnow: sky.uniforms.uSnow, uAutumn: sky.uniforms.uAutumn, uTime: { value: 0 },
    uPaws: { value: new THREE.Vector3() }, uPlants: { value: real.meadow }, uSizes: { value: SIZES.map(([x, y]) => new THREE.Vector2(x, y)) },
  };
  const layers: Layer[] = [
    { cards: 3, rows: realLook.isLight ? 2 : 3, patch: 24, density: 8.5, pick: GRASS },
    { cards: 2, rows: realLook.isLight ? 1 : 2, patch: 84, density: realLook.isLight ? 2.1 : 2.6, pick: `${GRASS}\n size *= 1.3;` },
    { cards: 2, rows: realLook.isLight ? 2 : 3, patch: 56, density: 1.5, pick: realLook.isLight ? FLOWERS : `${FLOWERS}\n  size *= isSage ? 1.0 : smoothstep(3.5, 7.0, toLens); // see poppies.ts` },
  ];
  const meshes = layers.map(({ cards, rows, patch, density: perMetre, pick }, layer) => {
    const count = Math.round(patch * patch * perMetre * density);
    const shape = clump(cards, rows);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) seeds.set([Math.random() * patch, Math.random() * patch, Math.random(), Math.random()], i * 4);
    const sown = new THREE.InstancedBufferAttribute(seeds.slice(), 4).setUsage(THREE.DynamicDrawUsage);
    shape.setAttribute("seed", sown);
    shape.instanceCount = count;
    const middle = { value: new THREE.Vector3() };
    const material = mattMaterial({ FEW_SHADOWS: "", ...THIN });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared, { uCenter: middle, uPatch: { value: patch } });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", /* glsl */ `#include <common>
          ${LAND_SHADER}
          ${MEADOW}
          uniform vec3 uCenter, uPaws;
          uniform float uTime, uPatch;
          uniform vec2 uSizes[16];
          attribute vec4 seed;
          attribute float card;
          varying vec2 vOn;
          varying vec4 vLook; // which picture, how dry, how high up, how far away`)
        .replace("#include <begin_vertex>", /* glsl */ `
          ${MEADOW_SPOT}
          float shown = smoothstep(0.75, 2.1, toLens) * (1.0 - smoothstep(0.7, 0.98, far + 0.16 * (seed.w - 0.5)));
          float dry = meadowDry(at), lush = landNoise(at * 0.55 + 3.0);
          vec4 luck = fract(vec4(seed.z * 7.13 + card * 0.391, seed.w * 5.77 + card * 0.617, seed.z * 31.7 + card * 0.23, seed.w * 13.1));
          ${pick}
          ${MEADOW_GROWS}
          size *= shown * grows;
          vec2 metres = uSizes[int(cell)] * size;
          float turn = seed.z * 6.2832 + card * ${(Math.PI / cards).toFixed(4)} + 0.5 * (luck.w - 0.5);
          vec3 across = vec3(cos(turn), 0.0, sin(turn)), out1 = vec3(-across.z, 0.0, across.x) * (luck.w < 0.5 ? -1.0 : 1.0);
          float up = position.y, curve = up * up;
          ${MEADOW_WIND}
          vec2 bend = (out1.xz * (0.13 + 0.16 * luck.z) + wind) * metres.y;
          vec2 away = at - uPaws.xz;
          float pressed = smoothstep(0.95, 0.24, length(away)) * smoothstep(0.9, 0.3, abs(uPaws.y - spot.y));
          bend += normalize(away + 0.001) * pressed * 0.3;
          metres.y *= 1.0 - 0.68 * pressed;
          vec3 transformed = spot + across * position.x * metres.x + vec3(0.0, up * metres.y - 0.02, 0.0);
          transformed.xz += bend * curve + out1.xz * 0.12 * metres.x * (1.0 - up);
          vec2 inCell = vec2(luck.z < 0.5 ? position.x + 0.5 : 0.5 - position.x, up);
          vOn = (vec2(mod(cell, 4.0), 3.0 - floor(cell / 4.0)) + clamp(inCell, 0.012, 0.988)) / 4.0;
          vLook = vec4(cell, dry, up, toLens);`);
      // Every clump is a little out of step with the edge of a shadow, or it would be cut in two
      shader.vertexShader = shader.vertexShader.replace("#include <shadowmap_vertex>", /* glsl */ `
          vec4 inPlace = worldPosition;
          worldPosition.xz += (fract(seed.zw * 91.7 + card * 0.37) - 0.5) * 0.42;
          #include <shadowmap_vertex>
          worldPosition = inPlace;`);
      shader.fragmentShader = withoutReflections(shader.fragmentShader)
        .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace(/directionalLightShadow\.shadowRadius/g, "(directionalLightShadow.shadowRadius * 2.4)"))
        .replace("#include <common>", /* glsl */ `#include <common>
          uniform sampler2D uPlants;
          uniform float uSnow, uAutumn;
          varying vec2 vOn;
          varying vec4 vLook;`)
        .replace("#include <color_fragment>", /* glsl */ `
          vec4 seen = texture2D(uPlants, vOn);
          // Small copies lose thin blades: far away they count for more
          vec2 dx = dFdx(vOn * 2048.0), dy = dFdy(vOn * 2048.0);
          float cover = seen.a * (1.0 + 0.24 * max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))));
          // Feather the rectangular base and sides where a clump meets the soil.
          vec2 border = fract(vOn * 4.0);
          cover *= mix(smoothstep(0.0, 0.14, min(border.x, 1.0 - border.x)) * smoothstep(0.0, 0.12, vLook.z), 1.0, smoothstep(4.0, 12.0, vLook.w));
          diffuseColor.a = clamp((cover - 0.42) / max(fwidth(cover), 0.0001) + 0.5, 0.0, 1.0);
          if (diffuseColor.a < 0.12) discard;
          bool isBloom = vLook.x > 7.5 && vLook.x < 13.5;
          vec3 plant = seen.rgb;
          float isPetal = isBloom ? smoothstep(0.02, 0.1, max(plant.r, plant.b) - plant.g) : 0.0;
          vec3 tint = mix(vec3(0.62, 0.8, 0.62), vec3(0.88, 0.89, 0.72), vLook.y);
          tint = mix(tint, vec3(1.5, 0.95, 0.6), uAutumn * 0.7);
          plant = mix(vec3(dot(plant, vec3(0.3, 0.6, 0.1))), plant, mix(0.78, 0.86, isPetal)); // fields are paler than single plants
          plant *= mix(1.0, 0.76, isPetal);
          plant *= mix(tint, vec3(1.15), isPetal);
          // The sun shines through blades and petals, but not where they stand close together
          airThin = vec4(plant * mix(vec3(1.3, 1.25, 0.5), vec3(1.5, 0.8, 0.6), isPetal), mix(1.0, 1.7, isPetal) * vLook.z * (1.0 - uSnow * 0.7));
          airThinLoose = 1.0;
          plant = mix(plant, vec3(0.86, 0.91, 0.98), uSnow * smoothstep(0.15, 0.9, vLook.z) * 0.62);
          // Dense roots receive less skylight than the sunlit tips.
          diffuseColor.rgb = plant * mix(0.57, 1.04, smoothstep(0.0, 0.78, vLook.z));`)
        .replace("#include <normal_fragment_begin>", /* glsl */ `
          // Blades stand in all directions: low light catches them where it would only graze the ground
          vec3 normal = normalize((viewMatrix * vec4(normalize(vec3(0.0, 0.75, 0.0) + uAirSun * 0.75), 0.0)).xyz);
          vec3 nonPerturbedNormal = normal;`);
    };
    // So that each layer gets a program of its own: three.js compares only the text of the hook above
    material.customProgramCacheKey = () => `meadow ${layer}`;
    const mesh = new THREE.Mesh(shape, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = -1; // before the ground, most of which it hides
    scene.add(mesh);
    return { mesh, middle, patch, seeds, sown };
  });

  /**
   * Puts the clumps in order, the nearest first, so that the graphics card need not colour what they
   * hide, and leaves out those behind you. Rings are exact enough, and much faster than sorting.
   */
  const RINGS = 48;
  const ends = new Uint32Array(RINGS + 1), ringOf = new Uint8Array(Math.max(...meshes.map(({ seeds }) => seeds.length / 4)));
  const arrange = ({ mesh, middle, patch, seeds, sown }: (typeof meshes)[number], eye: THREE.Vector3, wide: number) => {
    const { x: mx, z: mz } = middle.value, half = patch / 2;
    ends.fill(0);
    for (let i = 0; i < seeds.length / 4; i++) {
      const wrap = (seed: number, center: number) => ((((seed - center + half) % patch) + patch) % patch) - half;
      const fx = wrap(seeds[i * 4], mx), fz = wrap(seeds[i * 4 + 1], mz);
      const dx = mx + fx - eye.x, dz = mz + fz - eye.z, away = Math.hypot(dx, dz);
      const isShown = Math.hypot(fx, fz) < half * 1.08 && (away < 4 || dx * ahead.x + dz * ahead.z > away * wide - 3);
      ringOf[i] = isShown ? Math.min(RINGS - 1, Math.floor((away / patch) * RINGS)) : 255;
      if (isShown) ends[ringOf[i] + 1]++;
    }
    for (let r = 0; r < RINGS; r++) ends[r + 1] += ends[r];
    const count = ends[RINGS], to = sown.array;
    for (let i = 0; i < seeds.length / 4; i++) {
      if (ringOf[i] === 255) continue;
      const at = ends[ringOf[i]]++ * 4;
      for (let k = 0; k < 4; k++) to[at + k] = seeds[i * 4 + k];
    }
    mesh.geometry.instanceCount = count;
    sown.clearUpdateRanges();
    sown.addUpdateRange(0, count * 4);
    sown.needsUpdate = true;
  };
  const poppies = realLook.isLight ? null : growPoppies(scene, shared);
  const arrangedAt = new THREE.Vector3(Infinity, 0, 0), arrangedTo = new THREE.Vector3();

  const ahead = new THREE.Vector3();
  return {
    update(time, center, camera) {
      shared.uTime.value = time;
      shared.uPaws.value.copy(center);
      // Most of it grows where you look
      camera.getWorldDirection(ahead).setY(0).normalize();
      poppies?.update(camera.position, ahead);
      for (const { middle, patch } of meshes) middle.value.copy(camera.position).addScaledVector(ahead, patch * 0.33);
      if (camera.position.distanceTo(arrangedAt) < 0.8 && ahead.dot(arrangedTo) > 0.996) return;
      arrangedAt.copy(camera.position);
      arrangedTo.copy(ahead);
      const { fov, aspect } = camera as THREE.PerspectiveCamera;
      const side = Math.atan(Math.tan((fov * Math.PI) / 360) * aspect) + 0.2; // a little more than you see, for turning
      for (const layer of meshes) arrange(layer, camera.position, Math.cos(side));
    },
    dispose() {
      poppies?.dispose();
      for (const { mesh } of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
