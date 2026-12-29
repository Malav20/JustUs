// Draws a race track as its designers do: straights that meet in corners, each corner rounded with a
// radius. Between a straight and a corner the bend tightens little by little, so that a car can follow it.

import type { RoadPoint } from "./roads.ts";

export interface Corner {
  /** Where the two straights would meet. */
  x: number;
  z: number;
  /** Metres. Without it, the line just passes here: for a height or a width. */
  radius?: number;
  y: number;
  width?: number;
}

const EVERY = 10; // metres between two points
const EASE = 26; // metres before and after a corner in which the bend grows

export function trackThrough(corners: Corner[], width: number): RoadPoint[] {
  const n = corners.length, line: { x: number; z: number; along: number }[] = [], marks: { along: number; y: number; width: number }[] = [];
  let along = 0;
  const add = (x: number, z: number) => {
    const last = line[line.length - 1];
    along += last ? Math.hypot(x - last.x, z - last.z) : 0;
    line.push({ x, z, along });
  };
  const cuts = corners.map((corner, i) => {
    const before = corners[(i + n - 1) % n], after = corners[(i + 1) % n];
    const way = (to: Corner) => { const long = Math.hypot(to.x - corner.x, to.z - corner.z); return { x: (to.x - corner.x) / long, z: (to.z - corner.z) / long, long }; };
    const [a, b] = [way(before), way(after)], half = Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.z * b.z))) / 2;
    return { a, b, half, cut: corner.radius ? corner.radius / Math.tan(half) : 0 };
  });
  corners.forEach((corner, i) => {
    const { a, b, half, cut } = cuts[i], next = cuts[(i + 1) % n];
    if (cut + next.cut > b.long) throw new Error(`No room between the corners ${i} and ${(i + 1) % n}: ${(cut + next.cut - b.long).toFixed(0)} m too much`);
    if (corner.radius) {
      const middle = { x: a.x + b.x, z: a.z + b.z }, size = Math.hypot(middle.x, middle.z), far = corner.radius / Math.sin(half);
      const cx = corner.x + (middle.x / size) * far, cz = corner.z + (middle.z / size) * far;
      const from = Math.atan2(corner.z + a.z * cut - cz, corner.x + a.x * cut - cx), to = Math.atan2(corner.z + b.z * cut - cz, corner.x + b.x * cut - cx);
      const turn = Math.atan2(Math.sin(to - from), Math.cos(to - from)), steps = Math.ceil((Math.abs(turn) * corner.radius) / 2);
      for (let k = 0; k <= steps; k++) {
        const angle = from + (turn * k) / steps;
        add(cx + Math.cos(angle) * corner.radius, cz + Math.sin(angle) * corner.radius);
        if (k === steps >> 1) marks.push({ along, y: corner.y, width: corner.width ?? width });
      }
    } else {
      add(corner.x, corner.z);
      marks.push({ along, y: corner.y, width: corner.width ?? width });
    }
    // The straight to the next corner
    const long = b.long - cut - next.cut, steps = Math.floor(long / 2), end = line[line.length - 1];
    for (let k = 1; k < steps; k++) add(end.x + (b.x * long * k) / steps, end.z + (b.z * long * k) / steps);
  });
  const length = along + Math.hypot(line[0].x - line[line.length - 1].x, line[0].z - line[line.length - 1].z);

  const count = Math.round(length / 2), even = Array.from({ length: count }, () => ({ x: 0, z: 0 }));
  for (let i = 0, k = 0; i < count; i++) {
    const wanted = (i / count) * length;
    while (k < line.length - 1 && line[k + 1].along <= wanted) k++;
    const from = line[k], to = line[(k + 1) % line.length], gap = (k + 1 < line.length ? to.along : length) - from.along, t = gap ? (wanted - from.along) / gap : 0;
    even[i] = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
  }
  // The mean over a stretch turns the sudden start of a corner into a slow one
  const reach = Math.round(EASE / 4), every = Math.round(EVERY / 2), points: RoadPoint[] = [];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let i = 0; i + every / 2 < count; i += every) {
    let x = 0, z = 0;
    for (let k = -reach; k <= reach; k++) { const at = even[(i + k + count) % count]; x += at.x; z += at.z; }
    const here = (i / count) * length;
    let k = marks.findIndex((mark) => mark.along > here);
    if (k < 0) k = marks.length;
    const from = marks[(k + marks.length - 1) % marks.length], to = marks[k % marks.length];
    const long = (to.along - from.along + length) % length, t = smooth(((here - from.along + length) % length) / long);
    points.push({ x: x / (2 * reach + 1), z: z / (2 * reach + 1), y: from.y + (to.y - from.y) * t, width: from.width + (to.width - from.width) * t });
  }
  return points;
}
