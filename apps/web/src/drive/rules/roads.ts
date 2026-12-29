// A road as data: a line through a few points. What you see, what the wheels feel, the racing line and
// the small map all come from here.

export interface RoadPoint {
  x: number;
  z: number;
  /** Height of the middle of the road, in metres. */
  y?: number;
  width?: number;
  /** How far it leans into the bend, in degrees. Without it, bends lean a little by themselves. */
  bank?: number;
  /** Where it joins another road: how much higher it is for each metre to the right. */
  tilt?: number;
}

export interface RoadPlan {
  id: string;
  points: RoadPoint[];
  isClosed: boolean;
  width: number;
  /** A race track has kerbs, gravel and rails. A highway has a barrier in its middle. */
  kind: "track" | "street" | "highway";
  /** Where it goes through a tunnel: metres from its start. */
  tunnel?: [from: number, to: number];
  /** And over a bridge. */
  bridge?: [from: number, to: number];
  /** Where the line goes on before its first and after its last point, on the roads that it joins end to end. */
  lead?: [before?: RoadPoint, after?: RoadPoint];
}

/** Where something is, seen from a road. */
export interface RoadSpot {
  road: Road;
  /** Metres from the start of the road. */
  along: number;
  /** Metres from its middle, positive to the right. */
  across: number;
  half: number;
  height: number;
}

export const SPACING = 2; // metres between two samples
const CELL = 64; // a place further away than this from a road isn't found
const KERB = 1.1;
/** Asphalt beyond the white line of a race track, in metres, before the grass begins. */
export const VERGE = 1.8;
const LEVEL = 24; // samples to both sides over which a race track evens out its heights
const LEAN = 14; // how much a bend leans: 14 times its curve, so 100 m radius gives 8 %
const MOST_LEAN = 0.07;

/** A curve through the points p1 and p2 (Catmull-Rom). */
const through = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);

const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

export class Road {
  readonly id: string;
  readonly kind: RoadPlan["kind"];
  readonly isClosed: boolean;
  readonly tunnel: [from: number, to: number] | null;
  readonly bridge: [from: number, to: number] | null;
  readonly length: number;
  readonly count: number;
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly z: Float64Array;
  /** The direction it goes, as a heading. */
  readonly heading: Float64Array;
  readonly half: Float64Array;
  /** Metres it gets higher for each metre to the right. */
  readonly bank: Float64Array;
  /** One over the radius, in 1/m. Positive in a left-hand bend. */
  readonly curve: Float64Array;
  /** Kerbs and gravel, left and right, from 0 to 1. */
  readonly kerb: [Float64Array, Float64Array];
  readonly gravel: [Float64Array, Float64Array];
  private readonly cells = new Map<string, number[]>();

