// Trees, bushes, rocks and small plants. Each kind is drawn many times over from one shape.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { noise, randomFrom } from "../rules/random";
import { post, type Solids } from "../rules/solids";
import { ISLAND_SIZE, PLACES, TILES, groundHeight, natureAt, pathDistance, steepness, type Nature, type Tile } from "../rules/terrain";
import type { Sky } from "./sky";
import { clearView, snowy } from "./snow";

type Kind = "oak" | "pine" | "cherry" | "palm" | "bush" | "rock" | "mushroom" | "fern" | "reed";

const TILE = 68;
const SEEN_FROM_AFAR = 0.3; // of the trees, across the sea

/** Gives a shape its colours, from its underside to its top, and optionally round, soft light. */
export function paint(geometry: THREE.BufferGeometry, low: string, high: string, center?: THREE.Vector3): THREE.BufferGeometry {
  const part = geometry.index ? geometry.toNonIndexed() : geometry;
  part.deleteAttribute("uv");
  part.computeBoundingBox();
  const { min, max } = part.boundingBox!;
  const position = part.getAttribute("position");
  const [a, b, color] = [new THREE.Color(low), new THREE.Color(high), new THREE.Color()];
  const colors = new Float32Array(position.count * 3);
  const normal = new THREE.Vector3();
  if (!center) part.computeVertexNormals();
  for (let i = 0; i < position.count; i++) {
    color.copy(a).lerp(b, (position.getY(i) - min.y) / (max.y - min.y || 1)).toArray(colors, i * 3);
    if (!center) continue;
    normal.fromBufferAttribute(position, i).sub(center).normalize();
    part.getAttribute("normal").setXYZ(i, normal.x, normal.y, normal.z);
  }
  part.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return part;
}

/** A lumpy ball of leaves. */
export function leaves(x: number, y: number, z: number, radius: number, low: string, high: string, detail = 2): THREE.BufferGeometry {
  const ball = new THREE.IcosahedronGeometry(radius, detail);
  const position = ball.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)];
    const lump = 0.86 + 0.3 * noise((px / radius) * 2.1 + x * 3 + 20, (pz / radius) * 2.1 + (py / radius) * 1.7 + z * 3 + 20);
    position.setXYZ(i, px * lump, py * lump * 0.88, pz * lump);
  }
  ball.translate(x, y, z);
  return paint(ball, low, high, new THREE.Vector3(x, y - radius * 0.25, z));
}

export const trunk = (radius: number, height: number, color = "#7d5a3c") =>
  paint(new THREE.CylinderGeometry(radius * 0.62, radius, height, 8).translate(0, height / 2 - 0.2, 0), color, color);

export function branch(from: THREE.Vector3, to: THREE.Vector3, radius: number, low = "#7d5a3c", high = "#8a6545"): THREE.BufferGeometry {
  const length = from.distanceTo(to);
  const limb = new THREE.CylinderGeometry(radius * 0.6, radius, length, 6).translate(0, length / 2, 0);
  limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, to.clone().sub(from).normalize()));
  return paint(limb.translate(from.x, from.y, from.z), low, high);
}

export function broadleaf(low: string, high: string): THREE.BufferGeometry {
  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  return mergeGeometries([
    trunk(0.36, 3),
    branch(at(0, 2.1, 0), at(1.1, 3.4, 0.3), 0.15),
    branch(at(0, 2.3, 0), at(-0.9, 3.6, -0.5), 0.14),
    leaves(0, 4.6, 0, 1.75, low, high),
    leaves(1.35, 3.85, 0.4, 1.25, low, high),
    leaves(-1.2, 4, -0.55, 1.3, low, high),
    leaves(0.1, 3.8, -1.2, 1.1, low, high),
    leaves(-0.3, 3.75, 1.2, 1.15, low, high),
  ]);
}

