// The city as data: a ring road, a grid of streets inside it, and what each block is for. Everything is
// level, and one place has one height, so nothing here can throw a car into the air but its own driver.

import { Road, type RoadPoint } from "./roads.ts";

/** What a block between the streets is used for. */
export type BlockUse = "homes" | "offices" | "towers" | "park" | "lot";

/** A straight street. at: the middle of it, on the other axis. */
export interface StreetPlan { at: number; width: number }

export interface CityPlan {
  /** Height of the streets. */
  y: number;
  /** The middle of the road all round. */
  ring: { x: [number, number]; z: [number, number]; radius: number; width: number };
  /** From north to south, west to east, and from west to east, north to south. */
  along: StreetPlan[];
  across: StreetPlan[];
  /** The large roundabout, at a crossing of the grid. */
  circle: { x: number; z: number; radius: number; island: number };
  /** Where the roads from outside meet the ring: how far south on its west side, how far east on its north side. */
  gates: { west: { at: number; width: number }; north: { at: number; width: number } };
  /** Rows from north to south, one letter for each block. The same letter side by side means one large block. */
  map: string[];
  uses: Record<string, BlockUse>;
}

export const KERB_UP = 0.08; // metres that pavements are higher than the street
export const STONE = 0.42; // width of the kerb stones
export const KERB_RAMP = 0.22; // and over how many metres. Kerbs are flat enough to drive over
export const OUTER = 5; // the pavement outside the ring
export const FILLET = 9; // the round corners where the road from outside comes in
export const MEDIAN = 1.7; // half the width of a planted strip
const CORNER = 6; // and those of the blocks

export interface Point { x: number; z: number }

/** The kerb round a block or an island, once round, with the inside on the left. */
export interface Outline { points: Point[]; isClosed: boolean }

export interface Block {
  use: BlockUse;
  x: [number, number];
  z: [number, number];
  /** Of its corners: north-west, north-east, south-east, south-west. */
  radii: [number, number, number, number];
  /** Which corner the roundabout cuts away, or -1. */
  cut: number;
  /** Width of the pavement on each side: north, east, south, west. */
  walks: [number, number, number, number];
}

/** A piece of street between two crossings. */
export interface Segment {
  from: Point;
  to: Point;
  width: number;
  isAvenue: boolean;
  /** Its ends: 2 has a stop line and a crossing for people, 1 only gives way, 0 goes on as it is. */
  ends: [number, number];
}

const roundRect = (x: number, z: number, [x0, x1]: [number, number], [z0, z1]: [number, number], radius: (isEast: boolean, isSouth: boolean) => number): number => {
  const px = x - (x0 + x1) / 2, pz = z - (z0 + z1) / 2, r = radius(px > 0, pz > 0);
  const dx = Math.abs(px) - (x1 - x0) / 2 + r, dz = Math.abs(pz) - (z1 - z0) / 2 + r;
  return Math.hypot(Math.max(0, dx), Math.max(0, dz)) + Math.min(0, Math.max(dx, dz)) - r;
};

export class City {
  readonly plan: CityPlan;
  readonly ring: Road;
  readonly blocks: Block[] = [];
  readonly segments: Segment[] = [];
  /** The planted strips in the middle of the avenue, from west to east. */
  readonly medians: { from: Point; to: Point }[] = [];
  private readonly half: number;
  /** Which block is in which cell of the grid. */
  private readonly cells: Block[][] = [];
  private readonly cols: [number, number][];
  private readonly rows: [number, number][];