  constructor(plan: RoadPlan) {
    this.id = plan.id;
    this.kind = plan.kind;
    this.isClosed = plan.isClosed;
    this.tunnel = plan.tunnel ?? null;
    this.bridge = plan.bridge ?? null;
    const { points, isClosed } = plan;
    const n = points.length;
    const [before, after] = plan.lead ?? [];
    const point = (i: number) => (isClosed ? points[((i % n) + n) % n] : (i < 0 && before) || (i >= n && after) || points[Math.max(0, Math.min(n - 1, i))]);

    // Many small steps first, then samples at equal distances
    const fine: number[][] = [];
    const parts = isClosed ? n : n - 1;
    for (let i = 0; i < parts; i++) {
      const [a, b, c, d] = [point(i - 1), point(i), point(i + 1), point(i + 2)];
      for (let k = 0; k < 40; k++) {
        const t = k / 40;
        const mix = (read: (p: RoadPoint) => number) => read(b) + (read(c) - read(b)) * smooth(t);
        fine.push([through(a.x, b.x, c.x, d.x, t), through(a.y ?? 0, b.y ?? 0, c.y ?? 0, d.y ?? 0, t), through(a.z, b.z, c.z, d.z, t), mix((p) => (p.width ?? plan.width) / 2), mix((p) => p.bank ?? NaN), mix((p) => p.tilt ?? 0)]);
      }
    }
    const last = isClosed ? fine[0] : (({ x, y = 0, z, width = plan.width, bank = NaN, tilt = 0 }) => [x, y, z, width / 2, bank, tilt])(point(n - 1));
    fine.push(last);
    const at = [0];
    for (let i = 1; i < fine.length; i++) at.push(at[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][2] - fine[i - 1][2]));
    this.length = at[at.length - 1];
    const steps = Math.max(2, Math.round(this.length / SPACING));
    this.count = isClosed ? steps : steps + 1;
    const make = () => new Float64Array(this.count);
    [this.x, this.y, this.z, this.heading, this.half, this.bank, this.curve] = [make(), make(), make(), make(), make(), make(), make()];
    const given = make(), tilt = make();
    for (let i = 0, k = 0; i < this.count; i++) {
      const wanted = (i / steps) * this.length;
      while (k < at.length - 2 && at[k + 1] < wanted) k++;
      const t = (wanted - at[k]) / Math.max(1e-9, at[k + 1] - at[k]);
      const mix = (j: number) => fine[k][j] + (fine[k + 1][j] - fine[k][j]) * t;
      [this.x[i], this.y[i], this.z[i], this.half[i], given[i], tilt[i]] = [mix(0), mix(1), mix(2), mix(3), mix(4), mix(5)];
    }
    // Going up and down as gently as a real race track: at 250 km/h, any quick change is a jump
    if (this.kind === "track" && isClosed) this.y.set(this.blur(this.y, LEVEL));
    const spacing = this.spacing;
    for (let i = 0; i < this.count; i++) {
      const [a, b] = [this.step(i, -1), this.step(i, 1)];
      this.heading[i] = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a]);
    }
    for (let i = 0; i < this.count; i++) {
      const turn = this.heading[this.step(i, 2)] - this.heading[this.step(i, -2)];
      this.curve[i] = Math.atan2(Math.sin(turn), Math.cos(turn)) / (4 * spacing);
    }
    this.curve.set(this.blur(this.curve, 6));
    // It leans little by little: a road that tips over quickly throws a fast car about
    const leans = this.curve.map((curve) => Math.max(-MOST_LEAN, Math.min(MOST_LEAN, curve * LEAN)));
    const lean = this.blur(leans, 20);
    // The next road goes on level
    if (!isClosed) lean.forEach((value, i) => { lean[i] = value * smooth((Math.min(i, this.count - 1 - i) * spacing) / 45); });
    for (let i = 0; i < this.count; i++) this.bank[i] = Number.isNaN(given[i]) ? lean[i] : Math.tan((given[i] * Math.PI) / 180) * Math.sign(lean[i] || 1);
    for (let i = 0; i < this.count; i++) this.bank[i] += tilt[i];

    this.kerb = [make(), make()];
    this.gravel = [make(), make()];
    if (this.kind === "track") this.dress();

    for (let i = 0; i < this.count; i++) {
      const key = `${Math.floor(this.x[i] / CELL)},${Math.floor(this.z[i] / CELL)}`;
      const list = this.cells.get(key);
      if (list) list.push(i);
      else this.cells.set(key, [i]);
    }
  }

  get spacing(): number {
    return this.length / (this.isClosed ? this.count : this.count - 1);
  }

  /** The sample some steps further. An open road stops at its ends. */
  step(i: number, by: number): number {
    const { count } = this;
    return this.isClosed ? (((i + by) % count) + count) % count : Math.max(0, Math.min(count - 1, i + by));
  }

  private blur(values: Float64Array, reach: number): Float64Array {
    return values.map((_, i) => {
      let sum = 0, all = 0;
      for (let k = -reach; k <= reach; k++) {
        const share = 1 + Math.cos((k / (reach + 1)) * Math.PI);
        sum += values[this.step(i, k)] * share;
        all += share;
      }
      return sum / all;
    });
  }

  /** Kerbs on the inside of a bend and where you come out of it, gravel where you would fly off. */
  private dress() {
    const { count } = this;
    for (const side of [0, 1]) {
      const kerb = new Float64Array(count), gravel = new Float64Array(count);
      for (let i = 0; i < count; i++) {
        const inwards = side ? -this.curve[i] : this.curve[i];
        if (inwards > 1 / 220) for (let k = -4; k <= 4; k++) kerb[this.step(i, k)] = 1;
        if (-inwards > 1 / 220) for (let k = 2; k <= 16; k++) kerb[this.step(i, k)] = 1;
        if (-inwards > 1 / 210) for (let k = -10; k <= 18; k++) gravel[this.step(i, k)] = 1;
      }
      this.kerb[side].set(this.blur(kerb, 2));
      this.gravel[side].set(this.blur(gravel, 9));
    }
  }

  /** The place at a distance from the start, a little to the side of the middle. */
  at(along: number, across = 0): { x: number; y: number; z: number; heading: number } {
    const { spacing, count } = this;
    const wanted = this.isClosed ? ((along % this.length) + this.length) % this.length : Math.max(0, Math.min(this.length, along));
    const i = Math.min(Math.floor(wanted / spacing), count - 1), j = this.step(i, 1), t = wanted / spacing - i;
    const mix = (list: Float64Array) => list[i] + (list[j] - list[i]) * t;
    const turn = this.heading[j] - this.heading[i];
    const heading = this.heading[i] + Math.atan2(Math.sin(turn), Math.cos(turn)) * t;
    return { x: mix(this.x) - Math.cos(heading) * across, y: mix(this.y) + mix(this.bank) * across, z: mix(this.z) + Math.sin(heading) * across, heading };
  }

  /** Where cars drive, in metres from the middle: on the inside of a bend, and wide before and after it. */
  lineAt(along: number): number {
    const i = this.step(Math.round(along / this.spacing), 0), room = this.half[i] - 1.7;
    const near = (from: number, to: number) => {
      let sum = 0;
      for (let k = from; k <= to; k += 4) sum += this.curve[this.step(i, k)];
      return sum / ((to - from) / 4 + 1);
    };
    const here = near(-8, 8), around = (near(-36, -20) + near(20, 36)) / 2;
    return -Math.max(-1, Math.min(1, (here - around * 0.7) * 75)) * room;
  }

  /** What is nearest on this road, or null when it is far away. */
  find(x: number, z: number): RoadSpot | null {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = -1, least = CELL * CELL;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const list = this.cells.get(`${cx + dx},${cz + dz}`);
      if (!list) continue;
      for (const i of list) {
        const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
        if (d < least) [least, best] = [d, i];
      }
    }
    if (best < 0) return null;
    // Between two samples, on the side where the place is
    const forward = Math.sin(this.heading[best]) * (x - this.x[best]) + Math.cos(this.heading[best]) * (z - this.z[best]);
    const i = forward >= 0 ? best : this.step(best, -1), j = this.step(i, 1);
    const ex = this.x[j] - this.x[i], ez = this.z[j] - this.z[i], long = ex * ex + ez * ez;
    const raw = long ? ((x - this.x[i]) * ex + (z - this.z[i]) * ez) / long : 0;
    if (!this.isClosed && ((i === 0 && raw < -0.01 && best === 0) || (best === this.count - 1 && forward > 0.01))) return null; // past its end
    const t = Math.max(0, Math.min(1, raw));
    const mix = (list: Float64Array) => list[i] + (list[j] - list[i]) * t;
    const px = mix(this.x), pz = mix(this.z), h = this.heading[best];
    const isRight = -Math.cos(h) * (x - px) + Math.sin(h) * (z - pz) >= 0;
    const across = Math.hypot(x - px, z - pz) * (isRight ? 1 : -1);
    return { road: this, along: (i + t) * this.spacing, across, half: mix(this.half), height: mix(this.y) + mix(this.bank) * across };
  }

  /** How high the road is around a place, the nearest parts counting most. Unlike the height of the
   * nearest place alone, this has no steps between two arms of a bend. */
  heightAround(x: number, z: number): number {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let sum = 0, all = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const i of this.cells.get(`${cx + dx},${cz + dz}`) ?? []) {
        const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
        if (d >= CELL * CELL) continue;
        const share = (1 - Math.sqrt(d) / CELL) ** 2 / (d + 1) ** 2;
        sum += this.y[i] * share;
        all += share;
      }
    }
    return all ? sum / all : 0;
  }

  /** What lies there next to the road: "road", "kerb", "gravel" or nothing special. */
  coverAt({ along, across, half }: RoadSpot): "road" | "kerb" | "gravel" | null {
    const out = Math.abs(across) - half, side = across > 0 ? 1 : 0;
    if (out <= 0) return "road";
    const i = this.step(Math.round(along / this.spacing), 0);
    if (out < KERB && this.kerb[side][i] > 0.5) return "kerb";
    if (this.kind === "track" && out < VERGE) return "road";
    const { from, to } = this.trapAt(i, side);
    return out > from && out < to ? "gravel" : null;
  }

  /** Where the gravel starts and ends, in metres from the edge of the road. */
  trapAt(i: number, side: 0 | 1 | number): { from: number; to: number } {
    return { from: 3.2, to: 3.2 + GRAVEL_WIDE * this.gravel[side][i] };
  }
}

/** How far the level ground beside a road reaches, in metres from its edge: past the barriers. */
export const runOff = (road: Road, i: number, side: 0 | 1 | number): number => (road.kind === "track" ? 8 : 3.5) + 14 * road.gravel[side][i];

export const KERB_WIDTH = KERB;
export const GRAVEL_WIDE = 15; // metres, where it is widest