export function pine(low = "#4f8a4c", high = "#1f5a3a"): THREE.BufferGeometry {
  const parts = [trunk(0.27, 2.2, "#6b4a33")];
  for (let i = 0; i < 4; i++) {
    const radius = 1.65 - i * 0.36;
    const cone = new THREE.ConeGeometry(radius, 2, 11, 1, true);
    const position = cone.getAttribute("position");
    for (let v = 0; v < position.count; v++) {
      if (position.getY(v) > 0) continue;
      const turn = Math.atan2(position.getZ(v), position.getX(v));
      position.setY(v, position.getY(v) - 0.16 + 0.2 * Math.sin(turn * 5 + i * 2));
    }
    cone.translate(0, 2.2 + i * 1.02, 0);
    parts.push(paint(cone, low, high, new THREE.Vector3(0, 1.4 + i * 1.02, 0)));
  }
  return mergeGeometries(parts);
}

function palm(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const at = (t: number) => new THREE.Vector3(t * t * 1.3, t * 4.6 - 0.2, 0);
  for (let i = 0; i < 7; i++) {
    const [a, b] = [at(i / 7), at((i + 1) / 7)];
    const ring = new THREE.CylinderGeometry(0.15 - i * 0.004, 0.2 - i * 0.008, a.distanceTo(b) + 0.03, 8).translate(0, a.distanceTo(b) / 2, 0);
    ring.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, b.clone().sub(a).normalize())).translate(a.x, a.y, a.z);
    parts.push(paint(ring, "#a07c52", "#b8936a"));
  }
  const top = at(1);
  for (let i = 0; i < 9; i++) {
    const points: number[] = [];
    const spot = (t: number, s: number) => {
      const wide = 0.42 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)) * s;
      return [t * 2.5, 0.75 * Math.sin(t * 2.3) - t * t * 1.35 - Math.abs(wide) * 0.45, wide];
    };
    for (let k = 0; k < 6; k++) {
      const [t, u] = [k / 6, (k + 1) / 6];
      for (const s of [-1, 1]) points.push(...spot(t, 0), ...spot(u, 0), ...spot(t, s), ...spot(u, 0), ...spot(u, s), ...spot(t, s));
    }
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    leaf.rotateY((i / 9) * Math.PI * 2 + (i % 2) * 0.2).translate(top.x, top.y, top.z);
    leaf.computeVertexNormals();
    parts.push(paint(leaf, "#4c9440", "#86bf4e", new THREE.Vector3(top.x, top.y - 2.5, top.z)));
  }
  for (let i = 0; i < 3; i++) parts.push(paint(new THREE.IcosahedronGeometry(0.17, 1).translate(top.x + Math.cos(i * 2.1) * 0.2, top.y - 0.12, Math.sin(i * 2.1) * 0.2), "#5f4028", "#7d5a3c"));
  return mergeGeometries(parts);
}

export function rock(low = "#7f7a72", high = "#b5afa3"): THREE.BufferGeometry {
  const stone = new THREE.IcosahedronGeometry(1, 1);
  const position = stone.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const lump = 0.75 + 0.45 * noise(x * 1.6 + 9, z * 1.6 + y * 1.3 + 9);
    position.setXYZ(i, x * lump, y * lump * 0.72, z * lump * 0.9);
  }
  return paint(stone, low, high);
}

export function smallMushroom(): THREE.BufferGeometry {
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(0.045, 0.06, 0.24, 7).translate(0, 0.12, 0), "#eadcc3", "#fbf2e0"),
    paint(new THREE.SphereGeometry(0.16, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.8, 1).translate(0, 0.21, 0), "#c23c34", "#e85a4c", new THREE.Vector3(0, 0.15, 0)),
  ]);
}

