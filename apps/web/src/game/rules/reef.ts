// The sea between the two islands: a reef to dive to, with a deep basin in the middle.

import { noise, ramp } from "./random.ts";

export const REEF = { x: 0, z: 250, size: 160 };
const SEA_FLOOR = -6;

export const REEF_PLACES = {
  /** An old ship, deep down. */
  wreck: { x: -30, z: 258 },
  kelp: { x: 36, z: 232 },
  coral: { x: 14, z: 290 },
  arch: { x: -42, z: 302 },
  /** The deepest place, where everything glows. */
  deep: { x: 6, z: 214 },
} as const;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const gap = (x: number, z: number, place: { x: number; z: number }) => Math.hypot(x - place.x, z - place.z);

/** The bottom of the sea. It meets the flat bottom round both islands at its edges. */
export function reefHeight(x: number, z: number): number {
  const fromEdge = Math.min(REEF.size / 2 - Math.abs(x - REEF.x), REEF.size / 2 - Math.abs(z - REEF.z));
  const inside = ramp(0, 22, fromEdge);
  let h = SEA_FLOOR + inside * (-4 + 5 * (noise(x / 16 + 210, z / 16 + 210) - 0.5) + 1.2 * (noise(x / 5 + 220, z / 5 + 220) - 0.5));
  h = mix(h, -9.6 + 0.8 * (noise(x / 5 + 240, z / 5 + 240) - 0.5), ramp(16, 6, gap(x, z, REEF_PLACES.kelp)) * inside);
  h = mix(h, -10.5, ramp(13, 5, gap(x, z, REEF_PLACES.arch)) * inside);
  h = mix(h, -14, ramp(26, 12, gap(x, z, REEF_PLACES.wreck)) * inside);
  h = mix(h, -20, ramp(17, 6, gap(x, z, REEF_PLACES.deep)) * inside);
  h = mix(h, -5.4 + 1.6 * (noise(x / 4 + 230, z / 4 + 230) - 0.5), ramp(20, 8, gap(x, z, REEF_PLACES.coral)) * inside);
  return h;
}
