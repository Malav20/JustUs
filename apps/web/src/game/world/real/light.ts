// The light of the real evening and morning: when the photo of the sky is seen, and what it and the
// low sun shine onto everything.

import * as THREE from "three";
import type { Light } from "../hours";

const ramp = (from: number, to: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How much of the photo is seen at this time of day: all of it while the sun is low. */
export const goldAt = (time: number): number => Math.max(ramp(0.64, 0.695, time) * ramp(0.79, 0.758, time), ramp(0.238, 0.258, time) * ramp(0.36, 0.31, time));

// The photo made very small: 12 directions round (the sun is between the sixth and the seventh) at 4
// heights from the top down, as models/world/sky.py prints them
const ROUND = 12, HIGH = 4;
const COLORS = [
  0.28,0.22,0.35,0.29,0.22,0.35,0.30,0.22,0.35,0.32,0.23,0.35,0.34,0.24,0.35,0.35,0.24,0.34,0.33,0.23,0.33,0.32,0.22,0.33,0.30,0.22,0.34,0.29,0.22,0.34,0.28,0.22,0.34,0.28,0.22,0.35,
  0.26,0.22,0.36,0.27,0.22,0.36,0.29,0.22,0.35,0.33,0.23,0.34,0.42,0.26,0.34,0.49,0.29,0.33,0.49,0.30,0.33,0.39,0.25,0.33,0.30,0.22,0.32,0.26,0.20,0.32,0.24,0.20,0.33,0.24,0.20,0.34,
  0.29,0.22,0.34,0.32,0.23,0.36,0.37,0.26,0.37,0.44,0.28,0.37,0.56,0.32,0.34,0.70,0.38,0.31,0.71,0.38,0.31,0.51,0.30,0.32,0.34,0.23,0.32,0.31,0.22,0.33,0.31,0.22,0.35,0.33,0.24,0.37,
  0.31,0.22,0.34,0.31,0.22,0.33,0.34,0.22,0.32,0.44,0.26,0.32,0.67,0.36,0.31,1.71,0.85,0.40,2.17,1.08,0.47,1.00,0.52,0.39,0.58,0.34,0.37,0.40,0.26,0.36,0.34,0.23,0.35,0.31,0.22,0.34,
];

/** What the photo shows in this direction. */
export function photoAt(d: THREE.Vector3, toSun: THREE.Vector3, into: THREE.Color): THREE.Color {
  const across = Math.atan2(d.z * toSun.x - d.x * toSun.z, d.x * toSun.x + d.z * toSun.z);
  const u = Math.floor((((across / (2 * Math.PI) + 0.5) % 1) + 1) % 1 * ROUND) % ROUND;
  const v = Math.max(0, Math.min(HIGH - 1, Math.floor((1 - Math.asin(Math.max(0, Math.min(1, d.y))) / (Math.PI / 2)) * HIGH)));
  into.fromArray(COLORS, (v * ROUND + u) * 3);
  const grey = 0.2126 * into.r + 0.7152 * into.g + 0.0722 * into.b;
  return into.lerp(new THREE.Color(grey, grey, grey), 0.42).multiplyScalar(1.12);
}

const SUN = new THREE.Color("#ffc083");

/** Makes the light of an hour that of the photo. */
export function gild(light: Light, gold: number) {
  if (gold <= 0) return;
  light.sun.lerp(SUN, gold);
  light.sunPower *= 1 + 0.35 * gold;
  light.haze *= 1 - 0.22 * gold;
}
