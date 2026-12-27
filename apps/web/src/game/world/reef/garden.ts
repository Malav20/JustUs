// What grows on the reef: corals, anemones, sea grass, kelp, and lights in the deep.

import * as THREE from "three";
import { noise, randomFrom } from "../../rules/random";
import { REEF, REEF_PLACES } from "../../rules/reef";
import { SEA_FINDS } from "../../rules/sea-finds";
import { post, type Solids } from "../../rules/solids";
import { groundHeight, steepness } from "../../rules/terrain";
import type { Sky } from "../sky";
import { merge, reefMaterial, tint } from "./material";

const { coral, kelp, wreck, arch, deep } = REEF_PLACES;
const from = (place: { x: number; z: number }, x: number, z: number) => Math.hypot(x - place.x, z - place.z);

function lumpy(radius: number, detail: number, flat: number): THREE.BufferGeometry {
  const ball = new THREE.IcosahedronGeometry(radius, detail);
  const position = ball.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const lump = 0.82 + 0.36 * noise((x / radius) * 2.2 + 9, (z / radius) * 2.2 + (y / radius) * 1.6 + 9);
    position.setXYZ(i, x * lump, y * lump * flat, z * lump);
  }
  ball.computeVertexNormals();
  return ball;
}

function twig(start: THREE.Vector3, end: THREE.Vector3, thick: number, low: string, high: string): THREE.BufferGeometry {
  const long = start.distanceTo(end);
  const limb = new THREE.CylinderGeometry(thick * 0.62, thick, long, 5).translate(0, long / 2, 0);
  limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, end.clone().sub(start).normalize())).translate(start.x, start.y, start.z);
  return tint(limb, low, high);
}