  constructor(plan: CityPlan) {
    this.plan = plan;
    const { ring, along, across, map, uses, circle } = plan;
    this.half = ring.width / 2;
    this.ring = new Road({ id: "ring", kind: "street", isClosed: true, width: ring.width, points: ringPoints(plan) });
    const between = (streets: StreetPlan[], [from, to]: [number, number]): [number, number][] => {
      const edges = [from + this.half, ...streets.flatMap(({ at, width }) => [at - width / 2, at + width / 2]), to - this.half];
      return Array.from({ length: streets.length + 1 }, (_, i) => [edges[i * 2], edges[i * 2 + 1]]);
    };
    this.cols = between(along, ring.x);
    this.rows = between(across, ring.z);

    // ── blocks ───────────────────────────────────────────────────────────────
    const last = { i: this.rows.length - 1, j: this.cols.length - 1 };
    for (let i = 0; i <= last.i; i++) this.cells.push(new Array(last.j + 1));
    for (let i = 0; i <= last.i; i++) for (let j = 0; j <= last.j; j++) {
      if (this.cells[i][j]) continue;
      const letter = map[i][j], isSame = (a: number, b: number) => map[a]?.[b] === letter && !this.cells[a][b];
      // Large blocks have a letter of their own, in capitals
      const isLarge = letter === letter.toUpperCase();
      let di = 1, dj = 1;
      while (isLarge && isSame(i, j + dj)) dj++;
      while (isLarge && isSame(i + di, j)) di++;
      const x: [number, number] = [this.cols[j][0], this.cols[j + dj - 1][1]], z: [number, number] = [this.rows[i][0], this.rows[i + di - 1][1]];
      const [north, south, west, east] = [i === 0, i + di - 1 === last.i, j === 0, j + dj - 1 === last.j], bend = ring.radius - this.half;
      const wide = (street: StreetPlan | undefined) => (!street ? 5.5 : street.width >= 20 ? 7 : 4.5);
      const corners: Point[] = [{ x: x[0], z: z[0] }, { x: x[1], z: z[0] }, { x: x[1], z: z[1] }, { x: x[0], z: z[1] }];
      const block: Block = {
        use: uses[letter], x, z,
        radii: [north && west ? bend : CORNER, north && east ? bend : CORNER, south && east ? bend : CORNER, south && west ? bend : CORNER],
        cut: corners.findIndex((corner) => Math.hypot(corner.x - circle.x, corner.z - circle.z) < circle.radius),
        walks: [wide(across[i - 1]), wide(along[j + dj - 1]), wide(across[i + di - 1]), wide(along[j - 1])],
      };
      this.blocks.push(block);
      for (let a = 0; a < di; a++) for (let b = 0; b < dj; b++) this.cells[i + a][j + b] = block;
    }

    // ── streets, from one crossing to the next ───────────────────────────────
    const pieces = (streets: StreetPlan[], gaps: [number, number][], isAlongZ: boolean, isInBlock: (street: number, gap: number) => boolean) => streets.forEach((street, k) => {
      const middle = isAlongZ ? circle.z : circle.x, isRound = street.at === (isAlongZ ? circle.x : circle.z);
      const place = (v: number): Point => (isAlongZ ? { x: street.at, z: v } : { x: v, z: street.at });
      gaps.forEach(([a, b], n) => {
        if (isInBlock(k, n)) return;
        // The roundabout is wider than the street that leads to it, and neither there nor at the ring are lights
        const [startsRound, endsRound] = [a, b].map((v) => isRound && Math.abs(v - middle) < circle.radius);
        const segment: Segment = {
          from: place(startsRound ? middle + circle.radius : a), to: place(endsRound ? middle - circle.radius : b), width: street.width, isAvenue: street.width >= 20,
          ends: [startsRound || n === 0 ? 1 : 2, endsRound || n === gaps.length - 1 ? 1 : 2],
        };
        this.segments.push(segment);
        if (segment.isAvenue && !isAlongZ) this.medians.push({ from: { x: segment.from.x + 13, z: street.at }, to: { x: segment.to.x - 13, z: street.at } });
      });
    });
    pieces(along, this.rows, true, (k, n) => this.cells[n][k] === this.cells[n][k + 1]);
    pieces(across, this.cols, false, (k, n) => this.cells[k][n] === this.cells[k + 1][n]);
  }

  /** How far outside the city a place is: beyond the pavement outside the ring. Negative inside. */
  outside(x: number, z: number): number {
    return this.beyondRing(x, z) - OUTER;
  }