/** Leaves that bend out from one root. */
export function tuft(count: number, length: number, width: number, bend: number, low: string, high: string): THREE.BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i < count; i++) {
    const turn = (i / count) * Math.PI * 2 + (i % 3) * 0.3;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const long = length * (0.75 + 0.25 * ((i * 5) % 4) / 3);
    const spot = (t: number, s: number) => {
      const out = bend * long * t * t + 0.03;
      const wide = width * s * (1 - t) * (0.4 + 1.6 * t);
      return [cos * out - sin * wide, long * (t - bend * 0.55 * t * t * t), sin * out + cos * wide];
    };
    for (let k = 0; k < 3; k++) {
      const [t, u] = [k / 3, (k + 1) / 3];
      points.push(...spot(t, -1), ...spot(t, 1), ...spot(u, 1), ...spot(t, -1), ...spot(u, 1), ...spot(u, -1));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return paint(geometry, low, high, new THREE.Vector3(0, -length, 0));
}

/** One kind of plant or rock. */
export interface Species {
  shape(): THREE.BufferGeometry;
  /** Radius of the trunk, for bumping into. Only trees have one. */
  trunk?: number;
  isRock?: boolean;
  /** Too small to throw a shadow worth drawing. */
  isSmall?: boolean;
}

export interface Growth<K extends string> {
  kind: K;
  /** One spot is tried in every square of this size. */
  spacing: number;
  /** How likely something grows there. */
  chance(x: number, z: number, nature: Nature, height: number): number;
  size: [number, number];
}

/** Everything that grows on one island. */
export interface Flora<K extends string> {
  tile: Tile;
  seed: number;
  species: Record<K, Species>;
  growth: Growth<K>[];
  /** Trees that belong to a place: x, z and size. */
  planted: [K, number, number, number][];
  /** Places where nothing grows, or only small things. */
  isClosed(x: number, z: number, isTree: boolean, isSmall: boolean): boolean;
}

const from = (place: { x: number; z: number }, x: number, z: number) => Math.hypot(x - place.x, z - place.z);
const isMeadow = (n: Nature) => n.sand < 0.2 && n.forest < 0.3;

export const HOME_FLORA: Flora<Kind> = {
  tile: TILES[0],
  seed: 2027,
  species: {
    oak: { shape: () => broadleaf("#3f7a35", "#8dbf50"), trunk: 0.34 },
    cherry: { shape: () => broadleaf("#e58aa5", "#ffd9e2"), trunk: 0.34 },
    pine: { shape: () => pine(), trunk: 0.26 },
    palm: { shape: palm, trunk: 0.2 },
    bush: { shape: () => mergeGeometries([leaves(0, 0.42, 0, 0.72, "#3d7634", "#86b84c", 1), leaves(0.6, 0.3, 0.2, 0.5, "#3d7634", "#7fb248", 1), leaves(-0.5, 0.3, -0.3, 0.52, "#3d7634", "#7fb248", 1)]) },
    rock: { shape: () => rock(), isRock: true },
    mushroom: { shape: smallMushroom, isSmall: true },
    fern: { shape: () => tuft(9, 0.72, 0.075, 0.85, "#2f6a30", "#6fae48"), isSmall: true },
    reed: { shape: () => tuft(8, 1.25, 0.035, 0.28, "#5f8f3c", "#b9c46a"), isSmall: true },
  },
  growth: [
    { kind: "pine", spacing: 4.6, size: [0.85, 1.5], chance: (x, z, n) => (n.forest > 0.45 ? 0.55 : 0) },
    { kind: "oak", spacing: 5.4, size: [0.85, 1.35], chance: (x, z, n) => (n.forest > 0.4 ? 0.5 : 0) },
    { kind: "oak", spacing: 15, size: [0.9, 1.4], chance: (x, z, n, h) => (isMeadow(n) && h > 1.6 && from(PLACES.meadow, x, z) > 26 ? 0.55 : 0) },
    { kind: "cherry", spacing: 13, size: [0.75, 1.05], chance: (x, z, n) => (isMeadow(n) && from(PLACES.meadow, x, z) < 34 && from(PLACES.meadow, x, z) > 11 ? 0.32 : 0) },
    { kind: "palm", spacing: 7, size: [0.85, 1.25], chance: (x, z, n, h) => (n.sand > 0.5 && h > 0.65 ? (from(PLACES.beach, x, z) < 40 ? 0.42 : 0.16) : 0) },
    { kind: "bush", spacing: 7, size: [0.7, 1.3], chance: (x, z, n, h) => (n.sand < 0.2 && h > 1.4 ? (n.forest > 0.4 ? 0.3 : 0.2) : 0) },
    { kind: "rock", spacing: 10, size: [0.35, 1.25], chance: (x, z, n, h) => (h > 0.2 ? (n.sand > 0.5 ? 0.28 : 0.17) : 0) },
    { kind: "mushroom", spacing: 3.4, size: [0.8, 1.9], chance: (x, z, n) => (n.forest > 0.5 ? 0.3 : 0) },
    { kind: "fern", spacing: 2.5, size: [0.6, 1.25], chance: (x, z, n) => (n.forest > 0.5 ? 0.5 : 0) },
    { kind: "reed", spacing: 1.5, size: [0.7, 1.2], chance: (x, z, n, h) => (h > -0.4 && h < 0.35 && from(PLACES.pond, x, z) < 17 ? 0.55 : 0) },
  ],
  planted: [
    ["cherry", PLACES.village.x - 13.6, PLACES.village.z + 0.8, 1], ["cherry", PLACES.village.x + 13.4, PLACES.village.z - 3.4, 0.95],
    ["cherry", PLACES.village.x + 3.6, PLACES.village.z + 14.6, 0.9], ["cherry", PLACES.hill.x + 3.4, PLACES.hill.z - 2.2, 1.25],
    ["oak", PLACES.meadow.x + 15, PLACES.meadow.z + 4.5, 1.9],
  ],
  isClosed: (x, z, isTree) => (isTree && from(PLACES.village, x, z) < 30) || from(PLACES.hill, x, z) < 8 || from(PLACES.lighthouse, x, z) < 10,
};

/** Sways in the wind, turns with the seasons, and carries snow. */
export function makePlantMaterial(sky: Sky): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: sky.uniforms.uTime, uSnow: sky.uniforms.uSnow, uAutumn: sky.uniforms.uAutumn });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uAutumn;")
      .replace("#include <color_vertex>", /* glsl */ `#include <color_vertex>
        // Green leaves turn yellow, orange or red; every tree in its own way. Pines stay as they are
        float isLeaf = step(color.r * 1.05, color.g) * step(color.b, color.g * 0.24);
        float kind = fract(instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.71);
        vec3 warm = kind < 0.4 ? vec3(3.3, 1.2, 0.45) : kind < 0.75 ? vec3(3.9, 0.85, 0.4) : vec3(3.4, 0.5, 0.5);
        vColor.rgb *= mix(vec3(1.0), warm, isLeaf * uAutumn);`)
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        vec2 root = instanceMatrix[3].xz;
        float gust = sin(uTime * 1.1 + root.x * 0.21 + root.y * 0.13) + 0.5 * sin(uTime * 2.7 + root.y * 0.4 + position.x);
        transformed.xz += vec2(0.8, 0.5) * gust * 0.006 * position.y * position.y;`);
    shader.fragmentShader = clearView(snowy(shader.fragmentShader));
  };
  return material;
}

export interface Plants {
  /** From far away only some of the trees are drawn. */
  setNear(isNear: boolean): void;
  dispose(): void;
}

/** Nothing grows within a few steps of the places in keepClear. */
export function growPlants<K extends string>(scene: THREE.Scene, solids: Solids, sky: Sky, keepClear: { x: number; z: number }[], flora: Flora<K>): Plants {
  const { tile, species } = flora;
  const material = makePlantMaterial(sky);
  const random = randomFrom(flora.seed);
  const found = new Map<string, { kind: K; matrices: THREE.Matrix4[]; tints: THREE.Color[] }>();
  const spot = new THREE.Object3D();
  const plant = (kind: K, x: number, z: number, size: number) => {
    const y = groundHeight(x, z);
    spot.position.set(x, y - (species[kind].isRock ? 0.12 * size : 0.03), z);
    spot.rotation.set(0, random() * Math.PI * 2, 0);
    spot.scale.set(size, size * (0.9 + random() * 0.2), size);
    spot.updateMatrix();
    const key = `${kind} ${Math.floor((x + ISLAND_SIZE) / TILE)} ${Math.floor((z + ISLAND_SIZE) / TILE)}`;
    let group = found.get(key);
    if (!group) found.set(key, (group = { kind, matrices: [], tints: [] }));
    group.matrices.push(spot.matrix.clone());
    const light = 0.84 + random() * 0.24;
    group.tints.push(new THREE.Color(light * (0.96 + random() * 0.1), light, light * (0.92 + random() * 0.1)));
    const { trunk: radius, isRock } = species[kind];
    if (radius) solids.add(post(x, z, radius * size, y - 1, y + 4.6 * size));
    else if (isRock && size > 0.5) solids.add(post(x, z, size * 0.72, y - 0.5, y + size * 0.5));
  };

  flora.planted.forEach(([kind, x, z, size]) => plant(kind, x, z, size));
  const trees: [number, number][] = flora.planted.map(([, x, z]) => [x, z]);
  for (const { kind, spacing, chance, size } of flora.growth) {
    const isTree = Boolean(species[kind].trunk);
    const needsRoom = !species[kind].isSmall;
    for (let gx = tile.x - tile.size / 2; gx < tile.x + tile.size / 2; gx += spacing) {
      for (let gz = tile.z - tile.size / 2; gz < tile.z + tile.size / 2; gz += spacing) {
        // Always draw the same number of random values, so that one change doesn't move everything
        const [x, z, luck, large] = [gx + random() * spacing, gz + random() * spacing, random(), random()];
        const height = groundHeight(x, z);
        if (height < -0.5) continue;
        const nature = natureAt(x, z);
        if (luck > chance(x, z, nature, height)) continue;
        const scale = size[0] + (size[1] - size[0]) * large;
        const room = isTree ? 1.5 : 0.5;
        if (nature.path > 0.2 || pathDistance(x, z) < 1.4 + room || steepness(x, z) > 0.8) continue;
        if (flora.isClosed(x, z, isTree, !needsRoom)) continue;
        if (isTree && trees.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 3)) continue;
        if (needsRoom && keepClear.some((spot) => from(spot, x, z) < 2.2)) continue;
        const [px, pz] = solids.pushOut(x, z, height, room + 0.4, 2);
        if (px !== x || pz !== z) continue;
        if (isTree) trees.push([x, z]);
        plant(kind, x, z, scale);
      }
    }
  }

  const shapes = new Map<K, THREE.BufferGeometry>();
  const meshes: { mesh: THREE.InstancedMesh; isTree: boolean; count: number }[] = [];
  for (const { kind, matrices, tints } of found.values()) {
    if (!shapes.has(kind)) shapes.set(kind, species[kind].shape());
    const mesh = new THREE.InstancedMesh(shapes.get(kind)!, material, matrices.length);
    matrices.forEach((matrix, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tints[i]); });
    mesh.castShadow = !species[kind].isSmall;
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push({ mesh, isTree: Boolean(species[kind].trunk), count: matrices.length });
  }
  return {
    setNear(isNear) {
      for (const { mesh, isTree, count } of meshes) {
        mesh.visible = isNear || isTree;
        mesh.count = isNear ? count : Math.ceil(count * SEEN_FROM_AFAR);
      }
    },
    dispose() {
      meshes.forEach(({ mesh }) => { mesh.removeFromParent(); mesh.dispose(); });
      shapes.forEach((shape) => shape.dispose());
      material.dispose();
    },
  };
}
