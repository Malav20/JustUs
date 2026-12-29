// The great tree: hollow at the foot, with a stair round it, two platforms, a bridge to its
// neighbour, and a lookout in the crown.

import { LeafWork } from "../real/leafwork";
import { realLook } from "../real/mode";
import { leafMaterial, leafShadow } from "../real/trees";
import { smoothNormals } from "../textures/grain";
import { layerOf } from "../textures/surfaces";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { noise, randomFrom } from "../../rules/random";
import { SHORE_PLACES, SHORE_SPOTS } from "../../rules/shore";
import { groundHeight } from "../../rules/terrain";
import type { Builder } from "../builder";
import { DARK_WOOD, WOOD, crate, flowerPot, lampPost } from "../furniture";
import type { Site, WorldPart } from "../island";
import { branch, leaves, makeLeafShadow, makePlantMaterial } from "../plants";
import { bar, hangingBridge, rope } from "./ropes";

const { x: X, z: Z } = SHORE_PLACES.tree;
const DOOR = Math.PI / 2; // which way it opens: east, to the path
const ROOM = 4.1; // height of the room in the trunk
const RISE = 0.33, TURN = 0.21;
/** Platforms, by the way they point from the trunk, and their height above the ground. */
const FIRST = { turn: 5.46, up: 4.29 };
const SECOND = { turn: 9.42 - Math.PI * 2, up: 8.58 };
const TOP = 14.52;
const BELOW = [...SHORE_SPOTS.planks, SHORE_SPOTS.villagers.thistle, ...SHORE_SPOTS.bells];
/** The neighbour that the bridge leads to. */
const NEST = { x: X + 2.6, z: Z - 17.6, up: 8.1 };

/** How thick the trunk is at this height; the roots spread out at its foot. */
const trunkAt = (up: number) => 2.55 + 0.75 * Math.exp(-up / 5) + 0.95 * Math.exp(-up / 0.9);

/** The stair, in three flights. */
const FLIGHTS = [
  { from: DOOR + 0.78, first: 0, steps: 13 },
  { from: FIRST.turn + 0.62, first: 13, steps: 13 },
  { from: SECOND.turn + 0.62 + Math.PI * 2, first: 26, steps: 18 },
];
const LAST = FLIGHTS[2].from + 17 * TURN;