  /** From the outer edge of the ring road. */
  private beyondRing(x: number, z: number): number {
    const { ring } = this.plan, h = this.half;
    return roundRect(x, z, [ring.x[0] - h, ring.x[1] + h], [ring.z[0] - h, ring.z[1] + h], () => ring.radius + h);
  }

  blockAt(x: number, z: number): Block | null {
    const j = this.cols.findIndex(([a, b]) => x >= a - 30 && x <= b + 30 && this.isNearer(this.cols, x, a, b)), i = this.rows.findIndex(([a, b]) => this.isNearer(this.rows, z, a, b));
    return i < 0 || j < 0 ? null : this.cells[i][j];
  }

  private isNearer(list: [number, number][], at: number, a: number, b: number): boolean {
    const n = list.findIndex(([from]) => from === a), before = n ? (list[n - 1][1] + a) / 2 : -Infinity, after = n < list.length - 1 ? (b + list[n + 1][0]) / 2 : Infinity;
    return at >= before && at < after;
  }

  /** How far inside the kerb of its block a place is. Negative on the street. */
  static inside(block: Block, x: number, z: number, circle: CityPlan["circle"]): number {
    const [nw, ne, se, sw] = block.radii;
    const deep = -roundRect(x, z, block.x, block.z, (isEast, isSouth) => (isSouth ? (isEast ? se : sw) : isEast ? ne : nw));
    return block.cut < 0 ? deep : Math.min(deep, Math.hypot(x - circle.x, z - circle.z) - circle.radius);
  }

  /** How far a place is on a pavement, counted from the kerb. Negative on the street. */
  walkAt(x: number, z: number): number {
    const { circle, gates: { west, north }, ring } = this.plan, out = this.beyondRing(x, z);
    if (out > 0) {
      // Where the road comes in, there is no kerb
      const mouth = x < ring.x[0] ? Math.abs(z - west.at) - west.width / 2 : z < ring.z[0] ? Math.abs(x - north.at) - north.width / 2 : Infinity;
      if (mouth >= FILLET) return out;
      const a = FILLET - out, b = FILLET - mouth;
      return mouth <= 0 ? mouth - 0.01 : a > 0 && b > 0 ? FILLET - Math.hypot(a, b) : Math.min(out, mouth);
    }
    const toMiddle = Math.hypot(x - circle.x, z - circle.z);
    if (toMiddle < circle.radius - 1) return circle.island - toMiddle;
    for (const { from, to } of this.medians) if (Math.abs(z - from.z) < MEDIAN && x > from.x - MEDIAN && x < to.x + MEDIAN) return MEDIAN - Math.hypot(x - Math.max(from.x, Math.min(to.x, x)), z - from.z);
    const block = this.blockAt(x, z);
    return block ? City.inside(block, x, z, circle) : -1;
  }

  heightAt(x: number, z: number): number {
    return this.plan.y + KERB_UP * Math.max(0, Math.min(1, this.walkAt(x, z) / KERB_RAMP));
  }

  /** What is on the ground: streets, paving and lawns. */
  coverAt(x: number, z: number): "street" | "walk" | "lawn" {
    const walk = this.walkAt(x, z);
    if (walk < 0) return "street";
    const { circle } = this.plan;
    if (Math.hypot(x - circle.x, z - circle.z) < circle.island || this.medians.some(({ from }) => Math.abs(z - from.z) < MEDIAN)) return walk > 0.5 ? "lawn" : "walk";
    const block = this.beyondRing(x, z) < 0 ? this.blockAt(x, z) : null;
    if (!block) return "walk";
    if (block.use === "lot") return walk > LOT_EDGE ? "street" : "walk";
    return block.use === "park" && walk > PARK_EDGE && !onPath(block, x, z) ? "lawn" : "walk";
  }

  /** Where cars start: side by side on the car park, in front of its way out. */
  get starts(): (Point & { heading: number })[] {
    const lot = this.blocks.find(({ use }) => use === "lot");
    if (!lot) return [];
    return [-1.5, -0.5, 0.5, 1.5].map((i) => ({ x: (lot.x[0] + lot.x[1]) / 2 + i * 5, z: lot.z[1] - 36, heading: Math.PI }));
  }