/** Ribbons that rise from one root and bend outwards. */
function tentacles(count: number, long: number, wide: number, out: number, low: string, high: string, sway: number): THREE.BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i < count; i++) {
    const turn = i * 2.4, reach = out * (0.35 + 0.65 * ((i * 7) % count) / count);
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const tall = long * (0.7 + 0.3 * ((i * 5) % 7) / 6);
    const spot = (t: number, s: number) => {
      const r = reach * (0.25 + 0.75 * t), w = wide * (1 - 0.75 * t) * s;
      return [cos * r - sin * w, tall * t, sin * r + cos * w];
    };
    for (let k = 0; k < 3; k++) {
      const [t, u] = [k / 3, (k + 1) / 3];
      points.push(...spot(t, -1), ...spot(t, 1), ...spot(u, 1), ...spot(t, -1), ...spot(u, 1), ...spot(u, -1));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return tint(geometry, low, high, sway);
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const SHAPES = {
  // White here, so that each one can have a colour of its own
  brain: () => tint(lumpy(0.62, 2, 0.72), "#9a9a9a", "#ffffff"),
  branch: () => merge([
    twig(v(0, -0.1, 0), v(0, 0.55, 0), 0.13, "#8f8f8f", "#c9c9c9"),
    ...[0, 1, 2, 3, 4].map((i) => twig(v(0, 0.28 + i * 0.05, 0), v(Math.cos(i * 1.26) * 0.5, 0.95 + (i % 3) * 0.16, Math.sin(i * 1.26) * 0.5), 0.085, "#b5b5b5", "#ffffff")),
    ...[0, 1, 2, 3].map((i) => twig(v(Math.cos(i * 1.6) * 0.24, 0.66, Math.sin(i * 1.6) * 0.24), v(Math.cos(i * 1.6 + 0.8) * 0.36, 1.25, Math.sin(i * 1.6 + 0.8) * 0.36), 0.06, "#c9c9c9", "#ffffff")),
  ]),
  fan() {
    const points: number[] = [];
    const ribs = 13;
    const rim = (i: number) => {
      const a = -1.25 + (i / ribs) * 2.5, r = 1 + 0.12 * Math.sin(i * 2.6);
      return [Math.sin(a) * r, Math.cos(a) * r + 0.12, 0.09 * Math.sin(i * 1.3)];
    };
    for (let i = 0; i < ribs; i++) points.push(0, 0, 0, ...rim(i), ...rim(i + 0.78));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    return tint(geometry, "#8a8a8a", "#ffffff", 0.07);
  },
  tubes: () => merge([0, 1, 2, 3, 4].map((i) => {
    const tall = 0.55 + ((i * 3) % 5) * 0.16;
    return tint(new THREE.CylinderGeometry(0.17, 0.11, tall, 9, 1, true).translate(Math.cos(i * 1.4) * 0.22, tall / 2 - 0.05, Math.sin(i * 1.4) * 0.22), "#8f8f8f", "#ffffff");
  })),
  table: () => merge([
    tint(new THREE.CylinderGeometry(0.12, 0.2, 0.6, 7).translate(0, 0.25, 0), "#8f8f8f", "#bdbdbd"),
    tint(new THREE.CylinderGeometry(1, 0.55, 0.16, 13).translate(0, 0.6, 0), "#a5a5a5", "#ffffff"),
    tint(new THREE.CylinderGeometry(0.6, 0.3, 0.13, 11).translate(0.25, 0.86, 0.15), "#a5a5a5", "#ffffff"),
  ]),
  anemone: () => merge([tint(new THREE.CylinderGeometry(0.2, 0.26, 0.24, 9).translate(0, 0.08, 0), "#8f8f8f", "#c9c9c9"), tentacles(17, 0.5, 0.035, 0.42, "#b5b5b5", "#ffffff", 0.16).translate(0, 0.16, 0)]),
  grass: () => tentacles(8, 0.75, 0.035, 0.24, "#1f6a4c", "#7fd08a", 0.2),
  rock: () => tint(lumpy(1, 1, 0.7), "#4b5f66", "#8fa3a0"),
  bulb: () => merge([
    ...[0, 1, 2].map((i) => twig(v(0, -0.05, 0), v(Math.cos(i * 2.1) * 0.3, 0.6 + i * 0.22, Math.sin(i * 2.1) * 0.3), 0.03, "#3f7f7a", "#9fe8dc")),
    ...[0, 1, 2].map((i) => tint(new THREE.IcosahedronGeometry(0.12 + i * 0.02, 1).translate(Math.cos(i * 2.1) * 0.3, 0.68 + i * 0.22, Math.sin(i * 2.1) * 0.3), "#ffffff", "#ffffff")),
  ]),
  /** One metre high; it is stretched to where it almost reaches the air. */
  kelp() {
    const points: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[]) => points.push(...a, ...b, ...c, ...a, ...c, ...d);
    const parts = 9;
    for (let k = 0; k < parts; k++) {
      const [t, u] = [k / parts, (k + 1) / parts];
      quad([-0.02, t, 0], [0.02, t, 0], [0.018, u, 0], [-0.018, u, 0]);
      quad([0, t, -0.02], [0, t, 0.02], [0, u, 0.018], [0, u, -0.018]);
      const turn = k * 2.4;
      for (const s of [0, Math.PI]) {
        const [cos, sin] = [Math.cos(turn + s), Math.sin(turn + s)];
        // Long, wavy leaves that reach for the light
        const at = (r: number, y: number, w: number) => [cos * r - sin * w, Math.min(1.02, t + 0.03 + y), sin * r + cos * w];
        const [near, far] = [[0.26, 0.05], [0.62, 0.105]] as const;
        points.push(...at(0.01, 0, 0), ...at(near[0], near[1], -0.12), ...at(near[0], near[1] + 0.012, 0.12));
        quad(at(near[0], near[1], -0.12), at(far[0], far[1] + 0.012, -0.11), at(far[0], far[1], 0.11), at(near[0], near[1] + 0.012, 0.12));
        points.push(...at(far[0], far[1] + 0.012, -0.11), ...at(0.98, 0.17, 0), ...at(far[0], far[1], 0.11));
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    return tint(geometry, "#2f6a34", "#c9c04a", 1.15);
  },
};
type Kind = keyof typeof SHAPES;

const BRIGHT = ["#ff6f7a", "#ff9a4a", "#b98af5", "#ffd25a", "#4fd6c4", "#f06ab4", "#7fb4ff", "#ff8fb0"];
const GREENS = ["#ffffff", "#d9f0c0", "#c0f0dc"];
const STONES = ["#ffffff", "#e6dcc8", "#c9d6e0"];
const GLOWS = ["#7ffce8", "#9fd0ff", "#d0a0ff", "#a8ffb0"];

interface Growth {
  kind: Kind;
  /** One spot is tried in every square of this size. */
  spacing: number;
  size: [number, number];
  colors: string[];
  chance(x: number, z: number, depth: number): number;
}

const inGarden = (x: number, z: number) => Math.max(0, 1 - from(coral, x, z) / 25);
const GROWTH: Growth[] = [
  { kind: "rock", spacing: 9, size: [0.5, 1.9], colors: STONES, chance: (x, z, d) => (d > 6.4 ? 0.42 : 0.15) },
  { kind: "brain", spacing: 5, size: [0.6, 1.6], colors: BRIGHT, chance: (x, z, d) => 0.95 * inGarden(x, z) + (d < 11.5 ? 0.07 : 0) },
  { kind: "table", spacing: 6, size: [0.8, 1.7], colors: BRIGHT, chance: (x, z, d) => 0.85 * inGarden(x, z) + (d < 11 ? 0.05 : 0) },
  { kind: "branch", spacing: 3.2, size: [0.7, 1.5], colors: BRIGHT, chance: (x, z, d) => 0.85 * inGarden(x, z) + (d < 11.5 ? 0.06 : 0) },
  { kind: "tubes", spacing: 5, size: [0.8, 1.7], colors: BRIGHT, chance: (x, z, d) => 0.6 * inGarden(x, z) + (d < 13 ? 0.08 : 0.02) },
  { kind: "fan", spacing: 3.8, size: [0.7, 1.7], colors: BRIGHT, chance: (x, z, d) => 0.75 * inGarden(x, z) + (d < 13 ? 0.07 : 0.02) },
  { kind: "anemone", spacing: 3.6, size: [0.8, 1.6], colors: BRIGHT, chance: (x, z, d) => 0.7 * inGarden(x, z) + (d < 12 ? 0.05 : 0) },
  { kind: "grass", spacing: 2.9, size: [0.7, 1.7], colors: GREENS, chance: (x, z, d) => (from(kelp, x, z) < 24 ? 0.6 : d < 11 ? 0.34 * noise(x / 9 + 50, z / 9 + 50) : 0.03) },
  { kind: "bulb", spacing: 2.6, size: [0.7, 1.9], colors: GLOWS, chance: (x, z, d) => (from(deep, x, z) < 17 && d > 11 ? 0.62 : d > 12.5 ? 0.12 : 0) },
  { kind: "kelp", spacing: 1.95, size: [0.86, 1], colors: GREENS, chance: (x, z) => (from(kelp, x, z) < 19 && from({ x: 38, z: 236 }, x, z) > 2.6 ? 0.78 : 0) },
];

export interface Garden {
  group: THREE.Group;
  dispose(): void;
}

export function growGarden(solids: Solids, sky: Sky): Garden {
  const group = new THREE.Group();
  const [plain, bright] = [reefMaterial(sky), reefMaterial(sky, { glow: 1.3 })];
  const random = randomFrom(77);
  const spot = new THREE.Object3D();
  const color = new THREE.Color();
  const shapes: THREE.BufferGeometry[] = [];
  const meshes: THREE.InstancedMesh[] = [];
  const half = REEF.size / 2 - 3;
  for (const { kind, spacing, size, colors, chance } of GROWTH) {
    // In two halves, so that what lies behind you isn't drawn
    const found = new Map<string, { matrix: THREE.Matrix4; color: string }[]>();
    for (let gx = REEF.x - half; gx < REEF.x + half; gx += spacing) {
      for (let gz = REEF.z - half; gz < REEF.z + half; gz += spacing) {
        const [x, z, luck, large, turn, hue] = [gx + random() * spacing, gz + random() * spacing, random(), random(), random() * Math.PI * 2, random()];
        const y = groundHeight(x, z);
        if (luck > chance(x, z, -y) || from(arch, x, z) < 6.5) continue;
        if (Math.abs(rotated(x, z).side) < 5 && Math.abs(rotated(x, z).along) < 11) continue; // the wreck
        const wide = size[0] + (size[1] - size[0]) * large;
        if (SEA_FINDS.some((find) => from(find, x, z) < (kind === "rock" || kind === "table" ? 1 + wide : 0.9))) continue;
        if (kind !== "rock" && kind !== "grass" && steepness(x, z) > 1.3) continue;
        spot.position.set(x, y - 0.04, z);
        spot.rotation.set(kind === "kelp" ? 0 : (random() - 0.5) * 0.25, turn, 0);
        if (kind === "kelp") spot.scale.set(1, (-y - 0.7) * wide, 1);
        else spot.scale.set(wide, wide * (0.85 + random() * 0.3), wide);
        spot.updateMatrix();
        const key = `${x < REEF.x ? 0 : 1} ${Math.floor((z - REEF.z + 80) / 54)}`;
        found.set(key, [...(found.get(key) ?? []), { matrix: spot.matrix.clone(), color: colors[Math.floor(hue * colors.length)] }]);
        if (kind === "rock" && wide > 0.8) solids.add(post(x, z, wide * 0.78, y - 0.6, y + wide * 0.55));
        if (kind === "brain" && wide > 1.1) solids.add(post(x, z, wide * 0.5, y - 0.4, y + wide * 0.36));
        if (kind === "table" && wide > 1.2) solids.add(post(x, z, wide * 0.8, y + wide * 0.5, y + wide * 0.75));
      }
    }
    const shape = SHAPES[kind]();
    shapes.push(shape);
    for (const all of found.values()) {
      const mesh = new THREE.InstancedMesh(shape, kind === "bulb" ? bright : plain, all.length);
      all.forEach((one, i) => {
        mesh.setMatrixAt(i, one.matrix);
        mesh.setColorAt(i, color.set(one.color));
      });
      mesh.castShadow = kind === "rock" || kind === "table" || kind === "branch";
      mesh.receiveShadow = true;
      group.add(mesh);
      meshes.push(mesh);
    }
  }
  return {
    group,
    dispose() {
      meshes.forEach((mesh) => mesh.dispose());
      shapes.forEach((shape) => shape.dispose());
      plain.dispose();
      bright.dispose();
    },
  };
}

/** Which way the wreck lies; its bow points to the chest. */
export const WRECK_YAW = Math.atan2(-4.6, -4);

/** Metres along the wreck and to its side. */
function rotated(x: number, z: number) {
  const [dx, dz] = [x - wreck.x, z - wreck.z];
  return { along: dx * Math.sin(WRECK_YAW) + dz * Math.cos(WRECK_YAW), side: dx * Math.cos(WRECK_YAW) - dz * Math.sin(WRECK_YAW) };
}
