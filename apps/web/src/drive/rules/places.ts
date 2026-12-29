// The places to drive. So far a proving ground: a handling course of 2 km around an open area.

import type { Place } from "./ground.ts";

/** Soft hills that repeat nowhere near. */
function hills(x: number, z: number): number {
  const wave = (long: number, turn: number, shift: number) => Math.sin(((x * Math.cos(turn) + z * Math.sin(turn)) / long) * 2 * Math.PI + shift);
  const far = Math.min(1, Math.max(0, (Math.hypot(x, z) - 380) / 500));
  return 1.5 * wave(310, 0.4, 0.3) * wave(270, 1.9, 1.1) + 0.7 * wave(120, 2.6, 2) * wave(140, 0.9, 0.2) + far * far * (14 + 12 * wave(700, 0.7, 1) + 6 * wave(330, 2.1, 0));
}

export const PROVING_GROUND: Place = {
  id: "proving-ground",
  name: "Proving ground",
  lands: [{ x: 0, z: 0, reach: 760, fine: { x: [-460, 464], z: [-148, 348] } }],
  hills,
  pads: [{ x: 0, z: 10, wide: 170, deep: 110, y: 0 }],
  roads: [
    {
      id: "course", kind: "track", isClosed: true, width: 12,
      points: [
        { x: -300, z: -100, y: 0 }, { x: -150, z: -100, y: 0 }, { x: 0, z: -100, y: 0 }, { x: 150, z: -100, y: 0 }, { x: 290, z: -98, y: 0 },
        { x: 385, z: -70, y: 0.5 }, { x: 420, z: 10, y: 2 }, { x: 375, z: 80, y: 3.5 }, { x: 290, z: 85, y: 4 }, { x: 218, z: 72, y: 4.5 },
        { x: 165, z: 118, y: 6 }, { x: 182, z: 190, y: 9 }, { x: 130, z: 255, y: 12 }, { x: 35, z: 250, y: 12 }, { x: -30, z: 192, y: 9.5 },
        { x: -105, z: 200, y: 7.5 }, { x: -150, z: 268, y: 6.5 }, { x: -235, z: 300, y: 6 }, { x: -325, z: 262, y: 5 }, { x: -345, z: 175, y: 4 },
        { x: -285, z: 108, y: 3 }, { x: -302, z: 40, y: 2 }, { x: -385, z: 8, y: 1 }, { x: -408, z: -58, y: 0.3 }, { x: -370, z: -96, y: 0 },
      ],
    },
    { id: "link", kind: "street", isClosed: false, width: 11, points: [{ x: 60, z: -44, y: 0 }, { x: 60, z: -70, y: 0 }, { x: 60, z: -95, y: 0 }] },
  ],
  // Side by side on the open area, looking at the link to the course
  starts: [{ x: 58, z: -12 }, { x: 62.5, z: -12 }, { x: 53.5, z: -12 }, { x: 67, z: -12 }].map((at) => ({ ...at, heading: Math.PI })),
};