function bark(inner: boolean): THREE.BufferGeometry {
  const [around, rows] = realLook.isOn && !realLook.isLight ? [132, 42] : [44, 15], height = inner ? ROOM : TOP - 0.2;
  const points: number[] = [];
  const spot = (i: number, j: number) => {
    const turn = (i / around) * Math.PI * 2, up = (j / rows) ** 1.35 * height;
    const ridge = 0.32 * (noise(Math.cos(turn) * 3 + 20, Math.sin(turn) * 3 + up * 0.22 + 20) - 0.5) + 0.3 * Math.exp(-up / 1.1) * Math.sin(turn * 7)
      + (realLook.isOn ? 0.17 * (noise(Math.cos(turn) * 9 + 40, Math.sin(turn) * 9 + up * 0.3 + 40) - 0.5) : 0);
    const radius = inner ? trunkAt(up) - 0.75 - 0.6 * Math.exp(-up / 0.9) : trunkAt(up) + ridge;
    return [Math.sin(turn) * radius, up - (inner ? 0 : 0.25 * Math.exp(-up)), Math.cos(turn) * radius];
  };
  const isDoor = (i: number, j: number) => {
    const turn = ((i + 0.5) / around) * Math.PI * 2;
    return Math.abs(turn - DOOR) < 0.36 && ((j + 0.6) / rows) ** 1.35 * height < 2.5;
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) {
    if (isDoor(i, j)) continue;
    const [a, c, d, e] = [spot(i, j), spot(i + 1, j), spot(i + 1, j + 1), spot(i, j + 1)];
    points.push(...a, ...c, ...d, ...a, ...d, ...e);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return shape;
}

function buildTrunk(b: Builder) {
  if (realLook.isOn) {
    const skin = bark(false);
    smoothNormals(skin);
    // The furrows run up along the trunk
    const position = skin.getAttribute("position"), grain = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const turn = Math.atan2(position.getX(i), position.getZ(i));
      grain.set([Math.abs(turn) * 2.8, position.getY(i), layerOf("bark") + 0.9], i * 3);
    }
    skin.setAttribute("grain", new THREE.BufferAttribute(grain, 3));
    b.round(skin, 0, 0, 0, "#75624e");
  } else b.shape(bark(false), 0, 0, 0, "#8a6a4c");
  b.shape(bark(true), 0, 0, 0, "#c79a6b");
  b.tube(0, ROOM, 0, 2.9, 2.9, 0.12, "#a87b52", {}, 24);
  b.tube(0, 0, 0, 2.6, 2.6, 0.05, "#b98a5c", {}, 24);
  // Walls with a gap for the door; above the room the trunk is solid
  const sides = 18;
  for (let i = 0; i < sides; i++) {
    const turn = (i / sides) * Math.PI * 2;
    if (Math.abs(turn - DOOR) < 0.36) continue;
    b.at(0, 0, 0, turn, () => b.solid(0, 3, 1.24, 0.8, -0.5, ROOM));
  }
  b.at(0, 0, 0, DOOR, () => b.solid(0, 3, 2.4, 0.8, 2.75, ROOM));
  b.post(0, 0, 2.75, ROOM, TOP - 0.3);
  // A frame round the door, with a lantern over it
  b.at(0, 0, 0, DOOR, () => {
    for (const s of [-1, 1]) b.box(s * 1.12, 0, 3.35, 0.24, 2.3, 0.9, DARK_WOOD);
    b.shape(new THREE.TorusGeometry(1.12, 0.14, 7, 14, Math.PI).scale(1, 0.55, 3), 0, 2.25, 3.35, DARK_WOOD);
    b.box(0, -0.02, 3.6, 2.1, 0.09, 1.5, "#a87b52");
    b.box(0, 3.15, 3.55, 0.26, 0.36, 0.26, "#fff1c9", { glows: true });
    b.lamp(0, 3.2, 3.7, 8);
  });
  // Somebody has lived here: a cushion, a shelf, a tiny window with light
  b.ball(-1.2, 0.16, -0.6, 0.62, "#c95f7c", [1, 0.3, 1]);
  b.ball(-0.2, 0.15, -1.5, 0.5, "#5fa3a8", [1, 0.3, 1]);
  b.box(-1.5, 1.35, 0.9, 0.35, 0.07, 1.1, WOOD, { yaw: 0.5 });
  for (let i = 0; i < 4; i++) b.box(-1.62 + i * 0.09, 1.42, 0.62 + i * 0.16, 0.24, 0.32 - (i % 2) * 0.07, 0.11, ["#d9713f", "#3f8f94", "#e0a03c", "#7a5b9a"][i], { yaw: 0.5 });
  b.tube(0.2, ROOM - 0.75, 0, 0.02, 0.02, 0.75, DARK_WOOD, {}, 5);
  b.ball(0.2, ROOM - 0.85, 0, 0.17, "#ffe2a0", [1, 1, 1], { glows: true });
  b.lamp(0.2, ROOM - 0.9, 0, 6);
  // Old marks on the wall: a paw, and a line for how tall somebody was
  b.box(-0.2, 0.7, 2.28, 0.5, 0.03, 0.05, "#7a5233");
  b.box(-0.2, 1.05, 2.26, 0.5, 0.03, 0.05, "#7a5233");
}

