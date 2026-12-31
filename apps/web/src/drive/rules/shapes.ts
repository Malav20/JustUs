// The land, roads, kerbs and rails as triangles. The picture draws them and the wheels roll on them.

import type { Ground, Land } from "./ground.ts";
import { VERGE, runOff, type Road } from "./roads.ts";
import { isInTube } from "./tunnel.ts";

export interface Shape {
  positions: Float32Array;
  index: Uint32Array;
  /** Only strips: metres along the road, metres from its middle (right is positive), and half its width. */
  place?: Float32Array;
  /** Which way the land faces. */
  normals?: Float32Array;
}

const FINE = 4, COARSE = 16; // metres, near the roads and far from them
const TILE = 32; // squares

/** From one end of the land to the other, with small steps where the roads are. */
function lines(start: number, end: number, from: number, to: number): number[] {
  const list: number[] = [];
  const add = (a: number, b: number, step: number) => {
    const n = Math.max(1, Math.round((b - a) / step));
    for (let i = 0; i < n; i++) list.push(a + ((b - a) * i) / n);
  };
  add(start, from, COARSE);
  add(from, to, FINE);
  add(to, end, COARSE);
  return [...list, end];
}

/** The land as tiles, so that only what is in view has to be drawn. */
export function landShapes(ground: Ground, { x, z, reach, fine }: Land): Shape[] {
  const xs = lines(x - reach, x + reach, fine.x[0], fine.x[1]), zs = lines(z - reach, z + reach, fine.z[0], fine.z[1]);
  // Nothing of it is seen under the city, and none may hang into a tunnel
  const { city, tunnels } = ground, isHidden = (px: number, pz: number) => !!city && city.outside(px, pz) < -2;
  const heights = zs.map((z) => xs.map((x) => ground.landAt(x, z)));
  const tiles: Shape[] = [];
  for (let i0 = 0; i0 < zs.length - 1; i0 += TILE) for (let j0 = 0; j0 < xs.length - 1; j0 += TILE) {
    const [i1, j1] = [Math.min(zs.length - 1, i0 + TILE), Math.min(xs.length - 1, j0 + TILE)];
    const wide = j1 - j0 + 1, positions: number[] = [], normals: number[] = [], index: number[] = [];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      positions.push(xs[j], heights[i][j], zs[i]);
      // From the heights around it, across the edge of the tile too, or the edges would show
      const [w, e, n, s] = [Math.max(0, j - 1), Math.min(xs.length - 1, j + 1), Math.max(0, i - 1), Math.min(zs.length - 1, i + 1)];
      const nx = (heights[i][w] - heights[i][e]) / (xs[e] - xs[w]), nz = (heights[n][j] - heights[s][j]) / (zs[s] - zs[n]), long = Math.hypot(nx, 1, nz);
      normals.push(nx / long, 1 / long, nz / long);
    }
    for (let i = 0; i < i1 - i0; i++) for (let j = 0; j < wide - 1; j++) {
      const a = i * wide + j, b = a + 1, c = a + wide, d = c + 1;
      const x0 = xs[j0 + j], x1 = xs[j0 + j + 1], z0 = zs[i0 + i], z1 = zs[i0 + i + 1];
      if (isHidden(x0, z0) && isHidden(x1, z0) && isHidden(x0, z1) && isHidden(x1, z1)) continue;
      for (const three of (i + j) % 2 ? [[a, c, b], [b, c, d]] : [[a, c, d], [a, d, b]]) {
        if (tunnels.length && tunnels.some((tunnel) => isInTube(tunnel, three.map((k) => ({ x: positions[k * 3], y: positions[k * 3 + 1], z: positions[k * 3 + 2] }))))) continue;
        index.push(...three);
      }
    }
    if (!index.length) continue;
    // Its outer edges go down, as the next piece of land may have other corners there
    const skirt = (list: number[]) => {
      const first = positions.length / 3;
      for (const k of list) {
        positions.push(positions[k * 3], positions[k * 3 + 1] - 4, positions[k * 3 + 2]);
        normals.push(normals[k * 3], normals[k * 3 + 1], normals[k * 3 + 2]);
      }
      for (let k = 0; k < list.length - 1; k++) index.push(list[k], first + k, list[k + 1], list[k + 1], first + k, first + k + 1);
    };
    const high = i1 - i0 + 1, all = (n: number) => Array.from({ length: n }, (_, k) => k);
    if (j1 === xs.length - 1) skirt(all(high).map((i) => i * wide + wide - 1).reverse());
    if (j0 === 0) skirt(all(high).map((i) => i * wide));
    tiles.push({ positions: new Float32Array(positions), normals: new Float32Array(normals), index: new Uint32Array(index) });
  }
  return tiles;
}

