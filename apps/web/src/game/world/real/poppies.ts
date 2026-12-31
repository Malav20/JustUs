// The poppies nearest to you. Further away they are pictures (meadow.ts); these have four petals
// that curve, crinkle and let the sun through. They grow in the same drifts.

import * as THREE from "three";
import { THIN } from "../../render/through";
import { LAND_SHADER } from "../maps";
import { mattMaterial, withoutReflections } from "../snow";
import { MEADOW } from "./land";
import { MEADOW_GROWS, MEADOW_SPOT, MEADOW_WIND, POPPY_DRIFT } from "./meadow";

/** Metres across in which they grow, and how many there are on a square metre at most. */
const PATCH = 15, DENSITY = 6;
const PETALS = 4, ACROSS = 6, ALONG = 4;

/**
 * One poppy. part is 0 on the stem, 1 on the petals and 2 in the heart; along runs from the ground to
 * the flower, or from the heart to the rim of a petal. The petals are as wide as 1.
 */
function poppy(): THREE.InstancedBufferGeometry {
  const points: number[] = [], part: number[] = [], index: number[] = [];
  const grid = (columns: number, rows: number, kind: number, at: (u: number, v: number) => [number, number, number]) => {
    const first = points.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
      points.push(...at((i / columns) * 2 - 1, j / rows));
      part.push(kind, j / rows);
      if (i && j) {
        const c = first + j * (columns + 1) + i;
        index.push(c - columns - 2, c - columns - 1, c, c - columns - 2, c, c - 1);
      }
    }
  };
  grid(1, 4, 0, (u, v) => [u, v, 0]);
  for (let k = 0; k < PETALS; k++) {
    const turn = (k * Math.PI) / 2 + (k % 2) * 0.12, isInner = k % 2 === 1;
    grid(ACROSS, ALONG, 1, (u, v) => {
      const wide = 0.5 * Math.sqrt(v) * (1 - 0.12 * v * v), a = u * 0.95;
      const out = v * 0.5 * (0.72 + 0.28 * Math.cos(a)), side = Math.sin(a) * wide;
      const up = (isInner ? 0.3 : 0.22) * v ** 1.6 + 0.09 * u * u * v + 0.025 * v * Math.sin(u * 8 + k * 2) - (isInner ? 0 : 0.03 * v);
      return [Math.cos(turn) * out - Math.sin(turn) * side, up, Math.sin(turn) * out + Math.cos(turn) * side];
    });
  }
  grid(8, 3, 2, (u, v) => [Math.sin(u * Math.PI) * 0.1 * Math.cos(v * 1.5), 0.02 + 0.13 * Math.sin(v * 1.5), Math.cos(u * Math.PI) * 0.1 * Math.cos(v * 1.5)]);
  const shape = new THREE.InstancedBufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  shape.setAttribute("part", new THREE.Float32BufferAttribute(part, 2));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

export interface Poppies {
  update(eye: THREE.Vector3, ahead: THREE.Vector3): void;
  dispose(): void;
}