function buildStair(b: Builder) {
  for (const { from, first, steps } of FLIGHTS) {
    for (let i = 0; i < steps; i++) {
      const up = (first + i + 1) * RISE;
      const radius = trunkAt(up) - 0.25;
      b.at(0, 0, 0, from + i * TURN, () => {
        b.box(0, up - 0.14, radius + 0.95, 1.08, 0.14, 1.9, i % 2 ? "#c09a6b" : "#ad8657", { solid: true });
        if (i % 2 === 0) b.box(0, up - 0.05, radius + 1.82, 0.08, 0.86, 0.08, DARK_WOOD);
        if (i % 3 === 0) bar(b, new THREE.Vector3(0, up - 0.12, radius + 1.6), new THREE.Vector3(0, up - 1, radius + 0.1), 0.07, DARK_WOOD, 6);
      });
    }
    const rail = (k: number): [number, number, number] => {
      const up = (first + k + 1) * RISE, radius = trunkAt(up) + 1.57, turn = from + k * TURN;
      return [Math.sin(turn) * radius, up + 0.76, Math.cos(turn) * radius];
    };
    for (let i = 0; i + 2 < steps; i += 2) rope(b, rail(i), rail(i + 2), 0.12, "#d8bd8a", 0.03, 3);
  }
}

function platform(b: Builder, { turn, up }: { turn: number; up: number }, opening: number) {
  b.at(0, up, 0, turn, () => {
    const [near, far, wide] = [2.7, 8.1, 4.9];
    const planks = 12;
    for (let i = 0; i < planks; i++) b.box(0, -0.12, near + ((i + 0.5) * (far - near)) / planks, wide, 0.12, (far - near) / planks - 0.03, i % 2 ? "#c09a6b" : "#ad8657");
    b.solid(0, (near + far) / 2, wide, far - near, -0.2, 0);
    for (const s of [-1, 1]) {
      bar(b, new THREE.Vector3(s * 1.7, -0.1, far - 0.7), new THREE.Vector3(s * 0.7, -3, 2.7), 0.14, DARK_WOOD, 7);
      // A railing in front, with an opening for a bridge
      for (const [px, pz] of [[s * (wide / 2 - 0.1), far - 0.1], [s * (wide / 2 - 0.1), far - 1.9], [s * Math.max(opening, 0.05), far - 0.1]]) b.box(px, 0, pz, 0.12, 0.85, 0.12, DARK_WOOD);
      rope(b, [s * (wide / 2 - 0.1), 0.8, far - 1.9], [s * (wide / 2 - 0.1), 0.8, far - 0.1], 0.05);
      rope(b, [s * (wide / 2 - 0.1), 0.8, far - 0.1], [s * Math.max(opening, 0.05), 0.8, far - 0.1], 0.08);
    }
  });
}

function buildLookout(b: Builder) {
  b.tube(0, TOP - 0.24, 0, 3, 3, 0.24, "#b98a5c", {}, 24);
  b.post(0, 0, 3, TOP - 0.3, TOP);
  const sides = 20;
  for (let i = 0; i < sides; i++) {
    const turn = LAST + ((i + 0.9) / sides) * Math.PI * 2;
    if (i > sides - 7) continue; // room for heads on the last steps
    b.at(0, 0, 0, turn, () => {
      b.box(0, TOP - 0.18, 3.75, (Math.PI * 2 * 4.7) / sides + 0.1, 0.18, 1.9, i % 2 ? "#c09a6b" : "#ad8657", { solid: true });
      b.box(0, TOP, 4.6, 0.1, 0.85, 0.1, DARK_WOOD);
      b.box(0, TOP + 0.78, 4.6, 1.5, 0.07, 0.08, WOOD);
      b.solid(0, 4.62, 1.5, 0.12, TOP, TOP + 0.85);
    });
  }
  // A telescope that points across the sea, a cushion for two, and a flag
  b.at(0, TOP, 0, Math.PI, () => {
    for (let i = 0; i < 3; i++) bar(b, new THREE.Vector3(1.4, 0.95, 3), new THREE.Vector3(1.4 + Math.sin(i * 2.1) * 0.4, 0, 3 + Math.cos(i * 2.1) * 0.4), 0.035, DARK_WOOD, 5);
    b.tube(1.4, 0.98 - 0.45, 3.1, 0.13, 0.09, 1.1, "#d9a93b", { pitch: Math.PI / 2 - 0.1 }, 12);
    b.post(1.4, 3, 0.22, 0, 1);
    b.ball(-1.5, 0.14, 1.9, 0.62, "#d9713f", [1.3, 0.28, 0.9]);
    b.box(-2.2, 0, -1.6, 0.1, 3.6, 0.1, DARK_WOOD, { solid: true });
    const flag = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.45, 0), new THREE.Vector3(0, -0.45, 0), new THREE.Vector3(1.2, 0, 0.15)]);
    b.shape(flag, -2.15, 3.1, -1.6, "#e8735a");
  });
}

