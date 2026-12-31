// What the houses are made of: walls with windows and doors in them, and tiled roofs.

import * as THREE from "three";
import { realLook } from "./mode";
import { STUFF, type Shell } from "./shell";

export const tone = (color: string, light = 1) => new THREE.Color(color).multiplyScalar(light);

export interface Opening { x: number; y: number; w: number; h: number; isDoor?: boolean }

/** The colours of one house. */
export interface Paints { wall: THREE.Color; shutters: THREE.Color; door: THREE.Color }

export const WHITE = tone("#fbf4e6", 1.5), BLUE = tone("#33608f"), STONE = tone("#d9cdb8", 1.25), WOOD = tone("#5a3c26");
const FRAME = tone("#e9e2d2");
export const VILLA_PAINTS: Paints = { wall: WHITE, shutters: BLUE, door: tone("#6b4428") };

/** A wall that looks to +z, from the floor up. Openings are cut out, and get frames, panes and shutters. */
export function wall(s: Shell, w: number, h: number, openings: Opening[], random: () => number, paints: Paints = VILLA_PAINTS) {
  const { wall: WALL, shutters, door } = paints, reveal = WALL.clone().multiplyScalar(0.7);
  const cuts = (edges: number[]) => [...new Set(edges)].sort((a, b) => a - b);
  const xs = cuts([-w / 2, w / 2, ...openings.flatMap((o) => [o.x - o.w / 2, o.x + o.w / 2])]);
  const ys = cuts([0, h, ...openings.flatMap((o) => [o.y, o.y + o.h])]);
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let j = 0; j + 1 < ys.length; j++) {
      const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
      if (openings.some((o) => Math.abs(x - o.x) < o.w / 2 && y > o.y && y < o.y + o.h)) continue;
      s.face([[xs[i], ys[j], 0], [xs[i + 1], ys[j], 0], [xs[i + 1], ys[j + 1], 0], [xs[i], ys[j + 1], 0]], STUFF.plaster, WALL, h, 0);
    }
  }
  for (const { x, y, w: ow, h: oh, isDoor } of openings) {
    const r = ow / 2, deep = 0.3, top = y + oh, spring = isDoor ? top - r : top;
    // The outline of the opening, from the lower right over the top to the lower left
    const arch = isDoor ? Array.from({ length: 13 }, (_, k): [number, number] => [x + r * Math.cos((k / 12) * Math.PI), spring + r * Math.sin((k / 12) * Math.PI)]) : [[x + r, top], [x - r, top]] as [number, number][];
    const line = [[x + r, y], ...arch, [x - r, y]] as [number, number][];
    for (let k = 0; k + 1 < line.length; k++) {
      const [a, b] = [line[k], line[k + 1]];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.001) s.face([[a[0], a[1], 0], [a[0], a[1], -deep], [b[0], b[1], -deep], [b[0], b[1], 0]], STUFF.plaster, reveal);
    }
    if (isDoor) {
      for (let k = 0; k < 12; k++) {
        const corner = k < 6 ? x + r : x - r, [a, b] = [arch[k], arch[k + 1]];
        s.face([[corner, top, 0], [b[0], b[1], 0], [a[0], a[1], 0]], STUFF.plaster, WALL, h, 0);
        if (k === 5) s.face([[x + r, top, 0], [x - r, top, 0], [b[0], b[1], 0]], STUFF.plaster, WALL, h, 0);
        // Wedge-shaped stones over the door
        const out = (p: [number, number], by: number): [number, number, number] => [x + (p[0] - x) * by, spring + (p[1] - spring) * by, 0.05];
        s.face([out(a, 1), out(a, 1.24), out(b, 1.24), out(b, 1)], STUFF.cliff, tone("#e6dcc8", 1.3 + 0.3 * random()));
      }
      for (const side of [-1, 1]) for (let k = 0; k < 5; k++) s.box(x + side * (r + 0.1), y + (k + 0.5) * ((spring - y) / 5), 0.01, 0.2 + 0.05 * (k % 2), (spring - y) / 5 - 0.012, 0.1, STUFF.cliff, tone("#e6dcc8", 1.3 + 0.3 * random()));
      // An unbroken backing behind the planks prevents seeing through the house.
      s.box(x, y + oh / 2, -deep - 0.045, ow + 0.03, oh + 0.02, 0.04, STUFF.paint, tone("#201914"));
      for (const height of [0.34, 1.52]) {
        s.box(x, y + height, -deep + 0.048, ow - 0.06, 0.085, 0.024, STUFF.paint, door.clone().multiplyScalar(0.65));
      }
      for (let k = 0; k < 8; k++) s.box(x - r + ((k + 0.5) * ow) / 8, y + oh / 2, -deep, ow / 8 - 0.012, oh, 0.07, STUFF.paint, door.clone().multiplyScalar(0.75 + 0.4 * random()));
      s.box(x, y + 0.05, 0.1, ow + 0.5, 0.12, 0.6, STUFF.cliff, STONE);
      s.box(x + r * 0.55, y + 1.05, -deep + 0.07, 0.06, 0.14, 0.08, STUFF.paint, tone("#2b2622"));
      continue;
    }
    const z = -deep + 0.06, bar = 0.065;
    s.face([[x - r, y, z - 0.03], [x + r, y, z - 0.03], [x + r, top, z - 0.03], [x - r, top, z - 0.03]], STUFF.glass, tone("#1c2126"));
    for (const [bx, by, bw, bh] of [[x, y + bar / 2, ow, bar], [x, top - bar / 2, ow, bar], [x - r + bar / 2, y + oh / 2, bar, oh], [x + r - bar / 2, y + oh / 2, bar, oh], [x, y + oh / 2, bar * 1.2, oh], [x - r / 2, y + oh * 0.35, r, 0.03], [x + r / 2, y + oh * 0.35, r, 0.03], [x - r / 2, y + oh * 0.68, r, 0.03], [x + r / 2, y + oh * 0.68, r, 0.03]]) {
      s.box(bx, by, z, bw, bh, 0.05, STUFF.paint, FRAME);
    }
    s.box(x, y - 0.045, 0.06, ow + 0.26, 0.09, 0.26, STUFF.cliff, STONE);
    for (const side of [-1, 1]) {
      // Hinged at the edge of the window, never quite flat against the wall
      const wide = r * 0.98, high = oh + 0.06, ajar = 0.04 + random() * 0.2, paint = shutters.clone().multiplyScalar(0.85 + random() * 0.3);
      s.within(new THREE.Matrix4().makeTranslation(x + side * (r + 0.015), y - 0.03, 0.05).multiply(new THREE.Matrix4().makeRotationY(-side * ajar)), () => {
        const middle = (side * wide) / 2;
        if (realLook.isLight) {
          s.box(middle, high / 2, 0, wide, high, 0.045, STUFF.paint, paint);
          return;
        }
        for (const e of [0.035, wide - 0.035]) s.box(side * e, high / 2, 0, 0.07, high, 0.045, STUFF.paint, paint);
        for (const e of [0.05, high * 0.5, high - 0.05]) s.box(middle, e, 0, wide - 0.14, 0.1, 0.045, STUFF.paint, paint);
        const slats = Math.round(high / 0.085);
        for (let k = 0; k < slats; k++) {
          const v = 0.1 + ((k + 0.5) / slats) * (high - 0.2), half = wide / 2 - 0.07;
          s.face([[middle - half, v - 0.045, 0.02], [middle + half, v - 0.045, 0.02], [middle + half, v + 0.03, -0.018], [middle - half, v + 0.03, -0.018]], STUFF.paint, paint);
        }
        s.face([[middle + wide / 2, 0, -0.022], [middle - wide / 2, 0, -0.022], [middle - wide / 2, high, -0.022], [middle + wide / 2, high, -0.022]], STUFF.paint, paint);
      });
    }
  }
}

