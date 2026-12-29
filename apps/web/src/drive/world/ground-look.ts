// What the ground looks like: photographed asphalt, grass and gravel, laid over the land by place, so
// that they need no matching up. Large soft patches hide that the photos repeat.

import * as THREE from "three";
import { LAND_LIGHT, addLandLight, type LandLight } from "./land-light";

export interface GroundPictures { color: THREE.Texture; shape: THREE.Texture }
export type GroundName = "asphalt" | "grass" | "gravel" | "concrete";
export type GroundSet = Record<GroundName, GroundPictures>;

export const NOISE = /* glsl */ `
  float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float softNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }`;

/** The colour of a meadow: fresh and dry patches. The tufts of grass.ts use it too. */
export const FIELD = /* glsl */ `
  vec3 field0(vec2 spot, vec3 ground) {
    float patches = softNoise(spot * 0.021) * 0.6 + softNoise(spot * 0.09) * 0.4;
    float dry = smoothstep(0.45, 0.85, softNoise(spot * 0.013 + 40.0) * 0.65 + softNoise(spot * 0.17) * 0.35);
    ground *= 0.78 + 0.5 * patches;
    return mix(ground, dot(ground, vec3(0.3, 0.6, 0.1)) * vec3(1.65, 1.35, 0.55), dry * 0.55);
  }`;

interface Look {
  light: LandLight;
  pictures: GroundPictures;
  /** Metres that one photo covers. */
  size: number;
  /** How strongly its bumps show. */
  bumps: number;
  /** Changes "ground" (its colour) and "rough". Has vSpot, vPlace, away and softNoise. */
  paint?: string;
  hasPlace?: boolean;
  shine?: number;
}

/** offset: how far to lift it towards the eye, for things that lie flat on others. */
export function groundMaterial({ pictures, size, bumps, paint = "", hasPlace, light, shine = 1 }: Look, offset = 0): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, polygonOffset: offset > 0, polygonOffsetFactor: -offset, polygonOffsetUnits: -offset * 24 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uColor: { value: pictures.color }, uShape: { value: pictures.shape }, uWoods: { value: light.pictures.woods } });
    shader.vertexShader = `varying vec3 vSpot;\n${hasPlace ? "attribute vec3 place;\nvarying vec3 vPlace;\n" : ""}${shader.vertexShader}`
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>\nvSpot = (modelMatrix * vec4(transformed, 1.0)).xyz;${hasPlace ? "\nvPlace = place;" : ""}`);
    shader.fragmentShader = `varying vec3 vSpot;\n${hasPlace ? "varying vec3 vPlace;\n" : ""}uniform sampler2D uColor, uShape, uWoods;\n${NOISE}\n${FIELD}\n${LAND_LIGHT}\n${shader.fragmentShader}`
      .replace("#include <map_fragment>", /* glsl */ `
        vec2 spot = vec2(vSpot.x, -vSpot.z);
        float away = length(vViewPosition);
        vec2 uvNear = spot / ${size.toFixed(2)}, uvFar = mat2(0.8, 0.6, -0.6, 0.8) * spot / ${(size * 5.3).toFixed(2)};
        float isFar = smoothstep(${(size * 5).toFixed(1)}, ${(size * 30).toFixed(1)}, away);
        vec3 ground = mix(texture2D(uColor, uvNear).rgb, texture2D(uColor, uvFar).rgb, isFar * 0.75);
        vec3 shape = texture2D(uShape, uvNear).rgb;
        float rough = shape.b;
        ${paint}
        diffuseColor.rgb = ground;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(rough, 0.05, 1.0);")
      .replace("#include <normal_fragment_maps>", /* glsl */ `
        vec2 lean = (shape.rg * 2.0 - 1.0) * ${bumps.toFixed(2)} * (1.0 - isFar * 0.7);
        normal = normalize(normal + (viewMatrix * vec4(lean.x, 0.0, -lean.y, 0.0)).xyz);`);
    addLandLight(shader, light, THREE.ShaderChunk.lights_fragment_begin, shine);
  };
  // Materials with other paint are other programs
  material.customProgramCacheKey = () => `ground ${shine} ${size} ${bumps} ${hasPlace} ${paint}`;
  return material;
}

export const GRASS_PAINT = /* glsl */ `
  ground = field0(spot, ground);
  rough = 0.9 + 0.1 * rough;
  // Under trees: old leaves, needles and moss
  float woods = texture2D(uLandMore, landAt(vSpot)).g;
  woods = smoothstep(0.25, 0.75, woods + 0.45 * (softNoise(spot * 0.7) * 0.6 + softNoise(spot * 2.9) * 0.4) - 0.2);
  vec3 litter = mix(texture2D(uWoods, spot / 2.7).rgb, texture2D(uWoods, spot.yx / 13.0).rgb, isFar * 0.75) * vec3(0.36, 0.34, 0.3);
  litter = mix(litter, vec3(0.05, 0.075, 0.018), 0.65 * smoothstep(0.45, 0.8, softNoise(spot * 0.31 + 9.0) * 0.6 + softNoise(spot * 1.3) * 0.4));
  ground = mix(ground, litter, woods);`;

