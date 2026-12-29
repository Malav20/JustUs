// The city's ground as triangles: streets, kerbs, pavements, lawns. The picture draws them and the wheels roll on them.

import { ShapeUtils, Vector2 } from "three";
import { KERB_RAMP, KERB_UP, LOT_EDGE, OUTER, PARK_EDGE, STONE, blockOutline, islandOutline, medianOutline, outerOutlines, type City, type Outline } from "./city.ts";
import type { Shape } from "./shapes.ts";

/** Streets have a second list of numbers: how long the piece is, and what it is like (see STREET in world/city-ground.ts). */
export interface StreetShape extends Shape { street: Float32Array }

export interface CityShapes {
  /** Plain asphalt under everything, where the crossings show it. */
  floor: Shape;
  streets: StreetShape;
  kerbs: Shape;
  walks: Shape;
  lawns: Shape;
  /** The large car park. */
  lots: Shape;
}

class Builder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly place: number[] = [];
  readonly index: number[] = [];
  get count() { return this.positions.length / 3; }
  add(x: number, y: number, z: number, place: [number, number, number], normal: [number, number, number] = [0, 1, 0]) {
    this.positions.push(x, y, z);
    this.normals.push(...normal);
    this.place.push(...place);
  }
  done(): Shape {
    return { positions: new Float32Array(this.positions), normals: new Float32Array(this.normals), place: new Float32Array(this.place), index: new Uint32Array(this.index) };
  }
}

interface Edge { x: number; z: number; nx: number; nz: number; along: number }

/** Each point of a kerb with the way to its inside. */
function edges({ points, isClosed }: Outline): Edge[] {
  // Points on top of each other have no direction
  const list = points.filter((p, i) => { const q = points[i - 1] ?? (isClosed ? points[points.length - 1] : null); return !q || Math.hypot(p.x - q.x, p.z - q.z) > 0.02; });
  const n = list.length;
  let along = 0;
  const made = list.map((p, i): Edge => {
    const a = list[isClosed ? (i + n - 1) % n : Math.max(0, i - 1)], b = list[isClosed ? (i + 1) % n : Math.min(n - 1, i + 1)], long = Math.hypot(b.x - a.x, b.z - a.z);
    if (i) along += Math.hypot(p.x - list[i - 1].x, p.z - list[i - 1].z);
    return { x: p.x, z: p.z, nx: -(b.z - a.z) / long, nz: (b.x - a.x) / long, along };
  });
  if (isClosed) made.push({ ...made[0], along: along + Math.hypot(list[0].x - list[n - 1].x, list[0].z - list[n - 1].z) });
  return made;
}

/** A band beside a kerb. profile: metres inwards, metres up, and how far it leans to the street. */
function band(to: Builder, line: Edge[], y: number, kind: number, profile: [inwards: number, up: number, lean: number][]) {
  const first = to.count, wide = profile.length;
  for (const { x, z, nx, nz, along } of line) for (const [inwards, up, lean] of profile) {
    const flat = Math.sqrt(1 - lean * lean);
    to.add(x + nx * inwards, y + up, z + nz * inwards, [along, inwards, kind], [-nx * lean, flat, -nz * lean]);
  }
  for (let i = 0; i < line.length - 1; i++) for (let j = 0; j < wide - 1; j++) {
    const a = first + i * wide + j, b = a + 1, c = a + wide, d = c + 1;
    to.index.push(a, d, c, a, b, d);
  }
}

/** The area inside a line. */
function fill(to: Builder, line: Edge[], inwards: number, y: number, place: (x: number, z: number) => [number, number, number]) {
  const points = line.slice(0, -1).map(({ x, z, nx, nz }) => new Vector2(x + nx * inwards, z + nz * inwards)), first = to.count;
  for (const { x, y: z } of points) to.add(x, y, z, place(x, z));
  for (const [a, b, c] of ShapeUtils.triangulateShape(points, [])) {
    // Seen from above, against the clock
    const [p, q, r] = [points[a], points[b], points[c]], turn = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    to.index.push(first + a, ...(turn > 0 ? [first + c, first + b] : [first + b, first + c]));
  }
}

const KERB: [number, number, number][] = [[-0.02, -0.02, 0.5], [0, 0, 0.5], [KERB_RAMP, KERB_UP, 0.25], [STONE, KERB_UP, 0]];
const walk = (to: number): [number, number, number][] => [[STONE, KERB_UP, 0], [to, KERB_UP, 0]];

export function cityShapes(city: City): CityShapes {
  const { plan } = city, { y } = plan;
  const floor = new Builder(), kerbs = new Builder(), walks = new Builder(), lawns = new Builder(), lots = new Builder();
  const outer = outerOutlines(plan).map(edges), all = outer.flat();
  fill(floor, [...all, all[0]], 0, y, () => [0, 0, 0]);
  for (const line of outer) {
    band(kerbs, line, y, 0, KERB);
    // It reaches under the houses, where the land begins
    band(walks, line, y, 0, [...walk(OUTER), [OUTER + 3.5, KERB_UP - 0.01, 0], [OUTER + 3.8, -0.4, 0]]);
  }

  for (const block of city.blocks) {
    const line = edges(blockOutline(block, plan)), middle = { x: (block.x[0] + block.x[1]) / 2, z: (block.z[0] + block.z[1]) / 2 };
    const inwards = block.use === "park" ? PARK_EDGE : block.use === "lot" ? LOT_EDGE : 4;
    band(kerbs, line, y, 0, KERB);
    band(walks, line, y, 0, walk(inwards));
    const relative = (kind: number) => (x: number, z: number): [number, number, number] => [x - middle.x, z - middle.z, kind];
    fill(block.use === "park" ? lawns : block.use === "lot" ? lots : walks, line, inwards, y + KERB_UP, relative(1));
  }
  for (const outline of [islandOutline(plan), ...city.medians.map(medianOutline)]) {
    const line = edges(outline);
    band(kerbs, line, y, 0, KERB);
    fill(lawns, line, STONE, y + KERB_UP, () => [1e4, 1e4, 0]);
  }

  // ── streets ────────────────────────────────────────────────────────────────
  const streets = new Builder(), more: number[] = [];
  for (const { from, to, width, isAvenue, ends } of city.segments) {
    const long = Math.hypot(to.x - from.x, to.z - from.z), dx = (to.x - from.x) / long, dz = (to.z - from.z) / long, half = width / 2, first = streets.count;
    const hasMedian = isAvenue && Math.abs(dz) < 0.5;
    const kind = (isAvenue ? 1 : 0) + (hasMedian ? 2 : 0) + 4 * ends[0] + 16 * ends[1];
    for (const along of [0, long]) for (const across of [-half, half]) {
      streets.add(from.x + dx * along - dz * across, y, from.z + dz * along + dx * across, [along, across, half]);
      more.push(long, kind);
    }
    streets.index.push(first, first + 1, first + 3, first, first + 3, first + 2);
  }
  const { ring } = city, start = streets.count, half = ring.half[0];
  for (let k = 0; k <= ring.count; k++) for (const across of [-half, half]) {
    const { x, z } = ring.at(ring.step(k, 0) * ring.spacing, across);
    streets.add(x, y, z, [k * ring.spacing, across, half]);
    more.push(ring.length, 64);
  }
  for (let k = 0; k < ring.count; k++) { const a = start + k * 2; streets.index.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  return { floor: floor.done(), streets: { ...streets.done(), street: new Float32Array(more) }, kerbs: kerbs.done(), walks: walks.done(), lawns: lawns.done(), lots: lots.done() };
}
