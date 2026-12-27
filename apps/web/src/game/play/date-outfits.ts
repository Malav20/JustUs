// What you can earn to wear on a date. Built like the rest, see outfit-shapes.ts.

import * as THREE from "three";
import type { Builder } from "../world/builder";
import type { Fit, Make } from "./outfit-shapes";

const ring = (radius: number, thickness: number) => new THREE.TorusGeometry(radius, thickness, 9, 30).rotateX(Math.PI / 2);

export const DATE_HATS: Record<string, Make> = {
  rose(b) {
    // Beside the ear, looking a little forwards
    const [x, y, z] = [0.093, 0.004, 0.062];
    // Three rings of petals, darker towards the heart
    for (const [count, out, size, color, forward, start] of [[5, 0.029, 0.031, "#f0647a", -0.006, 0.2], [4, 0.0175, 0.025, "#d93450", 0.008, 0.7], [3, 0.0085, 0.017, "#b51d3a", 0.021, 0.1]] as const) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + start;
        b.ball(x + Math.cos(a) * out * 0.9, y + Math.sin(a) * out, z + forward - out * 0.12, size, color, [0.95, 0.95, 0.34]);
      }
    }
    b.ball(x, y, z + 0.03, 0.0075, "#8f1230");
    for (const [a, long] of [[2.4, 1.6], [3.9, 1.4], [5.5, 1.5]]) b.ball(x + Math.cos(a) * 0.056, y + Math.sin(a) * 0.058, z - 0.02, 0.021, "#4c8f3a", [long, 0.7, 0.28], { roll: a });
  },
  moonpin(b) {
    // A crescent with a small star in its arms
    const moon = new THREE.Shape();
    moon.absarc(0, 0, 0.046, 0.75, Math.PI * 2 - 0.75, false);
    moon.absarc(0.021, 0, 0.0345, Math.PI * 2 - 1.12, 1.12, true);
    b.at(0.076, 0.03, 0.062, 0.25, () => {
      b.shape(new THREE.ExtrudeGeometry(moon, { depth: 0.009, bevelEnabled: true, bevelSize: 0.0035, bevelThickness: 0.0035, bevelSegments: 2, curveSegments: 22 }), 0, 0, 0, "#f6d572", { roll: 0.35 });
      const star = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.0085 : 0.02, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        star[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
      }
      b.shape(new THREE.ExtrudeGeometry(star, { depth: 0.007, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1 }), 0.027, 0.012, 0.002, "#fff4cf", { glows: true });
      b.ball(0.045, -0.026, 0.004, 0.0055, "#fff4cf", [1, 1, 1], { glows: true });
      b.ball(-0.006, 0.054, 0.004, 0.0045, "#fff4cf", [1, 1, 1], { glows: true });
    });
  },
  tophat(b) {
    b.shape(new THREE.CylinderGeometry(0.155, 0.158, 0.009, 34).scale(1, 1, 0.92), 0, -0.004, 0, "#25222e");
    b.shape(ring(0.156, 0.0075).scale(1, 1, 0.92), 0, 0.0, 0, "#322e3d");
    b.tube(0, 0, 0, 0.094, 0.09, 0.06, "#25222e", {}, 30);
    b.tube(0, 0.06, 0, 0.09, 0.102, 0.075, "#25222e", {}, 30);
    b.shape(ring(0.1, 0.0045), 0, 0.135, 0, "#322e3d");
    b.tube(0, 0.006, 0, 0.0965, 0.0945, 0.028, "#b3243f", {}, 30);
    b.box(0.03, 0.007, 0.093, 0.026, 0.026, 0.01, "#d94a62", { yaw: 0.3 });
    b.ball(0.03, 0.02, 0.101, 0.006, "#f6d572");
  },
};

/** A long white scarf like the first pilots wore, with one end that flies behind. */
function pilotScarf(b: Builder, { neckRadius: r }: Fit) {
  const [cloth, shade] = ["#fbf4e6", "#eadfc9"];
  b.shape(new THREE.TorusGeometry(r + 0.006, 0.03, 10, 28).rotateX(Math.PI / 2).scale(1, 1.05, 1), 0, 0, 0, cloth);
  b.shape(new THREE.TorusGeometry(r - 0.004, 0.024, 9, 26).rotateX(Math.PI / 2), 0, 0.026, -0.006, shade);
  b.ball(-0.03, -0.012, r + 0.026, 0.032, cloth, [1.1, 0.9, 0.9]);
  // One end hangs down in front, the other flies in the wind
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  ribbon(b, [V(-0.03, -0.02, r + 0.034), V(-0.037, -0.055, r + 0.032), V(-0.034, -0.095, r + 0.024), V(-0.042, -0.135, r + 0.018)], V(1, 0.08, 0), 0.066, cloth);
  ribbon(b, [V(r * 0.72, 0.014, -r * 0.62), V(r * 0.92, 0.04, -r - 0.03), V(r * 0.8, 0.045, -r - 0.09), V(r * 1.02, 0.085, -r - 0.15), V(r * 0.95, 0.08, -r - 0.21)], V(0.12, 1, 0.1), 0.066, cloth);
}

/** A strip of cloth along these points, a finger thick. */
function ribbon(b: Builder, along: THREE.Vector3[], across: THREE.Vector3, width: number, color: string) {
  const line = new THREE.CatmullRomCurve3(along), steps = 14;
  const side = across.clone().normalize().multiplyScalar(width / 2);
  const points: THREE.Vector3[] = [];
  const quad = (p: THREE.Vector3, q: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3) => points.push(p, q, u, u, q, v);
  const corners = Array.from({ length: steps + 1 }, (_, i) => {
    const at = line.getPoint(i / steps);
    const thick = new THREE.Vector3().crossVectors(line.getTangent(i / steps), side).normalize().multiplyScalar(0.0055);
    return [at.clone().add(side).add(thick), at.clone().sub(side).add(thick), at.clone().sub(side).sub(thick), at.clone().add(side).sub(thick)];
  });
  for (let i = 0; i < steps; i++) for (let k = 0; k < 4; k++) quad(corners[i][k], corners[i][(k + 1) % 4], corners[i + 1][k], corners[i + 1][(k + 1) % 4]);
  const [end, start] = [corners[steps], corners[0]];
  quad(end[0], end[1], end[3], end[2]);
  quad(start[0], start[3], start[1], start[2]);
  b.shape(new THREE.BufferGeometry().setFromPoints(points), 0, 0, 0, color);
}

export const DATE_NECKS: Record<string, Make> = { pilot: pilotScarf };
