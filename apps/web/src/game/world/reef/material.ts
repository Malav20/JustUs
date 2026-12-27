// What everything under water is made of: it sways with the swell, and light from the waves above
// dances over it.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Sky } from "../sky";
import { FADES, clearView } from "../snow";
import { SURFACES } from "../textures/dress";
import { layerOf, surfaceUniforms } from "../textures/surfaces";

/** A net of bright lines, as sunlight makes it on the bottom of a pool. */
export const CAUSTICS = /* glsl */ `
  float caustics(vec2 at, float time) {
    vec2 p = mod(at * 0.85, 6.28318) - 250.0;
    vec2 i = p;
    float c = 1.0;
    for (int n = 0; n < 4; n++) {
      float t = time * 0.55 * (1.0 - 3.5 / float(n + 1));
      i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + t) / 0.005), p.y / (cos(i.y + t) / 0.005)));
    }
    c = 1.17 - pow(c / 4.0, 1.4);
    return min(1.6, pow(abs(c), 8.0));
  }`;

interface Options {
  /** Glows by itself, more at night and in the deep. */
  glow?: number;
  /** Swims: the tail goes from side to side. */
  wags?: boolean;
}

/** Geometries for it need the attributes color and sway, see tint(). */
export function reefMaterial({ uniforms }: Sky, { glow = 0, wags = false }: Options = {}): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, ...FADES });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surfaceUniforms, { uTime: uniforms.uTime, uDark: uniforms.uDark });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float sway;\nattribute vec3 grain;\nuniform float uTime;\nvarying vec3 vWet;\nvarying vec3 vGrain;\nvarying vec3 vOwn;\nvarying vec3 vOwnNormal;")
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 root = instanceMatrix[3].xyz;
        #else
          vec3 root = vec3(0.0);
        #endif
        ${wags
    ? "transformed.x += sin(uTime * 9.0 + root.y * 3.0 + float(gl_InstanceID) * 1.3 - position.z * 5.0) * sway;"
    : "transformed.xz += vec2(0.85, 0.5) * (sin(uTime * 0.8 + root.x * 0.22 + root.z * 0.17 + position.y * 1.9) + 0.4 * sin(uTime * 1.9 + root.z * 0.5)) * sway;"}
        vec4 wet = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wet = instanceMatrix * wet;
        #endif
        vWet = (modelMatrix * wet).xyz;
        vGrain = grain;
        vOwn = position;
        vOwnNormal = normal;`);
    shader.fragmentShader = clearView(shader.fragmentShader)
      .replace("#include <common>", `#include <common>\nuniform float uTime;\nuniform float uDark;\nvarying vec3 vWet;\nvarying vec3 vGrain;\nvarying vec3 vOwn;\nvarying vec3 vOwnNormal;\n${CAUSTICS}\n${SURFACES}`)
      .replace("#include <color_fragment>", `#include <color_fragment>${wags ? "" : /* glsl */ `
        // What Builder made knows its wood and stone. Everything that grew here is rough like coral
        bool isBuilt = vGrain.z > 0.5;
        int stuff = isBuilt ? int(vGrain.z + 0.001) : ${layerOf("rock")};
        vec3 side = abs(vOwnNormal);
        vec2 spot = side.y > max(side.x, side.z) ? vOwn.xz : side.x > side.z ? vOwn.zy : vOwn.xy;
        vec2 spotOn = isBuilt ? vGrain.xy : spot * 3.4;
        vec4 skin = surfaceAt(stuff, spotOn);
        diffuseColor.rgb *= 1.0 + (skin.r - 0.5) * ${glow ? "0.5" : "1.3"};`}`)
      .replace("#include <normal_fragment_maps>", wags ? "" : /* glsl */ `
        normal = normalize(normal + alongSurface(-vViewPosition, normal, spotOn) * ((skin.ba * 2.0 - 1.0) * ${glow ? "0.3" : "0.9"}));`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
        float reach = exp(vWet.y * 0.085) * (1.0 - 0.88 * uDark);
        totalEmissiveRadiance += diffuseColor.rgb * (0.1 + caustics(vWet.xz + vWet.y * 0.35, uTime) * 0.85) * reach;
        ${glow ? `totalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(2)} * (0.45 + 0.55 * uDark + 0.25 * smoothstep(-9.0, -16.0, vWet.y)) * (0.8 + 0.2 * sin(uTime * 1.3 + vWet.x));` : ""}`);
  };
  material.customProgramCacheKey = () => `reef ${glow} ${wags}`;
  return material;
}

/** Colours a shape from its foot to its top. Sway grows with height, up to this many metres. */
export function tint(geometry: THREE.BufferGeometry, low: string, high: string, sway = 0): THREE.BufferGeometry {
  const part = geometry.index ? geometry.toNonIndexed() : geometry;
  part.deleteAttribute("uv");
  if (!part.getAttribute("normal")) part.computeVertexNormals();
  part.computeBoundingBox();
  const { min, max } = part.boundingBox!;
  const position = part.getAttribute("position");
  const [a, b, color] = [new THREE.Color(low), new THREE.Color(high), new THREE.Color()];
  const colors = new Float32Array(position.count * 3), sways = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const up = (position.getY(i) - min.y) / (max.y - min.y || 1);
    color.copy(a).lerp(b, up).toArray(colors, i * 3);
    sways[i] = sway * up ** 1.4;
  }
  part.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  part.setAttribute("sway", new THREE.BufferAttribute(sways, 1));
  return part;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const whole = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return whole;
}

/** What Builder makes knows nothing about swaying. */
export function stiff(group: THREE.Object3D) {
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.geometry.getAttribute("sway")) return;
    o.geometry.setAttribute("sway", new THREE.BufferAttribute(new Float32Array(o.geometry.getAttribute("position").count), 1));
  });
}
