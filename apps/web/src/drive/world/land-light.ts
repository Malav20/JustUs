// How much sun and sky each place on the land gets, with the shadows of all trees and buildings. Blender
// worked it out (models/drive/world/map.py). The live shadows only reach some way from the eye.

import type * as THREE from "three";

export interface LandPictures {
  /** Sunlight, over the whole land. */
  sun: THREE.Texture;
  /** Red: light from the sky. Green: how much a place is floor of the woods. */
  more: THREE.Texture;
  /** How high the grass grows, where the roads are. Not on phones. */
  grass: THREE.Texture | null;
  tufts: THREE.Texture | null;
  woods: THREE.Texture;
}

export interface LandLight {
  pictures: LandPictures;
  /** The middle of the land, and half its width. */
  x: number;
  z: number;
  reach: number;
  /** Metres from the eye where the live shadows end. */
  shadowReach: number;
}

type Shader = THREE.WebGLProgramParametersWithUniforms;

/** Before the rest of the fragment shader. Needs "vSpot", the place in the world. */
export const LAND_LIGHT = /* glsl */ `
  uniform sampler2D uLandSun, uLandMore;
  uniform vec4 uLand;
  vec2 landAt(vec3 spot) { return vec2(spot.x - uLand.z, uLand.w - spot.z) / (2.0 * uLand.x) + 0.5; }`;

/** shine: how much it mirrors. Blades of grass hide each other's shine. */
export function addLandLight(shader: Shader, { pictures, x, z, reach, shadowReach }: LandLight, chunk: string, shine: number | string = 1) {
  const much = typeof shine === "number" ? shine.toFixed(2) : shine;
  Object.assign(shader.uniforms, { uLandSun: { value: pictures.sun }, uLandMore: { value: pictures.more }, uLand: { value: [reach, shadowReach, x, z] } });
  const lights = chunk.replace("getSunLightInfo( sunLight, directLight );", /* glsl */ `getSunLightInfo( sunLight, directLight );
      directLight.color *= mix(1.0, texture2D(uLandSun, landAt(vSpot)).r, smoothstep(uLand.y * 0.72, uLand.y * 0.95, vViewPosition.z));`);
  if (lights === chunk) console.warn("Land: the light of three.js changed");
  shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_begin>", lights).replace("#include <aomap_fragment>", /* glsl */ `
    float skyLight = texture2D(uLandMore, landAt(vSpot)).r;
    reflectedLight.indirectDiffuse *= skyLight;
    reflectedLight.indirectSpecular *= skyLight * ${much};
    reflectedLight.directSpecular *= ${much};`);
}