/** Four slopes over a rectangle, with the ridge along x. */
export function roof(s: Shell, x: number, z: number, w: number, d: number, y: number, random: () => number) {
  const over = 0.62, steep = 0.42, W = w / 2 + over, D = d / 2 + over, top = y + D * steep, r = Math.max(0.02, W - D), low = y - 0.03;
  const red = tone("#fff0e4", 0.92);
  const [a, b, c, e]: Corner[] = [[x - W, low, z + D], [x + W, low, z + D], [x + W, low, z - D], [x - W, low, z - D]];
  const f: Corner = [x - r, top, z], g: Corner = [x + r, top, z];
  s.face([a, b, g, f], STUFF.roof, red);
  s.face([c, e, f, g], STUFF.roof, red);
  s.face([b, c, g], STUFF.roof, red);
  s.face([e, a, f], STUFF.roof, red);
  // Boards below, and the edge
  s.face([[x - W, low - 0.1, z - D], [x + W, low - 0.1, z - D], [x + W, low - 0.1, z + D], [x - W, low - 0.1, z + D]], STUFF.paint, tone("#8a6a4a", 0.6));
  for (const [p, q] of [[a, b], [b, c], [c, e], [e, a]]) s.face([[p[0], low - 0.1, p[2]], [q[0], low - 0.1, q[2]], q, p], STUFF.paint, WOOD);
  for (const [p, q] of [[a, b], [b, c], [c, e], [e, a]]) eaves(s, p, q, steep, over, random);
  for (const [p, q] of [[a, f], [e, f], [b, g], [c, g], [f, g]] as [Corner, Corner][]) ridge(s, p, q, random);
}

type Corner = [number, number, number];
const clay = (random: () => number) => tone(["#ffd9c2", "#f2b795", "#e8a884", "#ffe6d2"][Math.floor(random() * 4)], 0.8 + random() * 0.3);

