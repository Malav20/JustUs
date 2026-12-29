// The way round a circuit that computer drivers take: wide before a bend, close to its inside, and wide again.
// It is found by bending a line between the two edges as little as possible, like a springy strip of steel. How fast each place can be
// taken follows from how much the line bends there, and from how late the car can brake.

import type { Road } from "./roads.ts";

export interface RacingLine {
  /** For each sample of the road: metres from its middle (right is positive). */
  across: Float64Array;
  /** One over the radius of the line. */
  curve: Float64Array;
}

const MARGIN = 1.9; // metres from the middle of the car to the white line

export function racingLine(road: Road): RacingLine {
  const { count, spacing } = road, across = new Float64Array(count);
  const rx = road.heading.map((h) => -Math.cos(h)), rz = road.heading.map((h) => Math.sin(h)); // to the right
  const x = (i: number) => road.x[i] + rx[i] * across[i], z = (i: number) => road.z[i] + rz[i] * across[i];
  // Far neighbours first, for whole bends, and then near ones, for what is left
  for (const [reach, times] of [[24, 200], [12, 200], [6, 200], [3, 100]]) for (let n = 0; n < times; n++) for (let i = 0; i < count; i++) {
    const [a, b, c, d] = [-2, -1, 1, 2].map((k) => road.step(i, k * reach)), room = road.half[i] - MARGIN;
    // Where the bend changes the least from one neighbour to the next
    const mx = (4 * (x(b) + x(c)) - x(a) - x(d)) / 6 - road.x[i], mz = (4 * (z(b) + z(c)) - z(a) - z(d)) / 6 - road.z[i];
    across[i] += (Math.max(-room, Math.min(room, mx * rx[i] + mz * rz[i])) - across[i]) * 0.7;
  }
  const curve = new Float64Array(count), way = new Float64Array(count);
  for (let i = 0; i < count; i++) { const [a, b] = [road.step(i, -2), road.step(i, 2)]; way[i] = Math.atan2(x(b) - x(a), z(b) - z(a)); }
  for (let i = 0; i < count; i++) {
    const [a, b] = [road.step(i, -3), road.step(i, 3)], turn = way[b] - way[a];
    curve[i] = Math.atan2(Math.sin(turn), Math.cos(turn)) / Math.max(spacing, Math.hypot(x(b) - x(a), z(b) - z(a)));
  }
  return { across, curve };
}

/** The speed for each place, in m/s. holds: how much the car can bend its way at a speed; brakes: how hard it
 * slows down; both in m/s². */
export function speedsFor(road: Road, { curve }: RacingLine, holds: (speed: number) => number, brakes: (speed: number) => number, most: number): Float64Array {
  const { count, spacing } = road, speeds = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    let speed = 6;
    // It holds more the faster it goes, so the limit is looked for step by step
    while (speed < most && (speed + 0.5) ** 2 * Math.abs(curve[i]) < holds(speed + 0.5)) speed += 0.5;
    speeds[i] = Math.min(most, speed);
  }
  // Backwards, twice round: before a slow place it has to brake
  for (let n = 0; n < count * 2; n++) {
    const i = road.step(count - 1, -n % count), next = speeds[road.step(i, 1)];
    speeds[i] = Math.min(speeds[i], Math.sqrt(next * next + 2 * brakes(next) * spacing));
  }
  return speeds;
}
