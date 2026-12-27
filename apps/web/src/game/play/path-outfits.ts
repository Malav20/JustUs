// What you bring home from the adventures with two paths. Built like the rest, see outfit-shapes.ts.

import * as THREE from "three";
import type { Builder } from "../world/builder";
import type { Fit, Make } from "./outfit-shapes";

const ring = (radius: number, thickness: number) => new THREE.TorusGeometry(radius, thickness, 8, 28).rotateX(Math.PI / 2);

export const PATH_HATS: Record<string, Make> = {
  treasure(b) {
    // A hat with the brim turned up on three sides, and a gold coin in front
    const [felt, dark, gold] = ["#5b3a2a", "#4a2e21", "#f2c14e"];
    b.shape(new THREE.SphereGeometry(0.108, 22, 9, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1), 0, 0, 0, felt);
    b.tube(0, -0.012, 0, 0.128, 0.13, 0.014, dark, {}, 26);
    // Three gently bent sides that meet in corners
    const side = (flip: number) => new THREE.CylinderGeometry(0.34, 0.292, 0.09, 16, 1, true, -0.62, 1.24).scale(flip, 1, 1).translate(0, 0, -0.178);
    for (let i = 0; i < 3; i++) {
      const yaw = (i / 3) * Math.PI * 2;
      b.shape(side(1), 0, 0.034, 0, felt, { yaw, of: "cloth" });
      b.shape(side(-1), 0, 0.034, 0, dark, { yaw, of: "cloth" });
      b.shape(new THREE.TorusGeometry(0.34, 0.0055, 6, 18, 1.24).rotateX(Math.PI / 2).rotateY(0.62 - Math.PI / 2).translate(0, 0, -0.178), 0, 0.079, 0, gold, { yaw });
    }
    b.shape(new THREE.CylinderGeometry(0.024, 0.024, 0.007, 20).rotateX(Math.PI / 2), 0, 0.045, 0.158, gold, { pitch: -0.5 });
  },
  headphones(b) {
    b.shape(new THREE.TorusGeometry(0.132, 0.0125, 9, 30, Math.PI), 0, -0.078, 0, "#3b3f55");
    b.shape(new THREE.TorusGeometry(0.132, 0.019, 9, 18, 1.2).rotateZ(Math.PI / 2 - 0.6), 0, -0.08, 0, "#f7e7cf");
    for (const s of [-1, 1]) {
      b.shape(new THREE.CylinderGeometry(0.047, 0.05, 0.03, 22).rotateZ(Math.PI / 2), s * 0.135, -0.092, 0, "#f7e7cf");
      b.shape(new THREE.CylinderGeometry(0.042, 0.042, 0.02, 22).rotateZ(Math.PI / 2), s * 0.156, -0.092, 0, "#ef7f8e");
      b.shape(new THREE.CylinderGeometry(0.016, 0.016, 0.006, 16).rotateZ(Math.PI / 2), s * 0.168, -0.092, 0, "#fff6e6", { glows: true });
    }
  },
};

/** One half of a heart on a chain. Together the two make a whole one. */
const halfHeart = (side: -1 | 1, color: string) => (b: Builder, { neckRadius: r }: Fit) => {
  b.shape(ring(r - 0.006, 0.0055), 0, 0, 0, "#dfe4ee");
  b.at(0, -0.04, r + 0.02, 0, () => {
    const half = new THREE.Shape();
    // Torn down the middle, so that only the right one fits
    half.moveTo(0, -1).bezierCurveTo(side * 1.6, 0.2, side * 0.9, 1.25, 0, 0.5).lineTo(side * 0.2, 0.2).lineTo(0, -0.1).lineTo(side * 0.2, -0.45).lineTo(0, -1);
    b.shape(new THREE.ExtrudeGeometry(half, { depth: 0.35, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 10 }).scale(0.052, 0.052, 0.052), -side * 0.012, 0, -0.006, color);
    b.shape(new THREE.TorusGeometry(0.01, 0.003, 6, 12), 0, 0.034, 0.002, "#dfe4ee");
  });
};

/** A checked cloth, tied at the back, with one corner on the chest. */
function gingham(b: Builder, { neckRadius: r }: Fit) {
  const [red, white, pink] = ["#d8434a", "#fff6ee", "#ec8f8f"];
  b.shape(new THREE.TorusGeometry(r + 0.003, 0.022, 9, 28).rotateX(Math.PI / 2), 0, 0.004, 0, red);
  const rows = 5, size = 0.036;
  for (let row = 0; row < rows; row++) {
    const many = rows - row;
    for (let i = 0; i < many; i++) {
      const x = (i - (many - 1) / 2) * size, y = -0.012 - row * size;
      const color = (row + i) % 2 ? white : row % 2 ? pink : red;
      b.box(x, y - size, r + 0.022 - Math.abs(x) * 0.28 - row * 0.004, size, size, 0.007, color, { of: "plain" });
    }
  }
  for (const s of [-1, 1]) b.ball(s * 0.026, 0.008, -r - 0.024, 0.024, red, [1.3, 0.8, 0.6], { roll: s * 0.5 });
}

export const PATH_NECKS: Record<string, Make> = { gingham, leftheart: halfHeart(-1, "#f0567c"), rightheart: halfHeart(1, "#f0567c") };
