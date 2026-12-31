// The ground: a mesh in tiles, painted per pixel with grass, paths, sand, forest floor and rock.

import * as THREE from "three";
import { STEP, TILES, heightGrid } from "../rules/terrain";
import type { LandMaps } from "./maps";
import type { RealWorld } from "./real/assets";
import { REAL_LAND_COLOR, REAL_LAND_TOP } from "./real/land";
import { realLook } from "./real/mode";
import type { Sky } from "./sky";
import { LAND_COLOR, LAND_NORMAL, LAND_TOP } from "./textures/land";
import { surfaceUniforms } from "./textures/surfaces";

const PART = 68; // metres; the ground is drawn in squares of this size, and only those in view
/** Which measured heights a square is drawn from (each, every second, every fourth), until how many metres away. */
const LEVELS = [{ every: 1, until: 4 }, { every: 2, until: 48 }, { every: 4, until: Infinity }];
/** Below this many metres the sea hides its ground. */
const SEEN_DEPTH = -5;
/** How deep the edges of a square go down, so that no gap shows next to one with fewer points. */
const SKIRT = 1.2;

export interface Ground {
  contact(body: THREE.Group): void;
  /** Fewer triangles where it is far away. */
  update(eye: THREE.Vector3): void;
  dispose(): void;
}

export function makeGround(scene: THREE.Scene, maps: LandMaps, sky: Sky, real: RealWorld | null = null): Ground {
  const paws = Array.from({ length: 4 }, () => new THREE.Vector3(0, -100, 0));
  const animal = new THREE.Vector4(0, -100, 0, 1);
  let previous: THREE.Group | null = null;
  let toes: (THREE.Object3D | undefined)[] = [];
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  if (real && !realLook.isLight) material.defines = { ...material.defines, LAND_DEPTH: "" }; // see landDepth
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFeet = { value: paws };
    shader.uniforms.uBody = { value: animal };
    Object.assign(shader.uniforms, maps.uniforms, surfaceUniforms, { uSnow: sky.uniforms.uSnow, uAutumn: sky.uniforms.uAutumn }, real && real.skins);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLand;\nvarying vec3 vLandNormal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLand = position;\nvLandNormal = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${real ? REAL_LAND_TOP : LAND_TOP}`)
      .replace("#include <color_fragment>", real ? REAL_LAND_COLOR : LAND_COLOR)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = landRough;")
      .replace("#include <normal_fragment_maps>", LAND_NORMAL);
  };

  const meshes: THREE.Mesh[] = [];
  const squares: { mesh: THREE.Mesh; box: THREE.Box3; ranges: [number, number][]; level: number }[] = [];
  for (const tile of TILES) {
    const heights = heightGrid(tile);
    const all = tile.size / STEP;
    const at = (i: number, j: number) => heights[Math.max(0, Math.min(all, j)) * (all + 1) + Math.max(0, Math.min(all, i))];
    const parts = Math.round(tile.size / PART);
    const cells = all / parts;
    for (let part = 0; part < parts * parts; part++) {
      const [ti, tj] = [part % parts, Math.floor(part / parts)];
      const side = cells + 1, inside = side * side;
      const points = new Float32Array((inside + side * 4) * 3);
      const normals = new Float32Array(points.length);
      const index: number[] = [];
      const normal = new THREE.Vector3();
      for (let j = 0; j <= cells; j++) {
        for (let i = 0; i <= cells; i++) {
          const [gi, gj] = [ti * cells + i, tj * cells + j];
          const v = j * (cells + 1) + i;
          points.set([tile.x + gi * STEP - tile.size / 2, at(gi, gj), tile.z + gj * STEP - tile.size / 2], v * 3);
          normal.set(at(gi - 1, gj) - at(gi + 1, gj), 2 * STEP, at(gi, gj - 1) - at(gi, gj + 1)).normalize().toArray(normals, v * 3);
        }
      }
      // The same edges once more, further down
      const edges = [(k: number) => k, (k: number) => cells * side + k, (k: number) => k * side, (k: number) => k * side + cells];
      edges.forEach((edge, e) => {
        for (let k = 0; k <= cells; k++) {
          const [from, to] = [edge(k) * 3, (inside + e * side + k) * 3];
          points.copyWithin(to, from, from + 3);
          normals.copyWithin(to, from, from + 3);
          points[to + 1] -= SKIRT;
        }
      });
      const ranges = LEVELS.map(({ every: n }): [number, number] => {
        const start = index.length;
        for (let j = 0; j < cells; j += n) {
          for (let i = 0; i < cells; i += n) {
            const v = j * side + i;
            // Split like groundHeight() in terrain.ts, or paws would sink in
            index.push(v, v + side * n, v + n, v + n, v + side * n, v + side * n + n);
          }
        }
        if (n > 1) edges.forEach((edge, e) => {
          for (let k = 0; k < cells; k += n) {
            const [a, b, c, d] = [edge(k), edge(k + n), inside + e * side + k, inside + e * side + k + n];
            if (e === 1 || e === 2) index.push(a, c, b, b, c, d);
            else index.push(a, b, c, b, d, c);
          }
        });
        return [start, index.length - start];
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
      geometry.setIndex(index);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      scene.add(mesh);
      meshes.push(mesh);
      geometry.computeBoundingBox();
      geometry.setDrawRange(...ranges[0]);
      if (cells % 4 === 0) squares.push({ mesh, box: geometry.boundingBox!, ranges, level: 0 });
    }
  }
  return {
    contact(body) {
      if (!real) return;
      if (previous !== body) {
        previous = body;
        toes = ["frontLToe", "frontRToe", "hindLToe", "hindRToe"].map(name => body.getObjectByName(name));
      }
      animal.set(body.position.x, body.position.y, body.position.z, body.scale.x);
      toes.forEach((toe, i) => {
        if (toe) toe.getWorldPosition(paws[i]);
        else paws[i].set(0, -100, 0);
      });
    },
    update(eye) {
      for (const square of squares) {
        const away = square.box.distanceToPoint(eye);
        // From above the water nobody sees the bottom of the open sea
        square.mesh.visible = eye.y < 0.5 || away < 45 || square.box.max.y > SEEN_DEPTH;
        const level = LEVELS.findIndex(({ until }) => away <= until);
        if (level !== square.level) square.mesh.geometry.setDrawRange(...square.ranges[(square.level = level)]);
      }
    },
    dispose() {
      meshes.forEach((mesh) => { mesh.removeFromParent(); mesh.geometry.dispose(); });
      material.dispose();
    },
  };
}
