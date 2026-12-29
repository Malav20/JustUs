// Grass and flowers around whoever is looking. The same few blades are used over and over: one
// that falls behind reappears ahead, always at the spot where it would have grown.

import * as THREE from "three";
import { LAND_SHADER, type LandMaps } from "./maps";
import type { Sky } from "./sky";

const PLACE = /* glsl */ `
  ${LAND_SHADER}
  uniform vec3 uCenter;
  uniform float uTime;
  uniform float uPatch;
  attribute vec4 seed;
  /** Where this plant stands; w shrinks it to nothing at the edge of the patch and up close. */
  vec4 plantAt() {
    vec2 at = uCenter.xz + mod(seed.xy - uCenter.xz + uPatch * 0.5, uPatch) - uPatch * 0.5;
    float far = length(at - uCenter.xz) / (uPatch * 0.5);
    vec3 spot = vec3(at.x, landHeight(at), at.y);
    float near = smoothstep(0.7, 2.2, distance(cameraPosition, spot)); // nothing right in front of the lens
    return vec4(spot, near * (1.0 - smoothstep(0.62, 0.98, far)));
  }
  vec2 windAt(vec2 at) {
    float gust = sin(at.x * 0.35 + uTime * 1.3) * 0.6 + sin(at.y * 0.8 - uTime * 2.1 + at.x) * 0.4;
    return vec2(0.75, 0.45) * gust;
  }`;

function plant(geometry: THREE.InstancedBufferGeometry, count: number, patch: number) {
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) seeds.set([Math.random() * patch, Math.random() * patch, Math.random(), Math.random()], i * 4);
  geometry.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
}

/** A blade: rows that narrow to a point. */
function bladeShape(rows: number): THREE.InstancedBufferGeometry {
  const points: number[] = [], index: number[] = [];
  for (let i = 0; i < rows; i++) {
    const up = (i / rows) ** 0.9;
    const wide = 1 - up ** 2.2;
    points.push(-wide, up, 0, wide, up, 0);
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  }
  points.push(0, 1, 0);
  index.push(2 * rows - 2, 2 * rows - 1, 2 * rows);
  const blade = new THREE.InstancedBufferGeometry();
  blade.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  blade.setAttribute("normal", new THREE.Float32BufferAttribute(Array(points.length / 3).fill([0, 1, 0]).flat(), 3));
  blade.setIndex(index);
  return blade;
}

export interface Grass {
  update(time: number, center: THREE.Vector3, camera: THREE.Camera): void;
  dispose(): void;
}

