// Where food grows, and what the dishes look like on their plate.

import * as THREE from "three";
import type { StoreId } from "../rules/food";
import type { Builder } from "../world/builder";
import { DARK_WOOD, WOOD } from "../world/furniture";

type Make = (b: Builder) => void;

/** Stays where it is: the bush, the hive or the can. */
export const PLANTS: Partial<Record<StoreId, Make>> = {
  berry(b) {
    for (const [x, y, z, r] of [[0, 0.34, 0, 0.44], [0.34, 0.26, 0.16, 0.32], [-0.32, 0.27, -0.1, 0.34], [0.05, 0.25, -0.34, 0.3], [-0.08, 0.24, 0.34, 0.3]]) b.ball(x, y, z, r, "#3f7a3a", [1, 0.9, 1]);
  },
  honey(b) {
    b.tube(0, -0.1, 0, 0.07, 0.06, 0.75, DARK_WOOD, {}, 7);
    b.box(0, 0.62, 0, 0.74, 0.07, 0.74, WOOD);
    for (let i = 0; i < 6; i++) b.tube(0, 0.69 + i * 0.105, 0, 0.31 - 0.004 * i * i * 1.6, 0.31 - 0.004 * (i + 1) * (i + 1) * 1.6, 0.115, i % 2 ? "#e7b84f" : "#f0c868", {}, 16);
    b.ball(0, 1.32, 0, 0.13, "#e7b84f", [1, 0.6, 1]);
    b.shape(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 12).rotateX(Math.PI / 2), 0, 0.86, 0.3, "#3a2a1c");
    b.post(0, 0, 0.34, -0.1, 1.3);
  },
  milk(b) {
    b.tube(0, 0, 0, 0.27, 0.27, 0.5, "#c9d1d8", {}, 16);
    b.tube(0, 0.5, 0, 0.27, 0.15, 0.16, "#d8dfe5", {}, 16);
    b.tube(0, 0.66, 0, 0.15, 0.17, 0.12, "#c9d1d8", {}, 14);
    b.tube(0, 0.78, 0, 0.19, 0.19, 0.045, "#8fa3b0", {}, 14);
    for (const s of [-1, 1]) b.shape(new THREE.TorusGeometry(0.08, 0.018, 6, 12).rotateY(Math.PI / 2), 0, 0.56, s * 0.25, "#8fa3b0");
    b.tube(0, 0.16, 0, 0.275, 0.275, 0.05, "#5f8fb4", {}, 16);
    b.post(0, 0, 0.3, 0, 0.8);
  },
  flour(b) {
    b.ball(0, 0.27, 0, 0.36, "#eadbb8", [1, 0.95, 0.8]);
    b.tube(0, 0.52, 0, 0.13, 0.2, 0.16, "#f3e7ca", {}, 12);
    b.tube(0, 0.5, 0, 0.14, 0.14, 0.045, "#b9543f", {}, 12);
    b.ball(0.44, 0.2, 0.12, 0.27, "#e0cfa6", [1, 0.9, 0.8]);
    b.post(0.15, 0, 0.42, 0, 0.55);
  },
};

