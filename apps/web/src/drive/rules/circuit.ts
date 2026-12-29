// The race circuit: 3.6 km through a wooded valley, driven clockwise and made for overtaking. A long
// straight with the pits and the stand, a climb to a ridge, a second straight down to a hairpin, fast esses
// through the valley, and a quick last corner.

import type { CityPlan } from "./city.ts";
import { SEA, coverAt, wildHills, wildRoads, woodAt } from "./coast.ts";
import type { Place } from "./ground.ts";
import { trackThrough, type Corner } from "./line.ts";
import type { RoadPlan } from "./roads.ts";

const MIDDLE = 235; // the points below count from the straight, the place from its middle

/** The hills round the circuit, past them those round the city, and the wild land in the north. */
const hills = (x: number, z: number): number => wildHills(x, z, southern);

function southern(x: number, z: number): number {
  const share = Math.max(0, Math.min(1, (x - 1000) / 190)), beyond = share * share * (3 - 2 * share);
  return beyond <= 0 ? valley(x, z) : valley(x, z) * (1 - beyond) + basin(x, z) * beyond;
}

/** Woods rise all round the city, so that it lies in a bowl. */
function basin(x: number, z: number): number {
  const { x: [x0, x1], z: [z0, z1] } = CITY.ring, wave = (long: number, turn: number, shift: number) => Math.sin(((x * Math.cos(turn) + z * Math.sin(turn)) / long) * 2 * Math.PI + shift);
  const away = Math.max(0, Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1)) - 40), rise = Math.min(1, away / 230);
  // The valley where the highway leaves
  const gap = Math.max(0, 1 - ((x - 1778) / 190) ** 2) ** 2 * Math.max(0, Math.min(1, (-440 - z) / 60));
  return CITY.y + 5 * gap * rise + (1 - 0.86 * gap) * rise * rise * (3 - 2 * rise) * (44 + 12 * wave(610, 0.4, 0.3) + 7 * wave(270, 1.7, 1.2)) + 1.2 * wave(150, 1.1, 0.7) * Math.min(1, away / 60);
}

function valley(x: number, z: number): number {
  const wave = (long: number, turn: number, shift: number) => Math.sin(((x * Math.cos(turn) + z * Math.sin(turn)) / long) * 2 * Math.PI + shift);
  // Gentle inside, and a ring of wooded hills around it
  const out = Math.max(0, Math.hypot(x / 1.35, z) - 330) / 520, far = Math.min(1, out);
  const inside = 5 + 0.011 * (x - 100) + 2.2 * wave(340, 0.5, 0.8) * wave(290, 2.0, 0.4) + 0.8 * wave(130, 2.7, 1.4) * wave(150, 1.0, 0.3);
  return inside + far * far * (3 - 2 * far) * (46 + 20 * wave(820, 0.6, 1.9) + 13 * wave(430, 2.2, 0.5) + 5 * wave(190, 1.2, 2));
}

// Where the straights would meet, in the order you drive
const CORNERS: Corner[] = [
  // Start and finish: more than a kilometre, level in front of the pits
  { x: -400, z: 0, y: 0, width: 16 }, { x: 420, z: 0, y: 0, width: 16 },
  // The first corner: from almost 300 km/h down to 100, uphill
  { x: 628, z: 0, radius: 52, y: 4.5, width: 16 },
  // A fast left up to the ridge, and round the top
  { x: 600, z: 178, radius: 120, y: 9 },
  { x: 742, z: 330, radius: 62, y: 16.5 },
  { x: 612, z: 492, radius: 78, y: 17 },
  // The second straight, downhill, to the hairpin: the best place to overtake
  { x: 250, z: 492, y: 10 },
  { x: -86, z: 492, radius: 27, y: 4.6, width: 16 },
  // Up through the esses, left, right and left, each faster than the one before
  { x: -34, z: 330, radius: 46, y: 4.4 },
  { x: -262, z: 268, radius: 95, y: 5 },
  { x: -418, z: 414, radius: 120, y: 8 },
  // Braking into the bend at the woods, and back down
  { x: -640, z: 446, radius: 58, y: 9.4 },
  { x: -588, z: 214, radius: 190, y: 5 },
  // The last corner, long and fast, on to the straight
  { x: -668, z: 0, radius: 84, y: 0.6, width: 16 },
];

