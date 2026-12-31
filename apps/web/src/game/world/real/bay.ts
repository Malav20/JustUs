// What lies across the water: mountains round the bay, and two small towns at their
// feet. Nobody can go there, so nothing here is solid and nothing of it is in rules/.

import * as THREE from "three";
import { noise, ramp, randomFrom } from "../../rules/random";
import type { Sky } from "../sky";

// Seen from the middle of your island: degrees from the east over the south to the west
const FROM = -4, TO = 176;
const SHORE_AT = 590, WIDE = 265;
/** Where the peaks are, how high and how broad. In the evening the sun goes down right of the highest. */
const PEAKS = [[141, 205, 9], [127, 118, 9], [152, 104, 7], [112, 60, 10], [165, 42, 9], [90, 62, 12], [50, 185, 9], [36, 120, 9], [64, 112, 10], [18, 74, 10]] as const;
const TOWNS = [{ at: 128, wide: 17, houses: 165 }, { at: 58, wide: 17, houses: 125 }];

const shoreAt = (deg: number) => SHORE_AT + 46 * (noise(deg / 7 + 3, 1.5) - 0.5) + 14 * (noise(deg / 1.6, 8.5) - 0.5);
const crag = (x: number, z: number) => 1 - Math.abs(2 * noise(x, z) - 1);

function heightAt(deg: number, r: number): number {
  const a = (deg * Math.PI) / 180, x = Math.cos(a) * r, z = Math.sin(a) * r;
  const inland = r - shoreAt(deg);
  if (inland < 0) return -4;
  const top = PEAKS.reduce((sum, [at, high, wide]) => sum + high * Math.exp(-(((deg - at) / wide) ** 2)), 14) * ramp(FROM, FROM + 14, deg) * ramp(TO, TO - 12, deg);
  const up = Math.min(1, inland / (WIDE * 0.72));
  // A gentle foot for the towns, then walls of rock that end in a jagged edge
  const rise = 0.16 * ramp(0, 0.3, up) + 0.84 * ramp(0.2, 1, up) ** 1.15;
  const rough = 0.42 * crag(x / 105 + 9, z / 105) + 0.3 * crag(x / 47, z / 47 + 5) + 0.18 * crag(x / 21 + 2, z / 21) + 0.1 * noise(x / 9, z / 9);
  const cliffs = rise * (0.62 + 0.62 * rough);
  return 1.5 + ramp(0, 60, inland) * 5 + top * cliffs * (1 - 0.35 * ramp(0.94, 1.3, inland / (WIDE * 0.72)));
}

/** The haze over the water, thicker low down. What lies behind it shows through more than air.ts would let it. */
const haze = (most: number, least: number) => /* glsl */ `
  #ifdef USE_FOG
    vec3 airTo = normalize(vAir);
    float veil = mix(${most.toFixed(2)}, ${least.toFixed(2)}, smoothstep(0.0, 0.2, airTo.y)) * mix(0.86, 1.0, clamp(uAirMood.y - 0.3, 0.0, 1.0));
    vec3 beyond = airHaze(airTo);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, beyond * mix(0.94, 0.62, uAirGold), veil);
  #endif`;

export interface Bay { dispose(): void }

