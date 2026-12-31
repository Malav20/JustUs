// Small things that stand around on the island. Most can be climbed.

import * as THREE from "three";
import type { Builder } from "./builder";
import { realLook } from "./real/mode";

export const WOOD = "#a87546";
export const DARK_WOOD = "#7a5233";
export const STONE = "#b4ab9c";
const PETALS = ["#ef6f7a", "#ffd25a", "#fff4ea", "#c58ae0", "#ff9b5e"];

export function crate(b: Builder, x: number, y: number, z: number, yaw = 0, size = 1, height = size) {
  b.at(x, y, z, yaw, () => b.prop("crate", 0, 0, 0, [size, height, size], WOOD, () => {
    b.box(0, 0, 0, size, height, size, WOOD, { solid: true });
    const [r, t] = [size / 2, 0.09];
    for (const s of [-1, 1]) {
      for (const up of [0, height - t]) {
        b.box(0, up, s * r, size + 0.06, t, 0.06, DARK_WOOD);
        b.box(s * r, up, 0, 0.06, t, size + 0.06, DARK_WOOD);
      }
      for (const e of [-1, 1]) b.box(s * r, 0, e * r, 0.1, height, 0.1, DARK_WOOD);
    }
  }));
}

export function barrel(b: Builder, x: number, y: number, z: number) {
  b.at(x, y, z, x * 3 + z, () => b.prop("barrel", 0, 0, 0, [1, 1, 1], WOOD, () => {
    b.tube(0, 0, 0, 0.36, 0.44, 0.48, WOOD);
    b.tube(0, 0.48, 0, 0.44, 0.36, 0.48, WOOD);
    for (const height of [0.16, 0.7]) b.tube(0, height, 0, 0.435, 0.435, 0.08, "#5d5f66");
    b.post(0, 0, 0.43, 0, 0.96);
  }));
}

export function bench(b: Builder, x: number, y: number, z: number, yaw: number, color = "#c98a52") {
  b.at(x, y, z, yaw, () => b.prop("bench", 0, 0, 0, [1, 1, 1], color, () => {
    if (realLook.isOn) for (const s of [-1, 1]) {
      // Cast iron: two legs, a bar that carries the seat, and one that goes on up to the back
      for (const [z, pitch] of [[-0.2, 0.12], [0.2, -0.12]]) b.box(s * 0.85, 0, z, 0.05, 0.5, 0.06, "#3d4450", { pitch });
      b.box(s * 0.85, 0.44, 0, 0.05, 0.05, 0.56, "#3d4450");
      b.box(s * 0.85, 0.46, -0.31, 0.05, 0.74, 0.05, "#3d4450", { pitch: -0.12 });
    } else for (const s of [-1, 1]) b.box(s * 0.85, 0, 0, 0.12, 0.5, 0.5, "#5d5f66");
    for (let i = 0; i < 3; i++) b.box(0, 0.5, -0.2 + i * 0.2, 2.1, 0.07, 0.17, color);
    for (let i = 0; i < 2; i++) b.box(0, 0.78 + i * 0.24, -0.34 - i * 0.04, 2.1, 0.17, 0.06, color, { pitch: -0.12 });
    b.solid(0, 0, 2.1, 0.6, 0, 0.57);
    b.solid(0, -0.36, 2.1, 0.12, 0, 1.2);
  }));
}