interface Strip {
  /** Across the road at each sample: metres from its middle and how far above the land. */
  profile(i: number, along: number): [across: number, lift: number][];
  /** Whether there is a strip at this sample. */
  isOn?(i: number): boolean;
  /** "road" follows the road's own surface, "land" the hills. */
  on: "road" | "land";
}

/** Whether one road goes on where the other ends. */
const isJoined = (a: Road, b: Road): boolean => [0, a.count - 1].some((i) => [0, b.count - 1].some((j) => Math.hypot(a.x[i] - b.x[j], a.z[i] - b.z[j]) < 1));

/** A band along a road. */
export function stripShape(ground: Ground, road: Road, { profile, isOn, on }: Strip): Shape {
  const positions: number[] = [], place: number[] = [], index: number[] = [];
  const rows = road.isClosed ? road.count + 1 : road.count;
  // Where a road joins another one from the side, it goes underneath: the other has no edges across it
  const mains = road.kind === "track" ? [] : ground.roads.slice(0, ground.roads.indexOf(road)).filter((other) => (other.kind === "track" || road.id === "pass" || road.id.startsWith("yard")) && !isJoined(other, road));
  const under = (x: number, z: number) => Math.min(Infinity, ...mains.map((main) => {
    const spot = main.find(x, z);
    return spot && Math.abs(spot.across) < spot.half + (main.kind === "track" ? VERGE : 0) ? spot.height - 0.03 : Infinity;
  }));
  let before = -1;
  for (let k = 0; k < rows; k++) {
    const i = road.step(k, 0), along = k * road.spacing;
    if ((isOn && !isOn(i)) || (on === "land" && [road.tunnel, road.bridge].some((part) => part && along > part[0] && along < part[1]))) {
      before = -1;
      continue;
    }
    const points = profile(i, i * road.spacing), first = positions.length / 3;
    for (const [across, lift] of points) {
      const { x, y, z } = road.at(i * road.spacing, across);
      positions.push(x, (on === "road" ? Math.min(y, under(x, z)) : ground.heightAt(x, z)) + lift, z);
      place.push(along, across, road.half[i]);
    }
    if (before >= 0) for (let j = 0; j < points.length - 1; j++) {
      const a = before + j, b = a + 1, c = first + j, d = c + 1;
      index.push(a, b, d, a, d, c);
    }
    before = first;
  }
  return { positions: new Float32Array(positions), index: new Uint32Array(index), place: new Float32Array(place) };
}

const ROAD_LIFT = 0.02;

export const roadShape = (ground: Ground, road: Road): Shape =>
  stripShape(ground, road, {
    on: "road",
    profile: (i) => {
      const points = [-1, -0.75, -0.4, 0, 0.4, 0.75, 1].map((share): [number, number] => [share * road.half[i], ROAD_LIFT]);
      if (road.kind !== "track") return points;
      // A race track goes on beyond its white lines, and its edge goes down into the ground
      const wide = road.half[i] + VERGE;
      return [[-wide - 0.25, -0.2], [-wide, ROAD_LIFT], ...points, [wide, ROAD_LIFT], [wide + 0.25, -0.2]];
    },
  });

/** The bridge itself: what the road lies on, its two edges and its underside. */
export const deckShape = (ground: Ground, road: Road): Shape => {
  const [from, to] = road.bridge!;
  return stripShape(ground, road, {
    on: "road", isOn: (i) => i * road.spacing > from - 16 && i * road.spacing < to + 16,
    profile: (i) => { const wide = road.half[i] + 1.05; return [[-6, -2.9], [-wide, -1.3], [-wide, 0], [-wide + 1.2, 0], [wide - 1.2, 0], [wide, 0], [wide, -1.3], [6, -2.9], [-6, -2.9]]; },
  });
};

/** The level ground beside a road. It goes on from the asphalt at the same height and with the same lean, out to
 * behind the barriers, as at a real circuit: whoever runs wide rolls out, without a step. */
