// Builds the body of a stand-in car from its outline, and its paint, glass and lamps.

import * as THREE from "three";
import type { CarSpec } from "../rules/cars.ts";
import { OUTLINES, curveThrough } from "./outline.ts";

const POINTS = 7;
const ACROSS = 8; // steps between two of the seven points

export interface CarColors { uPaint: { value: THREE.Color }; uMetal: { value: number }; uLamps: { value: number }; uBrake: { value: number }; uInside: { value: number } }

export const makeColors = (): CarColors => ({ uPaint: { value: new THREE.Color(1, 1, 1) }, uMetal: { value: 0 }, uLamps: { value: 1 }, uBrake: { value: 0 }, uInside: { value: 0 } });

/** The shell, closed at the nose and tail. "level" says how high up a cross-section it is, see outline.ts. */
export function bodyGeometry(spec: CarSpec, sections: number): THREE.BufferGeometry {
  const outline = OUTLINES[spec.id];
  const read = Object.fromEntries((["wide", "shoulder", "top", "foot", "footHigh", "edge", "edgeHigh"] as const).map((key) => [key, curveThrough(outline[key])])) as Record<string, (z: number) => number>;
  const nose = spec.wheelbase / 2 + spec.frontOverhang, tail = nose - spec.length;
  const axles = [spec.wheelbase / 2, -spec.wheelbase / 2], tyres = [spec.front, spec.rear];
  const positions: number[] = [], levels: number[] = [], index: number[] = [];
  const row = (POINTS - 1) * ACROSS * 2 + 1;
  for (let i = 0; i <= sections; i++) {
    // Closer together at both ends, where the body curves most
    const t = i / sections, eased = 0.5 - 0.5 * Math.cos(Math.PI * t);
    const z = tail + (nose - tail) * (t * 0.35 + eased * 0.65);
    const w = read.wide(z), shoulder = read.shoulder(z);
    const ends = Math.min(1, Math.min(nose - z, z - tail) / 0.12);
    const low = 0.19 + 0.06 * (1 - ends);
    const points = [[w * 0.9, low], [w * 0.985, low + (shoulder - low) * 0.25], [w, low + (shoulder - low) * 0.62], [w * 0.972, shoulder], [read.foot(z), read.footHigh(z)], [read.edge(z), read.edgeHigh(z)], [0, read.top(z)]];
    // Mirrored at the middle of the roof, so that the curve is level there
    const all = [...points, ...points.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
    const at = (k: number, c: number) => (k < 0 ? 2 * all[0][c] - all[1][c] : k >= all.length ? 2 * all[all.length - 1][c] - all[all.length - 2][c] : all[k][c]);
    for (let k = 0; k < row; k++) {
      const s = k / ACROSS, j = Math.min(all.length - 2, Math.floor(s)), f = s - j;
      const curve = (c: number) => {
        const [a, b, d, e] = [at(j - 1, c), at(j, c), at(j + 1, c), at(j + 2, c)];
        return 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f * f * f);
      };
      let x = curve(0);
      const y = curve(1);
      // The wings stand out around the wheels
      axles.forEach((axle, n) => {
        const away = Math.hypot(z - axle, y - tyres[n].tyreRadius) - (tyres[n].tyreRadius + 0.045);
        x += Math.sign(x) * 0.022 * Math.exp(-((away - 0.02) ** 2) / 0.006) * (Math.abs(x) > 0.6 ? 1 : 0);
      });
      positions.push(x, y, z);
      levels.push(s <= POINTS - 1 ? s : 2 * (POINTS - 1) - s);
      if (i && k) {
        const b = i * row + k, a = b - row;
        index.push(a - 1, a, b - 1, a, b, b - 1);
      }
    }
  }
  // The flat ends
  for (const [first, isNose] of [[0, false], [sections * row, true]] as const) {
    const middle = positions.length / 3;
    positions.push(0, 0.45, isNose ? nose : tail);
    levels.push(2);
    for (let k = 0; k < row; k++) {
      const a = first + k, b = first + ((k + 1) % row); // the last one closes it along the bottom
      index.push(...(isNose ? [middle, a, b] : [middle, b, a]));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("level", new THREE.BufferAttribute(new Float32Array(levels), 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const HELPERS = /* glsl */ `
  varying vec3 vAt;
  varying float vLevel;
  uniform vec3 uPaint;
  uniform float uMetal, uLamps, uBrake, uInside;
  float glass, black, slats, cover, lamp, tail, gap;
  float in01(float from, float to, float value, float soft) { return smoothstep(from - soft, from + soft, value) * (1.0 - smoothstep(to - soft, to + soft, value)); }
  float line(float away, float wide) { float soft = fwidth(away); return 1.0 - smoothstep(wide * 0.5, wide * 0.5 + soft, abs(away)); }
  float frame(vec2 at, vec2 half0) {
    vec2 q = abs(at) - half0 + 0.09;
    return line(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.09, 0.006);
  }`;

function insertPaint(shader: THREE.WebGLProgramParametersWithUniforms, spec: CarSpec, colors: CarColors) {
  Object.assign(shader.uniforms, colors);
  shader.vertexShader = `attribute float level;\nvarying vec3 vAt;\nvarying float vLevel;\n${shader.vertexShader}`
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;\nvLevel = level;");
  const { wheelbase, front, rear } = spec;
  const arch = (z: number, r: number) => `length(vAt.zy - vec2(${z.toFixed(4)}, ${(r + 0.012).toFixed(4)})) < ${(r + 0.045).toFixed(4)}`;
  shader.fragmentShader = `${HELPERS}\n${shader.fragmentShader}`.replace("#include <map_fragment>", /* glsl */ `
    vec3 p = vAt;
    float side = abs(p.x), level = vLevel;
    glass = black = slats = cover = lamp = tail = gap = 0.0;
    if (side > 0.55 && (${arch(wheelbase / 2, front.tyreRadius)} || ${arch(-wheelbase / 2, rear.tyreRadius)})) discard;
    ${OUTLINES[spec.id].paint}`);
}

/** Paint, glass, plastic and lamps, all in one. */
export function bodyMaterial(spec: CarSpec, colors: CarColors, isRich: boolean): THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial {
  const look = { roughness: 0.4, metalness: 0 };
  const material = isRich ? new THREE.MeshPhysicalMaterial({ ...look, clearcoat: 1, clearcoatRoughness: 0.03 }) : new THREE.MeshStandardMaterial(look);
  material.onBeforeCompile = (shader) => {
    insertPaint(shader, spec, colors);
    shader.fragmentShader = shader.fragmentShader
      .replace(OUTLINES[spec.id].paint, /* glsl */ `${OUTLINES[spec.id].paint}
        if (uInside > 0.5 && glass * (1.0 - black) > 0.5) discard;
        float dark = max(max(glass, black), cover);
        // Flakes in the paint
        float flake = fract(sin(dot(floor(p.xy * 900.0) + floor(p.z * 900.0), vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb = uPaint * (1.0 + uMetal * (flake - 0.5) * 0.35);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006), glass);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012) * (1.0 - 0.75 * slats * step(0.5, fract(p.y * 42.0 + p.z * 24.0))), black);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.032, 0.036), cover * (1.0 - black));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.004, 0.003), clamp(tail * 2.0, 0.0, 1.0));
        diffuseColor.rgb *= 1.0 - 0.93 * gap;`)
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor = mix(mix(mix(${isRich ? 0.55 : 0.12}, ${isRich ? 0.32 : 0.2}, uMetal), 0.03, max(glass, cover)), 0.55, black);`)
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = uMetal * 0.85 * (1.0 - dark) * (1.0 - tail);")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += vec3(1.0, 0.98, 0.94) * lamp * 7.0 * uLamps + vec3(1.0, 0.018, 0.008) * tail * (0.9 * uLamps + 7.0 * uBrake);");
    if (isRich) shader.fragmentShader = shader.fragmentShader.replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - black * 0.85;");
  };
  material.customProgramCacheKey = () => `car ${spec.id} ${isRich}`;
  return material;
}

/** The inside of the shell, as the driver sees it. */
export function liningMaterial(spec: CarSpec, colors: CarColors): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.95, side: THREE.BackSide });
  material.onBeforeCompile = (shader) => {
    insertPaint(shader, spec, colors);
    shader.fragmentShader = shader.fragmentShader.replace(OUTLINES[spec.id].paint, `${OUTLINES[spec.id].paint}\nif (glass > 0.5) discard;`);
  };
  material.customProgramCacheKey = () => `lining ${spec.id}`;
  return material;
}
