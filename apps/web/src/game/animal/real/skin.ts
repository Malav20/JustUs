// How a real animal's coat takes the light, and its eyes: they shine, blink, and can have another colour.

import * as THREE from "three";
import { BLUR } from "./fur";
import type { RealModel } from "./model";

export interface RealSkin {
  material: THREE.MeshStandardMaterial;
  setLids(shut: number): void;
}

export function makeSkin(model: RealModel, map: THREE.Texture, eyeColor: string | null): RealSkin {
  const material = new THREE.MeshStandardMaterial({ map, normalMap: model.normalMap, roughnessMap: model.roughnessMap, metalness: 0 });
  const lids = { value: 0 };
  const [right, left] = model.eyes;
  const uniforms = {
    uLids: lids,
    uBlur: { value: BLUR[model.species] },
    uEyes: { value: [new THREE.Vector3(...right), new THREE.Vector3(...left)] },
    uEyeSize: { value: model.eyeSize },
    uLidAt: { value: model.lids.map(([u, v]) => new THREE.Vector2(u, v)) },
    uIris: { value: new THREE.Color(eyeColor ?? "#000") },
    uIrisShare: { value: eyeColor ? 1 : 0 },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 hair;\nattribute vec3 soft;\nvarying vec3 vRest;\nvarying float vFurry;")
      // Under the fur the folds of the skin don't show
      .replace("#include <beginnormal_vertex>", "vFurry = smoothstep(0.08, 0.22, hair.w);\nvec3 objectNormal = normalize(mix(normal, soft, vFurry));")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        varying vec3 vRest;
        varying float vFurry;
        uniform float uBlur, uLids, uEyeSize, uIrisShare;
        uniform vec3 uEyes[2], uIris;
        uniform vec2 uLidAt[2];`)
      .replace("#include <map_fragment>", /* glsl */ `#include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv, uBlur).rgb * 0.8, vFurry);
        int side = vRest.x < 0.0 ? 0 : 1;
        vec3 fromEye = (vRest - uEyes[side]) / uEyeSize;
        float eyeFar = length(fromEye.xy * vec2(0.92, 1.0)) + 10.0 * step(4.0, abs(fromEye.z));
        float wetness = smoothstep(1.02, 0.86, eyeFar);
        if (wetness > 0.0) {
          // The light of the photo stays: only the colour of the iris changes
          float light = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          float isIris = wetness * smoothstep(0.012, 0.05, light) * smoothstep(0.75, 0.5, light);
          diffuseColor.rgb = mix(diffuseColor.rgb, uIris * light * 2.6, isIris * uIrisShare);
        }
        if (uLids > 0.01 && eyeFar < 1.3) {
          // The upper lid comes down over the eye, the lower one meets it halfway up the last bit
          float edge = mix(1.25, -0.5, uLids) + 0.22 * (1.0 - fromEye.x * fromEye.x);
          float lower = mix(-1.4, -0.42, uLids);
          float shut = max(smoothstep(edge - 0.1, edge + 0.06, fromEye.y), smoothstep(lower + 0.08, lower - 0.08, fromEye.y)) * smoothstep(1.3, 1.02, eyeFar);
          vec3 lid = textureLod(map, uLidAt[side], 4.5).rgb;
          float seam = smoothstep(0.17, 0.0, abs(fromEye.y - edge - 0.02));
          diffuseColor.rgb = mix(diffuseColor.rgb, lid * mix(0.92, 0.22, seam), shut);
          wetness *= 1.0 - shut;
        }`)
      .replace("#include <normal_fragment_maps>", "vec3 smoothly = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, smoothly, vFurry * 0.8));")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(max(roughnessFactor, 0.5), 0.12, wetness);")
      .replace("#include <lights_fragment_end>", /* glsl */ `#include <lights_fragment_end>
        {
          // Light that comes through the tips of the hairs at the edge of the body
          float edge = 1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
          float sheen = edge * edge * edge * (1.0 - wetness);
          reflectedLight.directDiffuse *= 1.0 + 1.1 * sheen;
          reflectedLight.indirectDiffuse *= 1.0 + 0.7 * sheen;
        }`);
  };
  material.customProgramCacheKey = () => "real-animal";
  return { material, setLids(shut) { lids.value = Math.max(0, Math.min(1, shut)); } };
}
