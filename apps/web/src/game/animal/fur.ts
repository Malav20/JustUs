// How long the hair is on every part of the body.

import type { Skeleton } from "./skeleton";

export type FurStyle = "short" | "lion" | "cheetah" | "golden";

export interface Spot {
  x: number; y: number; z: number;
  /** Which way the skin faces here. */
  nx: number; ny: number; nz: number;
  head: number;
  leg: number;
  /** 0 off the tail, then up to 1 at its tip. */
  tail: number;
  /** Inside of the ears and mouth. */
  inner: number;
}

export const ramp = (from: number, to: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The lion's mane frames the face and runs down the chest. Mirrored in coats.ts. */
function maneShare({ x, y, z }: Spot): number {
  const face = Math.hypot(x / 0.128, (y - 0.612) / 0.118);
  return ramp(0.19, 0.25, z) * ramp(0.35, 0.42, y) * Math.max(ramp(0.46, 0.42, z), ramp(0.96, 1.12, face));
}

function catFur(style: FurStyle, s: Spot): number {
  const side = Math.abs(s.x);
  if (s.tail > 0) {
    if (style === "lion") return mix(0.012, 0.065, ramp(0.78, 0.9, s.tail));
    return style === "cheetah" ? mix(0.022, 0.034, s.tail) : mix(0.026, 0.036, ramp(0, 0.4, s.tail));
  }
  const mane = style === "lion" ? maneShare(s) : 0;
  if (s.head > 0.5) {
    const isEar = s.y > 0.755 && side > 0.06;
    let length = mix(0.02, 0.006, ramp(0.44, 0.53, s.z));
    length = mix(length, 0.032, ramp(0.09, 0.135, side) * ramp(0.65, 0.59, s.y) * ramp(0.52, 0.47, s.z)); // cheeks
    length = mix(length, 0.085, mane);
    if (style === "cheetah") length = mix(length, 0.05, ramp(0.42, 0.36, s.z) * ramp(0.6, 0.68, s.y));
    return isEar ? Math.min(length, s.inner > 0.3 ? 0.005 : 0.01) : length;
  }
  let length = mix(0.02, 0.026, ramp(-0.2, -0.8, s.ny));
  length = mix(length, 0.036, ramp(0.22, 0.28, s.z) * ramp(0.36, 0.42, s.y)); // chest and neck
  length = mix(length, 0.08, mane);
  if (style === "cheetah") length = mix(length, 0.048, ramp(0.45, 0.85, s.ny) * ramp(-0.3, 0, s.z));
  if (s.nz < -0.5 && s.z < -0.3) length = mix(length, 0.03, 0.5); // trousers
  return mix(length, mix(0.005, 0.014, ramp(0.05, 0.18, s.y)), s.leg);
}

function dogFur(s: Spot): number {
  const side = Math.abs(s.x);
  if (s.tail > 0) return mix(0.03, 0.085, ramp(0.05, 0.4, s.tail) * ramp(0.5, -0.4, s.ny)) * ramp(1.25, 0.8, s.tail); // a flag of long hair below
  if (s.head > 0.5) {
    if (s.inner > 0.3) return 0;
    let length = mix(0.022, 0.0045, ramp(0.47, 0.57, s.z));
    if (side > 0.1 && s.z < 0.52) length = mix(0.014, 0.03, ramp(0.8, 0.69, s.y)); // ears, longer at the ends
    return length;
  }
  let length = mix(0.027, 0.045, ramp(-0.3, -0.9, s.ny)); // belly
  length = mix(length, 0.06, ramp(0.24, 0.31, s.z) * ramp(0.36, 0.46, s.y) * ramp(0, 0.6, s.nz)); // chest
  length = mix(length, 0.036, ramp(0.55, 0.62, s.y)); // neck
  if (s.z < -0.3) length = mix(length, 0.055, ramp(-0.2, -0.7, s.nz) * ramp(0.2, 0.3, s.y)); // trousers
  const leg = mix(0.006, 0.02, ramp(0.05, 0.2, s.y)) + 0.045 * ramp(-0.2, -0.8, s.nz) * ramp(0.1, 0.24, s.y); // feathers behind the legs
  return mix(length, leg, s.leg);
}

export function furLength(style: FurStyle, s: Spot, { measures }: Skeleton): number {
  const length = style === "golden" ? dogFur(s) : catFur(style, s);
  if (s.head < 0.5) return length;
  // None over the eyes
  const [ex, ey, ez] = measures.eye;
  const gap = Math.hypot(Math.abs(s.x) - ex, s.y - ey, s.z - ez);
  return length * ramp(measures.eyeRadius + 0.003, measures.eyeRadius + 0.02, gap);
}
