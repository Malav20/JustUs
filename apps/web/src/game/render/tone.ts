// How the light of the scene becomes the colours of a screen: AgX, as Blender does it, with its
// look of medium-high contrast. AgX alone is meant to be graded, and is flat and grey without a look.
// Phones draw with it directly, computers in the last step of the picture (finish.ts).

import * as THREE from "three";

/** What three.js itself has, with an empty place for a curve. */
const PLAIN = THREE.ShaderChunk.tonemapping_pars_fragment;
export const withCurve = (curve: string) => PLAIN.replace("vec3 CustomToneMapping( vec3 color ) { return color; }", curve);

/** For what is drawn straight onto the screen. The island and the car game can follow each other without a reload, so each says it when it starts. */
export function drawWith(curve: string) {
  THREE.ShaderChunk.tonemapping_pars_fragment = withCurve(curve);
}

/** Contrast round middle grey, how much colour is kept, and how bright the whole picture is. */
export const LOOK = { contrast: 1.24, saturation: 1.16, exposure: 0.92 };

const [LOW, HIGH] = [-12.47393, 4.026069]; // the range of AgX, in stops
const MIDDLE = (Math.log2(0.18) - LOW) / (HIGH - LOW);

// The same steps as in AgXToneMapping of three.js, which has no place for a look
export const TONE_CURVE = /* glsl */ `
vec3 CustomToneMapping(vec3 color) {
  const mat3 inset = mat3(
    vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
    vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
    vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 outset = mat3(
    vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
    vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
    vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  color = inset * (LINEAR_SRGB_TO_LINEAR_REC2020 * max(vec3(0.0), color * toneMappingExposure * ${LOOK.exposure.toFixed(3)}));
  color = (log2(max(color, vec3(1e-10))) - ${LOW.toFixed(5)}) / ${(HIGH - LOW).toFixed(5)};
  color = clamp((color - ${MIDDLE.toFixed(5)}) * ${LOOK.contrast.toFixed(3)} + ${MIDDLE.toFixed(5)}, 0.0, 1.0);
  color = agxDefaultContrastApprox(color);
  color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, ${LOOK.saturation.toFixed(3)});
  color = pow(max(vec3(0.0), outset * color), vec3(2.2));
  return clamp(LINEAR_REC2020_TO_LINEAR_SRGB * color, 0.0, 1.0);
}`;
