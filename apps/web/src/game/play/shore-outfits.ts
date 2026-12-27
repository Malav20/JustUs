// What you can earn to wear on Bramble's island. Built like the rest, see outfit-shapes.ts.

import * as THREE from "three";
import type { Builder } from "../world/builder";
import type { Fit, Make } from "./outfit-shapes";

// Made here once more, because outfit-shapes.ts needs this file before it is ready itself
const dome = (radius: number, height: number) => new THREE.SphereGeometry(radius, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, height / radius, 1);
const ring = (radius: number, thickness: number) => new THREE.TorusGeometry(radius, thickness, 8, 28).rotateX(Math.PI / 2);
const around = (count: number, build: (cos: number, sin: number, i: number) => void) => {
  for (let i = 0; i < count; i++) build(Math.cos((i / count) * Math.PI * 2), Math.sin((i / count) * Math.PI * 2), i);
};

export const SHORE_HATS: Record<string, Make> = {
  bucket(b) {
    // A yellow rain hat, longer at the back so that nothing runs down the neck
    b.shape(new THREE.CylinderGeometry(0.102, 0.17, 0.045, 24, 1, true).scale(1, 1, 1.12), 0, 0.0, -0.012, "#f2b72e");
    b.shape(dome(0.108, 0.1), 0, 0.012, 0, "#ffcb45");
    b.tube(0, 0.012, 0, 0.11, 0.109, 0.018, "#e39d1c", {}, 22);
    for (let i = 0; i < 4; i++) b.at(0, 0, 0, i * (Math.PI / 2) + 0.4, () => b.box(0, 0.06, 0.082, 0.006, 0.05, 0.02, "#e39d1c", { pitch: -0.75 }));
    b.ball(0, 0.113, 0, 0.013, "#e39d1c");
  },
  acorn(b) {
    b.shape(dome(0.122, 0.085), 0, -0.008, 0, "#9a6a3e");
    b.shape(ring(0.115, 0.018), 0, -0.004, 0, "#84572f");
    for (let row = 0; row < 3; row++) {
      const up = 0.2 + row * 0.27, r = 0.122 * Math.sqrt(1 - up * up);
      around(14 - row * 4, (cos, sin) => b.ball(cos * r, up * 0.085, sin * r, 0.0165 - row * 0.002, row % 2 ? "#b07c4a" : "#a5713f", [1, 0.7, 1]));
    }
    b.tube(0, 0.068, 0, 0.011, 0.015, 0.05, "#6d4524", { roll: 0.25 }, 7);
  },
  antennas(b) {
    b.shape(new THREE.TorusGeometry(0.118, 0.008, 7, 26, Math.PI), 0, -0.045, 0.004, "#33261c");
    for (const s of [-1, 1]) {
      b.tube(s * 0.06, 0.045, 0.004, 0.005, 0.004, 0.13, "#33261c", { roll: -s * 0.32 }, 6);
      b.ball(s * 0.082, 0.178, 0.004, 0.024, "#ffc53a");
      b.shape(ring(0.0225, 0.0055), s * 0.082, 0.178, 0.004, "#33261c");
    }
  },
  crystals(b) {
    b.shape(ring(0.1, 0.009), 0, 0, 0, "#dfe4ef");
    const colors = ["#5fd8d0", "#9b82f0", "#f58ac6"];
    around(9, (cos, sin, i) => {
      const front = 0.5 + 0.5 * sin; // the tallest in the middle of the forehead
      const size = 0.017 + 0.017 * front;
      b.shape(new THREE.OctahedronGeometry(size).scale(0.6, 1.9, 0.6), cos * 0.1, 0.014 + size * 1.2, sin * 0.1, colors[i % 3], { roll: -cos * 0.28 });
    });
  },
  headlamp(b) {
    b.shape(ring(0.116, 0.0095), 0, -0.012, 0, "#a5432f");
    b.box(0, -0.028, 0.118, 0.05, 0.03, 0.014, "#5d5f66");
    b.box(0, -0.016, 0.142, 0.052, 0.006, 0.046, "#3d4450");
    b.box(0, -0.01, 0.142, 0.04, 0.046, 0.036, "#fff1c9", { glows: true });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * 0.022, -0.01, 0.142 + sz * 0.019, 0.005, 0.046, 0.005, "#3d4450");
    b.tube(0, 0.036, 0.142, 0.037, 0.008, 0.02, "#3d4450", { yaw: Math.PI / 4 }, 4);
    b.shape(new THREE.TorusGeometry(0.012, 0.003, 5, 12), 0, 0.064, 0.142, "#3d4450");
  },
  pencil(b) {
    // Behind the ear, pointing forwards
    b.at(0.124, -0.012, 0.035, -0.16, () => {
      b.tube(0, -0.075, 0, 0.0125, 0.0125, 0.15, "#f2b72e", { pitch: Math.PI / 2 - 0.12 }, 6);
      b.shape(new THREE.ConeGeometry(0.0125, 0.032, 6), 0, -0.011, 0.09, "#f0d3a4", { pitch: Math.PI / 2 - 0.12 });
      b.shape(new THREE.ConeGeometry(0.0055, 0.013, 6), 0, -0.0125, 0.1, "#2b2a30", { pitch: Math.PI / 2 - 0.12 });
      b.tube(0, -0.0005, -0.08, 0.0135, 0.0135, 0.016, "#c9ced8", { pitch: Math.PI / 2 - 0.12 }, 8);
      b.ball(0, 0.012, -0.094, 0.0135, "#ef8f9a", [1, 1, 0.9]);
    });
  },
  lavender(b) {
    b.shape(ring(0.108, 0.011), 0, 0, 0, "#6f9a5a");
    around(15, (cos, sin, i) => {
      const lean = i % 2 ? 0.014 : -0.004;
      const color = ["#9b7ad6", "#b79be8", "#8463c4"][i % 3];
      for (let k = 0; k < 4; k++) b.ball(cos * (0.112 + lean * k * 0.6), 0.008 + k * 0.0145, sin * (0.112 + lean * k * 0.6), 0.0125 - k * 0.0018, color, [1, 1.1, 1]);
      if (i % 3 === 0) b.ball(cos * 0.118, 0.002, sin * 0.118, 0.016, "#7fae68", [1, 0.4, 1]);
    });
  },
  towel(b) {
    for (let i = 0; i < 3; i++) b.box(0, -0.008 + i * 0.024, 0.002, 0.152 - i * 0.004, 0.022, 0.108 - i * 0.004, ["#fffaf0", "#bfe3ea", "#fffaf0"][i]);
    b.box(0.036, -0.009, 0.002, 0.016, 0.075, 0.112, "#4f8fb0");
  },
};

