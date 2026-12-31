// The white villa above the bay: blue shutters, tiled roofs, a creeper and a terrace of
// rough stones. It stands on the rise beside the path to the lighthouse.

import * as THREE from "three";
import { randomFrom } from "../../rules/random";
import { box, post, type Solid, type Solids } from "../../rules/solids";
import { groundHeight } from "../../rules/terrain";
import type { LandMaps } from "../maps";
import type { Sky } from "../sky";
import type { RealWorld } from "./assets";
import { BLUE, STONE, WHITE, chimney, roof, tone, wall } from "./masonry";
import { STUFF, Shell, shellMaterial } from "./shell";
import { Ivy } from "./leafwork";
import { leafMaterial, type Trees } from "./trees";

/** Its front looks east, out over the path and the sea. */
export const VILLA = { x: 45, z: 50, yaw: 1.75 };
/** The terrace, seen from the front: x to the right, z towards you. */
const TERRACE = { left: -10.8, right: 6, back: -4.6, front: 6.6 };
const STEPS = { x: -1.3, wide: 2.3, rise: 0.27, run: 0.44 };
const PARAPET = 0.46;

const COS = Math.cos(VILLA.yaw), SIN = Math.sin(VILLA.yaw);
const toWorld = (x: number, z: number): [number, number] => [VILLA.x + x * COS + z * SIN, VILLA.z - x * SIN + z * COS];

/** Whether a plant of the island would stand in the villa or right in front of it. */
export function isInVilla(x: number, z: number): boolean {
  const dx = x - VILLA.x, dz = z - VILLA.z;
  const lx = dx * COS - dz * SIN, lz = dx * SIN + dz * COS;
  return lx > TERRACE.left - 1.5 && lx < TERRACE.right + 1.5 && lz > TERRACE.back - 2 && lz < TERRACE.front + 7;
}

/** Rough stones laid in rows between two corners, down to the ground. */
function stonewall(s: Shell, from: [number, number], to: [number, number], floor: number, top: number, random: () => number, gap?: [number, number]) {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]), dx = (to[0] - from[0]) / long, dz = (to[1] - from[1]) / long;
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(dx, 0, dz), up, new THREE.Vector3(-dz, 0, dx)).setPosition(from[0], 0, from[1]);
  const wild = () => (random() - 0.5) * 0.045;
  s.within(m, () => {
    let y = top;
    for (let row = 0; row < 24; row++) {
      const high = 0.17 + random() * 0.11;
      let isUsed = false;
      for (let x = -random() * 0.3; x < long;) {
        const wide = 0.26 + random() * 0.42, middle = x + wide / 2;
        x += wide;
        if (gap && middle > gap[0] && middle < gap[1] && y - high / 2 > 0) continue;
        const [wx, wz] = toWorld(from[0] + dx * middle, from[1] + dz * middle);
        if (y < groundHeight(wx, wz) - floor - 0.25) continue;
        isUsed = true;
        const light = 0.75 + random() * 0.65;
        s.box(middle, y - high / 2, random() * 0.05, wide - 0.018, high - 0.014, 0.46, STUFF.cliff, new THREE.Color(light, light * (0.95 + random() * 0.07), light * (0.88 + random() * 0.14)), wild);
      }
      // Dark earth between the stones
      if (isUsed) s.face([[0, y - high, 0.1], [long, y - high, 0.1], [long, Math.min(y, gap ? 0 : top - 0.04), 0.1], [0, Math.min(y, gap ? 0 : top - 0.04), 0.1]], STUFF.gravel, tone("#8a7a66", 0.35));
      else if (y < 0) break;
      y -= high;
    }
    for (let x = 0; x < long;) {
      const wide = Math.min(long - x, 0.5 + random() * 0.45);
      if (!gap || x + wide / 2 < gap[0] || x + wide / 2 > gap[1]) s.box(x + wide / 2, top + 0.045, 0, wide - 0.015, 0.1, 0.58, STUFF.cliff, tone("#e9dfcc", 1.1 + random() * 0.35), wild);
      x += wide;
    }
  });
}
const up = new THREE.Vector3(0, 1, 0);

