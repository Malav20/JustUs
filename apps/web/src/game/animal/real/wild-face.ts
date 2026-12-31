import * as THREE from "three";
import type { RealSkin } from "./skin";
import type { Rig } from "./model";

/** Shared atlas with separate fitted UVs. The other channels describe the
 * orbital rim, damp nose leather and whiskers on the Blender mesh. */
export function makeWildFace(rig: Rig, map: THREE.Texture, skin: RealSkin, eyes?: string | null) {
  const lion = rig === "lion";
  const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.84 });
  material.onBeforeCompile = shader => {
    shader.uniforms.uLids = skin.lids;
    shader.uniforms.uWet = skin.damp;
    shader.uniforms.uIris = { value: new THREE.Color(eyes || "#ffffff") };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 detail;\nvarying vec4 vDetail;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDetail = detail;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vDetail;\nuniform float uLids, uWet;\nuniform vec3 uIris;")
      .replace("#include <map_fragment>", "")
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        vec3 coat = texture2D(map, vMapUv).rgb;
        vec2 pixel = vMapUv * vec2(1774.0, 887.0);
        vec2 orbit = (vec2(abs(pixel.x - ${lion ? "466.0" : "1334.0"}), pixel.y)
          - ${lion ? "vec2(184.0,241.0)" : "vec2(193.0,251.0)"})
          / ${lion ? "vec2(55.0,37.0)" : "vec2(67.0,48.0)"};
        float cornea = smoothstep(0.27, 0.59, vDetail.g);
        ${eyes ? "coat = mix(coat, uIris * dot(coat, vec3(0.58, 1.18, 0.24)), cornea);" : ""}
        if (vDetail.g > 0.025 && uLids > 0.001) {
          float edge = mix(-1.48, 0.59, uLids) + orbit.x * orbit.x * 0.29;
          float lower = mix(1.42, 0.56, uLids);
          float closed = max(1.0 - smoothstep(edge - 0.1, edge + 0.05, orbit.y),
                             smoothstep(lower - 0.06, lower + 0.13, orbit.y));
          closed *= 1.0 - smoothstep(1.05, 1.48, length(orbit));
          vec3 lid = texture2D(map, vec2(vMapUv.x, 0.161 + orbit.y * 0.016)).rgb;
          coat = mix(coat, lid * mix(0.14, 0.83, smoothstep(0.0, 0.13, abs(edge - orbit.y))), closed);
          cornea *= 1.0 - closed;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, coat, vDetail.r);
        diffuseColor.rgb *= 1.0 - 0.19 * uWet * (1.0 - cornea);
        diffuseColor.rgb *= 1.0 - 0.23 * vDetail.a;`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `
        float roughnessFactor = mix(0.83 - uWet * 0.24, 0.34, vDetail.b);
        roughnessFactor = mix(roughnessFactor, 0.145, cornea);`)
      .replace("#include <lights_fragment_end>", /* glsl */ `#include <lights_fragment_end>
        vec3 look = normalize(vViewPosition);
        vec3 ray = reflect(-look, normal) * mat3(viewMatrix);
        reflectedLight.indirectSpecular += airSkySoft(ray, 2.0) * (0.047 * cornea + 0.009 * vDetail.b)
          * smoothstep(-0.1, 0.38, ray.y);`);
  };
  material.customProgramCacheKey = () => "wild-face-" + rig + Boolean(eyes);
  return material;
}