/** One ring with glass in front of an eye. s is the side: 1 is the animal's left. */
function lens(b: Builder, { eye, lens: size }: Fit, s: number, color: string, glass: string | null, thick: number) {
  b.shape(new THREE.TorusGeometry(size, thick, 8, 26), s * eye[0], eye[1], eye[2] + 0.006, color, { yaw: s * 0.14 });
  if (glass) b.shape(new THREE.CylinderGeometry(size, size, 0.005, 22).rotateX(Math.PI / 2), s * eye[0], eye[1], eye[2], glass, { yaw: s * 0.14 });
}

export const SHORE_FACES: Record<string, Make> = {
  monocle(b, fit) {
    const big = { ...fit, lens: fit.lens * 1.12, eye: [fit.eye[0] * 1.06, fit.eye[1], fit.eye[2] + 0.012] as [number, number, number] };
    lens(b, big, 1, "#e0b04a", null, 0.0075);
    const [x, y, z] = [fit.eye[0] + fit.lens, fit.eye[1] - 0.01, fit.eye[2] - 0.012];
    for (let i = 0; i < 11; i++) b.ball(x + 0.004 + Math.sin(i * 0.28) * 0.026, y - i * 0.0155, z - i * 0.0085, 0.0042, "#e0b04a");
  },
  goggles(b, fit) {
    // Pushed up on the forehead, or nobody would see those eyes
    const [ex, ey, ez] = fit.eye;
    const up = fit.lens * 1.62;
    b.at(0, up, -0.052, 0, () => {
      for (const s of [-1, 1]) {
        const small = { ...fit, lens: fit.lens * 0.74, eye: [ex * 0.84, ey, ez] as [number, number, number] };
        lens(b, small, s, "#7a5233", null, 0.0115);
        b.shape(new THREE.SphereGeometry(small.lens, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.34, 1).rotateX(Math.PI / 2), s * small.eye[0], ey, ez, "#8fe0d0", { yaw: s * 0.14 });
      }
      b.box(0, ey - 0.006, ez + 0.006, 0.026, 0.012, 0.012, "#7a5233");
      for (const s of [-1, 1]) b.box(s * (ex + fit.lens * 0.62), ey - 0.009, ez - 0.05, 0.008, 0.02, 0.1, "#4a3426", { yaw: s * -0.42 });
    });
  },
};