/** The lowest row of tiles, with brackets under it. The roof goes up on the left of the way from p to q. */
function eaves(s: Shell, p: Corner, q: Corner, steep: number, over: number, random: () => number) {
  const low = p[1], long = Math.hypot(q[0] - p[0], q[2] - p[2]), ox = (q[2] - p[2]) / long, oz = -(q[0] - p[0]) / long; // ox, oz: inwards
  const wide = realLook.isLight ? 0.47 : 0.235, count = Math.round(long / wide);
  for (let k = 0; k < count; k++) {
    const t = (k + 0.5) / count, px = p[0] + (q[0] - p[0]) * t, pz = p[2] + (q[2] - p[2]) * t;
    s.tile([px - ox * 0.07, low - 0.015, pz - oz * 0.07], [px + ox * 0.36, low + 0.36 * steep + 0.012, pz + oz * 0.36], wide * 0.39, clay(random));
  }
  for (let k = 1; k < long / 0.75; k++) {
    const t = (k * 0.75) / long, px = p[0] + (q[0] - p[0]) * t + ox * over * 0.5, pz = p[2] + (q[2] - p[2]) * t + oz * over * 0.5;
    s.box(px, low - 0.16 + over * 0.2 * Math.max(0, steep - 0.42), pz, Math.abs(ox) > 0.5 ? over : 0.1, 0.13, Math.abs(oz) > 0.5 ? over : 0.1, STUFF.paint, WOOD);
  }
}

/** Tiles laid over an edge where two slopes meet. */
function ridge(s: Shell, p: Corner, q: Corner, random: () => number) {
  const long = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), count = Math.max(1, Math.round(long / 0.36));
  const at = (t: number): Corner => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + 0.02, p[2] + (q[2] - p[2]) * t];
  for (let k = 0; k < count; k++) s.tile(at(k / count - 0.004), at((k + 1.12) / count), 0.125, clay(random));
}

/** Two slopes with the ridge along x: the walls below go up to it at both ends. */
export function saddle(s: Shell, w: number, d: number, y: number, rise: number, over: number, tint: THREE.Color, random: () => number) {
  const steep = rise / (d / 2), W = w / 2 + over * 0.7, D = d / 2 + over, top = y + rise + 0.1, low = top - D * steep;
  const a: Corner = [-W, low, D], b: Corner = [W, low, D], c: Corner = [W, low, -D], e: Corner = [-W, low, -D], f: Corner = [-W, top, 0], g: Corner = [W, top, 0];
  s.face([a, b, g, f], STUFF.roof, tint);
  s.face([c, e, f, g], STUFF.roof, tint);
  const under = tone("#8a6a4a", 0.6), down = ([px, py, pz]: Corner): Corner => [px, py - 0.12, pz];
  s.face([down(b), down(a), down(f), down(g)], STUFF.paint, under);
  s.face([down(e), down(c), down(g), down(f)], STUFF.paint, under);
  for (const [p, q] of [[a, b], [c, e], [b, g], [g, c], [e, f], [f, a]]) s.face([down(p), down(q), q, p], STUFF.paint, WOOD);
  eaves(s, a, b, steep, over, random);
  eaves(s, c, e, steep, over, random);
  for (const [p, q] of [[a, f], [e, f], [b, g], [c, g], [f, g]]) ridge(s, p, q, random);
}

/** Where a wall ends under a saddle. It looks to +z. */
export function gable(s: Shell, w: number, h: number, rise: number, tint: THREE.Color) {
  s.face([[-w / 2, h, 0], [w / 2, h, 0], [0, h + rise, 0]], STUFF.plaster, tint, h + rise + 0.6, 0);
}

const turnedTo = (x: number, z: number, yaw: number) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);

/** A chimney with a little roof of its own. Its foot is at y. */
export function chimney(s: Shell, x: number, y: number, z: number, high: number, tint: THREE.Color) {
  s.within(new THREE.Matrix4().makeTranslation(x, y, z), () => {
    for (const [yaw, wide, away] of [[0, 1, 0.38], [Math.PI, 1, 0.38], [Math.PI / 2, 0.76, 0.5], [-Math.PI / 2, 0.76, 0.5]]) s.within(turnedTo(Math.sin(yaw) * away, Math.cos(yaw) * away, yaw), () => s.face([[-wide / 2, 0, 0], [wide / 2, 0, 0], [wide / 2, high, 0], [-wide / 2, high, 0]], STUFF.plaster, tint, high + 0.3, -2));
    s.box(0, high + 0.04, 0, 1.22, 0.1, 0.98, STUFF.cliff, STONE);
    for (const sx of [-0.4, 0.4]) for (const sz of [-0.28, 0.28]) s.box(sx, high + 0.2, sz, 0.16, 0.26, 0.16, STUFF.cliff, tone("#d8a184"));
    for (const side of [-1, 1]) s.face(side > 0 ? [[-0.62, high + 0.32, 0.5], [0.62, high + 0.32, 0.5], [0.62, high + 0.56, 0], [-0.62, high + 0.56, 0]] : [[0.62, high + 0.32, -0.5], [-0.62, high + 0.32, -0.5], [-0.62, high + 0.56, 0], [0.62, high + 0.56, 0]], STUFF.roof, tone("#fff0e4"));
    s.box(0, high + 0.32, 0, 1.2, 0.04, 0.96, STUFF.paint, WOOD);
  });
}
