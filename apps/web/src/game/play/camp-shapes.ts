// What stands at a camp: the fire's ring of stones, logs to sit on, a tent and a hammock.

import * as THREE from "three";
import type { Bed } from "../rules/camps";
import type { Builder } from "../world/builder";
import { DARK_WOOD, STONE, WOOD } from "../world/furniture";

const CREAM = "#fbf0dc";
const CHARRED = "#3b2c24";

/** Stones, trodden earth and logs for the camp behind the cottage. Built round the fire. */
export function buildRing(b: Builder, logs: number[], distance: number, groundAt: (x: number, z: number) => number) {
  b.tube(0, 0.0, 0, 1.0, 1.0, 0.035, "#6b5a48", {}, 26);
  for (let i = 0; i < 11; i++) {
    const turn = (i / 11) * Math.PI * 2;
    b.ball(Math.cos(turn) * 0.92, 0.07, Math.sin(turn) * 0.92, 0.17 + (i % 3) * 0.03, i % 2 ? STONE : "#98938a", [1.1, 0.8, 1]);
  }
  for (const turn of logs) {
    const y = groundAt(Math.sin(turn) * distance, Math.cos(turn) * distance);
    b.at(0, y, 0, turn, () => {
      b.tube(0, 0.24 - 1, distance, 0.28, 0.27, 2, WOOD, { roll: Math.PI / 2 }, 10);
      for (const s of [-1, 1]) b.tube(s * 1.005, 0.23, distance, 0.25, 0.25, 0.02, "#e2c08e", { roll: Math.PI / 2 }, 10);
      b.solid(0, distance, 2, 0.5, -0.1, 0.5);
    });
  }
}

/** The wood that burns, or what is left of it. */
export function buildWoodpile(b: Builder) {
  for (let i = 0; i < 3; i++) b.tube(0, -0.3, 0, 0.085, 0.085, 1.05, i ? WOOD : CHARRED, { pitch: 1.12, yaw: i * 2.1 }, 7);
  for (let i = 0; i < 5; i++) b.tube(Math.cos(i * 1.26) * 0.16, -0.02, Math.sin(i * 1.26) * 0.16, 0.05, 0.045, 0.75, i % 2 ? DARK_WOOD : CHARRED, { pitch: 0.42, yaw: Math.PI / 2 - i * 1.26 + Math.PI }, 6);
  for (let i = 0; i < 9; i++) b.ball(Math.cos(i * 2.4) * (0.1 + i * 0.03), 0.06, Math.sin(i * 2.4) * (0.1 + i * 0.03), 0.075, "#ff7a2e", [1, 0.6, 1], { glows: true });
}

/** A pot on three legs over the fire. */
export function buildPot(b: Builder) {
  for (let i = 0; i < 3; i++) {
    const turn = i * 2.094 + 0.5;
    const leg = new THREE.CylinderGeometry(0.028, 0.034, 1.95, 6).translate(0, 0.95, 0);
    leg.rotateX(-0.42).translate(0, 0, 0.8).rotateY(turn);
    b.shape(leg, 0, 0, 0, "#5d5f66");
  }
  b.tube(0, 1.1, 0, 0.012, 0.012, 0.68, "#5d5f66", {}, 5);
  b.shape(new THREE.SphereGeometry(0.33, 18, 9, 0, Math.PI * 2, Math.PI * 0.32, Math.PI * 0.68), 0, 0.98, 0, "#4a4c55");
  b.shape(new THREE.TorusGeometry(0.285, 0.028, 7, 22).rotateX(Math.PI / 2), 0, 1.16, 0, "#6d7079");
  b.tube(0, 1.08, 0, 0.27, 0.27, 0.03, "#e8a54a", {}, 18);
}

export const TENT = { width: 2.7, height: 1.85, depth: 2.7 };

