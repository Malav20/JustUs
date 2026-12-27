// The ground: a mesh in tiles, painted per pixel with grass, paths, sand, forest floor and rock.

import * as THREE from "three";
import { STEP, TILES, heightGrid } from "../rules/terrain";
import type { LandMaps } from "./maps";
import type { Sky } from "./sky";
import { LAND_COLOR, LAND_NORMAL, LAND_TOP } from "./textures/land";
import { surfaceUniforms } from "./textures/surfaces";

const PART = 68; // metres; the ground is drawn in squares of this size, and only those in view

export function makeGround(scene: THREE.Scene, maps: LandMaps, sky: Sky): { dispose(): void } {
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, maps.uniforms, surfaceUniforms, { uSnow: sky.uniforms.uSnow, uAutumn: sky.uniforms.uAutumn });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLand;\nvarying vec3 vLandNormal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLand = position;\nvLandNormal = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${LAND_TOP}`)
      .replace("#include <color_fragment>", LAND_COLOR)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = landRough;")
      .replace("#include <normal_fragment_maps>", LAND_NORMAL);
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