const LEAN = 0.026; // where the way to the city begins, it leans as the track climbs there

// Beyond the hills in the east. Rows of the map go from north to south
const CITY: CityPlan = {
  y: 8,
  ring: { x: [1380, 2260], z: [-460, 260], radius: 50, width: 16 },
  along: [{ at: 1500, width: 12 }, { at: 1622, width: 14 }, { at: 1760, width: 24 }, { at: 1898, width: 14 }, { at: 2018, width: 12 }, { at: 2140, width: 14 }],
  across: [{ at: -350, width: 12 }, { at: -238, width: 14 }, { at: -110, width: 24 }, { at: 18, width: 14 }, { at: 142, width: 12 }],
  circle: { x: 1760, z: -110, radius: 40, island: 20 },
  gates: { west: { at: -110, width: 11 }, north: { at: 1760, width: 25 } },
  map: ["hhohhhh", "hotoPPh", "hottPPo", "hhtohhh", "hLLhhoh", "hhhohhh"],
  uses: { h: "homes", o: "offices", t: "towers", P: "park", L: "lot" },
};

// The pit lane is level: it lies beside the straight, which is level too
const level = ([x, z, width]: number[]) => ({ x, z: z - MIDDLE, y: 0, width, bank: 0 });

const STANDS = 17, GARAGES = 9, EAST = Math.PI / 2;
const row = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));