/** Where leaves are, from the middle of the trunk: turn, distance, height and size. The north stays open. */
const CROWN: [turn: number, out: number, up: number, size: number][] = [
  [4.15, 9.6, 14.4, 4.1], [5, 10, 15.6, 4.6], [5.85, 9.9, 14.6, 4.4], [6.65, 10.2, 15.8, 4.7], [7.5, 9.9, 14.5, 4.3], [8.35, 9.6, 15.4, 4.1],
  [5.4, 10.4, 20, 3.8], [6.3, 10.8, 20.8, 4.1], [7.15, 10.4, 19.9, 3.8], [4.5, 9.9, 18.9, 3.2], [8, 9.9, 19, 3.3],
  [4.55, 14, 13.4, 3.3], [5.45, 14.4, 12.9, 3.6], [6.25, 14.2, 13.6, 3.4], [7.1, 14.4, 13, 3.6], [8, 14, 13.5, 3.2],
];

/** The same crown of sprigs from photos. */
function photoCrown(): THREE.BufferGeometry {
  const work = new LeafWork(), random = randomFrom(64), many = realLook.isLight ? 0.4 : 1, size = realLook.isLight ? 2 : 1.35;
  const lobe = (x: number, y: number, z: number, radius: number) => work.ball(new THREE.Vector3(x, y, z), radius * 1.06, Math.round(17 * radius * radius * many), size, random);
  for (const [turn, out, up, radius] of CROWN) {
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    lobe(sin * out, up, cos * out, radius);
    const isLow = out < 13 && up < 17;
    const [from, start] = isLow ? [2, 10.6] : [7, up > 17 ? 14.5 : 12.2];
    const [a, b] = [new THREE.Vector3(sin * from, start, cos * from), new THREE.Vector3(sin * out * 0.92, up - 1, cos * out * 0.92)];
    const middle = a.clone().lerp(b, 0.5).add(new THREE.Vector3(random() - 0.5, 0.8, random() - 0.5));
    const thick = isLow ? 0.62 : 0.3;
    work.limb(a, middle, thick, thick * 0.75, 9);
    work.limb(middle, b, thick * 0.75, thick * 0.4, 9);
  }
  const [nx, nz] = [NEST.x - X, NEST.z - Z];
  for (const [dx, dz, up, radius] of [[0, -2.2, 13, 2.2], [2.2, 0.2, 12.6, 1.9], [-2.1, -0.4, 12.5, 1.9], [0.2, -0.6, 14.4, 1.9]]) lobe(nx + dx, up, nz + dz, radius);
  return work.finish();
}

