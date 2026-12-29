// What stands along the roads: rails, walls, fences, tyres, boards and buildings. Blender made the models
// (models/drive/world/props.py). The picture, the physics and Blender's shadows all read this list.

import type { Ground } from "./ground.ts";
import type { Road } from "./roads.ts";
import type { RailPost } from "./shapes.ts";
import { TUBE } from "./tunnel.ts";

export interface Thing {
  model: string;
  x: number;
  y: number;
  z: number;
  /** Barriers turn their left side (+x) to the track, buildings their front (+z). */
  heading: number;
  /** How steeply it goes up, along its length. */
  climb?: number;
  /** How much longer than the model it is, and how much wider. */
  long?: number;
  wide?: number;
  /** Colours its walls. */
  tint?: string;
  /** A car can knock it over: its size and weight. */
  loose?: { wide: number; high: number; deep: number; mass: number };
}

/** A box that cars can't drive through. */
export interface Solid { x: number; y: number; z: number; heading: number; climb: number; size: { x: number; y: number; z: number } }

const PIECE = 4; // metres, the length of a piece of barrier
const HEIGHT: Record<string, number> = { rail: 1.05, wall: 3.6, "low-wall": 1.5 };

export function furnish(ground: Ground, rails: RailPost[][]): { things: Thing[]; solids: Solid[] } {
  const things: Thing[] = [], solids: Solid[] = [];
  /** A barrier from one point to the next. in: how far to move it towards the track. */
  const piece = (model: string, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, isLeft = false, inwards = 0): Thing => {
    const [from, to] = isLeft ? [b, a] : [a, b];
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, flat = Math.hypot(dx, dz), heading = Math.atan2(dx, dz);
    return { model, x: (a.x + b.x) / 2 + Math.cos(heading) * inwards, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 - Math.sin(heading) * inwards, heading, climb: Math.atan2(dy, flat), long: Math.hypot(flat, dy) / PIECE };
  };
  const block = ({ x, y, z, heading, climb = 0, long = 1 }: Thing, high: number, wide = 0.2) => solids.push({ x, y: y + high / 2 - 0.2, z, heading, climb, size: { x: wide, y: high + 0.4, z: long * PIECE + 0.1 } });

  // ── rails ──────────────────────────────────────────────────────────────────
  const road = ground.roads[0];
  let boards = 0;
  for (const line of rails) for (let k = 0; k < line.length - 1; k++) {
    const [a, b] = [line[k], line[k + 1]], isLeft = a.side === 0;
    const rail = piece("rail", a, b, isLeft);
    things.push(rail);
    const deep = road.gravel[a.side][a.i], isPost = k % 66 === 30;
    if (deep > 0.75) things.push(piece("tyres", a, b, isLeft, 0.62));
    const hasFence = deep > 0.4 && !isPost;
    if (hasFence) things.push(piece("fence", a, b, isLeft, -0.75));
    // People at the fence
    if (hasFence && k % 8 === 4) { const place = piece("fans0", a, b, isLeft, -2.9); things.push({ ...place, model: `fans${(k >> 3) % 2}`, y: ground.heightAt(place.x, place.z), heading: place.heading + Math.PI / 2, long: 1, climb: 0 }); }
    if (isPost) things.push({ ...piece("post", a, b, isLeft, -1.1), long: 1, climb: 0 });
    // Boards in groups of the same brand, on the outside of bends and at the ends of straights
    else if (deep > 0.15 && deep <= 0.75 || (deep <= 0.15 && k % 40 > 27 && Math.abs(road.curve[a.i]) < 1 / 300)) things.push(piece(`ad${Math.floor(boards++ / 3) % 6}`, a, b, isLeft, -0.35));
    block(rail, hasFence ? 3.4 : HEIGHT.rail, deep > 0.75 ? 1.3 : 0.2);
  }

  // ── walls ──────────────────────────────────────────────────────────────────
  for (const { from: [ax, az], to: [bx, bz], model } of ground.place.walls ?? []) {
    const count = Math.round(Math.hypot(bx - ax, bz - az) / PIECE);
    const at = (i: number) => { const x = ax + ((bx - ax) * i) / count, z = az + ((bz - az) * i) / count; return { x, y: ground.heightAt(x, z) - 0.03, z }; };
    for (let i = 0; i < count; i++) {
      const wall = piece(model, at(i), at(i + 1));
      things.push(wall);
      block(wall, HEIGHT[model], 0.5);
    }
  }

  // ── single things ──────────────────────────────────────────────────────────
  for (const { model, x, z, heading, solid } of ground.place.things ?? []) {
    const y = ground.heightAt(x, z);
    things.push({ model, x, y, z, heading });
    if (solid) solids.push({ x: x - Math.sin(heading) * solid.behind, y: y + solid.high / 2, z: z - Math.cos(heading) * solid.behind, heading, climb: 0, size: { x: solid.wide, y: solid.high, z: solid.deep } });
  }
  for (const { solid, ...thing } of ground.streetThings) {
    const { x, z, heading } = thing, y = ground.heightAt(x, z);
    things.push({ ...thing, y });
    if (solid) solids.push({ x: x - Math.sin(heading) * solid.behind, y: y + solid.high / 2, z: z - Math.cos(heading) * solid.behind, heading, climb: 0, size: { x: solid.wide, y: solid.high, z: solid.deep } });
  }

  // ── tunnels ────────────────────────────────────────────────────────────────
  for (const { road, from, to } of ground.tunnels) {
    // Their walls as boxes, which hold a fast car better than a thin skin
    for (let along = from; along < to; along += PIECE) for (const side of [-1, 1]) {
      const at = road.at(along + PIECE / 2, side * (TUBE.half + 0.5)), a = road.at(along), b = road.at(along + PIECE);
      solids.push({ x: at.x, y: (a.y + b.y) / 2 + TUBE.wall / 2, z: at.z, heading: at.heading, climb: Math.atan2(b.y - a.y, PIECE), size: { x: 1, y: TUBE.wall + 0.6, z: PIECE + 0.3 } });
    }
    for (const [along, turn] of [[from, Math.PI], [to, 0]]) {
      const { x, y, z, heading } = road.at(along);
      things.push({ model: "portal", x, y, z, heading: heading + turn });
      for (const side of [-1, 1]) {
        const wing = road.at(along + (turn ? 0.6 : -0.6), side * (TUBE.half + 5.6));
        solids.push({ x: wing.x, y: y + 4, z: wing.z, heading, climb: 0, size: { x: 10, y: 10, z: 1.2 } });
      }
    }
  }
  // Over the track: a bridge for people, and half a giant tyre
  for (const { model, along } of ground.place.over ?? []) {
    const at = road.at(along);
    things.push({ model, x: at.x, y: at.y, z: at.z, heading: at.heading });
  }
  for (const { along, side } of corners(road)) for (const metres of [150, 100, 50]) {
    const at = road.at(along - metres), half = road.half[road.step(Math.round((along - metres) / road.spacing), 0)] + 3.4;
    const { x, z } = road.at(along - metres, side ? half : -half);
    // Its front looks back along the track
    things.push({ model: `m${metres}`, x, y: ground.heightAt(x, z), z, heading: at.heading + Math.PI / 2 });
  }
  return { things, solids };
}

/** Bends that need hard braking after a fast stretch: where they start, and which side is outside. */
export function corners(road: Road): { along: number; side: 0 | 1 }[] {
  const found: { along: number; side: 0 | 1 }[] = [], calm = Math.round(170 / road.spacing);
  for (let i = 0; i < road.count; i++) {
    const curve = road.curve[i];
    if (Math.abs(curve) < 1 / 95) continue;
    let isFast = true;
    for (let k = 12; k < calm && isFast; k++) isFast = Math.abs(road.curve[road.step(i, -k)]) < 1 / 170;
    if (isFast && !found.some(({ along }) => Math.abs(along - i * road.spacing) < 60)) found.push({ along: i * road.spacing, side: curve > 0 ? 1 : 0 });
  }
  return found;
}
