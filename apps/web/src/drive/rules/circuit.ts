// The race circuit: about 4 km through a wooded valley, driven clockwise. The straight with the pits and
// the stand lies in the south, the track climbs to a ridge in the east and drops back through fast bends.

import type { Place } from "./ground.ts";

const MIDDLE = 235; // the points below count from the straight, the place from its middle

function hills(x: number, z: number): number {
  const wave = (long: number, turn: number, shift: number) => Math.sin(((x * Math.cos(turn) + z * Math.sin(turn)) / long) * 2 * Math.PI + shift);
  // Gentle inside, and a ring of wooded hills around it
  const out = Math.max(0, Math.hypot(x / 1.35, z) - 330) / 520, far = Math.min(1, out);
  const inside = 5 + 0.011 * (x - 100) + 2.2 * wave(340, 0.5, 0.8) * wave(290, 2.0, 0.4) + 0.8 * wave(130, 2.7, 1.4) * wave(150, 1.0, 0.3);
  return inside + far * far * (3 - 2 * far) * (46 + 20 * wave(820, 0.6, 1.9) + 13 * wave(430, 2.2, 0.5) + 5 * wave(190, 1.2, 2));
}

const track = ([x, z, y, width]: number[]) => ({ x, z: z - MIDDLE, y, width });

const STANDS = 17, GARAGES = 9, EAST = Math.PI / 2;
const row = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));

export const CIRCUIT: Place = {
  id: "circuit",
  name: "Circuit",
  reach: 1040,
  fine: { x: [-720, 800], z: [-324, 316] },
  hills,
  pads: [
    { x: 30, z: 118 - MIDDLE, wide: 400, deep: 84, y: 0 }, // the paddock
    { x: 40, z: 48 - MIDDLE, wide: 330, deep: 36, y: 0 }, // in front of the garages, and under them
    { x: -50, z: -23 - MIDDLE, wide: 214, deep: 22, y: 0 }, // under the stands
  ],
  // The stands, and the view from the hairpin
  clearings: [{ x: -20, z: -38 - MIDDLE, wide: 640, deep: 56 }, { x: 40, z: 190 - MIDDLE, wide: 480, deep: 110 }],
  roads: [
    {
      id: "circuit", kind: "track", isClosed: true, width: 13,
      points: [
        // Start and finish
        [-430, 0, 0, 14], [-250, 0, 0, 14], [-60, 0, 0, 14], [130, 0, 0, 14], [300, 0, 0.4, 14], [440, 0, 2.2, 14],
        // First bend: hard braking uphill, then left up to the ridge
        [528, 14, 4], [572, 62, 5.4], [582, 128, 7.4], [612, 190, 10.4], [672, 236, 13.6], [716, 300, 16.4],
        // Around the top, blind, and down again
        [708, 378, 18.4], [646, 430, 19.2], [560, 436, 18.4], [462, 408, 15.8], [362, 396, 12.4], [268, 420, 9],
        // Fast bends in the valley
        [186, 462, 6.4], [96, 462, 4.8], [22, 414, 4], [-62, 384, 4], [-150, 412, 5], [-232, 462, 7], [-328, 484, 9.4],
        [-432, 478, 11], [-522, 430, 11.2], [-556, 344, 10], [-514, 268, 8], [-426, 246, 6.2],
        // The hairpin, and the last bend back to the straight
        [-344, 240, 4.8], [-284, 204, 3.6], [-296, 148, 2.6], [-372, 128, 1.8], [-478, 130, 1], [-570, 116, 0.4], [-610, 62, 0], [-572, 10, 0], [-510, 0, 0, 14],
      ].map(track),
    },
    {
      id: "pits", kind: "street", isClosed: false, width: 11,
      points: [[-400, 4, 0, 5], [-350, 8, 0, 6], [-290, 21, 0, 8], [-230, 26, 0], [-100, 26, 0], [40, 26, 0], [170, 26, 0], [260, 26, 0], [310, 20, 0.6, 8], [360, 10, 1.1, 6], [400, 5, 1.6, 5]].map(track),
    },
    { id: "paddock", kind: "street", isClosed: false, width: 10, points: [[250, 26, 0], [262, 52, 0], [250, 84, 0], [226, 100, 0]].map(track) },
  ],
  walls: [
    { from: [430, -11.6 - MIDDLE], to: [-430, -11.6 - MIDDLE], model: "wall" },
    { from: [-206, 14 - MIDDLE], to: [246, 14 - MIDDLE], model: "low-wall" },
    { from: [246, 14.7 - MIDDLE], to: [-206, 14.7 - MIDDLE], model: "low-wall" },
  ],
  things: [
    ...row(STANDS, (i) => ({ model: "stand", x: -146 + i * 12, z: -13.4 - MIDDLE, heading: 0, solid: { wide: 12, high: 8, deep: 11.6, behind: 5.6 } })),
    // Seen from the track, the first garage is on the left
    ...row(GARAGES, (i) => ({ model: `pits${i}`, x: 100 - i * 12, z: 41 - MIDDLE, heading: 2 * EAST, solid: { wide: 12, high: 8, deep: 1.2, behind: 12.6 } })),
    { model: "tower", x: 111.5, z: 41 - MIDDLE, heading: 2 * EAST, solid: { wide: 9, high: 15, deep: 9, behind: 6 } },
    { model: "gantry", x: 92, z: -MIDDLE, heading: EAST },
    { model: "pit-board", x: -262, z: 32 - MIDDLE, heading: 2 * EAST },
    ...row(12, (i) => ({ model: `truck${i % 2}`, x: 128 + i * 6.4, z: 122 - MIDDLE, heading: 0, solid: { wide: 2.6, high: 4, deep: 16, behind: 1.2 } })),
    ...row(9, (i) => ({ model: "tent", x: -150 + i * 7, z: 86 - MIDDLE, heading: 0 })),
    ...row(8, (i) => ({ model: "mast", x: -140 + i * 48, z: (i % 2 ? 158 : 79) - MIDDLE, heading: 0, solid: { wide: 0.9, high: 6, deep: 0.9, behind: 0 } })),
  ],
  // In the pit lane, one behind the other
  starts: [0, 1, 2, 3].map((i) => ({ x: 60 - i * 9, z: 24 - MIDDLE, heading: Math.PI / 2 })),
};
