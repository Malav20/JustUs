// Rounded volumes as distance functions, and ways to blend and carve them.

import type { Vec } from "./skeleton";

/** Below zero inside, above zero outside. */
export type Distance = (x: number, y: number, z: number) => number;

/** A limb from a to b that is ra thick at one end and rb at the other. */
export function limb(a: Vec, b: Vec, ra: number, rb: number): Distance {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const length2 = bx * bx + by * by + bz * bz;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const t = (px * bx + py * by + pz * bz) / length2;
    const h = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - bx * h, dy = py - by * h, dz = pz - bz * h;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h);
  };
}

export function egg(c: Vec, r: Vec): Distance {
  const smallest = Math.min(...r);
  return (x, y, z) => {
    const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2];
    const k0 = Math.sqrt(px * px + py * py + pz * pz);
    const qx = px / r[0], qy = py / r[1], qz = pz / r[2];
    const k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
    return k1 < 1e-6 ? -smallest : (k0 * (k0 - 1)) / k1;
  };
}

/** Joins two volumes; k is how wide the seam between them melts. */
export function join(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export const carve = (a: number, hole: number, k: number) => -join(-a, hole, k);