export function growGrass(scene: THREE.Scene, maps: LandMaps, sky: Sky, density = 1): Grass {
  const shared = { ...maps.uniforms, uSnow: sky.uniforms.uSnow, uAutumn: sky.uniforms.uAutumn, uCenter: { value: new THREE.Vector3() }, uTime: { value: 0 } };

  // Between many blades it is dark at the roots. Where only a few are drawn, that would look like dashes
  const root = 0.1 + 0.45 * Math.max(0, 1 - density);
  // Two layers: dense and fine round your paws, and a wider one that thins out into the distance
  const layers = [
    { rows: 4, count: 72000, patch: 15, wide: 0.0068, tall: [0.1, 0.17] },
    { rows: 2, count: 66000, patch: 38, wide: 0.0105, tall: [0.14, 0.16] },
  ].map(({ rows, count, patch, wide, tall }) => {
    const blade = bladeShape(rows);
    plant(blade, Math.round(count * density), patch);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared, { uPatch: { value: patch } });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${PLACE}\nvarying vec2 vOn;\nvarying float vTint;\nvarying vec3 vSpot;\nvarying vec3 vAcross;\nvarying vec3 vFront;\nvarying float vGust;`)
        .replace("#include <begin_vertex>", /* glsl */ `
          vec4 spot = plantAt();
          vec4 nature = landNature(spot.xz);
          // It grows in clumps: some lush, some short, each leaning its own way
          float clump = landNoise(spot.xz * 1.35 + 3.0), lush = 0.55 + 0.75 * clump + 0.25 * landNoise(spot.xz * 0.21);
          float angle = seed.z * 6.2832 + 2.0 * clump;
          float grows = smoothstep(0.62 - 0.3 * seed.w, 0.28, nature.r) * smoothstep(0.55, 0.3, nature.g) * smoothstep(0.5, 0.9, spot.y);
          float tall = (${tall[0].toFixed(3)} + ${tall[1].toFixed(3)} * seed.w * seed.w) * lush * spot.w * grows * mix(1.0, 0.7 * step(0.45, seed.z), nature.b) * mix(1.0, 0.72 * step(0.35, fract(seed.z * 17.0)), uSnow);
          vec2 wind = windAt(spot.xz);
          float curve = position.y * position.y;
          vec2 bend = (vec2(cos(angle * 1.7), sin(angle * 1.7)) * (0.3 + 0.35 * seed.w) + wind * 0.32) * tall * curve;
          // Whoever walks here pushes it aside
          vec2 away = spot.xz - uCenter.xz;
          float pressed = smoothstep(0.5, 0.12, length(away)) * smoothstep(0.7, 0.2, abs(uCenter.y - spot.y));
          bend += normalize(away + 0.001) * pressed * 0.16 * position.y;
          tall *= 1.0 - 0.6 * pressed;
          vec3 across = vec3(cos(angle), 0.0, sin(angle));
          vec3 transformed = spot.xyz + across * position.x * ${wide.toFixed(4)} * (0.75 + 0.5 * seed.z) + vec3(bend.x, position.y * tall * (1.0 - 0.18 * curve), bend.y);
          vOn = vec2(sign(position.x) * step(0.001, abs(position.x)), position.y);
          vTint = seed.w;
          vSpot = vec3(spot.xz, nature.b);
          vAcross = across;
          vFront = normalize(vec3(-across.z, 0.35, across.x));
          vGust = wind.x;`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec2 vOn;\nvarying float vTint;\nvarying vec3 vSpot;\nvarying vec3 vAcross;\nvarying vec3 vFront;\nvarying float vGust;\n${LAND_SHADER}`)
        .replace("#include <color_fragment>", /* glsl */ `
          float up = vOn.y;
          vec3 blade = grassColor(vSpot.xy, vSpot.z, mix(${root.toFixed(2)}, 1.0, up));
          // Some blades are fresh, some already yellow, and a rib runs up the middle
          blade *= mix(vec3(0.8, 0.88, 0.8), mix(vec3(0.95, 1.12, 0.85), vec3(1.32, 1.12, 0.78), step(0.86, vTint)), up * (0.5 + 0.5 * vTint));
          blade *= mix(${(0.36 + root).toFixed(2)}, 1.0, smoothstep(0.0, 0.65, up)) * (0.93 + 0.12 * abs(vOn.x)) * (1.0 + 0.1 * vGust * up);
          // Light shines through the blades when you look towards the sun
          vec3 look = normalize(vViewPosition) * mat3(viewMatrix);
          float through = pow(max(0.0, dot(-look, uAirSun)), 4.0);
          blade *= 1.0 + vec3(1.5, 1.35, 0.5) * through * up;
          blade = mix(blade, vec3(0.86, 0.91, 0.98), uSnow * smoothstep(0.1, 0.75, up) * 0.85);
          diffuseColor.rgb = blade;`)
        .replace("#include <normal_fragment_begin>", /* glsl */ `
          vec3 front = vFront * (dot(vFront, normalize(vViewPosition) * mat3(viewMatrix)) < 0.0 ? -1.0 : 1.0);
          vec3 normal = normalize((viewMatrix * vec4(normalize(vec3(0.0, 1.0, 0.0) + front * 0.42 * up + vAcross * vOn.x * 0.3), 0.0)).xyz);
          vec3 nonPerturbedNormal = normal;`);
    };
    return new THREE.Mesh(blade, material);
  });

  // A flower: a stem, and a flat head of five petals that leans towards whoever looks at it
  const flower = new THREE.InstancedBufferGeometry();
  const points: number[] = [-0.006, 0, 0, 0.006, 0, 0, 0, 0.92, 0];
  const kinds: number[] = [0, 0, 0];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const at = (turn: number, r: number, y: number) => [Math.cos(a + turn) * r, y, Math.sin(a + turn) * r];
    points.push(0, 0, 0, ...at(-0.5, 0.24, 0), ...at(0.5, 0.24, 0), ...at(-0.5, 0.24, 0), ...at(-0.22, 0.34, 0), ...at(0.5, 0.24, 0));
    points.push(...at(-0.22, 0.34, 0), ...at(0.22, 0.34, 0), ...at(0.5, 0.24, 0), 0, 0.02, 0, ...at(-0.63, 0.1, 0.02), ...at(0.63, 0.1, 0.02));
    kinds.push(2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1);
  }
  flower.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  flower.setAttribute("normal", new THREE.Float32BufferAttribute(Array(points.length / 3).fill([0, 1, 0]).flat(), 3));
  flower.setAttribute("kind", new THREE.Float32BufferAttribute(kinds, 1));
  const flowerPatch = 60;
  plant(flower, Math.round(1500 * density), flowerPatch);
  const flowerMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  flowerMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uPatch: { value: flowerPatch } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${PLACE}\nattribute float kind;\nvarying vec3 vPaint;`)
      .replace("#include <begin_vertex>", /* glsl */ `
        vec4 spot = plantAt();
        // More of them where flowers like it, none on paths and sand
        vec4 nature = landNature(spot.xz);
        float blooms = step(seed.w * 0.9 + 0.04, nature.a) * step(max(nature.r, nature.g), 0.3) * step(0.6, spot.y) * step(uSnow, 0.5) * step(uAutumn * 0.6, seed.z);
        spot.w *= blooms;
        float tall = (0.2 + 0.16 * fract(seed.w * 7.0)) * spot.w;
        float size = 0.17 * spot.w;
        vec2 sway = windAt(spot.xz) * 0.09 * position.y * tall * 2.0;
        vec3 transformed;
        if (kind < 0.5) {
          transformed = spot.xyz + vec3(position.x * spot.w + sway.x, position.y * tall, sway.y);
        } else {
          vec3 middle = spot.xyz + vec3(windAt(spot.xz).x * 0.17 * tall, 0.92 * tall, windAt(spot.xz).y * 0.17 * tall);
          vec3 facing = normalize(normalize(cameraPosition - middle) + vec3(seed.z - 0.5, 0.75, seed.w - 0.5));
          vec3 across = normalize(cross(vec3(0.0, 1.0, 0.01), facing));
          transformed = middle + (across * position.x + cross(facing, across) * position.z + facing * position.y) * size;
        }
        vec3 petals = seed.z < 0.35 ? vec3(1.0, 0.98, 0.94) : seed.z < 0.6 ? vec3(1.0, 0.76, 0.16) : seed.z < 0.82 ? vec3(0.95, 0.42, 0.52) : vec3(0.55, 0.47, 0.9);
        vPaint = kind < 0.5 ? vec3(0.23, 0.46, 0.16) : kind < 1.5 ? vec3(0.95, 0.65, 0.1) : petals;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPaint;")
      .replace("#include <color_fragment>", "diffuseColor.rgb = vPaint;")
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);\nvec3 nonPerturbedNormal = normal;");
  };

  const meshes = [...layers, new THREE.Mesh(flower, flowerMaterial)];
  for (const mesh of meshes) {
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  return {
    update(time, center) {
      shared.uTime.value = time;
      shared.uCenter.value.copy(center);
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