/** shared: the uniforms of the meadow. */
export function growPoppies(scene: THREE.Scene, shared: Record<string, THREE.IUniform>): Poppies {
  const count = Math.round(PATCH * PATCH * DENSITY), middle = { value: new THREE.Vector3() };
  const shape = poppy();
  shape.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => Math.random() * (i % 4 < 2 ? PATCH : 1)), 4));
  shape.instanceCount = count;
  const material = mattMaterial({ FEW_SHADOWS: "", ...THIN });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uCenter: middle, uPatch: { value: PATCH } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
          ${LAND_SHADER}
          ${MEADOW}
          uniform vec3 uCenter, uPaws;
          uniform float uTime, uPatch;
          attribute vec4 seed;
          attribute vec2 part;
          varying vec4 vPoppy; // which part, how far along, and two numbers of its own`)
      .replace("#include <beginnormal_vertex>", /* glsl */ `
          ${MEADOW_SPOT}
          float drift = ${POPPY_DRIFT};
          ${MEADOW_GROWS}
          float size = grows * step(0.7 - 0.2 * seed.w, drift) * (1.0 - nature.b) * step(uSnow, 0.5) * (1.0 - step(0.3, seed.w) * step(0.5, uAutumn));
          size *= smoothstep(0.5, 1.2, toLens) * (1.0 - smoothstep(0.72, 0.96, far + 0.12 * (seed.z - 0.5)));
          ${MEADOW_WIND}
          vec2 own = fract(seed.zw * vec2(31.7, 13.1));
          float high = (0.38 + 0.24 * own.x) * (0.4 + 0.6 * size), wide = (0.062 + 0.03 * own.y) * step(0.05, size);
          vec2 away = at - uPaws.xz;
          float pressed = smoothstep(0.8, 0.2, length(away)) * smoothstep(0.9, 0.3, abs(uPaws.y - spot.y));
          vec2 bend = (wind * 1.3 + (own - 0.5) * 0.35 + normalize(away + 0.001) * pressed * 0.8) * high;
          high *= 1.0 - 0.6 * pressed;
          // The flower nods in the direction in which its stem bends
          vec3 crown = normalize(vec3(bend.x * 1.6 + 0.5 * (own.x - 0.5), high, bend.y * 1.6 + 0.5 * (own.y - 0.5)));
          vec3 right = normalize(cross(crown, vec3(sin(seed.z * 6.2832), 0.0, cos(seed.z * 6.2832)))), front = cross(right, crown);
          mat3 nod = mat3(right, crown, front);
          float isStem = 1.0 - step(0.5, part.x);
          vec3 objectNormal = isStem > 0.5 ? vec3(0.0, 0.8, 0.0) + uAirSun * 0.6 : nod * normal;`)
      .replace("#include <begin_vertex>", /* glsl */ `
          float open = 0.75 + 0.45 * own.x; // some are still half closed
          vec3 toLensFlat = normalize(vec3(cameraPosition.z - spot.z, 0.0, spot.x - cameraPosition.x));
          vec3 transformed = isStem > 0.5
            ? spot + toLensFlat * position.x * 0.0035 * step(0.05, size) + vec3(bend.x * position.y * position.y, high * position.y - 0.02, bend.y * position.y * position.y)
            : spot + vec3(bend.x, high - 0.02, bend.y) + nod * (position * vec3(open, 1.9 - 0.9 * open, open)) * wide;
          vPoppy = vec4(part, own);`);
    shader.fragmentShader = withoutReflections(shader.fragmentShader)
      .replace("#include <common>", "#include <common>\nvarying vec4 vPoppy;")
      .replace("#include <color_fragment>", /* glsl */ `
          vec3 red = mix(vec3(0.6, 0.022, 0.01), vec3(0.72, 0.075, 0.018), vPoppy.w);
          if (vPoppy.x < 0.5) diffuseColor.rgb = mix(vec3(0.05, 0.08, 0.02), vec3(0.13, 0.16, 0.05), vPoppy.y);
          else if (vPoppy.x < 1.5) {
            // Black at the heart, and paler towards the rim
            diffuseColor.rgb = mix(vec3(0.018, 0.006, 0.012), red * (0.75 + 0.4 * vPoppy.y), smoothstep(0.16, 0.34, vPoppy.y + 0.2 * (vPoppy.z - 0.5)));
            airThin = vec4(diffuseColor.rgb * vec3(1.35, 1.25, 1.1), 1.5);
          } else diffuseColor.rgb = mix(vec3(0.02, 0.018, 0.02), vec3(0.1, 0.13, 0.05), smoothstep(0.55, 0.9, vPoppy.y));`);
  };
  material.customProgramCacheKey = () => "poppies";
  const mesh = new THREE.Mesh(shape, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return {
    update(eye, ahead) { middle.value.copy(eye).addScaledVector(ahead, PATCH * 0.36); },
    dispose() {
      mesh.removeFromParent();
      shape.dispose();
      material.dispose();
    },
  };
}