export const GRAVEL_PAINT = /* glsl */ `
  // Raked, with an uneven edge
  ground *= 0.86 + 0.2 * softNoise(spot * 0.3) + 0.06 * sin(vPlace.y * 14.0) * (1.0 - isFar);
  rough = 0.95;`;

/** Asphalt that has been driven on: patches, seams, and a dark line of rubber through the bends. */
const WORN = /* glsl */ `
  float patches = softNoise(spot * 0.05) * 0.55 + softNoise(spot * 0.33) * 0.3 + softNoise(spot * 1.7) * 0.15;
  ground *= 0.82 + 0.36 * patches;
  rough = clamp(0.62 + 0.3 * rough - 0.1 * patches, 0.0, 1.0);`;

export const PAD_PAINT = `${WORN}
  vec2 slab = abs(fract(spot / 12.0) - 0.5) * 12.0;
  float seam = smoothstep(5.96, 5.985, max(slab.x, slab.y));
  ground *= 1.0 - 0.45 * seam;`;

/** place: metres along, metres across, half the width. aLine is where the cars drive. */
export const roadPaint = (isTrack: boolean, start = -1) => `${WORN}
  float across = vPlace.y, half0 = vPlace.z, edge = half0 - abs(across);
  float fine = max(fwidth(across), 0.004);
  float worn = smoothstep(0.16, 0.42, softNoise(spot * 3.1) * 0.5 + softNoise(spot * 11.0) * 0.5);
  ${isTrack ? /* glsl */ `
  float line = exp(-pow((across - vLine) / 2.1, 2.0));
  ground *= 1.0 - line * (0.30 + 0.12 * softNoise(vec2(across * 6.0, vPlace.x * 0.08)));
  rough -= 0.10 * line;` : /* glsl */ `
  float dash = (1.0 - smoothstep(0.075, 0.075 + fine, abs(across))) * step(fract(vPlace.x / 9.0), 0.45);
  ground = mix(ground, vec3(0.62), dash * worn);`}
  float seam = 1.0 - smoothstep(0.0, 0.025 + fine, abs(across - 0.12));
  ground *= 1.0 - 0.35 * seam * (1.0 - isFar);
  float white = smoothstep(0.2 - fine, 0.2, edge) * (1.0 - smoothstep(0.36, 0.36 + fine, edge));
  ground = mix(ground, vec3(0.66, 0.66, 0.63), white * (0.35 + 0.65 * worn));
  ${start < 0 ? "" : /* glsl */ `
  // The start: a chequered line, and boxes for the cars, left and right in turn
  float before = ${start.toFixed(2)} - vPlace.x;
  float along0 = max(fwidth(vPlace.x), 0.004);
  if (before > -1.2 && before < 100.0 && edge > 0.36) {
    vec2 square = floor(vec2(before, across) / 0.6);
    float line0 = smoothstep(-1.2 - along0, -1.2, before) * (1.0 - smoothstep(0.0, along0, before));
    ground = mix(ground, mix(vec3(0.68), vec3(0.035), mod(square.x + square.y, 2.0)), line0 * (0.45 + 0.55 * worn) * (1.0 - 0.5 * isFar) + 0.0);
    float row = floor((before - 4.0) / 8.0), inRow = before - 4.0 - row * 8.0;
    float middle = mod(row, 2.0) < 0.5 ? -2.7 : 2.7, sideways = abs(across - middle);
    if (row >= 0.0 && row < 12.0) {
      float front = (1.0 - smoothstep(0.14, 0.14 + along0, inRow)) * (1.0 - smoothstep(1.35, 1.35 + fine, sideways));
      float arms = smoothstep(1.2 - fine, 1.2, sideways) * (1.0 - smoothstep(1.35, 1.35 + fine, sideways)) * (1.0 - smoothstep(1.0, 1.0 + along0, inRow));
      float box = max(front, arms) * (0.4 + 0.6 * worn);
      ground = mix(ground, vec3(0.66), box);
      white = max(white, box);
    }
  }`}
  rough = mix(rough, 0.6, white);`;

export const KERB_PAINT = /* glsl */ `
  float block = fract(vPlace.x / 2.4), wide = fwidth(vPlace.x / 2.4);
  float isRed = smoothstep(0.5 - wide, 0.5, block) * (1.0 - smoothstep(1.0 - wide, 1.0, block));
  float dirt = softNoise(spot * 2.3) * 0.6 + softNoise(spot * 9.0) * 0.4;
  float shade = dot(ground, vec3(1.15));
  ground = mix(vec3(0.62, 0.61, 0.58), vec3(0.42, 0.028, 0.022), isRed) * (0.55 + 0.5 * shade + 0.3 * dirt);
  rough = 0.5 + 0.25 * dirt;`;

/** The line the cars drive needs a number of its own at every corner of the mesh. */
export function withLine(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.vertexShader = `attribute float line;\nvarying float vLine;\n${shader.vertexShader}`.replace("vPlace = place;", "vPlace = place; vLine = line;");
    shader.fragmentShader = `varying float vLine;\n${shader.fragmentShader}`;
  };
  return material;
}
