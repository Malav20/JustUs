// Fills the city: houses along the streets, and what stands on the pavements. The same on every device, and in
// Blender, which works out the shadows.

import { BUILDINGS, type BuildingSize } from "./buildings.ts";
import { LOT_EDGE, OUTER, onPath, type City, type Point, type Segment } from "./city.ts";
import { dice } from "./forest.ts";

export interface CityThing {
  model: string;
  x: number;
  z: number;
  heading: number;
  /** How much wider than the model, so that houses stand wall to wall. */
  wide?: number;
  tint?: string;
  solid?: { wide: number; high: number; deep: number; behind: number };
  /** What a car knocks over, with its weight in kilograms. */
  loose?: { wide: number; high: number; deep: number; mass: number };
}
/** kind: its number in TREE_NAMES. */
export interface CityTree extends Point { kind: number; size: number }

const EAST = Math.PI / 2, TAU = Math.PI * 2;
/** The houses' fronts look this way: north, east, south, west. */
const FRONTS = [Math.PI, EAST, 0, -EAST];
const LOOSE = {
  lamp: { wide: 0.24, high: 8.4, deep: 0.24, mass: 90 }, signal: { wide: 0.26, high: 5.6, deep: 0.26, mass: 110 }, bench: { wide: 1.9, high: 0.8, deep: 0.6, mass: 45 }, bin: { wide: 0.5, high: 0.95, deep: 0.5, mass: 25 },
  bollard: { wide: 0.16, high: 0.95, deep: 0.16, mass: 18 }, planter: { wide: 1.3, high: 0.9, deep: 1.3, mass: 140 }, table: { wide: 1.5, high: 0.8, deep: 1.5, mass: 22 }, hydrant: { wide: 0.34, high: 0.8, deep: 0.34, mass: 60 }, bikes: { wide: 2.6, high: 1.0, deep: 1.7, mass: 70 },
};
const SHELTER = { wide: 4.2, high: 2.5, deep: 1.5, behind: 0 }, COLUMN = { wide: 1.3, high: 3.4, deep: 1.3, behind: 0 }, KIOSK = { wide: 3.4, high: 3, deep: 2.6, behind: 0 };

const names = (kind: BuildingSize["kind"]) => Object.keys(BUILDINGS).filter((name) => BUILDINGS[name].kind === kind);
const ROW = names("row"), CORNERS = names("corner"), TOWERS = names("tower"), OFFICES = names("office");
const MARGIN = 0.05; // houses may be this much wider or narrower than their model

