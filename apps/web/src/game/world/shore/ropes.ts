// Ropes that sag, and bridges that hang from them.

import * as THREE from "three";
import type { Builder } from "../builder";
import { DARK_WOOD } from "../furniture";

type Point = readonly [number, number, number];

const between = (a: Point, b: Point, t: number, sag: number): THREE.Vector3 =>
  new THREE.Vector3(...a).lerp(new THREE.Vector3(...b), t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0));

/** A bar from one point to another. */
export function bar(b: Builder, from: THREE.Vector3, to: THREE.Vector3, radius: number, color: string, sides = 5) {
  const length = from.distanceTo(to);
  const shape = new THREE.CylinderGeometry(radius, radius, length, sides).translate(0, length / 2, 0);
  shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, to.clone().sub(from).normalize()));
  b.shape(shape, from.x, from.y, from.z, color);
}

export function rope(b: Builder, from: Point, to: Point, sag: number, color = "#d8bd8a", radius = 0.028, parts = 10) {
  for (let i = 0; i < parts; i++) bar(b, between(from, to, i / parts, sag), between(from, to, (i + 1) / parts, sag), radius, color);
}

/** Planks on two ropes, with a rope on each side to hold on to. */
export function hangingBridge(b: Builder, from: Point, to: Point, width: number, sag: number) {
  const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const yaw = Math.atan2(to[0] - from[0], to[2] - from[2]);
  const count = Math.round(length / 0.44);
  for (let i = 0; i < count; i++) {
    const p = between(from, to, (i + 0.5) / count, sag);
    b.box(p.x, p.y - 0.09, p.z, width, 0.09, 0.38, i % 3 ? "#b9a07c" : "#a98f6b", { yaw });
    b.solid(p.x, p.z, width, length / count + 0.06, p.y - 0.25, p.y, yaw);
  }
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  for (const s of [-1, 1]) {
    const aside = ([x, y, z]: Point, up: number): Point => [x + cos * s * (width / 2 - 0.02), y + up, z - sin * s * (width / 2 - 0.02)];
    rope(b, aside(from, 0.95), aside(to, 0.95), sag * 0.85, "#d8bd8a", 0.035, 12);
    for (let i = 1; i < 6; i++) bar(b, between(aside(from, 0), aside(to, 0), i / 6, sag), between(aside(from, 0.95), aside(to, 0.95), i / 6, sag * 0.85), 0.018, "#d8bd8a", 4);
    for (const end of [from, to]) {
      const [x, y, z] = aside(end, 0);
      b.tube(x, y - 0.1, z, 0.08, 0.07, 1.2, DARK_WOOD, {}, 7);
    }
  }
}
