// Puts the pictures from surfaces.ts onto things: buildings, boats, furniture and hats. Every corner
// knows where it is on its own piece of wood or stone (grain), and how far it is to the edges of
// its side (face), so that edges look worn and round and not cut with a knife.

import * as THREE from "three";
import { letThrough } from "../../render/through";
import { PHOTO_METRES } from "./sizes";
import { STUFFS, layerOf, photoUniforms, surfaceUniforms, type Stuff } from "./surfaces";
import { WEAR, WEAR_PLACE } from "./wear";

/** Metres that a picture covers, how strong its light and dark are, how much it leans, and how rough it is. */
const LOOKS: Record<Stuff, [size: number, contrast: number, lean: number, rough: number]> = {
  plain: [1, 0.35, 0.4, 0.85], plaster: [2.4, 0.6, 0.5, 0.93], wood: [1.1, 0.95, 0.9, 0.78], stone: [1.5, 0.95, 1, 0.9], masonry: [2.5, 1.15, 1.2, 0.92],
  roof: [1.5, 1.05, 1.15, 0.8], cloth: [0.5, 0.6, 0.55, 0.96], straw: [0.55, 1.1, 1, 0.95], metal: [0.8, 0.8, 0.5, 0.42], bark: [1.3, 1.5, 1.4, 0.97],
  rock: [3.2, 1.3, 1.25, 0.94], grass: [1.6, 1.2, 1, 1], earth: [2.2, 1, 1, 0.97], sand: [2, 0.7, 0.9, 0.98], litter: [1.8, 1.2, 1, 1], snow: [4, 0.6, 0.9, 0.75],
  flesh: [0.7, 0.5, 0.35, 0.52],
};
export const sizeOf = (stuff: Stuff) => LOOKS[stuff][0];

const table = (values: number[]) => `float[${STUFFS.length}](${values.map((v) => v.toFixed(3)).join(", ")})`;
const each = (i: number) => table(STUFFS.map((stuff) => LOOKS[stuff][i]));

/** For the start of a fragment shader. */
export const SURFACES = /* glsl */ `
  uniform sampler2DArray uSurfaces;
  const float SURFACE_SIZE[${STUFFS.length}] = ${each(0)};
  const float SURFACE_CONTRAST[${STUFFS.length}] = ${each(1)};
  const float SURFACE_LEAN[${STUFFS.length}] = ${each(2)};
  const float SURFACE_ROUGH[${STUFFS.length}] = ${each(3)};
  vec4 surfaceAt(int layer, vec2 metres) { return texture(uSurfaces, vec3(metres / SURFACE_SIZE[layer], float(layer))); }
  /** Two directions along the surface, for the two numbers in "at". */
  mat2x3 alongSurface(vec3 spot, vec3 normal, vec2 at) {
    vec3 px = dFdx(spot), py = dFdy(spot);
    vec2 ax = dFdx(at), ay = dFdy(at);
    vec3 qx = cross(py, normal), qy = cross(normal, px);
    vec3 t = qx * ax.x + qy * ay.x, b = qx * ax.y + qy * ay.y;
    float most = max(dot(t, t), dot(b, b));
    float scale = most < 1e-20 ? 0.0 : inversesqrt(most);
    return mat2x3(t * scale, b * scale);
  }
`;

const FRAGMENT_TOP = /* glsl */ `
  varying vec3 vGrain;
  varying vec4 vFace;
  uniform highp sampler2DArray uSkins, uBumps;
  uniform float uReal;
  uniform highp sampler2DArray uGrainBake, uWearBake;
  uniform bool uHasBake;
  ${SURFACES}
  ${WEAR}`;