export const SHORE_NECKS: Record<string, Make> = {
  sailor(b, { neckRadius: r }) {
    // The square flap on the back, and a knot in front
    b.shape(new THREE.TorusGeometry(r - 0.002, 0.021, 8, 26).rotateX(Math.PI / 2), 0, 0.004, 0, "#fbf5ea");
    b.shape(ring(r + 0.012, 0.0055), 0, 0.012, 0, "#2f4f8a");
    // Its parts are laid out flat, and turned down together so that they lie on the back
    const flap = (width: number, depth: number, x: number, y: number, z: number, color: string) =>
      b.shape(new THREE.BoxGeometry(width, 0.01, depth).translate(x, y, z).rotateX(-0.72), 0, 0.026, -r + 0.03, color);
    flap(0.21, 0.16, 0, 0, -0.08, "#fbf5ea");
    flap(0.17, 0.011, 0, 0.003, -0.135, "#2f4f8a");
    for (const s of [-1, 1]) flap(0.011, 0.13, s * 0.085, 0.003, -0.075, "#2f4f8a");
    for (const s of [-1, 1]) {
      b.shape(new THREE.ConeGeometry(0.03, 0.058, 4).rotateZ(s * (Math.PI / 2)), s * 0.029, -0.014, r + 0.024, "#d9483b");
      b.box(s * 0.017, -0.085, r + 0.021, 0.022, 0.06, 0.01, "#d9483b", { roll: s * 0.3 });
    }
    b.ball(0, -0.014, r + 0.028, 0.0145, "#b93a2f");
  },
  bell(b, { neckRadius: r }) {
    b.shape(ring(r - 0.006, 0.0125), 0, 0, 0, "#c0935c");
    around(16, (cos, sin, i) => { if (i % 2) b.ball(cos * (r + 0.004), 0.003, sin * (r + 0.004), 0.0085, "#a87c48"); });
    b.at(0, -0.02, r + 0.026, 0, () => {
      b.shape(new THREE.TorusGeometry(0.014, 0.005, 6, 14), 0, 0.006, 0, "#b98a2e");
      b.shape(dome(0.027, 0.024), 0, -0.022, 0, "#e8b53c");
      b.tube(0, -0.066, 0, 0.044, 0.027, 0.045, "#e8b53c", {}, 18);
      b.tube(0, -0.073, 0, 0.048, 0.045, 0.009, "#ffd976", {}, 18);
      b.ball(0, -0.078, 0, 0.0125, "#8f6a24");
    });
  },
  locket(b, { neckRadius: r }) {
    b.shape(ring(r - 0.006, 0.0055), 0, 0, 0, "#f2c14e");
    // Half a heart for each lamp
    b.at(0, -0.034, r + 0.018, 0, () => {
      for (const [s, color] of [[-1, "#ffc22e"], [1, "#f0567c"]] as const) {
        const half = new THREE.Shape();
        half.moveTo(0, -1).bezierCurveTo(s * 1.6, 0.2, s * 0.9, 1.25, 0, 0.5).lineTo(0, -1);
        b.shape(new THREE.ExtrudeGeometry(half, { depth: 0.45, bevelEnabled: false, curveSegments: 8 }).scale(0.041, 0.041, 0.041), 0, -0.004, -0.004, color);
      }
      b.shape(new THREE.TorusGeometry(0.01, 0.003, 6, 12), 0, 0.027, 0.004, "#f2c14e");
    });
  },
};