/** What you take along. It grows back. */
export const FRUITS: Partial<Record<StoreId, Make>> = {
  berry(b) {
    for (let i = 0; i < 15; i++) {
      const turn = i * 2.4, up = 0.24 + (i % 5) * 0.11;
      const out = 0.62 - (up - 0.24) * 0.62;
      b.ball(Math.cos(turn) * out, up, Math.sin(turn) * out, 0.062, i % 3 ? "#4a55c8" : "#6a46b8");
    }
  },
  apple(b) {
    for (const [x, z, color] of [[0, 0, "#e4483f"], [0.34, 0.16, "#d9382f"], [-0.12, 0.36, "#ef6a4a"]] as const) {
      b.ball(x, 0.13, z, 0.14, color, [1, 0.92, 1]);
      b.tube(x, 0.24, z, 0.012, 0.01, 0.07, DARK_WOOD, {}, 5);
      b.ball(x + 0.04, 0.29, z, 0.04, "#6fae48", [1.4, 0.3, 0.7], { roll: 0.4 });
    }
  },
  honey(b) {
    // A full jar in front of the hive
    b.tube(0.0, 0.69, 0.52, 0.085, 0.09, 0.15, "#f2a52e", {}, 12);
    b.tube(0.0, 0.84, 0.52, 0.095, 0.09, 0.04, "#fff4e2", {}, 12);
    b.box(0, 0.62, 0.48, 0.3, 0.06, 0.24, WOOD);
  },
  herb(b) {
    for (let i = 0; i < 11; i++) {
      const turn = i * 2.4, out = 0.05 + (i % 4) * 0.075;
      b.shape(new THREE.ConeGeometry(0.045, 0.5, 5).translate(0, 0.25, 0).rotateZ(out * 1.6).rotateY(turn), Math.cos(turn) * out, 0, Math.sin(turn) * out, i % 2 ? "#5da85a" : "#7cc06a");
      if (i % 2) b.ball(Math.cos(turn) * out * 0.4, 0.5, Math.sin(turn) * out * 0.4, 0.05, "#c9a6f0");
    }
  },
  mushroom(b) {
    for (const [x, z, size] of [[0, 0, 1], [0.24, 0.1, 0.72], [-0.12, 0.24, 0.6]]) {
      b.tube(x, 0, z, 0.06 * size, 0.045 * size, 0.2 * size, "#f1e6d0", {}, 8);
      b.shape(new THREE.SphereGeometry(0.155 * size, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1), x, 0.18 * size, z, "#b9825a");
    }
  },
  coconut(b) {
    b.ball(0, 0.16, 0, 0.19, "#7a5236", [1, 0.95, 1.08]);
    for (const [x, y] of [[-0.05, 0.22], [0.05, 0.22], [0, 0.15]]) b.ball(x, y, 0.185, 0.022, "#3a2618");
    b.ball(0.33, 0.13, 0.06, 0.16, "#8a6040", [1, 0.95, 1]);
  },
  milk(b) {
    b.tube(0.42, 0, 0.1, 0.075, 0.075, 0.2, "#fbfbf6", {}, 12);
    b.tube(0.42, 0.2, 0.1, 0.075, 0.035, 0.08, "#fbfbf6", {}, 12);
    b.tube(0.42, 0.28, 0.1, 0.04, 0.04, 0.04, "#5f8fb4", {}, 10);
  },
  flour(b) {
    b.tube(-0.45, 0, 0.16, 0.14, 0.18, 0.13, WOOD, {}, 12);
    b.ball(-0.45, 0.13, 0.16, 0.16, "#fffaf0", [1, 0.45, 1]);
  },
  wood(b) {
    b.tube(0, 0.1 - 0.55, 0, 0.095, 0.07, 1.1, "#b9a68c", { roll: Math.PI / 2 }, 7);
    b.tube(0.2, 0.08, 0.02, 0.045, 0.02, 0.36, "#a8957a", { roll: -0.8, yaw: 0.4 }, 6);
    b.tube(-0.12, 0.08 - 0.36, 0.2, 0.06, 0.045, 0.72, "#c9b89e", { roll: Math.PI / 2, yaw: 0.35 }, 7);
  },
};

const PLATE = "#fbf6ea";
const bowl = (b: Builder, soup: string, rim = "#5fa3a8") => {
  b.tube(0, 0.03, 0, 0.14, 0.25, 0.14, rim, {}, 20);
  b.tube(0, 0.145, 0, 0.225, 0.225, 0.012, soup, {}, 20);
};
const dots = (b: Builder, count: number, reach: number, y: number, size: number, colors: string[]) => {
  for (let i = 0; i < count; i++) b.ball(Math.cos(i * 2.4) * reach * Math.sqrt((i + 0.5) / count), y, Math.sin(i * 2.4) * reach * Math.sqrt((i + 0.5) / count), size, colors[i % colors.length], [1, 0.8, 1]);
};
const stick = (b: Builder, z: number, pieces: [number, string][], size = 0.07) => {
  b.tube(0, 0.1 - 0.3, z, 0.01, 0.01, 0.6, "#c9a572", { roll: Math.PI / 2 }, 5);
  for (const [x, color] of pieces) b.ball(x, 0.1, z, size, color, [1, 0.85, 1]);
};