function crown(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [turn, out, up, size] of CROWN) {
    const [x, z] = [Math.sin(turn) * out, Math.cos(turn) * out];
    parts.push(leaves(x, up, z, size, "#2c6a4a", "#c6d860", 3));
    if (out < 13 && up < 17) parts.push(branch(new THREE.Vector3(Math.sin(turn) * 2, 10.6, Math.cos(turn) * 2), new THREE.Vector3(x * 0.92, up - 1, z * 0.92), 0.62));
    else parts.push(branch(new THREE.Vector3(Math.sin(turn) * 7, up > 17 ? 14.5 : 12.2, Math.cos(turn) * 7), new THREE.Vector3(x, up - 1, z), 0.3));
  }
  const [nx, nz] = [NEST.x - X, NEST.z - Z];
  for (const [dx, dz, up, size] of [[0, -2.2, 13, 2.2], [2.2, 0.2, 12.6, 1.9], [-2.1, -0.4, 12.5, 1.9], [0.2, -0.6, 14.4, 1.9]]) parts.push(leaves(nx + dx, up, nz + dz, size, "#2c6a4a", "#c6d860"));
  return mergeGeometries(parts.map((part) => { part.deleteAttribute("uv"); return part.index ? part.toNonIndexed() : part; }));
}

function buildNest(b: Builder) {
  const foot = groundHeight(NEST.x, NEST.z);
  const base = groundHeight(X, Z);
  const top = NEST.up + base - foot;
  b.at(NEST.x, foot, NEST.z, 0, () => {
    b.tube(0, -0.5, 0, 0.95, 0.6, top + 0.4, "#8a6a4c", { of: "bark" }, 12);
    b.tube(0, top - 0.1, -0.9, 0.5, 0.25, 5, "#8a6a4c", { pitch: -0.1, of: "bark" }, 9);
    b.post(0, 0, 0.8, -0.5, top - 0.3);
    b.post(0, -1, 0.42, top, top + 4);
    b.tube(0, top - 0.14, 0, 2.1, 2.1, 0.14, "#c09a6b", {}, 14);
    b.post(0, 0, 2.1, top - 0.25, top);
    for (let i = 0; i < 16; i++) {
      const turn = 0.45 + (i / 15) * (Math.PI * 2 - 0.9); // open towards the bridge
      b.ball(Math.sin(turn) * 2, top + 0.14, Math.cos(turn) * 2, 0.27, i % 2 ? "#a87b52" : "#c79a63", [1.5, 0.9, 1.1], { yaw: turn });
    }
    for (const [px, pz] of [[-0.9, -0.4], [-0.6, 0.1], [-1.15, 0.05]]) b.ball(px, top + 0.14, pz, 0.17, "#d6ecf2", [0.85, 1.1, 0.85]);
  });
  const from = SECOND.up + base;
  const [sin, cos] = [Math.sin(SECOND.turn), Math.cos(SECOND.turn)];
  const start: [number, number, number] = [X + sin * 8.1, from, Z + cos * 8.1];
  const towards = Math.atan2(start[0] - NEST.x, start[2] - NEST.z);
  hangingBridge(b, start, [NEST.x + Math.sin(towards) * 2, foot + top, NEST.z + Math.cos(towards) * 2], 1.3, 0.45);
}

/** Lanterns that hang in the crown, on the platforms and beside the stair. */
const LANTERNS: [turn: number, out: number, up: number][] = [
  ...CROWN.slice(0, 6).flatMap(([turn, out, up, size]): [number, number, number][] => [[turn - 0.12, out - size * 0.45, up - size - 0.1], [turn + 0.2, out + 0.6, up - size * 0.95 - 0.5]]),
  [FIRST.turn - 0.28, 7.6, 6.2], [FIRST.turn + 0.28, 7.6, 6.2], [SECOND.turn - 0.28, 7.6, 10.4], [SECOND.turn + 0.28, 7.6, 10.4],
  [LAST + 1.2, 4.4, TOP + 1.9], [LAST + 2.6, 4.4, TOP + 1.9], [LAST + 4, 4.4, TOP + 1.9],
];