export interface Villa { dispose(): void }

/** Before the ground is drawn: no grass where it stands, and a trodden way to the path. */
export function clearForVilla(maps: LandMaps) {
  const [x, z] = toWorld((TERRACE.left + TERRACE.right) / 2, (TERRACE.back + TERRACE.front) / 2);
  maps.clear(x, z, TERRACE.right - TERRACE.left - 0.6, TERRACE.front - TERRACE.back - 0.6, VILLA.yaw);
  maps.clear(60.5, 51.6, 15, 1.9, -0.2);
}

export function buildVilla(scene: THREE.Scene, solids: Solids, sky: Sky, real: RealWorld, trees: Trees): Villa {
  const random = randomFrom(1911);
  const s = new Shell();
  // Level with the highest ground below it
  let floor = -Infinity;
  for (let x = TERRACE.left; x <= TERRACE.right; x += 0.8) for (let z = TERRACE.back; z <= TERRACE.front; z += 0.8) floor = Math.max(floor, groundHeight(...toWorld(x, z)));
  floor += 0.12;
  const turned = (x: number, z: number, yaw: number) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  const small = { w: 1.12, h: 1.42 };

  // The house: two storeys, and a lower wing on the left that stands forward a little
  const main = { x: 0.6, z: -0.6, w: 8.6, d: 6.8, h: 5.9 }, wing = { x: -6.6, z: 0.3, w: 6, d: 5.8, h: 3.05 };
  s.within(turned(main.x, main.z + main.d / 2, 0), () => wall(s, main.w, main.h, [{ x: -1.9, y: 0, w: 1.55, h: 2.55, isDoor: true }, { x: 2.3, y: 0.95, ...small }, { x: -1.9, y: 3.7, ...small }, { x: 2.3, y: 3.7, ...small }], random));
  s.within(turned(main.x + main.w / 2, main.z, Math.PI / 2), () => wall(s, main.d, main.h, [{ x: -1.7, y: 0.95, ...small }, { x: 1.7, y: 3.7, ...small }, { x: -1.7, y: 3.7, ...small }], random));
  s.within(turned(main.x - main.w / 2, main.z, -Math.PI / 2), () => wall(s, main.d, main.h, [{ x: -1.5, y: 3.85, ...small, h: 1.2 }], random));
  s.within(turned(main.x, main.z - main.d / 2, Math.PI), () => wall(s, main.w, main.h, [{ x: -2.2, y: 3.7, ...small }, { x: 2.2, y: 3.7, ...small }, { x: 0, y: 0.95, ...small }], random));
  s.within(turned(wing.x, wing.z + wing.d / 2, 0), () => wall(s, wing.w, wing.h, [{ x: 0.1, y: 0.9, w: 1.5, h: 1.32 }], random));
  s.within(turned(wing.x - wing.w / 2, wing.z, -Math.PI / 2), () => wall(s, wing.d, wing.h, [{ x: 0.4, y: 1, w: 0.85, h: 1.15 }], random));
  s.within(turned(wing.x, wing.z - wing.d / 2, Math.PI), () => wall(s, wing.w, wing.h, [], random));
  s.within(turned(wing.x + wing.w / 2, wing.z, Math.PI / 2), () => wall(s, wing.d, wing.h, [], random));
  roof(s, main.x, main.z, main.w, main.d, main.h, random);
  roof(s, wing.x + 0.4, wing.z, wing.w + 0.8, wing.d, wing.h, random);
  chimney(s, -1.4, main.h + 0.7, -1.1, 2.3, WHITE);

  // The terrace
  const { left, right, back, front } = TERRACE;
  s.face([[left, 0, front], [right, 0, front], [right, 0, back], [left, 0, back]], STUFF.gravel, tone("#f3e6d0", 1.25));
  const gap: [number, number] = [STEPS.x - left - STEPS.wide / 2, STEPS.x - left + STEPS.wide / 2];
  stonewall(s, [left, front], [right, front], floor, PARAPET, random, gap);
  stonewall(s, [right, front], [right, back], floor, PARAPET, random);
  stonewall(s, [left, back], [left, front], floor, PARAPET, random);
  stonewall(s, [right, back], [left, back], floor, PARAPET, random);
  const foundations: Solid[] = [];
  const solid = (x: number, z: number, w: number, d: number, bottom: number, top: number, rise = 0) => {
    const [wx, wz] = toWorld(x, z);
    foundations.push(box(wx, wz, w, d, floor + bottom, floor + top, VILLA.yaw, rise));
  };
  for (let k = 0; k < 14; k++) {
    const z = front + 0.22 + k * STEPS.run, y = -k * STEPS.rise - 0.1;
    if (floor + y < groundHeight(...toWorld(STEPS.x, z)) - 0.05) break;
    for (let q = 0; q < 3; q++) s.box(STEPS.x + (q - 1) * (STEPS.wide / 3), y - 0.12, z, STEPS.wide / 3 - 0.012, 0.27, STEPS.run + 0.16, STUFF.cliff, tone("#e9dfcc", 1 + random() * 0.4), () => (random() - 0.5) * 0.02);
    solid(STEPS.x, z, STEPS.wide, STEPS.run, y - 2, y);
  }

  // A blue bench under the window of the wing, and pots on the wall
  s.within(turned(wing.x + 0.1, wing.z + wing.d / 2 + 0.42, 0), () => {
    for (let k = 0; k < 4; k++) s.box(0, 0.45, -0.17 + k * 0.115, 1.7, 0.035, 0.1, STUFF.paint, BLUE);
    for (let k = 0; k < 3; k++) s.box(0, 0.62 + k * 0.13, -0.24 - k * 0.02, 1.7, 0.1, 0.03, STUFF.paint, BLUE);
    for (const x of [-0.75, 0.75]) for (const z of [-0.2, 0.18]) s.box(x, z < 0 ? 0.47 : 0.22, z, 0.07, z < 0 ? 0.94 : 0.44, 0.07, STUFF.paint, BLUE);
  });
  const pot = (x: number, y: number, z: number, size: number) => {
    const rings = [[0.12, 0], [0.19, 0.24], [0.235, 0.3], [0.235, 0.36], [0.19, 0.36], [0.17, 0.3]];
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let k = 0; k < 12; k++) {
        const p = (ring: number[], a: number): [number, number, number] => [x + Math.sin((a / 12) * Math.PI * 2) * ring[0] * size, y + ring[1] * size, z + Math.cos((a / 12) * Math.PI * 2) * ring[0] * size];
        s.face([p(rings[i], k), p(rings[i], k + 1), p(rings[i + 1], k + 1), p(rings[i + 1], k)], STUFF.plaster, tone("#c9724a", 1.15));
      }
    }
    const [wx, wz] = toWorld(x, z);
    trees.add("bush", wx, floor + y + 0.3 * size, wz, 0.27 * size, random() * 6);
  };
  for (const x of [-9.4, -6.8, -4.2]) pot(x, PARAPET + 0.09, front, 1);
  for (const x of [1.8, 4.4]) pot(x, PARAPET + 0.09, front, 1.05);
  for (const x of [-2.5, -0.1]) pot(x, 0, main.z + main.d / 2 + 0.5, 1.7);

  const material = shellMaterial(sky, real);
  const mesh = s.finish(material);
  mesh.position.set(VILLA.x, floor, VILLA.z);
  mesh.rotation.y = VILLA.yaw;

  // The creeper climbs where the wing meets the house, and along the eaves
  mesh.updateMatrix();
  const ivy = new Ivy(random), wallX = main.x - main.w / 2, wallZ = main.z + main.d / 2;
  const reach = (y: number) => 0.4 + 0.5 * Math.abs(Math.sin(y * 1.3 + 0.6)) + (y > 3 && y < 3.7 ? 1.2 : 0);
  const height = () => random() ** 0.85 * 5.4;
  ivy.patch(turned(wallX, wallZ, 0), 420, () => { const y = height(); return [0.05 + random() * reach(y), y]; }, 0.4, 0.55);
  ivy.patch(turned(wallX, wallZ, -Math.PI / 2), 150, () => [-random() * 1.6, wing.h + 0.8 + random() * 2], 0.34, 0.55);
  ivy.patch(turned(wing.x + wing.w / 2, wing.z + wing.d / 2, 0), 190, () => { const y = random() ** 0.85 * 2.7; return [-random() * reach(y) * 1.3, y]; }, 0.36, 0.55);
  const creeper = new THREE.InstancedMesh(ivy.finish(), leafMaterial(sky, real.plants), 1);
  creeper.setMatrixAt(0, mesh.matrix);
  creeper.setColorAt(0, new THREE.Color(0.95, 1.1, 0.75));
  creeper.castShadow = creeper.receiveShadow = true;
  scene.add(mesh, creeper);

  // Dark cypresses behind, an old olive tree in front, bushes along the foot of the wall
  const plant = (kind: string, x: number, z: number, size: number) => {
    const [wx, wz] = toWorld(x, z);
    if (kind !== "bush") {
      const y = groundHeight(wx, wz);
      foundations.push(post(wx, wz, size * (kind === "pine" ? 0.26 : 0.34), y - 0.5, y + 4.6 * size));
    }
    trees.add(kind, wx, groundHeight(wx, wz) - 0.05, wz, size, random() * 6);
  };
  plant("pine", -7.6, -7, 1.75);
  plant("pine", -3.4, -8.2, 1.5);
  plant("pine", 8.6, -5.6, 1.25);
  plant("pine", 9.8, -1.4, 1.02);
  plant("oak", 8.4, 6.6, 0.95);
  for (let k = 0; k < 16; k++) {
    const x = left + 0.4 + k * 1.12;
    if (Math.abs(x - STEPS.x) > 2) plant("bush", x, front + 1 + random() * 0.8, 1 + random() * 0.8);
    if (k < 9) plant("bush", right + 0.8 + random() * 0.8, back + k * 1.3, 1 + random() * 0.8);
  }

  // What the plants of the island left behind here, and then the walls themselves
  for (const other of solids.all.filter((o) => o.radius > 0 && isInVilla(o.x, o.z))) solids.remove(other);
  const middle = (left + right) / 2, deep = front - back;
  solid(middle, (front + back) / 2, right - left, deep, -4, 0);
  solid(main.x, main.z, main.w, main.d, 0, main.h, 1.6);
  solid(wing.x, wing.z, wing.w, wing.d, 0, wing.h, 1.3);
  solid(right, (front + back) / 2, 0.55, deep, 0, PARAPET + 0.09);
  solid(left, (front + back) / 2, 0.55, deep, 0, PARAPET + 0.09);
  solid(middle, back, right - left, 0.55, 0, PARAPET + 0.09);
  const door = [STEPS.x - STEPS.wide / 2, STEPS.x + STEPS.wide / 2];
  solid((left + door[0]) / 2, front, door[0] - left, 0.55, 0, PARAPET + 0.09);
  solid((right + door[1]) / 2, front, right - door[1], 0.55, 0, PARAPET + 0.09);
  foundations.forEach((one) => solids.add(one));

  return {
    dispose() {
      for (const thing of [mesh, creeper]) {
        thing.removeFromParent();
        thing.geometry.dispose();
        (thing.material as THREE.Material).dispose();
      }
      creeper.dispose();
    },
  };
}