  /** The nearest place in the middle of a lane, on the right, in one of the two directions. */
  laneAt(x: number, z: number, heading: number): Point & { heading: number } {
    let best = { x, z, heading }, least = Infinity;
    const offer = (px: number, pz: number, way: number, width: number) => {
      const away = Math.hypot(px - x, pz - z);
      if (away >= least) return;
      least = away;
      const to = Math.cos(way - heading) < 0 ? way + Math.PI : way, side = width > 20 ? 3.8 : 2.1;
      best = { x: px - Math.cos(to) * side, z: pz + Math.sin(to) * side, heading: to };
    };
    for (const { from, to, width } of this.segments) {
      const dx = to.x - from.x, dz = to.z - from.z, long = Math.hypot(dx, dz), t = Math.max(12 / long, Math.min(1 - 12 / long, ((x - from.x) * dx + (z - from.z) * dz) / long ** 2));
      offer(from.x + dx * t, from.z + dz * t, Math.atan2(dx, dz), width);
    }
    const spot = this.ring.find(x, z);
    if (spot) { const at = this.ring.at(spot.along); offer(at.x, at.z, at.heading, this.plan.ring.width); }
    return best;
  }
}

export const PARK_EDGE = 4.5, LOT_EDGE = 5;
export const PATH = 2.2;

/** Two paths cross in the middle of a park. */
export function onPath({ x: [x0, x1], z: [z0, z1] }: Block, x: number, z: number): boolean {
  const px = x - (x0 + x1) / 2, pz = z - (z0 + z1) / 2, bend = Math.sin(px * 0.045) * 7;
  return Math.abs(pz - bend) < PATH || Math.abs(px - Math.sin(pz * 0.05) * 6) < PATH || Math.abs(Math.hypot(px, pz) - 15) < PATH;
}

/** Straights and quarter circles, with points close enough together that the curve through them is exact. */
function ringPoints({ ring: { x: [x0, x1], z: [z0, z1], radius: r }, y }: CityPlan): RoadPoint[] {
  const points: RoadPoint[] = [], STEP = 20;
  const line = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / STEP));
    for (let i = 0; i < n; i++) points.push({ x: ax + ((bx - ax) * i) / n, z: az + ((bz - az) * i) / n, y, bank: 0 });
  };
  const bend = (cx: number, cz: number, from: number) => {
    const n = Math.max(6, Math.round((r * Math.PI) / 2 / 9));
    for (let i = 0; i < n; i++) { const a = from + ((Math.PI / 2) * i) / n; points.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, y, bank: 0 }); }
  };
  // Seen from above with north at the top: clockwise, from the north-west
  line(x0 + r, z0, x1 - r, z0);
  bend(x1 - r, z0 + r, -Math.PI / 2);
  line(x1, z0 + r, x1, z1 - r);
  bend(x1 - r, z1 - r, 0);
  line(x1 - r, z1, x0 + r, z1);
  bend(x0 + r, z1 - r, Math.PI / 2);
  line(x0, z1 - r, x0, z0 + r);
  bend(x0 + r, z0 + r, Math.PI);
  return points;
}

// ── kerbs ─────────────────────────────────────────────────────────────────────

const arc = (x: number, z: number, r: number, from: number, to: number, step = 1.1): Point[] => {
  const n = Math.max(2, Math.ceil((Math.abs(to - from) * r) / step));
  return Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r }; });
};

/** Rounds the corner between two directions. */
const ease = (a: Point, corner: Point, b: Point): Point[] => Array.from({ length: 9 }, (_, i) => {
  const t = i / 8, u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * corner.x + t * t * b.x, z: u * u * a.z + 2 * u * t * corner.z + t * t * b.z };
});

