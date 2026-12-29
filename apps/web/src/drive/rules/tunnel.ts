// A tunnel: a road goes through a hill in a tube, instead of cutting the hill open.

import type { Road } from "./roads.ts";
import type { Shape } from "./shapes.ts";

/** Half as wide as it is inside, how high its walls are, and the top of its roof, in metres. */
export const TUBE = { half: 6.6, wall: 4.1, high: 6.7 };
const OPEN = 10; // how far the hill is dug away behind the portals

export interface Tunnel { road: Road; from: number; to: number }

/** Its shape across, from the right to the left: metres across and up, and the way that its surface faces. */
function profile(half: number): { across: number; up: number; nx: number; ny: number }[] {
  const list: { across: number; up: number; nx: number; ny: number }[] = [];
  const side = (sign: number) => [[half - 0.02, 0.0, 0.7, 0.7], [half + 0.16, 0.13, 0.5, 0.85], [half + 0.2, 0.14, 0, 1], [TUBE.half, 0.14, 0, 1], [TUBE.half, 0.14, 1, 0], [TUBE.half, TUBE.wall / 2, 1, 0], [TUBE.half, TUBE.wall, 1, 0]].map(([across, up, nx, ny]) => ({ across: across * sign, up, nx: -nx * sign, ny }));
  list.push(...side(1));
  for (let i = 1; i < 12; i++) {
    const a = (i / 12) * Math.PI, c = Math.cos(a), s = Math.sin(a);
    list.push({ across: TUBE.half * c, up: TUBE.wall + (TUBE.high - TUBE.wall) * s, nx: -c * 0.6, ny: -s });
  }
  return [...list, ...side(-1).reverse()];
}

/** place: metres along, metres round from the right, metres up. */
export function tunnelShape({ road, from, to }: Tunnel): Shape {
  const positions: number[] = [], normals: number[] = [], place: number[] = [], index: number[] = [], line = profile(road.half[road.step(Math.round(from / road.spacing), 0)]);
  const n = Math.ceil((to - from) / 4), wide = line.length;
  for (let k = 0; k <= n; k++) {
    const along = from + ((to - from) * k) / n;
    let round = 0;
    line.forEach(({ across, up, nx, ny }, j) => {
      const { x, z, heading } = road.at(along, across), long = Math.hypot(nx, ny);
      if (j) round += Math.hypot(across - line[j - 1].across, up - line[j - 1].up);
      positions.push(x, road.at(along).y + up, z);
      normals.push((-Math.cos(heading) * nx) / long, ny / long, (Math.sin(heading) * nx) / long);
      place.push(along - from, round, up);
    });
  }
  for (let k = 0; k < n; k++) for (let j = 0; j < wide - 1; j++) {
    const a = k * wide + j, b = a + 1, c = a + wide, d = c + 1;
    index.push(a, b, d, a, d, c);
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), place: new Float32Array(place), index: new Uint32Array(index) };
}

/** Where a place is, seen from a tunnel: metres in from the nearest portal, metres from the middle, height of the road. */
export function inTunnel({ road, from, to }: Tunnel, x: number, z: number): { deep: number; across: number; y: number } | null {
  const spot = road.find(x, z);
  return spot && { deep: Math.min(spot.along - from, to - spot.along), across: spot.across, y: road.at(spot.along).y };
}

/** How the land goes behind a portal: a trench under the tube, or null where the hill is as it was. */
export function trenchAt(tunnel: Tunnel, x: number, z: number): number | null {
  const spot = inTunnel(tunnel, x, z);
  return spot && spot.deep > 0 && spot.deep < OPEN && Math.abs(spot.across) < TUBE.half + 3.4 ? spot.y - 1.2 : null;
}

/** Whether a triangle of the land would hang into the tube. */
export function isInTube(tunnel: Tunnel, corners: { x: number; y: number; z: number }[]): boolean {
  const spots = corners.map(({ x, z }) => inTunnel(tunnel, x, z));
  if (spots.some((spot) => !spot || spot.deep <= 0) || spots.every((spot) => Math.abs(spot!.across) > TUBE.half + 1)) return false;
  const y = spots[0]!.y;
  return Math.min(...corners.map((c) => c.y)) < y + TUBE.high + 0.4 && Math.max(...corners.map((c) => c.y)) > y - 0.5;
}
