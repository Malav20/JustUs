// What the land looks like in the north: bare rock where it is steep, by the water and high up, and sand at the beach.
// Rocks and cliffs that Blender made have the same look.

import * as THREE from "three";
import { patched } from "../car/looks";
import { SEA } from "../rules/coast.ts";
import { SHORE } from "../rules/shore-map.ts";
import { streetLight, type CityLight } from "./city-look";
import type { GroundPictures } from "./ground-look";

export const SHORE_AT = /* glsl */ `
  uniform sampler2D uShore;
  /** Metres from the water (negative in it), how sandy it is, and the height of the ground. */
  vec3 shoreAt(vec2 xz) {
    vec3 code = textureLod(uShore, vec2((xz.x - ${SHORE.x.toFixed(1)}) / ${(SHORE.wide * SHORE.step).toFixed(1)}, 1.0 - (xz.y - ${SHORE.z.toFixed(1)}) / ${(SHORE.deep * SHORE.step).toFixed(1)}), 0.0).rgb;
    return vec3(mix(${SHORE.inland[0].toFixed(1)}, ${SHORE.inland[1].toFixed(1)}, code.r), code.g, mix(${SHORE.high[0].toFixed(1)}, ${SHORE.high[1].toFixed(1)}, code.b));
  }`;

/** The photo of rock from three sides, so that it isn't stretched on a cliff. Needs softNoise. */
const ROCK = /* glsl */ `
  uniform sampler2D uRock, uRockShape;
  /** dx, dy: how the place changes from pixel to pixel. bend: which way its bumps lean. */
  vec3 rockAt(vec3 spot, vec3 face, vec3 dx, vec3 dy, float away, out vec3 bend, out float rough) {
    vec3 share = pow(abs(face), vec3(5.0));
    share /= share.x + share.y + share.z;
    vec3 color = vec3(0.0);
    bend = vec3(0.0);
    rough = 0.0;
    float isFar = smoothstep(30.0, 160.0, away);
    for (int i = 0; i < 3; i++) {
      float part = i == 0 ? share.x : i == 1 ? share.y : share.z;
      if (part < 0.04) continue;
      vec2 at = i == 0 ? spot.zy : i == 1 ? vec2(spot.x, -spot.z) : spot.xy, ax = i == 0 ? dx.zy : i == 1 ? vec2(dx.x, -dx.z) : dx.xy, ay = i == 0 ? dy.zy : i == 1 ? vec2(dy.x, -dy.z) : dy.xy;
      vec3 one = textureGrad(uRock, at / 4.6, ax / 4.6, ay / 4.6).rgb, large = textureGrad(uRock, at.yx / 21.0 + 0.37, ax.yx / 21.0, ay.yx / 21.0).rgb;
      // The large picture gives the small one light and dark areas
      color += part * mix(one * (0.35 + 0.65 * dot(large, vec3(1.9))), large, isFar * 0.7);
      vec3 shape = textureGrad(uRockShape, at / 4.6, ax / 4.6, ay / 4.6).rgb;
      vec2 lean = (shape.rg * 2.0 - 1.0) * (1.0 - 0.6 * isFar);
      bend += part * (i == 0 ? vec3(0.0, lean.y, lean.x) : i == 1 ? vec3(lean.x, 0.0, -lean.y) : vec3(lean.x, lean.y, 0.0));
      rough += part * shape.b;
    }
    // Beds of different stone, lying a little askew
    float bed = mix(0.5, softNoise(vec2((spot.y + spot.x * 0.11 + 3.0 * softNoise(spot.xz * 0.03)) * 0.62, 3.0)), 1.0 - 0.75 * smoothstep(90.0, 380.0, away)), stain = softNoise(vec2((spot.x + spot.z) * 0.35, spot.y * 0.045));
    color *= (0.68 + 0.62 * bed) * mix(vec3(1.0), vec3(0.62, 0.6, 0.57), smoothstep(0.55, 0.85, stain) * (1.0 - face.y));
    color = mix(color, dot(color, vec3(0.34)) * vec3(1.02, 1.0, 0.95), 0.35 + 0.4 * softNoise(spot.xz * 0.045 + 7.0));
    // Lichen and moss on what faces the sky
    color = mix(color, vec3(0.085, 0.1, 0.035), smoothstep(0.5, 0.95, face.y) * smoothstep(0.5, 0.8, softNoise(spot.xz * 0.9) * 0.6 + softNoise(spot.xz * 4.1) * 0.4) * 0.7 * smoothstep(2.5, 6.0, spot.y - (${SEA.toFixed(1)})));
    // Wet and dark at the water, with weed on it
    float wet = 1.0 - smoothstep(0.5, 2.6, spot.y - (${SEA.toFixed(1)}) + 1.4 * softNoise(spot.xz * 0.4));
    color *= mix(1.0, 0.36, wet);
    color = mix(color, vec3(0.018, 0.022, 0.008), (1.0 - smoothstep(0.1, 0.9, spot.y - (${SEA.toFixed(1)}))) * 0.6);
    rough = mix(0.7 + 0.3 * rough, 0.38, wet);
    return color;
  }`;