const COLOR = /* glsl */ `
  int stuff = int(vGrain.z + 0.001);
  float strong = fract(vGrain.z + 0.001) / 0.9;
  vec4 skin = surfaceAt(stuff, vGrain.xy);
  // How far it is to the edges of this side. They are rounded, and rubbed a little lighter
  vec2 toEdge = vFace.zw - abs(vFace.xy);
  float roundness = min(0.035, 0.24 * min(vFace.z, vFace.w));
  vec2 edgeBlur = fwidth(vFace.xy) + 1e-6;
  vec2 onEdge = vFace.z > 0.0 ? (1.0 - smoothstep(vec2(0.0), vec2(roundness), toEdge)) * clamp(roundness * 1.4 / edgeBlur, 0.0, 1.0) : vec2(0.0);
  float tone = 1.0 + (skin.r - 0.5) * 2.0 * SURFACE_CONTRAST[stuff] * strong * 0.62;
  if (stuff == ${layerOf("wood")} && vFace.z > 0.3) { // wide things are made of planks
    float plank = vGrain.x / 0.21, gap = abs(fract(plank) - 0.5) * 2.0;
    float blur = fwidth(plank) * 2.0;
    tone *= (0.93 + 0.14 * fract(sin(floor(plank) * 43.7) * 91.3)) * (1.0 - 0.55 * smoothstep(1.0 - 0.07 - blur, 1.0, gap) * clamp(0.25 / (blur + 0.01), 0.0, 1.0));
  }
  if (stuff == ${layerOf("plaster")} && vFace.z > 0.6) { // splashes from the ground, and shade under the roof
    float low = vFace.y + vFace.w + (skin.g - 0.5) * 0.5, high = vFace.w - vFace.y;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.64, 0.52), 0.85 * smoothstep(0.65, 0.0, low));
    tone *= 1.0 - 0.2 * smoothstep(0.7, 0.0, high);
  }
  tone *= 1.0 + 0.16 * max(onEdge.x, onEdge.y) * strong;
  // Walls and stones carry photos, and wood is bleached and dirty in patches
  vec2 photoLean = vec2(0.0);
  float photoRough = 0.0, hollow = 0.5;
  if (uReal > 0.5) {
    bool isWall = stuff == ${layerOf("plaster")}, isStone = stuff == ${layerOf("stone")} || stuff == ${layerOf("masonry")} || stuff == ${layerOf("rock")};
    if (isWall || isStone) {
      vec3 spot = vec3(vGrain.xy / (isWall ? ${PHOTO_METRES.plaster.toFixed(2)} : ${(PHOTO_METRES.cliff / 2).toFixed(2)}), isWall ? 4.0 : 3.0);
      vec4 seen = texture(uSkins, spot), relief = texture(uBumps, spot);
      photoRough = seen.a;
      hollow = relief.a;
      vec3 photo = seen.rgb / (isWall ? vec3(0.741, 0.673, 0.56) : vec3(0.395, 0.255, 0.175));
      photo = mix(vec3(dot(photo, vec3(0.33))), photo, isWall ? 1.0 : 0.4);
      diffuseColor.rgb *= photo;
      photoLean = relief.xy * 2.0 - 1.0;
      tone = mix(1.0, tone, stuff == ${layerOf("masonry")} ? 0.9 : 0.35) * (1.0 - 0.45 * smoothstep(0.42, 0.05, relief.a));
    } else if (stuff == ${layerOf("bark")}) {
      // The layers of a cliff, stood on end, are the furrows of an old trunk
      vec3 spot = vec3(vGrain.yx / vec2(5.2, 1.7), 3.0);
      float deep = dot(texture(uSkins, spot).rgb, vec3(0.33)) / 0.275;
      diffuseColor.rgb *= 0.25 + 0.8 * deep;
      photoLean = (texture(uBumps, spot).yx * 2.0 - 1.0) * 1.6;
      tone = mix(1.0, tone, 0.6);
    } else if (stuff == ${layerOf("wood")}) {
      float worn = texture(uSkins, vec3(vGrain.xy / vec2(1.3, 4.0), 4.0)).g / 0.673;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.4))) * vec3(1.06, 1.0, 0.9), clamp((worn - 0.8) * 1.6, 0.0, 0.6)) * (0.4 + 0.6 * worn);
      tone = mix(1.0, tone, 0.82);
    }
  }
  float bakedRoughness = photoRough > 0.0 ? photoRough : SURFACE_ROUGH[stuff];
  bool alloy = stuff == ${layerOf("metal")};
  float bareMetal = alloy && uReal > 0.5 ? 0.56 : 0.0;
  if (uHasBake && uReal > 0.5 && photoRough > 0.0) {
    // The marks of trowel and chisel
    vec3 at = vec3(vGrain.xy, stuff == ${layerOf("plaster")} ? 2.0 : 3.0);
    vec3 weather = texture(uWearBake, at).rgb, relief = texture(uGrainBake, at).rgb;
    tone *= (0.64 + 0.66 * weather.r) * (1.0 - 2.0 * (1.0 - relief.b));
    photoLean += (relief.rg * 2.0 - 1.0) * 1.3;
    bakedRoughness = clamp(mix(bakedRoughness, weather.g, 0.35), 0.3, 1.0);
  }
  if (uHasBake && (alloy || stuff == ${layerOf("wood")})) {
    vec3 at = vec3(vGrain.xy, alloy ? 1.0 : 0.0);
    vec3 weather = texture(uWearBake, at).rgb, relief = texture(uGrainBake, at).rgb;
    vec2 groove = relief.rg * 2.0 - 1.0;
    float polished = max(onEdge.x, onEdge.y);
    float dirt = (1.0 - relief.b) * 0.78;
    tone *= (0.50 + 0.91 * weather.r) * (1.0 - dirt);
    photoLean += groove * (alloy ? 1.45 : 1.12);
    bakedRoughness = weather.g + dirt * 0.3 - polished * 0.14;
    bareMetal = alloy ? clamp(weather.b + polished * 0.18 - dirt, 0.0, 1.0) : 0.0;
  }
  #ifdef SCULPTED
    // What was baked from the sculpture: cracks and corners, planks that differ, and rubbed edges
    vec3 sculpted = texture2D(uSculpted, vOnSculpture).rgb;
    float rubbedHere = max(0.0, sculpted.b * 2.0 - 1.0);
    tone *= mix(0.22, 1.0, min(1.0, sculpted.b * 2.0)) * (1.0 + 0.45 * rubbedHere);
    hollow = min(hollow, 0.24 + 0.52 * sculpted.b);
    if (stuff == ${layerOf("flesh")}) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.55, 0.43), smoothstep(0.2, 0.55, rubbedHere) * vDyed); // the pale warts of a cap
  #endif
  diffuseColor.rgb *= tone;
  // Parasols, flags and sheets, and the caps of mushrooms
  if (stuff == ${layerOf("cloth")} && uReal > 0.5) {
    airThin = vec4(diffuseColor.rgb, 0.85);
    airThinDeep = 0.12;
  } else if (stuff == ${layerOf("flesh")}) {
    airThin = vec4(diffuseColor.rgb * vec3(1.5, 0.95, 0.6), 0.5);
    airThinDeep = 0.8;
  }`;