/** The kerb round a block, clockwise seen from above with north at the top. */
export function blockOutline(block: Block, { circle }: CityPlan): Outline {
  const { x: [x0, x1], z: [z0, z1], radii, cut } = block, points: Point[] = [];
  // Its corners, and in which quarter their bend starts
  const corners = [{ x: x0, z: z0, sx: 1, sz: 1, from: Math.PI }, { x: x1, z: z0, sx: -1, sz: 1, from: -Math.PI / 2 }, { x: x1, z: z1, sx: -1, sz: -1, from: 0 }, { x: x0, z: z1, sx: 1, sz: -1, from: Math.PI / 2 }];
  corners.forEach(({ x, z, sx, sz, from }, i) => {
    if (i !== cut) return void points.push(...arc(x + sx * radii[i], z + sz * radii[i], radii[i], from, from + Math.PI / 2));
    // Where the roundabout cuts both sides, and a soft corner there
    const { radius: r } = circle, onX = { x: circle.x + sx * Math.sqrt(r * r - (z - circle.z) ** 2), z }, onZ = { x, z: circle.z + sz * Math.sqrt(r * r - (x - circle.x) ** 2) };
    const a = Math.atan2(onX.z - circle.z, onX.x - circle.x), b = Math.atan2(onZ.z - circle.z, onZ.x - circle.x), SOFT = 7;
    const way = Math.sign(Math.atan2(Math.sin(b - a), Math.cos(b - a))), at = (angle: number) => ({ x: circle.x + Math.cos(angle) * r, z: circle.z + Math.sin(angle) * r });
    const nearX = ease({ x: onX.x + sx * SOFT, z }, onX, at(a + (way * SOFT) / r)), nearZ = ease({ x, z: onZ.z + sz * SOFT }, onZ, at(b - (way * SOFT) / r));
    const middle = arc(circle.x, circle.z, r, a + (way * SOFT) / r, a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) - (way * SOFT) / r);
    const list = [...nearX, ...middle.slice(1, -1), ...nearZ.reverse()];
    // Clockwise, the first corner is reached from the west side, the second from the north side, and so on
    points.push(...(i % 2 ? list : list.reverse()));
  });
  return { points, isClosed: true };
}

/** The kerb outside the ring: from one road that comes in to the other, and back. */
export function outerOutlines({ ring, gates }: CityPlan): Outline[] {
  const h = ring.width / 2, r = ring.radius + h, x0 = ring.x[0] - h, x1 = ring.x[1] + h, z0 = ring.z[0] - h, z1 = ring.z[1] + h;
  const south = gates.west.at + gates.west.width / 2, north = gates.west.at - gates.west.width / 2, east = gates.north.at + gates.north.width / 2, west = gates.north.at - gates.north.width / 2;
  // Against the clock, so that the inside of the pavement is on the left here too
  return [{ isClosed: false, points: [
    ...arc(x0 - FILLET, south + FILLET, FILLET, -Math.PI / 2, 0),
    ...arc(x0 + r, z1 - r, r, Math.PI, Math.PI / 2, 2), ...arc(x1 - r, z1 - r, r, Math.PI / 2, 0, 2),
    ...arc(x1 - r, z0 + r, r, 0, -Math.PI / 2, 2), ...arc(east + FILLET, z0 - FILLET, FILLET, Math.PI / 2, Math.PI),
  ] }, { isClosed: false, points: [
    ...arc(west - FILLET, z0 - FILLET, FILLET, 0, Math.PI / 2), ...arc(x0 + r, z0 + r, r, -Math.PI / 2, -Math.PI, 2),
    ...arc(x0 - FILLET, north - FILLET, FILLET, 0, Math.PI / 2),
  ] }];
}

/** The planted strips of the avenue: straight sides and round ends. */
export const medianOutline = ({ from, to }: { from: Point; to: Point }): Outline => ({ isClosed: true, points: [...arc(from.x, from.z, MEDIAN, Math.PI / 2, (3 * Math.PI) / 2, 0.4), ...arc(to.x, to.z, MEDIAN, -Math.PI / 2, Math.PI / 2, 0.4)] });

/** The island in the middle of the roundabout. */
export const islandOutline = ({ circle }: CityPlan): Outline => ({ isClosed: true, points: arc(circle.x, circle.z, circle.island, 0, 2 * Math.PI).slice(0, -1) });
