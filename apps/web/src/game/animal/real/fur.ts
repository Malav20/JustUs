// The fur of a real animal: thin copies of its skin, each a little further out along the hair, that keep
// only the pixels where a hair passes through. How the hair lies and how long it is comes from fur.py.

import * as THREE from "three";
import type { Species } from "../skeleton";

/** The hair length that the largest number in the file stands for. */
const LONGEST = 0.06;
/** How much of the photo's own hairs is wiped out under the fur. The markings of a cat have to stay. */
export const BLUR = { cat: 0.55, dog: 1.65 };
/** From skin to tip, in an order where the first few already span the whole length. */
const LAYERS = [1, 0.5, 0.75, 0.25, 0.875, 0.375, 0.625, 0.125, 0.9375, 0.4375, 0.6875, 0.1875, 0.8125, 0.3125, 0.5625, 0.0625];

/**
 * One geometry for each amount of detail. The long hair of a dog needs many layers, over a simpler shape.
 * A cat has short hair, but markings, which only stay whole on the finest shape. The skin learns what
 * grows on it too.
 */
export function growFur(species: Species, levels: THREE.BufferGeometry[], hair: Int8Array): THREE.InstancedBufferGeometry[] {
  const both = new THREE.InterleavedBuffer(hair, 8);
  const grown = new THREE.InterleavedBufferAttribute(both, 4, 0, true), soft = new THREE.InterleavedBufferAttribute(both, 3, 4, true);
  for (const level of levels) level.setAttribute("hair", grown).setAttribute("soft", soft);
  const plan = species === "dog" ? [[16, 1], [8, 1], [4, 1], [6, 2]] : [[8, 0], [4, 0], [2, 0], [4, 1]]; // the last one is for phones
  return plan.map(([layers, level]) => {
    const skin = levels[level];
    const geometry = new THREE.InstancedBufferGeometry();
    for (const [name, attribute] of Object.entries(skin.attributes)) geometry.setAttribute(name, attribute);
    geometry.setAttribute("layer", new THREE.InstancedBufferAttribute(new Float32Array(LAYERS.slice(0, layers)), 1));
    geometry.setIndex(skin.index);
    geometry.instanceCount = layers;
    return geometry;
  });
}

const NOISE = /* glsl */ `
  float hash13(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float blur3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }`;

