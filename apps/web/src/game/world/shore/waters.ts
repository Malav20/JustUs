// The waterfall with the hollow behind it, and the hot spring with its bath house.

import * as THREE from "three";
import { SHORE_PLACES, SOURCE_HEIGHT } from "../../rules/shore";
import { groundHeight } from "../../rules/terrain";
import type { Builder } from "../builder";
import { DARK_WOOD, WOOD, bench, lampPost } from "../furniture";
import type { Site, WorldPart } from "../island";
import { makePuffs } from "../puffs";
import { photoUniforms } from "../textures/surfaces";
import type { Sky } from "../sky";

const SLATE = "#7b818c", PALE_SLATE = "#969ba4";
const LIP = -65.7; // x where the water goes over the edge

/** Water that runs along the second number of its uv, which is in metres. */
function runningWater(sky: Sky, speed: number, clear: string, opacity: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.25, transparent: true, side: THREE.DoubleSide, depthWrite: false, color: clear });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: sky.uniforms.uTime, uSpeed: { value: speed }, uClear: { value: opacity }, uReal: photoUniforms.uReal });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float edge;\nvarying vec3 vRun;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRun = vec3(uv, edge);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        varying vec3 vRun;
        uniform float uTime, uSpeed, uClear, uReal;
        float runHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float runNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(runHash(i), runHash(i + vec2(1, 0)), f.x), mix(runHash(i + vec2(0, 1)), runHash(i + vec2(1, 1)), f.x), f.y);
        }`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        float along = vRun.y - uTime * uSpeed;
        float streak = runNoise(vec2(vRun.x * 2.4, along * 0.5)) * 0.6 + runNoise(vec2(vRun.x * 6.5, along * 1.1)) * 0.4;
        float white = smoothstep(0.42, 0.72, streak + 0.35 * vRun.z);
        if (uReal > 0.5) {
          // Water breaks into strands that tear apart on their way down
          vec2 torn = vec2(vRun.x + 0.35 * runNoise(vec2(vRun.x * 1.3, along * 0.35)), along);
          float strands = runNoise(torn * vec2(4.2, 0.28)) * 0.4 + runNoise(torn * vec2(11.0, 0.7) + 7.0) * 0.32 + runNoise(torn * vec2(26.0, 2.2) + 3.0) * 0.28;
          white = smoothstep(0.26, 0.74, strands + 0.18 * vRun.z);
          streak = strands;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.99, 1.0), white);
        diffuseColor.a = mix(uClear, 0.94, white) * smoothstep(0.0, 0.25, 1.0 - vRun.z + (streak - 0.5) * 0.7);`);
  };
  material.defines = { ...material.defines, USE_UV: "" };
  return material;
}