export function lampPost(b: Builder, x: number, y: number, z: number, height = 2.9) {
  if (realLook.isOn) {
    const top = y + height, iron = "#414541", bronze = "#806648";
    const metal = { of: "metal" } as const;
    b.tube(x, top + 0.032, z, 0.145, 0.145, 0.36, "#ecd7ae", { glows: true, of: "plain" });
    if (b.masons?.hasProps) {
      b.prop("post", x, y, z, [1, height / 2.9, 1], iron, () => {});
      b.prop("lantern", x, top, z, [1, 1, 1], iron, () => {});
    } else {
      b.tube(x, y, z, 0.15, 0.125, 0.11, iron, metal);
      b.tube(x, y + 0.11, z, 0.115, 0.074, 0.37, iron, metal);
      b.tube(x, y + 0.48, z, 0.064, 0.043, height - 0.48, iron, metal);
      for (const at of [y + 0.47, top - 0.19]) b.tube(x, at, z, 0.079, 0.072, 0.04, bronze, metal);
      b.tube(x, top - 0.14, z, 0.056, 0.195, 0.14, iron, metal);
      b.tube(x, top, z, 0.19, 0.19, 0.032, bronze, metal);
      // A frosted lantern protected by a cage of six narrow stiles.
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        b.tube(x + 0.155 * Math.sin(a), top + 0.03, z + 0.155 * Math.cos(a), 0.014, 0.014, 0.37, iron, metal, 6);
      }
      b.tube(x, top + 0.28, z, 0.16, 0.16, 0.016, bronze, metal);
      b.tube(x, top + 0.39, z, 0.23, 0.23, 0.025, iron, metal);
      b.tube(x, top + 0.415, z, 0.23, 0.062, 0.125, "#435348", metal);
      b.ball(x, top + 0.56, z, 0.046, bronze, [1, 1.3, 1], metal);
    }
    b.post(x, z, 0.115, y, top - 0.13);
    b.post(x, z, 0.2, top - 0.13, top + 0.6);
    b.lamp(x, top + 0.2, z, 8);
    return;
  }
  b.tube(x, y, z, 0.17, 0.12, 0.3, "#3d4450", {}, 8);
  b.tube(x, y, z, 0.06, 0.05, height, "#3d4450", {}, 6);
  b.box(x, y + height, z, 0.3, 0.42, 0.3, "#fff1c9", { glows: true });
  b.tube(x, y + height + 0.42, z, 0.31, 0.05, 0.2, "#3d4450", { yaw: Math.PI / 4 }, 4);
  b.box(x, y + height - 0.05, z, 0.36, 0.06, 0.36, "#3d4450");
  b.post(x, z, 0.12, y, y + height + 0.6);
  b.lamp(x, y + height + 0.2, z, 8);
}

export function flowerPot(b: Builder, x: number, y: number, z: number, size = 1, kind = 0) {
  b.tube(x, y, z, 0.17 * size, 0.25 * size, 0.34 * size, "#c4683f", {}, 10);
  b.tube(x, y + 0.3 * size, z, 0.28 * size, 0.28 * size, 0.07 * size, "#d47a4e", {}, 10);
  flowers(b, x, y + 0.42 * size, z, 0.21 * size, kind);
  b.post(x, z, 0.26 * size, y, y + 0.37 * size);
}

/** A little bush of leaves and blossoms. */
export function flowers(b: Builder, x: number, y: number, z: number, radius: number, kind = 0) {
  if (b.masons) {
    b.masons.green(b.world(x, y - radius * 0.35, z), radius * 1.15);
    return;
  }
  b.ball(x, y, z, radius, "#4f8f3a", [1, 0.75, 1]);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + kind;
    b.ball(x + Math.cos(a) * radius * 0.7, y + radius * (0.45 + 0.2 * (i % 2)), z + Math.sin(a) * radius * 0.7, radius * 0.32, PETALS[(i + kind) % PETALS.length]);
  }
}

export function fence(b: Builder, x: number, y: number, z: number, yaw: number, length: number) {
  b.at(x, y, z, yaw, () => {
    const posts = Math.max(2, Math.round(length / 1.3) + 1);
    for (let i = 0; i < posts; i++) b.box(-length / 2 + (i / (posts - 1)) * length, 0, 0, 0.13, 0.85, 0.13, "#efe6d5");
    for (const height of [0.28, 0.6]) b.box(0, height, 0, length, 0.1, 0.06, "#efe6d5");
    b.solid(0, 0, length, 0.14, 0, 0.8);
  });
}