export function makeBay(scene: THREE.Scene, sky: Sky, isRich: boolean): Bay {
  // ── the mountains ─────────────────────────────────────────────────────────
  const across = isRich ? 400 : 150, deep = isRich ? 34 : 16;
  const points = new Float32Array((across + 1) * (deep + 1) * 3);
  const index: number[] = [];
  for (let i = 0; i <= across; i++) {
    const deg = FROM + ((TO - FROM) * i) / across, a = (deg * Math.PI) / 180;
    for (let j = 0; j <= deep; j++) {
      const r = shoreAt(deg) - 6 + (j / deep) * WIDE;
      points.set([Math.cos(a) * r, heightAt(deg, r), Math.sin(a) * r], (i * (deep + 1) + j) * 3);
      if (i < across && j < deep) {
        const v = i * (deep + 1) + j;
        index.push(v, v + 1, v + deep + 1, v + 1, v + deep + 2, v + deep + 1);
      }
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.BufferAttribute(points, 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  const stone = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide });
  stone.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uSnow: sky.uniforms.uSnow, uAutumn: sky.uniforms.uAutumn });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSpot, vSlope;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position;\nvSlope = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSpot, vSlope;\nuniform float uSnow, uAutumn;")
      .replace("#include <color_fragment>", /* glsl */ `
        vec4 grainy = texture2D(uAirCloudMap, vSpot.xz * 0.006 + vSpot.y * 0.004), finer = texture2D(uAirCloudMap, vSpot.zy * 0.021 + vSpot.x * 0.009);
        float flatness = abs(normalize(vSlope).y);
        vec3 rock = mix(vec3(0.2, 0.17, 0.165), vec3(0.5, 0.44, 0.4), grainy.r * 0.6 + finer.g * 0.55);
        vec3 scrub = mix(vec3(0.045, 0.06, 0.03), vec3(0.13, 0.145, 0.06), finer.r) * mix(vec3(1.0), vec3(1.7, 1.05, 0.6), uAutumn);
        float green = smoothstep(0.5, 0.78, flatness + 0.35 * (grainy.g - 0.5)) * smoothstep(150.0, 60.0, vSpot.y + 40.0 * finer.b);
        diffuseColor.rgb = mix(rock, scrub, green);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 1.0), uSnow * smoothstep(0.45, 0.7, flatness + 0.2 * finer.g));`)
      .replace("#include <fog_fragment>", haze(0.64, 0.51));
  };
  const mountains = new THREE.Mesh(shape, stone);

  // ── the towns ─────────────────────────────────────────────────────────────
  const houses = [0, 1, 2].map(houseShape);
  const walls = new THREE.MeshStandardMaterial({ roughness: 1 });
  walls.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uDark: sky.uniforms.uDark, uSnow: sky.uniforms.uSnow });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float roof;\nvarying vec3 vPart;\nvarying float vRoof, vLuck;")
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        vec3 sized = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vPart = vec3(abs(normal.x) > 0.5 ? position.z * sized.z : position.x * sized.x, position.y * sized.y, abs(normal.y));
        vRoof = roof;
        vLuck = fract(instanceMatrix[3].x * 0.713 + instanceMatrix[3].z * 0.377);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPart;\nvarying float vRoof, vLuck;\nuniform float uDark, uSnow;")
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        vec2 cell = vPart.xy / vec2(3.4, 3.6), inCell = abs(fract(cell) - 0.5);
        float isWall = (1.0 - step(0.3, vPart.z)) * step(vRoof, 0.1), tiled = step(0.9, vRoof);
        // Not every wall has a window in every place; some are doors to a balcony
        float has = step(0.24, fract(sin(dot(floor(cell), vec2(41.3, 17.9)) + vLuck * 57.0) * 9187.3)) * isWall;
        float tall = step(0.72, fract(vLuck * 13.7 + floor(cell.x) * 0.31));
        float window = step(inCell.x, 0.13) * step(abs(fract(cell.y) - 0.5 + 0.08 * tall), 0.23 + 0.08 * tall) * has;
        float shutter = step(inCell.x, 0.25) * step(0.13, inCell.x) * step(inCell.y, 0.24) * has * step(0.35, vLuck);
        vec2 blot = texture2D(uAirCloudMap, vPart.xy * vec2(0.02, 0.009) + vLuck).rg;
        diffuseColor.rgb *= (0.8 + 0.36 * blot.r) * mix(0.72, 1.0, smoothstep(2.4, 6.0, vPart.y)); // dirt, and the shade of the lanes
        diffuseColor.rgb *= 1.0 - 0.16 * isWall * step(abs(fract(cell.y) - 0.02), 0.03);
        diffuseColor.rgb = mix(diffuseColor.rgb, vLuck < 0.6 ? vec3(0.11, 0.17, 0.15) : vec3(0.26, 0.15, 0.1), shutter * 0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.095, 0.1), window * 0.85);
        vec3 clay = mix(vec3(0.42, 0.17, 0.095), vec3(0.62, 0.31, 0.19), vLuck) * (0.72 + 0.5 * blot.g) * (0.88 + 0.12 * sin(vPart.x * 14.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, clay, tiled);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.91, 1.0), tiled * uSnow * 0.9);
        float isLit = step(0.45, fract(sin(dot(floor(cell), vec2(12.9, 78.2)) + vLuck * 91.0) * 43758.5));`)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += vec3(1.5, 0.8, 0.3) * window * isLit * smoothstep(0.3, 0.9, uDark);")
      .replace("#include <fog_fragment>", haze(0.61, 0.49));
  };
  const random = randomFrom(77);
  const paints = ["#e9d3ae", "#e2b088", "#d9a583", "#f0e2c8", "#dcb573", "#cf9c88", "#e8c9a0", "#d3b596", "#efe6d6", "#e6d8bf"].map((color) => new THREE.Color(color).multiplyScalar(1.5));
  const spot = new THREE.Object3D();
  const found = houses.map((): { matrix: THREE.Matrix4; color: THREE.Color }[] => []);
  const greens: { matrix: THREE.Matrix4; color: THREE.Color }[][] = [[], []];
  const stand = (deg: number, r: number, size: number[], turn: number, sunk: number) => {
    const a = (deg * Math.PI) / 180;
    spot.position.set(Math.cos(a) * r, heightAt(deg, r) - sunk, Math.sin(a) * r);
    spot.rotation.y = -a - Math.PI / 2 + turn;
    spot.scale.set(size[0], size[1], size[2]);
    spot.updateMatrix();
    return spot.matrix.clone();
  };
  for (const { at, wide, houses: count } of TOWNS) {
    // A church with its tower, and a long hall
    found[0].push({ matrix: stand(at, shoreAt(at) + 42, [6, 35, 6], 0.2, 3), color: paints[1] }, { matrix: stand(at + 0.9, shoreAt(at + 0.9) + 42, [20, 16, 12], 0.2, 3), color: paints[3] });
    const built: [number, number][] = [];
    for (let k = 0; k < count * 1.5; k++) {
      // In rows along the water, closer together there, and fewer up the slope and at the ends
      const row = Math.floor(random() ** 1.6 * 8);
      const deg = at + (random() + random() - 1) * wide * (1 - row * 0.085);
      const r = shoreAt(deg) + 7 + row * 9.5 + random() * 4, a = (deg * Math.PI) / 180;
      const [w, h, d] = [7 + random() * 8, 5.5 + Math.floor(random() ** 1.3 * 4) * 2.7 - (row > 4 ? 2 : 0), 7.5 + random() * 3.5];
      const [turn, isSide, kind, color] = [(random() - 0.5) * 0.24, random() < 0.32, random(), paints[Math.floor(random() * paints.length)].clone().multiplyScalar(0.82 + random() * 0.3)];
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      if (built.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 10.3)) continue;
      built.push([x, z]);
      found[kind < 0.42 ? 0 : kind < 0.76 ? 1 : 2].push({ matrix: stand(deg, r, [w, h + 3, d], turn + (isSide ? Math.PI / 2 : 0), 3), color });
    }
    for (let k = 0; k < count * (isRich ? 2.1 : 0.38); k++) {
      const deg = at + (random() + random() - 1) * wide * 1.25, r = shoreAt(deg) + 8 + random() ** 0.8 * 80, isSlim = random() < 0.35;
      const size = isSlim ? [0.9 + random() * 0.5, 3.6 + random() * 2.6, 0.9 + random() * 0.5] : [1.7 + random() * 1.7, 1.7 + random() * 1.4, 1.7 + random() * 1.7];
      greens[isSlim ? 1 : 0].push({ matrix: stand(deg, r, size, random() * 6, 1.15), color: new THREE.Color("#4a5a30").lerp(new THREE.Color("#7c7f48"), random()).multiplyScalar(0.7) });
    }
  }
  const leafy = new THREE.MeshStandardMaterial({ roughness: 1 });
  leafy.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace("#include <fog_fragment>", haze(0.63, 0.50)); };
  leafy.customProgramCacheKey = () => "greens across the bay";
  const towns = [...houses.map((shape, i) => ({ shape, list: found[i], material: walls })), ...greens.map((list, i) => ({ shape: greenShape(i > 0, isRich), list, material: leafy }))].map(({ shape, list, material }) => {
    const mesh = new THREE.InstancedMesh(shape, material, list.length);
    list.forEach(({ matrix, color }, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, color); });
    mesh.computeBoundingSphere();
    return mesh;
  });
  scene.add(mountains, ...towns);
  return {
    dispose() {
      for (const thing of [mountains, ...towns]) {
        thing.removeFromParent();
        thing.geometry.dispose();
      }
      towns.forEach((mesh) => mesh.dispose());
      [stone, walls, leafy].forEach((material) => material.dispose());
    },
  };
}

type Corner = [number, number, number];

/** Houses one metre wide, high and deep: a plain one, one with a lower wing, and one with a flat roof to sit on. */
function houseShape(kind: number): THREE.BufferGeometry {
  const position: number[] = [], normal: number[] = [], roof: number[] = [];
  const face = (corners: Corner[], isRoof: number) => {
    const p = corners.map((c) => new THREE.Vector3(...c));
    const n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize();
    for (let k = 1; k + 1 < p.length; k++) for (const v of [p[0], p[k], p[k + 1]]) { position.push(v.x, v.y, v.z); normal.push(n.x, n.y, n.z); roof.push(isRoof); }
  };
  const box = (x: number, z: number, w: number, d: number, from: number, top: number, isRoof = 0) => {
    const [a, b, c, e] = [[x - w / 2, z + d / 2], [x + w / 2, z + d / 2], [x + w / 2, z - d / 2], [x - w / 2, z - d / 2]];
    for (const [p, q] of [[a, b], [b, c], [c, e], [e, a]]) face([[p[0], from, p[1]], [q[0], from, q[1]], [q[0], top, q[1]], [p[0], top, p[1]]], isRoof);
    face([[a[0], top, a[1]], [b[0], top, b[1]], [c[0], top, c[1]], [e[0], top, e[1]]], isRoof);
  };
  /** Two slopes, with the walls going up under them at the ends. */
  const saddle = (x: number, z: number, w: number, d: number, top: number, rise: number) => {
    const [W, D] = [w / 2 + 0.035, d / 2 + 0.06], low = top - 0.03;
    face([[x - W, low, z + D], [x + W, low, z + D], [x + W, top + rise, z], [x - W, top + rise, z]], 1);
    face([[x + W, low, z - D], [x - W, low, z - D], [x - W, top + rise, z], [x + W, top + rise, z]], 1);
    face([[x + w / 2, top, z + d / 2], [x + w / 2, top, z - d / 2], [x + w / 2, top + rise, z]], 0);
    face([[x - w / 2, top, z - d / 2], [x - w / 2, top, z + d / 2], [x - w / 2, top + rise, z]], 0);
  };
  if (kind === 1) {
    box(-0.16, 0, 0.68, 1, 0, 1);
    saddle(-0.16, 0, 0.68, 1, 1, 0.19);
    box(0.34, 0.08, 0.34, 0.74, 0, 0.66);
    saddle(0.34, 0.08, 0.36, 0.74, 0.66, 0.13);
  } else if (kind === 2) {
    box(0, 0, 1, 1, 0, 0.86);
    box(0, 0, 1.05, 1.05, 0.86, 0.885, 0.5);
    box(-0.2, -0.14, 0.52, 0.6, 0.885, 1.12);
    saddle(-0.2, -0.14, 0.52, 0.6, 1.12, 0.1);
  } else {
    box(0, 0, 1, 1, 0, 1);
    saddle(0, 0, 1, 1, 1, 0.21);
  }
  box(0.02, -0.2, 0.08, 0.1, 0.9, kind === 2 ? 1.3 : 1.27);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  shape.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  shape.setAttribute("roof", new THREE.Float32BufferAttribute(roof, 1));
  return shape;
}

/** Trees between the houses: a round one, or a cypress. */
function greenShape(isSlim: boolean, isRich: boolean): THREE.BufferGeometry {
  const shape = new THREE.IcosahedronGeometry(1, isRich ? 2 : 1), position = shape.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const out = 0.7 + 0.75 * noise(x * 2.3 + 9, z * 2.3 + y * 2 + 9), up = isSlim ? 1 - 0.35 * Math.max(0, y) : 1;
    position.setXYZ(i, x * out * up, y * (0.8 + 0.2 * out) + 0.7, z * out * up);
  }
  shape.computeVertexNormals();
  return shape;
}