/** A sheet of points: across from 0 to 1, along from 0 to 1. edge is 1 where the water frays. */
function sheet(columns: number, rows: number, spot: (across: number, along: number) => { at: [number, number, number]; uv: [number, number]; edge: number }): THREE.BufferGeometry {
  const points: number[] = [], uvs: number[] = [], edges: number[] = [], index: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const { at, uv, edge } = spot(i / columns, j / rows);
    points.push(...at);
    uvs.push(...uv);
    edges.push(edge);
    const v = j * (columns + 1) + i;
    if (i < columns && j < rows) index.push(v, v + columns + 1, v + 1, v + 1, v + columns + 1, v + columns + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("edge", new THREE.Float32BufferAttribute(edges, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const side = (across: number) => Math.max(0, Math.abs(across - 0.5) * 2 - 0.55) / 0.45;

function rocks(b: Builder, list: [x: number, y: number, z: number, size: number, stretch: [number, number, number]][]) {
  // Real boulders don't stick to the face of a cliff
  list.forEach(([x, y, z, size, stretch], i) => (b.masons && y > 2.5 && y < 9) || b.ball(x, y, z, size, i % 2 ? SLATE : PALE_SLATE, stretch, { yaw: i * 1.3, roll: 0.2 * Math.sin(i * 2) }));
}

export function buildFalls(site: Site): WorldPart {
  const { falls, source } = SHORE_PLACES;
  const top = SOURCE_HEIGHT;
  site.build((b) => {
    // The roof of the hollow, which the stream runs over
    b.box(-69.1, top - 1.5, 528, 6.8, 1.45, 8.8, site.real ? "#a5866a" : SLATE, { of: "rock" });
    b.solid(-69.1, 528, 6.8, 8.8, top - 1.5, top - 0.02);
    for (const [x, z, size] of [[-68.8, 524.6, 1.1], [-69.4, 531.4, 1.2], [-67.2, 531.6, 0.7]]) b.ball(x, top - 0.02, z, size, "#8f9c4c", [1.3, 0.1, 0.8]);
    rocks(b, [
      [-66.2, top - 0.9, 524.7, 1.5, [1, 0.8, 1.3]], [-66.1, top - 1, 531.4, 1.6, [1, 0.8, 1.2]], [-66.4, top - 1.7, 528, 1.5, [0.8, 0.6, 2.2]],
      [-65.9, top + 0.1, 525.3, 0.65, [1, 0.8, 1]], [-65.9, top + 0.1, 530.7, 0.7, [1, 0.75, 1.1]], [-67.6, top + 0.1, 525, 0.5, [1.2, 0.8, 1]], [-68.6, top + 0.1, 531, 0.55, [1.3, 0.8, 1]],
      [-65, 1.2, 523.4, 1.9, [0.9, 1.3, 1]], [-64.8, 4.2, 522.8, 1.7, [0.9, 1.5, 1.1]], [-65.4, 7.6, 523.2, 1.6, [0.8, 1.6, 1]],
      [-65.2, 0.7, 530.5, 1.1, [0.8, 1.4, 0.8]], [-65.9, 1.3, 525.2, 1.3, [0.9, 1.6, 0.9]], [-65.7, 7.4, 531.4, 1.2, [0.8, 1.7, 0.9]],
      [-63.6, -0.2, 531.9, 0.9, [1.1, 0.7, 1]], [-62.5, -0.3, 525.1, 0.8, [1.2, 0.7, 1]], [-61.2, -0.35, 524.2, 0.6, [1, 0.8, 1.1]],
      [-54.6, 0.7, 523.6, 0.8, [1.1, 0.7, 1]], [-53.6, 0.8, 530.8, 0.6, [1.1, 0.8, 1]], [-55.4, 0.6, 533.4, 0.75, [1, 0.7, 1.2]],
    ]);
    b.post(-66, 531.6, 1, 6, top + 0.3);
    // Round the source, stones that you can hop over
    for (let i = 0; i < 13; i++) {
      const turn = 0.55 + (i / 12) * (Math.PI * 2 - 1.1);
      const [x, z] = [source.x + Math.cos(turn) * 2.7, source.z + Math.sin(turn) * 2.7];
      b.ball(x, top + 0.05, z, 0.36 + (i % 3) * 0.07, i % 2 ? SLATE : PALE_SLATE, [1.1, 0.7, 1]);
    }
    // In the hollow: a dry corner with a rug, a jar of glow and paws on the wall
    b.tube(-69.9, 0.42, 528.9, 0.85, 0.85, 0.06, "#c95f7c", {}, 18);
    b.tube(-69.9, 0.43, 528.9, 0.55, 0.55, 0.06, "#fbe9cf", {}, 18);
    b.tube(-70.3, 0.42, 526.8, 0.14, 0.14, 0.3, "#c8f1d8", { glows: true }, 10);
    b.tube(-70.3, 0.72, 526.8, 0.15, 0.15, 0.06, WOOD, {}, 10);
    b.lamp(-70.3, 0.65, 526.8, 6);
    const steps = [[-52.8, 526.2], [-53.4, 527.6]];
    steps.forEach(([x, z]) => b.tube(x, groundHeight(x, z) - 0.2, z, 0.55, 0.5, 0.3, PALE_SLATE, {}, 9));
    lampPost(b, -50.6, groundHeight(-50.6, 527.6), 527.6, 2.5);
    bench(b, -53, groundHeight(-53, 522.4), 522.4, -0.9, "#7fb0b4");
  });

  // Down the edge, along the top, and the pool of the source
  const wide = 4.3;
  const falling = sheet(12, 18, (across, along) => {
    const down = along * (top + 0.35);
    const bulge = 0.25 * Math.cos((across - 0.5) * Math.PI);
    return {
      at: [LIP + 0.1 + 0.95 * Math.sqrt(along) + bulge, top + 0.06 - down, 528 + (across - 0.5) * wide * (1 + 0.16 * along)],
      uv: [across * wide, down], edge: side(across),
    };
  });
  const stream = sheet(8, 8, (across, along) => ({
    at: [source.x + 1 + along * (LIP + 0.35 - source.x - 1), top + 0.06 + 0.01 * Math.sin(along * 9), 528 + (across - 0.5) * (3.4 + 0.9 * along)],
    uv: [across * wide, along * 7 - 7], edge: side(across) * 0.9,
  }));
  const spill = sheet(26, 4, (across, along) => {
    const turn = across * Math.PI * 2, out = 0.3 + along * 2.5;
    return { at: [LIP + 1.5 + Math.cos(turn) * out * 0.85, 0.045, 528 + Math.sin(turn) * out * 1.25], uv: [across * 9, along * 3], edge: along };
  });
  const [fast, slow] = site.real ? [runningWater(site.sky, 5.2, "#8fa5a6", 0.42), runningWater(site.sky, 1.5, "#5f7d7c", 0.5)] : [runningWater(site.sky, 5.2, "#7cc7d6", 0.62), runningWater(site.sky, 1.5, "#5fb4c4", 0.7)];
  const pond = new THREE.Mesh(new THREE.CircleGeometry(2.55, 26).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: site.real ? "#4b7271" : "#4fa9bb", roughness: 0.15, transparent: true, opacity: 0.86 }));
  pond.position.set(source.x, top + 0.05, source.z);
  const back = new THREE.Mesh(falling, fast);
  back.position.x = -0.3;
  back.scale.z = 0.9;
  back.position.z = 528 * 0.1;
  const meshes = [new THREE.Mesh(falling, fast), back, new THREE.Mesh(stream, slow), new THREE.Mesh(spill, slow), pond];
  meshes.forEach((mesh) => { mesh.renderOrder = 2; mesh.receiveShadow = true; });
  site.scene.add(...meshes);
  const mist = makePuffs(site.scene, { count: 34, x: LIP + 1.6, y: 0.1, z: falls.z, radius: 2.4, rise: 3.2, seconds: 4.2, size: 2.9, opacity: 0.5 });

  return {
    update({ seconds, dark, focus }) {
      const isNear = Math.hypot(focus.x - falls.x, focus.z - falls.z) < 170 && focus.y < 200;
      meshes.forEach((mesh) => { mesh.visible = isNear; });
      mist.points.visible = isNear;
      if (isNear) mist.update(seconds, dark);
    },
    dispose() {
      meshes.forEach((mesh) => mesh.removeFromParent());
      [falling, stream, spill, pond.geometry, pond.material, fast, slow, mist].forEach((thing) => thing.dispose());
    },
  };
}

export function buildSpring(site: Site): WorldPart {
  const { x, z } = SHORE_PLACES.spring;
  site.build((b) => {
    // Smooth stones along the water's edge
    for (let i = 0; i < 26; i++) {
      const turn = (i / 26) * Math.PI * 2 + 0.05;
      let out = 5;
      while (out < 9 && groundHeight(x + Math.cos(turn) * out, z + Math.sin(turn) * out) < 0.28) out += 0.15;
      const [px, pz] = [x + Math.cos(turn) * out, z + Math.sin(turn) * out];
      const size = 0.42 + ((i * 7) % 5) * 0.11;
      b.ball(px, 0.22, pz, size, ["#8a8f98", "#a7a29a", "#767c87"][i % 3], [1.15, 0.7, 1], { yaw: i });
      b.post(px, pz, size * 0.85, -0.5, 0.22 + size * 0.6);
    }
    // Three warm, flat stones in the water, to lie on
    for (const [dx, dz, size] of [[-1.6, 1.4, 1.1], [2.2, -1.6, 0.95], [0.6, 3.1, 0.8]]) {
      b.tube(x + dx, -0.6, z + dz, size, size * 0.92, 0.74, "#9a958d", { of: "rock" }, 14);
      b.post(x + dx, z + dz, size * 0.92, -0.6, 0.14);
    }
    for (const [px, pz] of [[33.2, 549.6], [35, 552]]) {
      const y = groundHeight(px, pz) - 0.06;
      b.tube(px, y, pz, 0.78, 0.88, 0.85, WOOD, {}, 16);
      for (const up of [0.14, 0.6]) b.tube(px, y + up, pz, 0.87, 0.87, 0.08, "#5d5f66", {}, 16);
      b.tube(px, y + 0.845, pz, 0.74, 0.74, 0.02, "#a9e6dc", {}, 16);
      b.post(px, pz, 0.86, y, y + 0.62);
      b.box(px + 1.15, y, pz, 0.5, 0.3, 0.5, DARK_WOOD, { solid: true });
    }
    bathHouse(b, 53.2, groundHeight(53.2, 538.6), 538.6, Math.atan2(x - 53.2, z - 538.6));
    for (const [px, pz] of [[37.8, 537.4], [50.8, 549.4], [44, 555.2]]) stoneLantern(b, px, groundHeight(px, pz) - 0.05, pz);
    bench(b, 36, groundHeight(36, 554.4), 554.4, 2.55, "#8a5a5c");
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(8.2, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: site.real ? "#8fb5a8" : "#9fe3da", roughness: 0.3, transparent: true, opacity: 0.55, depthWrite: false }));
  water.position.set(x, 0.035, z);
  water.renderOrder = 2;
  site.scene.add(water);
  const steam = makePuffs(site.scene, { count: 46, x, y: 0.1, z, radius: 5.8, rise: 2.8, seconds: 6.5, size: 2.7, opacity: 0.38 });
  return {
    update({ seconds, dark, focus }) {
      const isNear = Math.hypot(focus.x - x, focus.z - z) < 150 && focus.y < 200;
      water.visible = steam.points.visible = isNear;
      if (isNear) steam.update(seconds, dark);
    },
    dispose() {
      water.removeFromParent();
      water.geometry.dispose();
      water.material.dispose();
      steam.dispose();
    },
  };
}

function stoneLantern(b: Builder, x: number, y: number, z: number) {
  b.at(x, y, z, 0.4, () => {
    b.tube(0, 0, 0, 0.3, 0.26, 0.16, "#8a8f98", {}, 8);
    b.tube(0, 0.16, 0, 0.12, 0.12, 0.6, "#969ba4", {}, 8);
    b.box(0, 0.76, 0, 0.52, 0.09, 0.52, "#8a8f98");
    b.box(0, 0.85, 0, 0.3, 0.32, 0.3, "#fff1c9", { glows: true });
    for (const s of [-1, 1]) for (const e of [-1, 1]) b.box(s * 0.18, 0.85, e * 0.18, 0.07, 0.32, 0.07, "#8a8f98");
    b.tube(0, 1.17, 0, 0.52, 0.08, 0.3, "#767c87", { yaw: Math.PI / 4 }, 4);
    b.ball(0, 1.5, 0, 0.09, "#8a8f98");
    b.post(0, 0, 0.28, 0, 1.4);
    b.lamp(0, 1.02, 0, 6);
  });
}

/** Open to the spring, with curtains to walk under. */
function bathHouse(b: Builder, x: number, y: number, z: number, yaw: number) {
  b.at(x, y, z, yaw, () => {
    const [w, d, h, rise] = [5, 3.6, 2.7, 1.3];
    b.box(0, -0.6, 0, w + 0.5, 0.82, d + 0.6, "#b18a5c", { solid: true });
    b.box(0, -0.6, d / 2 + 0.7, 2.6, 0.66, 0.9, "#a27c50", { solid: true });
    b.at(0, 0.22, 0, 0, () => {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * (w / 2 - 0.12), 0, sz * (d / 2 - 0.12), 0.22, h, 0.22, "#5f4030", { solid: true });
      b.box(0, 0, -d / 2 + 0.1, w, h, 0.12, "#f2e4c8", { solid: true });
      for (const s of [-1, 1]) {
        b.box(s * (w / 2 - 0.1), 0, 0, 0.12, h, d, "#f2e4c8", { solid: true });
        b.box(s * (w / 2 - 0.02), 0.95, 0, 0.08, 0.1, d, "#5f4030");
        b.box(s * 1.72, 0, d / 2 - 0.1, 1.3, h, 0.1, "#f2e4c8", { solid: true });
      }
      b.box(0, h - 0.22, d / 2 - 0.08, w, 0.22, 0.18, "#5f4030");
      for (let i = 0; i < 4; i++) b.box(-0.78 + i * 0.52, h - 1.05, d / 2 + 0.02, 0.48, 0.85, 0.03, i % 2 ? "#2f5f8c" : "#35699a", { pitch: 0.06 });
      b.ball(0, h - 0.62, d / 2 + 0.07, 0.17, "#fff4e0", [1, 1, 0.2]);
      const slope = rise / (d / 2), long = Math.hypot(d / 2 + 0.7, (d / 2 + 0.7) * slope);
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
        const out = (d / 2 + 0.7) * ((i + 0.5) / 4);
        b.box(0, h + rise - out * slope, s * out, w + 1.2, 0.14, long / 4 + 0.08, i % 2 ? "#3a4f68" : "#33465d", { pitch: s * (Math.atan(slope) - 0.05) });
      }
      b.box(0, h + rise + 0.04, 0, w + 1.3, 0.18, 0.3, "#2a3a4e");
      for (const s of [-1, 1]) b.shape(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -d / 2), new THREE.Vector3(0, 0, d / 2), new THREE.Vector3(0, rise, 0)]), s * (w / 2 - 0.1), h, 0, "#f2e4c8");
      b.solid(0, 0, w + 1.2, d + 1.4, h - 0.7 * slope - 0.05, h - 0.7 * slope + 0.15, 0, rise + 0.7 * slope + 0.05);
      // Towels on a shelf, and two paper lanterns
      b.box(-1.4, 0.75, -d / 2 + 0.4, 1.5, 0.07, 0.45, WOOD);
      for (let i = 0; i < 4; i++) b.tube(-1.95 + i * 0.36, 0.82, -d / 2 + 0.4, 0.13, 0.13, 0.22, ["#ffb7c5", "#fff4ea", "#8fd3c8", "#ffe08a"][i], {}, 10);
      b.box(1.3, 0, -d / 2 + 0.55, 1.6, 0.42, 0.5, "#8a6240", { solid: true });
      for (const s of [-1, 1]) {
        b.ball(s * 1.72, h - 0.75, d / 2 + 0.28, 0.24, "#ffd9a0", [1, 1.25, 1], { glows: true });
        b.lamp(s * 1.72, h - 0.75, d / 2 + 0.3, 7);
      }
    });
  });
}
