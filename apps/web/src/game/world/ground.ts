// The ground: a mesh in tiles, painted per pixel with grass, paths, sand, forest floor and rock.

import * as THREE from "three";
import { STEP, TILES, heightGrid } from "../rules/terrain";
import { LAND_SHADER, type LandMaps } from "./maps";
import type { Sky } from "./sky";

const PART = 68; // metres; the ground is drawn in squares of this size, and only those in view

export function makeGround(scene: THREE.Scene, maps: LandMaps, sky: Sky): { dispose(): void } {
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, maps.uniforms, { uSnow: sky.uniforms.uSnow, uAutumn: sky.uniforms.uAutumn });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLand;\nvarying float vSteep;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLand = position;\nvSteep = 1.0 - normal.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vLand;\nvarying float vSteep;\n${LAND_SHADER}\n// A hard edge, one pixel wide\nfloat crisp(float edge, float x) { float soft = max(fwidth(x), 0.0001) * 0.7; return smoothstep(edge - soft, edge + soft, x); }`)
      .replace("#include <color_fragment>", /* glsl */ `
        vec2 at = vLand.xz;
        vec4 nature = landNature(at);
        float fine = landNoise(at * 3.1), grain = landNoise(at * 13.0);
        vec3 land = grassColor(at, nature.b, 0.5 + 0.25 * fine);
        land = mix(land, vec3(0.16, 0.15, 0.07) * (0.8 + 0.5 * fine), nature.b * smoothstep(0.45, 0.75, landNoise(at * 0.9)) * 0.7);
        vec3 rock = mix(vec3(0.36, 0.34, 0.3), vec3(0.52, 0.48, 0.41), fine * 0.6 + grain * 0.4);
        rock = mix(rock, rock * vec3(0.86, 0.93, 1.1) + 0.02, step(330.0, at.y)); // slate on the far shore
        land = mix(land, rock, smoothstep(0.24, 0.34, vSteep + 0.08 * (fine - 0.5)));
        // Hard, slightly ragged edges instead of a blur
        float sandy = smoothstep(0.38, 0.62, nature.g + 0.25 * (fine - 0.5));
        sandy *= 1.0 - step(330.0, at.y) * smoothstep(0.25, 0.42, vSteep); // bare rock behind the falls
        vec3 sand = mix(vec3(0.78, 0.65, 0.4), vec3(0.9, 0.78, 0.53), landNoise(at * 0.5) * 0.6 + grain * 0.4);
        land = mix(land, sand, sandy);
        float trodden = smoothstep(0.4, 0.6, nature.r + 0.3 * (fine - 0.5));
        vec3 earth = mix(vec3(0.52, 0.36, 0.2), vec3(0.68, 0.5, 0.3), 0.6 * landNoise(at * 1.3) + 0.4 * grain);
        earth = mix(earth, vec3(0.72, 0.62, 0.47), crisp(0.8, landNoise(at * 5.0 + 40.0)) * 0.6);
        land = mix(land, earth, trodden * (1.0 - sandy * 0.55));
        // Snow lies thickest on the grass, thinly on paths, and not where the waves reach
        float snow = uSnow * smoothstep(0.55, 1.5, vLand.y + 0.5 * (fine - 0.5)) * (1.0 - 0.72 * trodden) * (1.0 - 0.45 * sandy) * smoothstep(0.4, 0.22, vSteep);
        snow *= smoothstep(0.05, 0.4, 0.55 + 0.6 * landNoise(at * 0.23) - 0.35 * nature.b);
        land = mix(land, mix(vec3(0.74, 0.82, 0.93), vec3(0.93, 0.96, 1.0), 0.5 * fine + 0.5 * landNoise(at * 0.4)), snow);
        // Wet sand along the water, darker below it
        land *= mix(1.0, 0.68, smoothstep(0.32, 0.05, vLand.y));
        land = mix(land, vec3(0.1, 0.28, 0.32), smoothstep(-0.3, -4.0, vLand.y) * 0.8);
        diffuseColor.rgb = land;`);
  };

  const meshes: THREE.Mesh[] = [];
  for (const tile of TILES) {
    const heights = heightGrid(tile);
    const all = tile.size / STEP;
    const at = (i: number, j: number) => heights[Math.max(0, Math.min(all, j)) * (all + 1) + Math.max(0, Math.min(all, i))];
    const parts = Math.round(tile.size / PART);
    const cells = all / parts;
    for (let part = 0; part < parts * parts; part++) {
      const [ti, tj] = [part % parts, Math.floor(part / parts)];
      const points = new Float32Array((cells + 1) ** 2 * 3);
      const normals = new Float32Array(points.length);
      const index: number[] = [];
      const normal = new THREE.Vector3();
      for (let j = 0; j <= cells; j++) {
        for (let i = 0; i <= cells; i++) {
          const [gi, gj] = [ti * cells + i, tj * cells + j];
          const v = j * (cells + 1) + i;
          points.set([tile.x + gi * STEP - tile.size / 2, at(gi, gj), tile.z + gj * STEP - tile.size / 2], v * 3);
          normal.set(at(gi - 1, gj) - at(gi + 1, gj), 2 * STEP, at(gi, gj - 1) - at(gi, gj + 1)).normalize().toArray(normals, v * 3);
          // Split like groundHeight() in terrain.ts, or paws would sink in
          if (i < cells && j < cells) index.push(v, v + cells + 1, v + 1, v + 1, v + cells + 1, v + cells + 2);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
      geometry.setIndex(index);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      scene.add(mesh);
      meshes.push(mesh);
    }
  }
  return {
    dispose() {
      meshes.forEach((mesh) => { mesh.removeFromParent(); mesh.geometry.dispose(); });
      material.dispose();
    },
  };
}