export function signpost(b: Builder, x: number, y: number, z: number, boards: { yaw: number; color: string }[]) {
  b.tube(x, y, z, 0.07, 0.06, 2.1, DARK_WOOD, {}, 6);
  boards.forEach(({ yaw, color: paint }, i) => {
    const color = realLook.isOn ? ["#a88a62", "#9a7c55", "#b39a74"][i % 3] : paint; // bare boards
    b.at(x, y + 1.75 - i * 0.34, z, yaw, () => {
      b.box(0, 0, 0.5, 0.06, 0.26, 0.9, color);
      b.box(0, 0.035, 0.95, 0.055, 0.19, 0.19, color, { pitch: Math.PI / 4 });
    });
  });
  b.post(x, z, 0.12, y, y + 2.1);
}

export function parasol(b: Builder, x: number, y: number, z: number, colors: [string, string]) {
  const count = 10, cloth = { of: "cloth" } as const, brass = { of: "metal" } as const;
  b.tube(x, y - 0.15, z, 0.044, 0.034, 2.82, WOOD, { of: "wood" });
  b.tube(x, y + 2.21, z, 0.068, 0.058, 0.12, "#947143", brass);
  b.ball(x, y + 2.64, z, 0.075, "#997846", [1, 1.36, 1], brass);
  const rib = (a: THREE.Vector3, end: THREE.Vector3) => {
    const mid = a.clone().lerp(end, 0.5);
    const rod = new THREE.CylinderGeometry(0.009, 0.013, a.distanceTo(end), 6);
    rod.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, end.clone().sub(a).normalize()));
    b.round(rod, x + mid.x, y + mid.y, z + mid.z, DARK_WOOD, { of: "wood" });
  };
  for (let i = 0; i < count; i++) {
    const panel = new THREE.PlaneGeometry(1, 1, 10, 9);
    const points = panel.getAttribute("position");
    const seam = (r: number, t: number, hem = 0) => {
      const a = (i + t) * Math.PI * 2 / count, wave = Math.sin(t * Math.PI);
      const width = (1.71 - 0.068 * wave) * r + hem * 0.009 * Math.sin(a * 30);
      const drop = r * (0.24 + 0.34 * r + 0.047 * wave) + hem * (0.085 + 0.058 * wave);
      return new THREE.Vector3(Math.cos(a) * width, 2.62 - drop, Math.sin(a) * width);
    };
    for (let j = 0; j < points.count; j++) {
      const row = Math.floor(j / 11);
      const p = seam(Math.max(0.012, Math.min(1, row / 8)), 1 - j % 11 / 10, row === 9 ? 1 : 0);
      points.setXYZ(j, p.x, p.y, p.z);
    }
    panel.computeVertexNormals();
    b.round(panel, x, y, z, colors[i % 2], cloth);
    const under = (r: number) => seam(r, 0).addScaledVector(THREE.Object3D.DEFAULT_UP, -0.016);
    for (let j = 0; j < 4; j++) rib(under(j / 4), under((j + 1) / 4));
    rib(new THREE.Vector3(0, 2.27, 0), under(0.5));
  }
  b.post(x, z, 0.065, y, y + 2.62);
}

export function boatHull(b: Builder, color: string, trim: string) {
  const hull = (size: number) => new THREE.SphereGeometry(1, 18, 7, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.92 * size, 0.72 * size, 2.1 * size);
  b.shape(hull(1), 0, 0.52, 0, color);
  b.shape(hull(0.9), 0, 0.53, 0, "#d9b98a");
  b.shape(new THREE.TorusGeometry(1, 0.055, 6, 28).rotateX(Math.PI / 2).scale(0.93, 1, 2.12), 0, 0.53, 0, trim);
  b.shape(new THREE.CylinderGeometry(1, 1, 0.04, 18).scale(0.8, 1, 1.85), 0, 0.2, 0, "#c9a572"); // above the water line
  for (const z of [-0.75, 0.55]) b.box(0, 0.3, z, 1.5, 0.08, 0.34, WOOD);
}