/** Open towards +z, with a blanket for two inside. */
export function buildTent(b: Builder, colors: [string, string]) {
  const { width, height, depth } = TENT;
  const [w, d] = [width / 2, depth / 2];
  const stripes = 6;
  for (const s of [-1, 1]) {
    for (let i = 0; i < stripes; i++) {
      const [z0, z1] = [-d + (i / stripes) * depth, -d + ((i + 1) / stripes) * depth];
      const point = (t: number, z: number) => new THREE.Vector3(s * w * t, height * (1 - t) + 0.08 * Math.sin(Math.PI * t) * -1, z);
      const cloth: THREE.Vector3[] = [];
      for (let k = 0; k < 4; k++) {
        const [t, u] = [k / 4, (k + 1) / 4];
        cloth.push(point(t, z0), point(u, z0), point(u, z1), point(t, z0), point(u, z1), point(t, z1));
      }
      b.shape(new THREE.BufferGeometry().setFromPoints(cloth), 0, 0.02, 0, colors[i % 2]);
    }
    // Flaps tied back beside the opening
    b.shape(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(s * 0.12, height - 0.12, d), new THREE.Vector3(s * w, 0, d), new THREE.Vector3(s * w * 0.66, 0.02, d + 0.16)]), 0, 0.02, 0, colors[0]);
    b.solid(s * (w - 0.12), 0, 0.2, depth, 0, 0.75);
    b.tube(s * (w + 0.35), 0, d * 0.9, 0.03, 0.02, 0.24, DARK_WOOD, { roll: s * -0.4 }, 5);
    b.tube(s * (w + 0.35), 0, -d * 0.9, 0.03, 0.02, 0.24, DARK_WOOD, { roll: s * -0.4 }, 5);
  }
  b.shape(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-w, 0, -d), new THREE.Vector3(w, 0, -d), new THREE.Vector3(0, height, -d)]), 0, 0.02, 0, colors[1]);
  b.solid(0, -d, width, 0.12, 0, 1.1);
  b.tube(0, height - 0.02 - depth / 2 - 0.15, 0, 0.035, 0.035, depth + 0.3, DARK_WOOD, { pitch: Math.PI / 2 }, 6);
  b.box(0, 0, d + 0.02, 0.07, height + 0.1, 0.07, DARK_WOOD);
  b.box(0, 0.01, 0, width - 0.35, 0.11, depth - 0.3, "#c97f5a");
  b.box(0, 0.11, 0.15, width - 0.55, 0.05, depth - 0.75, "#f6dcb4");
  for (const s of [-1, 1]) b.ball(s * 0.5, 0.24, -d + 0.42, 0.24, s > 0 ? CREAM : "#9cc9d6", [1.35, 0.5, 0.85]);
  // A little lantern under the ridge
  b.box(0, height - 0.62, d - 0.5, 0.17, 0.22, 0.17, "#fff1c9", { glows: true });
  b.box(0, height - 0.4, d - 0.5, 0.02, 0.3, 0.02, "#3d4450");
}

export const HAMMOCK = { reach: 1.75, high: 1.35, low: 0.55 };
/** How high its cloth hangs, x metres from its middle. */
export const hangAt = (x: number) => HAMMOCK.low + (HAMMOCK.high - HAMMOCK.low) * (x / HAMMOCK.reach) ** 2;

/** Two posts that lean apart. The cloth swings, so it is built by itself. */
export function buildHammockPosts(b: Builder) {
  for (const s of [-1, 1]) {
    b.tube(s * (HAMMOCK.reach + 0.32), -0.3, 0, 0.12, 0.085, 2.1, DARK_WOOD, { roll: s * -0.13 }, 8);
    b.post(s * (HAMMOCK.reach + 0.3), 0, 0.16, -0.3, 1.8);
    b.ball(s * (HAMMOCK.reach + 0.45), 1.8, 0, 0.12, "#f2c14e");
  }
}

/** Built round its knots, HAMMOCK.high above the ground, so that it can swing. */
export function buildHammockCloth(b: Builder) {
  const { reach, high } = HAMMOCK;
  const strips = 14;
  for (let i = 0; i < strips; i++) {
    const [x0, x1] = [-reach * 0.82 + (i / strips) * reach * 1.64, -reach * 0.82 + ((i + 1) / strips) * reach * 1.64];
    const wide = (x: number) => 0.56 * (1 - 0.45 * (Math.abs(x) / reach) ** 3);
    const point = (x: number, s: number) => new THREE.Vector3(x, hangAt(x) - high + Math.abs(s) * 0.13, s * wide(x));
    const cloth: THREE.Vector3[] = [];
    for (const [s, t] of [[-1, -0.4], [-0.4, 0.4], [0.4, 1]]) cloth.push(point(x0, s), point(x1, s), point(x1, t), point(x0, s), point(x1, t), point(x0, t));
    b.shape(new THREE.BufferGeometry().setFromPoints(cloth), 0, 0, 0, ["#e8735a", CREAM, "#5fa3a8", CREAM][i % 4]);
  }
  for (const s of [-1, 1]) {
    for (const z of [-0.36, 0, 0.36]) {
      const from = new THREE.Vector3(s * reach * 0.82, hangAt(reach * 0.82) - high + Math.abs(z) * 0.2, z), to = new THREE.Vector3(s * (reach + 0.3), 0.12, 0);
      const rope = new THREE.CylinderGeometry(0.014, 0.014, from.distanceTo(to), 5).translate(0, from.distanceTo(to) / 2, 0);
      rope.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, to.clone().sub(from).normalize()));
      b.shape(rope, from.x, from.y, from.z, "#e9dcc0");
    }
  }
}

export const TENT_COLORS: Record<string, [string, string]> = { "tent-home": ["#e8735a", CREAM], "tent-shore": ["#5a8fb0", CREAM] };
export const isTent = (bed: Bed) => bed.kind === "tent";