export function fillCity(city: City): { things: CityThing[]; trees: CityTree[] } {
  const roll = dice(2027), things: CityThing[] = [], trees: CityTree[] = [];
  const pick = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)];
  const { plan } = city;

  /** at: the middle of its front, on the ground. */
  const house = (model: string, x: number, z: number, heading: number, wide = 1) => {
    const size = BUILDINGS[model];
    things.push({ model, x, z, heading, wide, tint: pick(size.tints), solid: { wide: size.wide * wide, high: size.high, deep: size.deep, behind: size.deep / 2 } });
  };
  let lately = "";
  /** Houses that together are as long as this, wall to wall. */
  const choose = (long: number): { list: string[]; wide: number } | null => {
    for (let trial = 0; trial < 60; trial++) {
      const list: string[] = [];
      let sum = 0, before = lately;
      while (sum < long * (1 - MARGIN)) {
        const next = pick(ROW.filter((name) => name !== before));
        list.push(before = next);
        sum += BUILDINGS[next].wide;
      }
      if (sum <= long * (1 + MARGIN)) { lately = before; return { list, wide: long / sum }; }
    }
    return null;
  };
  /** A row from one point to another. */
  const row = (a: Point, b: Point, heading: number) => {
    const long = Math.hypot(b.x - a.x, b.z - a.z), found = choose(long);
    if (!found) return;
    let at = 0;
    for (const model of found.list) {
      const own = BUILDINGS[model].wide * found.wide, t = (at + own / 2) / long;
      house(model, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, heading, found.wide);
      at += own;
    }
  };

  for (const block of city.blocks) {
    const [north, east, south, west] = block.walks, x0 = block.x[0] + west, x1 = block.x[1] - east, z0 = block.z[0] + north, z1 = block.z[1] - south;
    const middle = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    // Its corners: where they are, which way both fronts look, and from where on there is room for a row
    const corners = [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }].map((at, i) => ({ ...at, isFree: block.cut !== i && block.radii[i] < 10, heading: FRONTS[i] }));
    if (block.use === "homes") {
      const DEEP = 18, room = corners.map(({ isFree }) => (isFree ? DEEP : 34));
      for (const { x, z, isFree, heading } of corners) if (isFree) house(pick(CORNERS), x - Math.cos(heading) * (DEEP / 2), z + Math.sin(heading) * (DEEP / 2), heading);
      row({ x: x0 + room[0], z: z0 }, { x: x1 - room[1], z: z0 }, FRONTS[0]);
      row({ x: x1, z: z0 + room[1] }, { x: x1, z: z1 - room[2] }, FRONTS[1]);
      row({ x: x0 + room[3], z: z1 }, { x: x1 - room[2], z: z1 }, FRONTS[2]);
      row({ x: x0, z: z0 + room[0] }, { x: x0, z: z1 - room[3] }, FRONTS[3]);
      for (let i = 0; i < 5; i++) trees.push({ x: middle.x + (roll() - 0.5) * 34, z: middle.z + (roll() - 0.5) * 28, kind: 2 + Math.floor(roll() * 3), size: 0.6 + roll() * 0.25 });
      // A small square where the kerb is far from the houses
      for (const { x, z, isFree } of corners) if (!isFree) square({ x: x + (middle.x - x) * 0.32, z: z + (middle.z - z) * 0.32 });
    } else if (block.use === "offices" || block.use === "towers") {
      // One building in each quarter, with its front to the street in the north or south
      corners.forEach(({ x, z, isFree }, i) => {
        const isNorth = i < 2, isWest = i === 0 || i === 3, sx = isWest ? 1 : -1, sz = isNorth ? 1 : -1;
        if (!isFree) return square({ x: x + sx * 26, z: z + sz * 26 });
        // The towers stand in the quarters across from each other
        const model = block.use === "towers" && i % 2 === (block.cut >= 0 ? (block.cut + 1) % 2 : 0) ? TOWERS[(Math.round(block.x[0]) + i) % TOWERS.length] : pick(OFFICES);
        const { wide, deep } = BUILDINGS[model];
        const half = (x1 - x0) / 2, own = Math.min(wide / 2 + 1, half - 2);
        house(model, x + sx * own, z + sz * 1.5, isNorth ? FRONTS[0] : FRONTS[2]);
        trees.push({ x: x + sx * (wide + 5), z: z + sz * (deep * 0.5), kind: 3, size: 0.55 + roll() * 0.12 });
      });
      for (let i = -1; i <= 1; i++) things.push({ model: "planter", x: middle.x + i * 9, z: middle.z, heading: 0, loose: LOOSE.planter });
    } else if (block.use === "park") {
      for (let i = 0; i < 150; i++) {
        const x = x0 + 4 + roll() * (x1 - x0 - 8), z = z0 + 4 + roll() * (z1 - z0 - 8), size = 0.62 + roll() * 0.4, kind = [2, 3, 2, 5][Math.floor(roll() * 3.4)];
        const isOpen = Math.sin(x * 0.05) * Math.cos(z * 0.06) > 0.25; // lawns between the trees
        if (isOpen || onPath(block, x, z) || onPath(block, x + 3, z) || onPath(block, x - 3, z) || onPath(block, x, z + 3) || onPath(block, x, z - 3) || Math.hypot(x - middle.x, z - middle.z) < 21 || trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 6.5)) continue;
        trees.push({ x, z, kind, size: kind === 5 ? size * 1.1 : size });
      }
      things.push({ model: "fountain", ...middle, heading: 0, solid: { wide: 7, high: 1.2, deep: 7, behind: 0 } });
      for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; things.push({ model: "bench", x: middle.x + Math.sin(a) * 18.2, z: middle.z + Math.cos(a) * 18.2, heading: a + Math.PI, loose: LOOSE.bench }); }
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + EAST / 2; things.push({ model: "park-lamp", x: middle.x + Math.sin(a) * 18.4, z: middle.z + Math.cos(a) * 18.4, heading: a, loose: { ...LOOSE.lamp, high: 4.2, mass: 45 } }); }
    } else {
      // The large car park: masts in the middle, open all round
      const edge = LOT_EDGE;
      for (let x = block.x[0] + 45; x < block.x[1] - 30; x += 52) things.push({ model: "lot-mast", x, z: middle.z, heading: 0, solid: { wide: 0.9, high: 6, deep: 0.9, behind: 0 } });
      for (let x = block.x[0] + 14; x < block.x[1] - 12; x += 13) for (const [z, inwards] of [[block.z[0] + edge - 1.6, 1], [block.z[1] - edge + 1.6, -1]]) {
        // Ways in are left open
        if (Math.abs(x - middle.x) < 14 || Math.abs(Math.abs(x - middle.x) - 84) < 9) continue;
        trees.push({ x, z: z - inwards * 0.2, kind: 3, size: 0.42 + roll() * 0.08 });
      }
    }
  }

  function square(at: Point) {
    const spots = [[-7, -5], [7, -5], [0, 7], [-9, 5], [9, 4]];
    for (const [dx, dz] of spots) {
      const x = at.x + dx, z = at.z + dz;
      if (city.walkAt(x, z) > 3) trees.push({ x, z, kind: 2 + Math.floor(roll() * 2), size: 0.5 + roll() * 0.12 });
    }
    things.push({ model: "bench", x: at.x - 2.4, z: at.z, heading: EAST, loose: LOOSE.bench }, { model: "bench", x: at.x + 2.4, z: at.z, heading: -EAST, loose: LOOSE.bench }, { model: "planter", x: at.x, z: at.z, heading: 0, loose: LOOSE.planter });
  }

  // ── outside the ring ───────────────────────────────────────────────────────
  const { ring, gates: { west, north }, circle } = plan, h = ring.width / 2 + OUTER, r = ring.radius + 14;
  const [wx, ex, nz, sz] = [ring.x[0] - h, ring.x[1] + h, ring.z[0] - h, ring.z[1] + h];
  const rows: [Point, Point, number][] = [
    [{ x: ring.x[0] + r, z: nz }, { x: north.at - 34, z: nz }, FRONTS[2]], [{ x: north.at + 34, z: nz }, { x: ring.x[1] - r, z: nz }, FRONTS[2]], [{ x: ring.x[0] + r, z: sz }, { x: ring.x[1] - r, z: sz }, FRONTS[0]], [{ x: ex, z: ring.z[0] + r }, { x: ex, z: ring.z[1] - r }, FRONTS[3]],
    [{ x: wx, z: ring.z[0] + r }, { x: wx, z: west.at - 24 }, FRONTS[1]], [{ x: wx, z: west.at + 24 }, { x: wx, z: ring.z[1] - r }, FRONTS[1]],
  ];
  for (const [a, b, heading] of rows) {
    const long = Math.hypot(b.x - a.x, b.z - a.z), parts = Math.max(1, Math.round(long / 130)), GAP = 11;
    for (let i = 0; i < parts; i++) {
      const at = (t: number) => ({ x: a.x + ((b.x - a.x) * t) / long, z: a.z + ((b.z - a.z) * t) / long }), from = (long * i) / parts + GAP / 2, to = (long * (i + 1)) / parts - GAP / 2;
      row(at(from), at(to), heading);
      const { x, z } = at(from - GAP / 2);
      if (i) trees.push({ x: x - Math.sin(heading) * 5, z: z - Math.cos(heading) * 5, kind: 4, size: 0.7 });
    }
  }

  // ── along the streets ──────────────────────────────────────────────────────
  /** A place beside a street. side: 1 is on the right of its way. out: metres from the kerb. */
  const beside = ({ from, to, width }: Pick<Segment, "from" | "to" | "width">, along: number, side: number, out: number) => {
    const way = Math.atan2(to.x - from.x, to.z - from.z), across = side * (width / 2 + out);
    // Towards the street
    return { x: from.x + Math.sin(way) * along - Math.cos(way) * across, z: from.z + Math.cos(way) * along + Math.sin(way) * across, heading: way + side * EAST };
  };
  const place = (model: string, at: { x: number; z: number; heading: number }, more: Partial<CityThing>) => { if (city.walkAt(at.x, at.z) > 0.4) things.push({ model, ...at, ...more }); };
  let stops = 0;
  for (const segment of city.segments) {
    const { from, to, width, isAvenue } = segment, long = Math.hypot(to.x - from.x, to.z - from.z);
    for (const side of [1, -1]) {
      const start = 15, end = long - 15, STEP = isAvenue ? 26 : 30, count = Math.max(1, Math.round((end - start) / STEP));
      for (let i = 0; i <= count; i++) {
        const along = start + ((end - start) * (i + (side < 0 && !isAvenue ? 0.5 : 0))) / count;
        if (along > end + 1) continue;
        place("lamp", beside(segment, along, side, 0.75), { loose: LOOSE.lamp });
      }
      const line = (step: number, first: number, make: (along: number, k: number) => void) => { for (let along = start + first, k = 0; along < end; along += step, k++) make(along, k); };
      if (isAvenue) line(13, 6.5, (along) => { const { x, z } = beside(segment, along, side, 1.5); if (city.walkAt(x, z) > 1) trees.push({ x, z, kind: 3, size: 0.5 + roll() * 0.1 }); });
      line(21, 9, (along, k) => {
        const what = roll(), at = beside(segment, along, side, isAvenue ? 1.3 : 0.95);
        if (what < 0.2) place("bin", at, { loose: LOOSE.bin });
        else if (what < 0.32) place("hydrant", at, { loose: LOOSE.hydrant });
        else if (what < 0.5) place("bench", { ...at, heading: at.heading + Math.PI }, { loose: LOOSE.bench });
        else if (what < 0.62) place("bikes", at, { loose: LOOSE.bikes });
        else if (what < 0.7 && isAvenue) place("column", at, { solid: COLUMN });
        else if (what < 0.86) for (let b = -2; b <= 2; b++) place("bollard", beside(segment, along + b * 1.6, side, 0.6), { loose: LOOSE.bollard });
        if (k % 2 && roll() < 0.4) for (let t = 0; t < 3; t++) place("table", beside(segment, along + 6 + t * 2.3, side, isAvenue ? 5.2 : 3.1), { loose: LOOSE.table });
      });
      if (width >= 14 && long > 90 && stops++ % 3 === 0) place("shelter", beside(segment, long * 0.62, side, 1.6), { solid: SHELTER });
      if (isAvenue && roll() < 0.6) place("kiosk", beside(segment, long * 0.36, side, 2.4), { solid: KIOSK });
      // Lights stand on the right before a crossing, where both streets are wide
      const end0 = side > 0 ? 1 : 0;
      if (segment.ends[end0] === 2 && hasLights(end0 ? to : from)) {
        const at = beside(segment, side > 0 ? long - STOP_LINE + 0.4 : STOP_LINE - 0.4, side, 0.6);
        // It looks at those who come
        place("signal", { x: at.x, z: at.z, heading: at.heading - side * EAST + (side > 0 ? Math.PI : 0) }, { loose: LOOSE.signal });
      }
    }
  }
  function hasLights({ x, z }: Point): boolean {
    const on = (streets: { at: number; width: number }[], v: number) => streets.find(({ at, width }) => Math.abs(at - v) <= width / 2 + 0.1);
    return (on(plan.along, x)?.width ?? 0) >= 14 && (on(plan.across, z)?.width ?? 0) >= 14;
  }

  // The ring: lamps on both sides, and trees outside
  const { ring: loop } = city;
  for (let along = 12, k = 0; along < loop.length; along += 30, k++) for (const side of [1, -1]) {
    const at = loop.at(along + (side < 0 ? 15 : 0), side * (ring.width / 2 + 0.75));
    place("lamp", { ...at, heading: at.heading + side * EAST }, { loose: LOOSE.lamp });
    if (side < 0) {
      const tree = loop.at(along + 30, side * (ring.width / 2 + 1.4));
      if (city.walkAt(tree.x, tree.z) > 1) trees.push({ x: tree.x, z: tree.z, kind: 3, size: 0.44 + roll() * 0.1 });
      if (k % 5 === 2) place("bin", { ...loop.at(along + 6, side * (ring.width / 2 + 1)), heading: 0 }, { loose: LOOSE.bin });
    }
  }
  for (const { from, to } of city.medians) for (let x = from.x + 6; x < to.x - 3; x += 12) trees.push({ x, z: from.z, kind: 3, size: 0.5 + roll() * 0.08 });
  things.push({ model: "monument", x: circle.x, z: circle.z, heading: 0, solid: { wide: 6, high: 8, deep: 6, behind: 0 } });
  for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * TAU; trees.push({ x: circle.x + Math.sin(a) * (circle.island - 5), z: circle.z + Math.cos(a) * (circle.island - 5), kind: 5, size: 0.55 }); }
  return { things, trees: trees.filter(({ x, z }) => city.walkAt(x, z) > 0.8) };
}

/** Metres from the end of a street to its stop line. */
export const STOP_LINE = 11.4;