export function makeFur(species: Species, map: THREE.Texture, damp: THREE.IUniform<number>, rig: string): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.85, metalness: 0 });
  material.alphaToCoverage = true;
  // Alpha only thins out the hairs. The picture itself has to stay opaque, or the page shows through.
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.ZeroFactor;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.OneFactor;
  // Hairs of a cat are finer, and stand closer together
  const fine = { value: species === "cat" ? 1.35 : 1 };
  const blur = { value: BLUR[species] };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDamp = damp;
    shader.uniforms.uFine = fine;
    shader.uniforms.uBlur = blur;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform float uDamp;
        attribute vec4 hair;
        attribute vec3 soft;
        attribute float layer;
        varying vec3 vRest, vLie, vWay;
        varying float vLayer, vLong;`)
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize(soft);\nvec3 lie = hair.xyz;")
      .replace("#include <skinnormal_vertex>", "#include <skinnormal_vertex>\nlie = vec4(skinMatrix * vec4(lie, 0.0)).xyz;")
      .replace("#include <begin_vertex>", /* glsl */ `
        // Up from the skin first, and then it bends over and lies down
        float height = layer * max(0.0, hair.w) * ${LONGEST.toFixed(3)};
        height *= 1.0 - 0.57 * uDamp * (1.0 - smoothstep(0.31, 0.75, position.y));
        vec3 transformed = position + normalize(soft) * height * (0.7 - 0.3 * layer) + hair.xyz * height * layer * 1.25;
        vRest = position;
        vWay = hair.xyz;
        vLie = normalMatrix * lie;
        vLayer = layer;
        vLong = max(0.0, hair.w) * ${LONGEST.toFixed(3)};`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vRest, vLie, vWay;\nvarying float vLayer, vLong;\nuniform float uFine, uBlur, uDamp;\n${NOISE}`)
      .replace("#include <map_fragment>", /* glsl */ `
        // The colour of the coat here, without the hairs of the photo: these are hairs themselves
        diffuseColor.rgb *= texture2D(map, vMapUv, uBlur).rgb;
        if (vLong < 0.0012) discard;
        // Hair grows in locks: some stand a little higher, some lie closer
        float wetCoat = uDamp * (1.0 - smoothstep(0.31, 0.75, vRest.y));
        diffuseColor.rgb *= 1.0 - wetCoat * 0.35;
        vec3 way = normalize(vWay);
        vec3 across = vRest - way * dot(vRest, way) * 0.72; // locks are long and narrow
        float lock = 0.65 * blur3(across * 62.0 * uFine) + 0.35 * blur3(across * 150.0 * uFine);
        float reach = vLayer / (0.62 + 0.55 * lock + wetCoat * (lock - 0.5) * 0.5);
        vec3 grown = mat3(0.71, 0.45, -0.54, -0.7, 0.45, -0.55, 0.0, 0.77, 0.63) * vRest + 0.005 * lock;
        vec3 q = grown * 250.0 * uFine, cell = floor(q);
        float crowded = length(fwidth(q));
        float own = hash13(cell), other = hash13(cell + 17.3);
        float strand = length(fract(q) - 0.5 - (vec3(own, other, hash13(cell + 41.7)) - 0.5) * 0.5);
        float thick = 0.74 * (1.0 - pow(min(1.0, reach / (0.62 + 0.45 * own)), 1.8));
        float blurred = max(fwidth(strand), 0.06);
        float cover = 1.0 - smoothstep(thick - blurred, thick + blurred, strand);
        // Too far away to tell one hair from another: as see-through as all of them together
        cover = mix(cover, 1.0 - smoothstep(0.3, 1.1, reach), smoothstep(0.8, 2.0, crowded));
        if (cover < 0.12) discard;
        diffuseColor.a = cover;
        // Deeper between the roots, bright at the tips, and no two hairs or locks quite the same
        float furry = smoothstep(0.002, 0.012, vLong);
        diffuseColor.rgb *= mix(1.0, mix(0.58, 1.06, smoothstep(0.0, 0.9, vLayer)) * (0.91 + 0.18 * other) * (0.88 + 0.24 * lock), furry);`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `
        normal = normalize(normal + (vec3(own, other, lock) - 0.5) * 0.4 * furry * (1.0 - smoothstep(0.8, 2.0, crowded)));`)
      .replace("#include <lights_fragment_end>", /* glsl */ `#include <lights_fragment_end>
        {
          vec3 eye = normalize(vViewPosition);
          float rim = 1.0 - clamp(dot(normalize(vNormal), eye), 0.0, 1.0);
          float through = rim * rim * (0.3 + 0.7 * vLayer) * furry;
          reflectedLight.indirectDiffuse *= 1.0 + 0.5 * through;
          reflectedLight.directDiffuse *= 1.0 + 0.8 * through;
          reflectedLight.indirectDiffuse *= 1.0 + 0.3 * uAirGold;
          #if NUM_DIR_LIGHTS > 0
            // With the low sun behind it, the outline of the coat lights up
            vec3 behind = max(directLight.color, directionalLights[0].color * 0.35);
            reflectedLight.directDiffuse += behind * diffuseColor.rgb * rim * rim * (0.25 + 0.75 * vLayer) * pow(max(0.0, dot(-eye, directionalLights[0].direction)), 1.5) * furry * 0.9;
            // Healthy hair shines in a band across the way it lies
            float along = dot(normalize(vLie + (lock - 0.5) * 0.35 * normalize(vNormal)), normalize(directionalLights[0].direction + eye));
            reflectedLight.directDiffuse *= 1.0 + (0.52 + wetCoat * 0.47) * pow(max(0.0, 1.0 - along * along), 14.0) * furry * vLayer;
          #endif
        }`);
  };
  material.customProgramCacheKey = () => "real-fur-" + rig;
  return material;
}