export const DISH_SHAPES: Record<string, Make> = {
  stickfish(b) {
    b.tube(0, 0.09 - 0.35, 0, 0.012, 0.012, 0.7, "#c9a572", { roll: Math.PI / 2 }, 5);
    b.ball(0, 0.1, 0, 0.13, "#d98f45", [1.7, 0.6, 0.75]);
    b.shape(new THREE.ConeGeometry(0.09, 0.14, 4).scale(1, 1, 0.4).rotateZ(-Math.PI / 2), -0.26, 0.1, 0, "#b9702f");
    for (const x of [-0.08, 0.02, 0.11]) b.box(x, 0.165, 0, 0.02, 0.02, 0.14, "#8f5226");
  },
  bakedapple(b) {
    b.ball(0, 0.15, 0, 0.16, "#c9542f", [1, 0.88, 1]);
    b.ball(0, 0.25, 0, 0.1, "#f2a93b", [1.1, 0.45, 1.1]);
    b.tube(0, 0.27, 0, 0.012, 0.01, 0.08, DARK_WOOD, {}, 5);
  },
  tea(b) {
    b.tube(0, 0.03, 0, 0.12, 0.16, 0.2, "#e58aa5", {}, 18);
    b.tube(0, 0.21, 0, 0.145, 0.145, 0.012, "#a33a5c", {}, 18);
    b.shape(new THREE.TorusGeometry(0.07, 0.02, 7, 14), 0.19, 0.13, 0, "#e58aa5");
    dots(b, 3, 0.1, 0.225, 0.025, ["#4a55c8", "#6a46b8"]);
  },
  skewers(b) {
    for (const z of [-0.09, 0.09]) stick(b, z, [[-0.17, "#b9825a"], [-0.04, "#5da85a"], [0.08, "#b9825a"], [0.2, "#e4483f"]]);
  },
  candy(b) {
    for (const z of [-0.1, 0.02, 0.13]) stick(b, z, [[-0.12, "#8a2f5c"], [0, "#5a49c8"], [0.12, "#c43a5a"]], 0.062);
  },
  hotmilk(b) {
    b.tube(0, 0.03, 0, 0.12, 0.13, 0.24, "#7fb0d8", {}, 18);
    b.tube(0, 0.25, 0, 0.115, 0.115, 0.014, "#fffdf6", {}, 18);
    b.shape(new THREE.TorusGeometry(0.075, 0.02, 7, 14), 0.16, 0.15, 0, "#7fb0d8");
    b.ball(0.02, 0.262, 0.02, 0.04, "#f2b93b", [1.5, 0.3, 1]);
  },
  bread(b) {
    b.ball(0, 0.13, 0, 0.2, "#c98a45", [1.35, 0.68, 0.85]);
    for (const x of [-0.12, 0, 0.12]) b.box(x, 0.235, 0, 0.03, 0.025, 0.2, "#f0cf90", { yaw: 0.35 });
    b.ball(0.24, 0.07, 0.14, 0.06, "#f2a93b", [1.4, 0.3, 1.2]);
  },
  pudding(b) {
    b.tube(0, 0.03, 0, 0.2, 0.14, 0.2, "#fff3dc", {}, 18);
    b.tube(0, 0.22, 0, 0.15, 0.13, 0.03, "#b9702f", {}, 18);
    b.ball(0, 0.28, 0, 0.045, "#e4483f");
  },
  chowder(b) {
    bowl(b, "#f6e6bd");
    dots(b, 6, 0.17, 0.16, 0.032, ["#ffffff", "#7cc06a", "#f0a060"]);
  },
  pancakes(b) {
    for (let i = 0; i < 4; i++) b.tube(0.01 * (i % 2), 0.03 + i * 0.045, 0.01 * (i % 3), 0.21 - i * 0.006, 0.21 - i * 0.006, 0.04, i % 2 ? "#e2a85c" : "#d69548", {}, 20);
    b.box(0, 0.21, 0, 0.09, 0.035, 0.09, "#ffe9a0", { yaw: 0.4 });
    dots(b, 5, 0.17, 0.22, 0.03, ["#4a55c8", "#6a46b8"]);
  },
  pie(b) {
    b.tube(0, 0.03, 0, 0.2, 0.25, 0.09, "#c98a45", {}, 20);
    b.tube(0, 0.12, 0, 0.225, 0.225, 0.015, "#e9b45c", {}, 20);
    for (let i = -2; i <= 2; i++) { b.box(i * 0.09, 0.13, 0, 0.032, 0.022, 0.4 - Math.abs(i) * 0.07, "#c98a45"); b.box(0, 0.137, i * 0.09, 0.4 - Math.abs(i) * 0.07, 0.022, 0.032, "#c98a45"); }
  },
  curry(b) {
    bowl(b, "#e0922e", "#b9543f");
    b.ball(-0.08, 0.155, 0, 0.11, "#fffaf0", [1, 0.55, 1]);
    for (let i = 0; i < 4; i++) b.shape(new THREE.TorusGeometry(0.03, 0.012, 6, 10).rotateX(1.1), 0.05 + (i % 2) * 0.07, 0.17, -0.08 + i * 0.05, "#fbe6ea");
  },
  shake(b) {
    b.ball(0, 0.15, 0, 0.17, "#7a5236", [1, 0.95, 1]);
    b.tube(0, 0.21, 0, 0.14, 0.14, 0.03, "#f3a8c4", {}, 16);
    b.tube(0.05, 0.2, 0, 0.012, 0.012, 0.3, "#ff6f8a", { roll: -0.25 }, 6);
    b.shape(new THREE.ConeGeometry(0.1, 0.07, 8), -0.06, 0.42, 0, "#ffd25a");
    b.tube(-0.06, 0.22, 0, 0.006, 0.006, 0.2, "#c9a572", {}, 5);
  },
  waffles(b) {
    for (let k = 0; k < 2; k++) b.at(0.03 * k, 0.04 + k * 0.05, 0.02 * k, k * 0.5, () => {
      b.box(0, 0, 0, 0.36, 0.04, 0.36, "#dfa04c");
      for (let i = -1; i <= 1; i++) { b.box(i * 0.11, 0.035, 0, 0.022, 0.02, 0.35, "#b9762e"); b.box(0, 0.036, i * 0.11, 0.35, 0.02, 0.022, "#b9762e"); }
    });
    b.ball(0, 0.17, 0, 0.09, "#fffdf6", [1, 0.7, 1]);
    b.ball(0, 0.25, 0, 0.04, "#e4483f");
  },
};

export function buildDish(b: Builder, id: string) {
  b.tube(0, 0, 0, 0.2, 0.33, 0.03, PLATE, {}, 26);
  b.tube(0, 0.028, 0, 0.31, 0.31, 0.006, "#e9dcc2", {}, 26);
  DISH_SHAPES[id]?.(b);
}