/** For groundMaterial: the functions, and what to do after the meadow was painted. */
export const WILD = {
  functions: `${SHORE_AT}\n${ROCK}\nuniform sampler2D uSand, uSandShape;`,
  paint: /* glsl */ `
  vec3 dx0 = dFdx(vSpot), dy0 = dFdy(vSpot), face0 = inverseTransformDirection(normalize(vNormal), viewMatrix), shore = shoreAt(vSpot.xz);
  float n1 = softNoise(spot * 0.07), n2 = softNoise(spot * 0.41), n3 = softNoise(spot * 2.3), up0 = vSpot.y - (${SEA.toFixed(1)}), steep = 1.0 - face0.y;
  float sandy = smoothstep(0.35, 0.6, shore.y) * (1.0 - smoothstep(40.0, 54.0, shore.x + (n1 - 0.5) * 24.0 + (n2 - 0.5) * 16.0 + (n3 - 0.5) * 9.0));
  float rocky = smoothstep(0.15, 0.26, steep + (n2 - 0.5) * 0.12 + (n3 - 0.5) * 0.07);
  rocky = max(rocky, smoothstep(0.35, 0.65, (1.0 - smoothstep(0.35, 0.6, shore.y)) * (1.0 - smoothstep(12.0, 28.0, shore.x + (n2 - 0.5) * 18.0)) + (n3 - 0.5) * 0.4));
  // High up it breaks through the grass, in tongues that run downhill
  float n0 = softNoise(spot * 0.016) * 0.6 + softNoise(spot * 0.047 + 5.0) * 0.4;
  rocky = max(rocky, smoothstep(95.0, 175.0, up0 + (n0 - 0.5) * 110.0) * smoothstep(0.3, 0.55, n0 * 0.45 + n1 * 0.25 + n2 * 0.3));
  ground = coast0(spot, ground);
  // Heather and dry grass on the mountain
  ground = mix(ground, ground * vec3(1.35, 0.95, 0.75), smoothstep(45.0, 110.0, up0) * smoothstep(0.4, 0.7, n1 * 0.6 + n2 * 0.4) * 0.7);
  wet0 = 0.0;
  if (sandy > 0.01) {
    vec2 at = spot / 2.6;
    vec3 sand = mix(textureGrad(uSand, at, vec2(dx0.x, -dx0.z) / 2.6, vec2(dy0.x, -dy0.z) / 2.6).rgb, textureGrad(uSand, at.yx / 6.0, vec2(dx0.x, -dx0.z).yx / 15.6, vec2(dy0.x, -dy0.z).yx / 15.6).rgb, isFar * 0.7);
    vec3 sandShape = textureGrad(uSandShape, at, vec2(dx0.x, -dx0.z) / 2.6, vec2(dy0.x, -dy0.z) / 2.6).rgb;
    // Ripples that the wind has left
    float ripple = sin((spot.y + 2.5 * softNoise(spot * 0.5)) * 9.0) * (1.0 - smoothstep(12.0, 45.0, away)) * smoothstep(1.3, 2.2, up0);
    sand *= 0.86 + 0.2 * n1 + 0.1 * n3 + 0.04 * ripple;
    // Weed and shells along the last high tide
    float line0 = 1.0 - smoothstep(0.0, 0.22, abs(up0 - 1.15 - (n1 - 0.5) * 0.6 - (n2 - 0.5) * 0.25));
    sand = mix(sand, vec3(0.05, 0.045, 0.025), line0 * smoothstep(0.52, 0.75, softNoise(spot * 6.0) * 0.6 + n3 * 0.4) * 0.75);
    wet0 = (1.0 - smoothstep(0.3, 0.85, up0 + (n1 - 0.5) * 0.35)) * sandy;
    sand *= mix(1.0, 0.42, wet0);
    ground = mix(ground, sand, sandy);
    rough = mix(rough, mix(0.95, 0.24, wet0), sandy);
    bend0 = mix(bend0, vec3(sandShape.r * 2.0 - 1.0, 0.0, 1.0 - sandShape.g * 2.0) * (1.0 - 0.8 * wet0) * (1.0 - isFar * 0.7) + vec3(0.0, 0.0, cos((spot.y + 2.5 * softNoise(spot * 0.5)) * 9.0)) * 0.12 * (1.0 - smoothstep(12.0, 45.0, away)) * smoothstep(1.3, 2.2, up0), sandy);
  }
  if (rocky > 0.01) {
    vec3 rockBend; float rockRough;
    vec3 stone = rockAt(vSpot, face0, dx0, dy0, away, rockBend, rockRough);
    ground = mix(ground, stone, rocky);
    rough = mix(rough, rockRough, rocky);
    bend0 = mix(bend0, rockBend * 1.25, rocky);
  }`,
  /** How much it mirrors: wet sand more than grass. */
  shine: "mix(0.35, 1.0, wet0)",
};

export interface WildPictures { rock: GroundPictures; sand: GroundPictures; shore: THREE.Texture }
export const wildUniforms = ({ rock, sand, shore }: WildPictures) => ({ uShore: { value: shore }, uRock: { value: rock.color }, uRockShape: { value: rock.shape }, uSand: { value: sand.color }, uSandShape: { value: sand.shape } });

/** Boulders and cliffs. */
export function rockLook({ rock }: WildPictures, light: CityLight, noise: string): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), "wild rock", (shader) => {
    streetLight(shader, light);
    Object.assign(shader.uniforms, { uRock: { value: rock.color }, uRockShape: { value: rock.shape } });
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${noise}\n${ROCK}`)
      .replace("#include <map_fragment>", /* glsl */ `
        vec3 rockBend; float rockRough;
        diffuseColor.rgb = rockAt(vSpot, normalize(vOut), dFdx(vSpot), dFdy(vSpot), length(vViewPosition), rockBend, rockRough);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rockRough;")
      .replace("#include <normal_fragment_maps>", "normal = normalize(normal + (viewMatrix * vec4(rockBend * 1.25, 0.0)).xyz);");
  });
}