const NORMAL = /* glsl */ `
  {
    vec2 tilt = (skin.ba * 2.0 - 1.0) * SURFACE_LEAN[stuff] * strong;
    mat2x3 grainWay = alongSurface(-vViewPosition, normal, vGrain.xy);
    vec3 bent = normal + grainWay * (tilt + photoLean * vec2(1.0, -1.0) * 0.8);
    if (vFace.z > 0.0) bent += alongSurface(-vViewPosition, normal, vFace.xy) * (onEdge * sign(vFace.xy) * 0.75);
    #ifdef SCULPTED
      bent += alongSurface(-vViewPosition, normal, vOnSculpture) * ((sculpted.xy * 2.0 - 1.0) * vec2(1.0, -1.0));
    #endif
    normal = normalize(bent);
    // Not the smallest things, nor cloth: somebody looks after those
    if (uReal > 0.5 && vFace.z > 0.0 && stuff != ${layerOf("cloth")}) weatherSurface(diffuseColor.rgb, roughnessFactor, ${WEAR_PLACE}, hollow, max(onEdge.x, onEdge.y) * step(0.12, min(vFace.z, vFace.w)), strong * (alloy ? 0.35 : 0.6));
    #ifdef SCULPTED
      if (uReal > 0.5) weatherSurface(diffuseColor.rgb, roughnessFactor, ${WEAR_PLACE}, hollow, rubbedHere, stuff == ${layerOf("flesh")} ? 0.2 : alloy ? 0.3 : 0.55);
    #endif
  }`;

/**
 * Lets a material show what its things are made of. Its geometry needs grain and face, as Builder makes
 * them. sculpted: the picture that props.py baked, for the shapes that lie on it (see real/props.ts).
 */
export function dress(material: THREE.MeshStandardMaterial, sculpted?: THREE.Texture): THREE.MeshStandardMaterial {
  if (sculpted) material.defines = { ...material.defines, SCULPTED: "" };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surfaceUniforms, photoUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 grain;\nattribute vec4 face;\nvarying vec3 vGrain;\nvarying vec4 vFace;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGrain = grain;\nvFace = face;");
    if (sculpted) {
      shader.uniforms.uSculpted = { value: sculpted };
      // Only what is dyed takes the colour of its own thing: the boards of a bench, not its iron
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float dyed;\nvarying vec2 vOnSculpture;\nvarying float vDyed;")
        .replace("#include <color_vertex>", "vOnSculpture = uv;\nvDyed = dyed;\nvColor.rgb = color.rgb * mix(vec3(1.0), instanceColor, dyed);");
    }
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_TOP}\n#ifdef SCULPTED\nuniform sampler2D uSculpted;\nvarying vec2 vOnSculpture;\nvarying float vDyed;\n#endif`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${COLOR}`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = clamp(mix(roughnessFactor, bakedRoughness, 0.9) + (0.5 - skin.r) * 0.25 * strong, 0.08, 1.0);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = max(metalness, bareMetal);")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${NORMAL}`);
  };
  return letThrough(material);
}

const hsl = { h: 0, s: 0, l: 0 };
/** What something is probably made of, by its colour: brown is wood, grey is stone. Anything else is painted wood. */
export function guessStuff(color: THREE.Color): [Stuff, strong: number] {
  color.getHSL(hsl, THREE.SRGBColorSpace);
  const { h, s, l } = hsl;
  if (h > 0.03 && h < 0.135 && s > 0.16 && s < 0.68 && l > 0.13 && l < 0.7) return ["wood", 1];
  if (s < 0.17 && l < 0.42) return ["metal", 0.8];
  if (s < 0.24 && l < 0.82) return ["stone", 0.9];
  return ["plain", 0.9];
}