export function buildTree(site: Site): WorldPart {
  const y = groundHeight(X, Z);
  site.build((b) => {
    b.at(X, y, Z, 0, () => {
      buildTrunk(b);
      buildStair(b);
      platform(b, FIRST, 0);
      platform(b, SECOND, 0.75);
      buildLookout(b);
      // The crown carries you, and the camera stays out of it. Not above a plank or somebody's
      // place, though: whatever is put there would end up on top of the leaves
      for (const [turn, out, up, size] of CROWN) {
        const [px, pz] = [Math.sin(turn) * out, Math.cos(turn) * out];
        if (BELOW.some((spot) => Math.hypot(spot.x - X - px, spot.z - Z - pz) < size * 0.82 + 0.4)) continue;
        b.post(px, pz, size * 0.82, up - size * 0.6, up + size * 0.5);
        b.post(px, pz, size * 0.5, up, up + size * 0.76);
      }
      // What the lanterns on the platforms and the lookout hang from
      for (const [turn, out, up] of LANTERNS.slice(12)) b.at(0, 0, 0, turn, () => {
        const floor = up > TOP ? TOP : up > 8 ? SECOND.up : FIRST.up;
        b.tube(0, floor, out + 0.12, 0.06, 0.05, up - floor + 0.4, DARK_WOOD, {}, 6);
        b.box(0, up + 0.3, out, 0.05, 0.05, 0.3, DARK_WOOD);
      });
      LANTERNS.forEach(([turn, out, up], i) => {
        const [px, pz] = [Math.sin(turn) * out, Math.cos(turn) * out];
        b.tube(px, up + 0.12, pz, 0.012, 0.012, i < 12 ? 1.3 : 0.2, "#6a5a48", {}, 4);
        b.tube(px, up + 0.12, pz, 0.1, 0.05, 0.07, "#3d4450", {}, 8);
        if (i % 2 === 0) b.lamp(px, up, pz, 9, (awake) => awake.shore.tree);
      });
      b.at(0, FIRST.up, 0, FIRST.turn, () => {
        crate(b, 1.5, 0, 7.1, 0.3, 0.8);
        flowerPot(b, -0.1, 0, 7.6, 1.1, 2);
      });
      b.at(0, SECOND.up, 0, SECOND.turn, () => flowerPot(b, 2, 0, 7.5, 1.1, 4));
    });
    buildNest(b);
    lampPost(b, X + 9.6, groundHeight(X + 9.6, Z - 3), Z - 3, 2.6);
  });

  // The crown moves in the wind like every other tree
  const { real } = site;
  const material = real ? leafMaterial(site.sky, real.plants) : makePlantMaterial(site.sky);
  const shape = real ? photoCrown() : crown();
  const canopy = new THREE.InstancedMesh(shape, material, 1);
  canopy.setColorAt(0, new THREE.Color(1, 1, 1));
  canopy.setMatrixAt(0, new THREE.Matrix4().makeTranslation(X, y, Z));
  canopy.castShadow = canopy.receiveShadow = true;
  const shadow = real ? leafShadow(real) : makeLeafShadow();
  canopy.customDepthMaterial = shadow;
  canopy.frustumCulled = false;
  const light = new THREE.MeshStandardMaterial({ color: "#ffe9b8", emissive: "#ffb347", emissiveIntensity: 0, roughness: 0.4 });
  const globe = new THREE.SphereGeometry(0.17, 12, 9);
  const globes = new THREE.InstancedMesh(globe, light, LANTERNS.length);
  LANTERNS.forEach(([turn, out, up], i) => globes.setMatrixAt(i, new THREE.Matrix4().makeTranslation(X + Math.sin(turn) * out, y + up, Z + Math.cos(turn) * out)));
  site.scene.add(canopy, globes);
  return {
    update({ seconds, awake }) { light.emissiveIntensity = awake.shore.tree ? 1.35 + 0.12 * Math.sin(seconds * 3) : 0; },
    dispose() {
      canopy.removeFromParent();
      globes.removeFromParent();
      canopy.dispose();
      globes.dispose();
      [shape, globe, material, shadow, light].forEach((thing) => thing.dispose());
    },
  };
}
