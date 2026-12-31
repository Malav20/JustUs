// How a real animal's coat takes the light, and its eyes: they shine, blink, and can have another colour.

import * as THREE from "three";
import { BLUR } from "./fur";
import type { RealModel } from "./model";

export interface RealSkin {
  material: THREE.MeshStandardMaterial;
  setLids(shut: number): void;
  lids: THREE.IUniform<number>;
  damp: THREE.IUniform<number>;
}

export function makeSkin(model: RealModel, map: THREE.Texture, eyeColor: string | null): RealSkin {
  const material = new THREE.MeshStandardMaterial({ map, normalMap: model.normalMap, roughnessMap: model.roughnessMap, metalness: 0 });
  const lids = { value: 0 };
  const [right, left] = model.eyes;
  const uniforms = {
    uLids: lids,
    uDamp: { value: 0 },
    uNose: { value: model.nose ? new THREE.Vector4(...model.nose, model.rig === "lion" ? 0.028 : 0.021) : model.species === "dog" ? new THREE.Vector4(0.006, 0.754, 0.689, 0.035) : new THREE.Vector4(0.005, 0.597, 0.471, 0.014) },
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
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvRest = position;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        varying vec3 vRest;
        varying float vFurry;
        uniform vec4 uNose;
        uniform float uDamp, uBlur, uLids, uEyeSize, uIrisShare;
        uniform vec3 uEyes[2], uIris;
        uniform vec2 uLidAt[2];`)
      .replace("#include <map_fragment>", /* glsl */ `#include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv, uBlur).rgb * 0.8, vFurry);
        float muzzle = 1.0 - smoothstep(0.66, 1.05, length((vRest - uNose.xyz) * vec3(0.84, 1.2, 1.0)) / uNose.w);
        ${model.wildHead ? "muzzle = 0.0;" : ""}
        float damp = uDamp * (1.0 - smoothstep(0.31, 0.75, vRest.y));
        diffuseColor.rgb *= 1.0 - 0.32 * damp;
        int side = vRest.x < 0.0 ? 0 : 1;
        vec3 fromEye = (vRest - uEyes[side]) / uEyeSize;
        float eyeFar = length(fromEye.xy * vec2(0.92, 1.0)) + 10.0 * step(4.0, abs(fromEye.z));
        ${model.wildHead ? "eyeFar = 10.0;" : ""}
        float wetness = 1.0 - smoothstep(0.86, 1.02, eyeFar);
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
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(max(roughnessFactor, 0.55), 0.32, max(muzzle, damp)), 0.14, wetness);")
      .replace("#include <lights_fragment_end>", /* glsl */ `#include <lights_fragment_end>
        {
          // Light that comes through the tips of the hairs at the edge of the body
          float edge = 1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
          float sheen = edge * edge * edge * (1.0 - wetness) * (1.0 - muzzle);
          // Corneal reflections follow the view, while eyelids mask both iris and highlight.
          if (wetness + muzzle > 0.01) {
            vec3 ray = reflect(-normalize(vViewPosition), normal) * mat3(viewMatrix);
            float fresnel = 0.032 + 0.32 * pow(edge, 5.0);
            vec3 glint = airSkySoft(ray, 2.0) * smoothstep(-0.04, 0.27, ray.y);
            reflectedLight.indirectSpecular += glint * fresnel * (wetness + 0.36 * muzzle);
          }
          reflectedLight.directDiffuse *= 1.0 + 1.1 * sheen;
          #if NUM_DIR_LIGHTS > 0
            float ears = smoothstep(${model.rig === "lion" ? "0.752, 0.81" : model.rig === "cheetah" ? "0.78, 0.838" : "0.69, 0.74"}, vRest.y) * smoothstep(0.15, 0.29, vRest.z);
            vec3 sun = directionalLights[0].direction;
            float through = pow(max(0.0, dot(-normalize(vViewPosition), sun)), 3.0);
            reflectedLight.directDiffuse += directionalLights[0].color * vec3(0.13, 0.031, 0.012)
              * through * ears * (0.35 + 0.65 * max(0.0, dot(-normal, sun)));
          #endif
          reflectedLight.indirectDiffuse *= 1.0 + 0.7 * sheen;
        }`);
  };
  material.customProgramCacheKey = () => "real-animal-" + model.rig;
  return { material, lids, damp: uniforms.uDamp, setLids(shut) { lids.value = Math.max(0, Math.min(1, shut)); } };
}
