// Everything that can stand in your cottage, built round its own middle on the floor.

import * as THREE from "three";
import type { Builder } from "../world/builder";

const WOOD = "#a87546";
const DARK = "#7a5233";

export const FURNITURE_SHAPES: Record<string, (b: Builder) => void> = {
  rug(b) {
    [[1.55, "#d9694f"], [1.25, "#fff0d6"], [0.95, "#e8a94f"], [0.6, "#fff0d6"], [0.3, "#d9694f"]].forEach(([radius, color], i) => b.tube(0, i * 0.008, 0, radius as number, radius as number, 0.02, color as string, {}, 34));
  },
  bed(b) {
    b.shape(new THREE.TorusGeometry(0.86, 0.2, 9, 30).rotateX(Math.PI / 2).scale(1.05, 1, 0.8), 0, 0.2, 0, "#c79a5e");
    b.tube(0, 0, 0, 0.9, 0.9, 0.12, "#a87c46", {}, 26);
    b.shape(new THREE.SphereGeometry(0.8, 20, 8).scale(1.05, 0.16, 0.8), 0, 0.18, 0, "#f3c1cb");
    for (const s of [-1, 1]) b.ball(s * 0.36, 0.32, -0.36, 0.24, s > 0 ? "#fff3e0" : "#9cc9d6", [1.2, 0.55, 0.8], { yaw: s * 0.2 });
  },
  lamp(b) {
    b.tube(0, 0, 0, 0.24, 0.2, 0.06, DARK, {}, 14);
    b.tube(0, 0, 0, 0.03, 0.03, 1.55, DARK, {}, 8);
    b.tube(0, 1.42, 0, 0.34, 0.2, 0.36, "#ffe0a0", { glows: true }, 16);
  },
  table(b) {
    b.box(0, 0.54, 0, 1.5, 0.08, 1.1, WOOD);
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * 0.64, 0, z * 0.44, 0.1, 0.54, 0.1, DARK);
    b.ball(0, 0.76, 0, 0.17, "#5fa3a8", [1, 0.9, 1]);
    b.tube(0.13, 0.7, 0, 0.035, 0.022, 0.2, "#5fa3a8", { roll: -0.9 }, 8);
    b.ball(0, 0.92, 0, 0.035, "#f2c14e");
    for (const s of [-1, 1]) {
      b.tube(s * 0.45, 0.62, 0.2, 0.05, 0.08, 0.1, "#fff6e6", {}, 12);
      b.tube(s * 0.45, 0.62, 0.2, 0.13, 0.13, 0.015, "#fff6e6", {}, 14);
    }
    b.tube(0, 0.62, 0.36, 0.2, 0.2, 0.02, "#fff6e6", {}, 16);
    for (let i = 0; i < 4; i++) b.ball(Math.cos(i * 1.6) * 0.09, 0.67, 0.36 + Math.sin(i * 1.6) * 0.09, 0.05, "#d9a05a", [1, 0.6, 1]);
  },
  shelf(b) {
    for (const s of [-1, 1]) b.box(s * 0.92, 0, 0, 0.08, 2.1, 0.5, DARK);
    b.box(0, 0, -0.23, 1.86, 2.1, 0.04, WOOD);
    const colors = ["#c8504a", "#5f7fa0", "#e0a03c", "#6f9a55", "#8a6fb0", "#f0dcb4", "#3f7f8c"];
    for (let row = 0; row < 4; row++) {
      b.box(0, row * 0.52, 0, 1.8, 0.05, 0.48, WOOD);
      let x = -0.82;
      for (let i = 0; x < 0.6; i++) {
        const width = 0.07 + ((i * 7 + row * 3) % 4) * 0.02, height = 0.3 + ((i * 5 + row) % 4) * 0.035;
        b.box(x + width / 2, row * 0.52 + 0.05, 0.03, width - 0.008, height, 0.3, colors[(i * 3 + row) % colors.length]);
        x += width;
      }
    }
    b.box(0, 2.06, 0, 1.92, 0.06, 0.54, DARK);
    b.ball(0.72, 1.24, 0.05, 0.11, "#f0b8c4");
  },
  sofa(b) {
    b.box(0, 0.1, 0.05, 2.5, 0.34, 0.95, "#5f8f8c");
    for (const s of [-1, 1]) {
      b.box(s * 0.58, 0.44, 0.08, 1.12, 0.13, 0.86, "#74a8a4");
      b.box(s * 0.58, 0.5, -0.36, 1.12, 0.55, 0.22, "#74a8a4", { pitch: -0.14 });
      b.box(s * 1.24, 0.1, 0.05, 0.2, 0.62, 0.98, "#54807d");
      b.ball(s * 0.92, 0.7, -0.12, 0.2, s > 0 ? "#ffd25a" : "#ef8f9a", [1, 1, 0.45], { yaw: -s * 0.3, pitch: -0.3 });
      for (const z of [-0.32, 0.42]) b.tube(s * 1.1, 0, z, 0.05, 0.06, 0.12, DARK, {}, 8);
    }
    b.box(0, 0.1, -0.46, 2.6, 0.92, 0.14, "#54807d");
  },
  musicbox(b) {
    b.box(0, 0, 0, 0.72, 0.36, 0.52, "#8a4a5c");
    b.box(0, 0.34, 0, 0.76, 0.05, 0.56, "#f2c14e");
    b.box(0, 0.38, -0.26, 0.72, 0.44, 0.05, "#a35a6e", { pitch: -0.3 });
    b.tube(0, 0.38, 0.04, 0.14, 0.14, 0.03, "#f2c14e", {}, 16);
    // The two who dance on it
    for (const [s, color] of [[-1, "#e99a4a"], [1, "#e8c98f"]] as const) {
      b.ball(s * 0.06, 0.5, 0.04, 0.055, color, [0.8, 1.3, 0.8]);
      b.ball(s * 0.05, 0.6, 0.04, 0.045, color);
    }
    b.tube(0.42, 0.16, 0, 0.025, 0.025, 0.1, "#f2c14e", { roll: Math.PI / 2 }, 8);
  },
  window(b) {
    b.box(0, 0, 0, 1.5, 0.1, 0.3, DARK);
    b.box(0, 0.1, 0, 0.08, 0.3, 0.08, DARK);
    const colors = ["#ff5a52", "#ff9f3d", "#5fd068", "#4fb4f0", "#b07cf0", "#ffd84a"];
    colors.forEach((color, i) => {
      const slice = new THREE.CircleGeometry(0.68, 6, (i / 6) * Math.PI * 2, Math.PI / 3);
      b.shape(slice, 0, 1.12, 0, color, { glows: true });
      b.box(0, 1.09, 0, 1.36, 0.05, 0.06, DARK, { roll: (i / 3) * Math.PI });
    });
    b.shape(new THREE.TorusGeometry(0.7, 0.055, 8, 34), 0, 1.12, 0, DARK);
  },
  yarn(b) {
    b.tube(0, 0, 0, 0.32, 0.44, 0.42, "#c79a5e", {}, 14);
    ["#ef6f7a", "#5fa3d8", "#f2b93b", "#8fbf5a", "#b58ae0"].forEach((color, i) => {
      const a = i * 1.26;
      const at = [i ? Math.cos(a) * 0.2 : 0, i ? 0.44 : 0.62, i ? Math.sin(a) * 0.2 : 0] as const;
      b.shape(new THREE.SphereGeometry(0.17, 12, 9), ...at, color);
      for (let k = 0; k < 3; k++) b.shape(new THREE.TorusGeometry(0.168, 0.012, 5, 16).rotateX(k * 1.05).rotateY(k * 0.8 + i), ...at, color);
    });
  },
  tower(b) {
    b.box(0, 0, 0, 1.15, 0.1, 1.15, "#d8c3a0");
    b.tube(-0.3, 0.1, -0.3, 0.13, 0.13, 1.32, "#c9a877", {}, 12);
    b.tube(0.32, 0.1, 0.3, 0.13, 0.13, 0.66, "#c9a877", {}, 12);
    b.tube(0.32, 0.74, 0.3, 0.38, 0.38, 0.1, "#ef8f9a", {}, 18);
    b.tube(-0.2, 1.4, -0.2, 0.5, 0.5, 0.1, "#5fa3a8", {}, 20);
    b.shape(new THREE.TorusGeometry(0.48, 0.07, 7, 22).rotateX(Math.PI / 2), -0.2, 1.5, -0.2, "#74b8bd");
    b.tube(0.2, 1.05, -0.2, 0.008, 0.008, 0.35, "#fff6e6", {}, 4);
    b.ball(0.2, 1.02, -0.2, 0.08, "#ffd25a");
  },
  bowl(b) {
    b.tube(0, 0, 0, 0.3, 0.26, 0.5, WOOD, {}, 14);
    b.shape(new THREE.SphereGeometry(0.34, 20, 12, 0, Math.PI * 2, 0.55, Math.PI - 0.55), 0, 0.82, 0, "#a9dfe8");
    b.shape(new THREE.TorusGeometry(0.18, 0.02, 6, 20).rotateX(Math.PI / 2), 0, 1.11, 0, "#e6f8fb");
    b.ball(0.08, 0.95, 0.24, 0.1, "#ffb02e", [1.3, 0.8, 0.5]);
    b.ball(-0.12, 0.72, 0.28, 0.08, "#ff8a3c", [1.3, 0.8, 0.5]);
  },
  tank(b) {
    b.box(0, 0, 0, 1.8, 0.5, 0.66, DARK);
    b.box(0, 0.5, 0, 1.74, 0.72, 0.6, "#8fd3e0");
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * 0.87, 0.5, z * 0.3, 0.05, 0.75, 0.05, "#3d4450");
    b.box(0, 1.2, 0, 1.8, 0.05, 0.66, "#3d4450");
    b.box(0, 0.51, 0.02, 1.7, 0.08, 0.6, "#f0dcb4");
    [[-0.5, 0.95, "#ff8a3c"], [0.1, 0.78, "#5f7fd8"], [0.52, 1.0, "#ffd25a"], [-0.12, 1.06, "#ef6f7a"]].forEach(([x, y, color]) => {
      b.ball(x as number, y as number, 0.31, 0.085, color as string, [1.35, 0.8, 0.35]);
      b.shape(new THREE.ConeGeometry(0.06, 0.08, 3).rotateZ(Math.PI / 2), (x as number) - 0.14, y as number, 0.31, color as string);
    });
    for (const x of [-0.7, 0.32, 0.72]) b.tube(x, 0.56, 0.29, 0.03, 0.01, 0.42, "#5f9a45", { roll: 0.1 }, 5);
  },
  plant(b) {
    b.tube(0, 0, 0, 0.22, 0.32, 0.44, "#c4683f", {}, 14);
    b.tube(0, 0.4, 0, 0.34, 0.34, 0.07, "#d47a4e", {}, 14);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      b.ball(Math.cos(a) * 0.26, 0.72 + (i % 4) * 0.17, Math.sin(a) * 0.26, 0.22, i % 2 ? "#5f9a45" : "#78b557", [0.45, 1.25, 0.9], { yaw: -a, roll: -0.5 });
    }
  },
  tree(b) {
    b.box(0, 0, 0, 0.62, 0.34, 0.62, "#5f7fa0");
    b.tube(0, 0.3, 0, 0.08, 0.05, 0.8, DARK, {}, 8);
    for (const [x, y, z, r] of [[0, 1.4, 0, 0.42], [0.3, 1.2, 0.1, 0.3], [-0.28, 1.24, -0.08, 0.32], [0.02, 1.18, 0.3, 0.27]]) b.ball(x, y, z, r, "#ffc4d4");
    for (let i = 0; i < 7; i++) b.ball(Math.cos(i * 2.4) * 0.38, 0.36, Math.sin(i * 2.4) * 0.38, 0.03, "#ffd9e2", [1, 0.3, 1]);
  },
  cakestand(b) {
    b.tube(0, 0, 0, 0.26, 0.05, 0.4, "#fff6e6", {}, 16);
    b.tube(0, 0.4, 0, 0.4, 0.4, 0.04, "#fff6e6", {}, 24);
    b.tube(0, 0.44, 0, 0.32, 0.32, 0.24, "#f7a9bb", {}, 20);
    b.tube(0, 0.68, 0, 0.33, 0.31, 0.05, "#fff3df", {}, 20);
    for (let i = 0; i < 6; i++) b.ball(Math.cos(i * 1.05) * 0.22, 0.77, Math.sin(i * 1.05) * 0.22, 0.05, "#e0303f");
  },
  fireplace(b) {
    b.box(0, 0, -0.1, 2.1, 0.12, 0.9, "#9b938a");
    for (const s of [-1, 1]) b.box(s * 0.78, 0.12, -0.12, 0.5, 1.4, 0.62, "#b4a89c");
    b.box(0, 1.1, -0.12, 1.1, 0.42, 0.62, "#a89c90");
    b.box(0, 0.12, -0.38, 1.1, 1, 0.1, "#3a302a");
    b.box(0, 1.52, -0.08, 2.2, 0.14, 0.8, DARK);
    for (const s of [-1, 1]) b.tube(0, 0.2 - 0.35, -0.08, 0.08, 0.08, 0.8, WOOD, { roll: Math.PI / 2, yaw: s * 0.35 }, 7);
    for (const [x, h, color] of [[-0.14, 0.42, "#ff8a2e"], [0.12, 0.52, "#ffab3a"], [0, 0.34, "#ffe08a"]] as const) b.shape(new THREE.ConeGeometry(0.15, h, 6), x, 0.3 + h / 2, -0.06, color, { glows: true });
    b.ball(-0.6, 1.76, -0.08, 0.1, "#ef8f9a");
    b.tube(0.62, 1.66, -0.08, 0.06, 0.05, 0.22, "#5fa3a8", {}, 10);
  },
  star(b) {
    b.tube(0, 0, 0, 0.3, 0.22, 0.3, DARK, {}, 14);
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const [r, a] = [i % 2 ? 0.2 : 0.46, (i / 10) * Math.PI * 2 + Math.PI / 2];
      star[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
    }
    b.shape(new THREE.ExtrudeGeometry(star, { depth: 0.14, bevelEnabled: false }).translate(0, 0, -0.07), 0, 0.72, 0, "#ffd95a", { glows: true });
  },
  trophy(b) {
    b.box(0, 0, 0, 0.44, 0.36, 0.44, DARK);
    b.box(0, 0.12, 0.225, 0.26, 0.14, 0.01, "#f2c14e");
    b.tube(0, 0.36, 0, 0.12, 0.04, 0.16, "#f2c14e", {}, 14);
    b.tube(0, 0.52, 0, 0.09, 0.24, 0.34, "#f2c14e", {}, 18);
    for (const s of [-1, 1]) b.shape(new THREE.TorusGeometry(0.11, 0.022, 6, 14), s * 0.24, 0.7, 0, "#f2c14e");
  },
  beelamp(b) {
    b.box(0, 0, 0, 0.46, 0.5, 0.46, WOOD);
    b.box(0, 0.5, 0, 0.54, 0.05, 0.54, DARK);
    for (let i = 0; i < 6; i++) b.tube(0, 0.55 + i * 0.09, 0, 0.23 - i * i * 0.0052, 0.23 - (i + 1) * (i + 1) * 0.0052, 0.095, i % 2 ? "#ffd98a" : "#ffcf6a", { glows: true }, 18);
    b.shape(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12).rotateX(Math.PI / 2), 0, 0.68, 0.225, "#4a3420");
    for (const [x, y, z] of [[0.3, 0.95, 0.12], [-0.27, 1.12, 0.1]]) {
      b.ball(x, y, z, 0.045, "#f2b93b", [1, 0.85, 1.35]);
      b.ball(x, y, z + 0.012, 0.046, "#33261c", [1, 0.85, 0.3]);
      for (const s of [-1, 1]) b.ball(x + s * 0.035, y + 0.045, z, 0.03, "#ffffff", [1, 0.25, 0.7]);
    }
  },
  ship(b) {
    b.box(0, 0, 0, 1.1, 0.56, 0.5, WOOD);
    b.box(0, 0.56, 0, 1.2, 0.05, 0.58, DARK);
    for (const s of [-1, 1]) b.box(s * 0.3, 0.61, 0, 0.05, 0.1, 0.3, DARK);
    b.shape(new THREE.SphereGeometry(1, 18, 7, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.44, 0.2, 0.17), 0, 0.88, 0, "#5a8fb0");
    b.shape(new THREE.TorusGeometry(1, 0.05, 6, 28).rotateX(Math.PI / 2).scale(0.44, 0.35, 0.17), 0, 0.88, 0, "#fff4ea");
    b.tube(0.03, 0.8, 0, 0.014, 0.01, 0.75, DARK, {}, 6);
    const sail = (points: [number, number][], color: string) => b.shape(new THREE.BufferGeometry().setFromPoints(points.map(([x, y]) => new THREE.Vector3(x, y, 0))), 0, 0, 0, color);
    sail([[0.0, 0.96], [-0.38, 0.96], [0.0, 1.5]], "#fff4ea");
    sail([[0.06, 0.96], [0.4, 0.94], [0.06, 1.42]], "#e8735a");
    b.box(0.1, 1.53, 0, 0.12, 0.06, 0.01, "#f2c14e");
  },
  chest(b) {
    b.box(0, 0, 0, 1.1, 0.42, 0.66, "#8a5a34");
    b.shape(new THREE.CylinderGeometry(0.33, 0.33, 1.1, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-0.75), 0, 0.5, -0.12, "#a06a3e");
    for (const x of [-0.42, 0, 0.42]) b.box(x, 0, 0.005, 0.09, 0.44, 0.69, "#d9a93b");
    b.box(0, 0.26, 0.35, 0.18, 0.2, 0.03, "#f2c14e");
    for (let i = 0; i < 16; i++) b.tube(-0.42 + (i % 8) * 0.12, 0.41 + (i % 3) * 0.02, 0.02 + (i % 4) * 0.07, 0.065, 0.065, 0.02, i % 2 ? "#ffd25a" : "#f2b93b", { pitch: (i % 5) * 0.16, roll: (i % 4) * 0.14 }, 12);
    b.ball(0.24, 0.5, 0.18, 0.055, "#fff4f6");
    b.ball(-0.16, 0.5, 0.2, 0.05, "#4fb4f0");
  },
  twolights(b) {
    b.box(0, 0, 0, 1.25, 0.46, 0.46, WOOD);
    b.box(0, 0.46, 0, 1.32, 0.05, 0.52, DARK);
    b.box(0, 0.51, 0, 0.5, 0.012, 0.42, "#6fb4cf"); // the sea between them
    // Pip's lighthouse, and Bramble's tower
    b.tube(-0.4, 0.51, 0, 0.13, 0.09, 0.42, "#fbf5ea", {}, 16);
    for (const y of [0.57, 0.75]) b.tube(-0.4, y, 0, 0.128 - (y - 0.51) * 0.09, 0.122 - (y - 0.51) * 0.09, 0.08, "#d9483b", {}, 16);
    b.tube(-0.4, 0.93, 0, 0.07, 0.07, 0.12, "#fff1b0", { glows: true }, 14);
    b.shape(new THREE.ConeGeometry(0.11, 0.12, 14), -0.4, 1.11, 0, "#d9483b");
    b.box(0.4, 0.51, 0, 0.22, 0.46, 0.22, "#b4ab9c");
    b.box(0.4, 0.97, 0, 0.28, 0.05, 0.28, "#8f877b");
    b.ball(0.4, 1.07, 0, 0.08, "#ffcf6a", [1, 1.2, 1], { glows: true });
  },
  picture(b) {
    for (const s of [-1, 1]) b.box(s * 0.42, 0, 0, 0.06, 1.75, 0.06, DARK, { roll: s * 0.09 });
    b.box(0, 0, -0.16, 0.05, 1.5, 0.05, DARK, { pitch: 0.12 });
    b.box(0, 0.62, 0.03, 1.22, 0.05, 0.12, WOOD);
    b.box(0, 0.67, 0.03, 1.24, 0.84, 0.05, "#d9a93b");
  },
};