export const CIRCUIT: Place = {
  id: "circuit",
  name: "Circuit",
  lands: [
    { x: 0, z: 0, reach: 1040, fine: { x: [-720, 800], z: [-1040, 316] } },
    { x: 1740, z: -90, reach: 700, fine: { x: [1204, 2324], z: [-790, 322] } },
    // The mountain and the beach, and the bay with the highway
    { x: 0, z: -2080, reach: 1040, fine: { x: [-820, 1040], z: [-2320, -1040] } },
    { x: 1840, z: -1590, reach: 800, fine: { x: [1040, 2440], z: [-2060, -790] } },
  ],
  city: CITY,
  hills,
  sea: SEA,
  cover: coverAt,
  wood: woodAt,
  pads: [
    { x: 30, z: 118 - MIDDLE, wide: 400, deep: 84, y: 0 }, // the paddock
    { x: 40, z: 48 - MIDDLE, wide: 330, deep: 36, y: 0 }, // in front of the garages, and under them
    { x: -50, z: -23 - MIDDLE, wide: 214, deep: 22, y: 0 }, // under the stands
    { x: 640, z: -1696, wide: 130, deep: 32, y: -7.75 }, // the car park at the beach
    { x: -104, z: -1262, wide: 58, deep: 22, y: 93.9 }, // and the one at the top of the pass
  ],
  // The stands, the view from the hairpin, and the one from the top of the pass down to the sea
  clearings: [{ x: -20, z: -38 - MIDDLE, wide: 640, deep: 56 }, { x: 40, z: 190 - MIDDLE, wide: 480, deep: 110 }, { x: -80, z: -1345, wide: 210, deep: 150 }],
  roads: [
    {
      id: "circuit", kind: "track", isClosed: true, width: 15,
      points: trackThrough(CORNERS.map(({ z, ...corner }) => ({ ...corner, z: z - MIDDLE })), 15),
    },
    {
      id: "pits", kind: "street", isClosed: false, width: 11,
      points: [[-400, 4, 5], [-350, 8, 6], [-290, 21, 8], [-230, 26], [-100, 26], [40, 26], [170, 26], [260, 26], [310, 20, 8], [360, 10, 6], [400, 5, 5]].map(level),
    },
    { id: "paddock", kind: "street", isClosed: false, width: 10, points: [[250, 26], [262, 52], [250, 84], [226, 100]].map(level) },
    // Out of the circuit, through the hill and into the city
    {
      id: "link", kind: "street", isClosed: false, width: 11, tunnel: [150, 932],
      points: [
        { x: 470, z: -237, y: 0.822, width: 22, tilt: LEAN }, { x: 470, z: -252, y: 0.85, width: 17, tilt: LEAN }, { x: 470, z: -272, y: 1.3, width: 12, tilt: LEAN / 2 }, { x: 474, z: -300, y: 2.4 }, { x: 494, z: -334, y: 3.6 }, { x: 532, z: -357, y: 4.8 }, { x: 600, z: -368, y: 6 },
        { x: 700, z: -364, y: 7 }, { x: 820, z: -340, y: 7.6 }, { x: 940, z: -294, y: 8 }, { x: 1050, z: -230, y: 8 }, { x: 1150, z: -165, y: 8 }, { x: 1230, z: -125, y: 8 }, { x: 1300, z: -111, y: CITY.y - 0.02 }, { x: 1340, z: -110, y: CITY.y - 0.02 }, { x: 1373, z: -110, y: CITY.y - 0.02 },
      ].map((point) => ({ bank: 0, ...point })),
    },
    ...wildRoads(),
    // From the coast road into the car park at the beach, and from the pass into the one at the top
    ...[598, 682].map((x, i): RoadPlan => ({ id: `yard${i}`, kind: "street", isClosed: false, width: 11, points: [-1723, -1717, -1711, -1702].map((z) => ({ x, z, y: -7.77 })) })),
    { id: "yard2", kind: "street", isClosed: false, width: 11, points: [{ x: -106.5, z: -1286, y: 94.08 }, { x: -105.5, z: -1281, y: 94.02 }, { x: -104.5, z: -1275, y: 93.93 }, { x: -104, z: -1266, y: 93.88 }] },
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
    ...row(STANDS, (i) => ({ model: `crowd${(i * 2 + (i >> 2)) % 3}`, x: -146 + i * 12, z: -13.4 - MIDDLE, heading: 0 })),
    ...row(9, (i) => ({ model: `flag${i % 3}`, x: -152 + i * 25.5, z: -26.6 - MIDDLE, heading: 0.35 })),
    ...row(6, (i) => ({ model: `flag${(i + 1) % 3}`, x: 271, z: 58 + i * 9 - MIDDLE, heading: 0.35 })),
    { model: "screen", x: -40, z: 37 - MIDDLE, heading: 2 * EAST, solid: { wide: 10.4, high: 6, deep: 3, behind: 1.3 } },
    // The teams, behind their tents
    ...row(9, (i) => ({ model: `truck${(i >> 1) % 2}`, x: -149 + i * 7, z: 118 - MIDDLE, heading: 0, solid: { wide: 2.6, high: 4, deep: 16, behind: 1.2 } })),
    ...row(6, (i) => ({ model: "tent", x: 70 + i * 7, z: 148 - MIDDLE, heading: 2 * EAST })),
    { model: "gantry", x: 92, z: -MIDDLE, heading: EAST },
    { model: "pit-board", x: -262, z: 32 - MIDDLE, heading: 2 * EAST },
    ...row(12, (i) => ({ model: `truck${i % 2}`, x: 128 + i * 6.4, z: 122 - MIDDLE, heading: 0, solid: { wide: 2.6, high: 4, deep: 16, behind: 1.2 } })),
    ...row(9, (i) => ({ model: "tent", x: -150 + i * 7, z: 86 - MIDDLE, heading: 0 })),
    ...row(8, (i) => ({ model: "mast", x: -140 + i * 48, z: (i % 2 ? 158 : 79) - MIDDLE, heading: 0, solid: { wide: 0.9, high: 6, deep: 0.9, behind: 0 } })),
  ],
  over: [{ model: "arch", along: 1660 }, { model: "bridge", along: 2010 }, { model: "arch", along: 2905 }],
  // In the pit lane, one behind the other
  starts: [0, 1, 2, 3].map((i) => ({ x: 60 - i * 9, z: 24 - MIDDLE, heading: Math.PI / 2 })),
  more: {
    // In the car park behind the beach, and at the top of the pass, with the sea ahead
    coast: [0, 1, 2, 3].map((i) => ({ x: 618 + i * 6, z: -1690, heading: Math.PI })),
    mountain: [0, 1, 2, 3].map((i) => ({ x: -112 + i * 6, z: -1258, heading: Math.PI })),
  },
};