export const runOffShape = (ground: Ground, road: Road, side: 0 | 1): Shape => {
  const sign = side ? 1 : -1, edge = road.kind === "track" ? VERGE : 0;
  // Where another road or a paved area lies, it goes down under it
  const isTaken = (along: number, across: number) => {
    const { x, z } = road.at(along, across);
    if (ground.outsidePads(x, z) < 1) return true;
    return ground.roads.some((other) => {
      const spot = other === road ? null : other.find(x, z);
      return spot && Math.abs(spot.across) < spot.half + (other.kind === "track" ? VERGE : 0) - 0.1;
    });
  };
  return stripShape(ground, road, {
    on: "land",
    profile: (i, along) => {
      const from = road.half[i] + edge, to = road.half[i] + runOff(road, i, side), points: [number, number][] = [];
      for (const share of [0, 0.06, 0.2, 0.4, 0.6, 0.8, 1]) {
        const across = sign * (from - 0.1 + (to - from) * share);
        points.push([across, isTaken(along, across) ? -0.3 : 0.012]);
      }
      points.push([sign * (to + 1.2), -0.25]);
      return side ? points : points.reverse();
    },
  });
};

export const kerbShape = (ground: Ground, road: Road, side: 0 | 1): Shape => {
  const sign = side ? 1 : -1;
  return stripShape(ground, road, {
    on: "road", isOn: (i) => road.kerb[side][i] > 0.1,
    profile: (i) => {
      const high = Math.min(1, road.kerb[side][i] * 1.5);
      const points = [[-0.02, 0.02], [0.25, 0.028], [0.6, 0.034], [0.95, 0.03], [1.12, 0.012]].map(([out, lift]): [number, number] => [sign * (road.half[i] + out), ROAD_LIFT + (lift - 0.02) * high]);
      return side ? points : points.reverse();
    },
  });
};

export const gravelShape = (ground: Ground, road: Road, side: 0 | 1): Shape => {
  const sign = side ? 1 : -1;
  return stripShape(ground, road, {
    on: "land", isOn: (i) => road.gravel[side][i] > 0.04,
    profile: (i) => {
      const { from, to } = road.trapAt(i, side);
      const points = Array.from({ length: 13 }, (_, k): [number, number] => [sign * (road.half[i] + from + ((to - from) * k) / 12), 0.03]);
      return side ? points : points.reverse();
    },
  });
};

/** side: 0 left of the road, 1 right of it. i: the road's sample beside it. */
export interface RailPost { x: number; y: number; z: number; heading: number; i: number; side: 0 | 1 }

/** The rails beside a track: lines of points, with gaps where there is a wall, another road or an open area. */
export function railLines(ground: Ground, road: Road): RailPost[][] {
  const lines: RailPost[][] = [];
  if (road.kind !== "track") return lines;
  const nearWall = (x: number, z: number) => (ground.place.walls ?? []).some(({ from: [ax, az], to: [bx, bz] }) => {
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t) < 4;
  });
  for (const side of [0, 1] as const) {
    let line: RailPost[] = [];
    const end = () => { if (line.length > 3) lines.push(line); line = []; };
    for (let k = 0; k <= road.count; k += 2) {
      const i = road.step(k, 0);
      const out = road.half[i] + 5.5 + 14 * road.gravel[side][i];
      const { x, z, heading } = road.at(i * road.spacing, side ? out : -out);
      const spot = road.find(x, z), other = ground.nearest(x, z, road);
      const isFree = ground.outsidePads(x, z) > 24
        // The other arm of a bend, or a road that joins here
        && (!spot || Math.abs(spot.across) > out - 1.2)
        && (!other || Math.abs(other.across) - other.half > 9)
        && !nearWall(x, z);
      if (isFree) line.push({ x, y: ground.heightAt(x, z), z, heading, i, side });
      else end();
    }
    end();
  }
  return lines;
}

/** Where the traffic cones stand on the open area: a slalom and a circle. */
export function conePlaces(ground: Ground): { x: number; z: number }[] {
  const pad = ground.place.pads[0];
  if (!pad) return [];
  const slalom = Array.from({ length: 7 }, (_, i) => ({ x: pad.x + 60 - i * 14, z: pad.z + pad.deep / 2 - 14 }));
  const circle = Array.from({ length: 14 }, (_, i) => ({ x: pad.x - 42 + Math.sin((i / 14) * 2 * Math.PI) * 9, z: pad.z - 8 + Math.cos((i / 14) * 2 * Math.PI) * 9 }));
  return [...slalom, ...circle];
}
