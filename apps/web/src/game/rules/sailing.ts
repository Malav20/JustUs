// The boat between the islands: where it lies, how it sails, and how it never runs aground.

import type { LandId } from "./terrain.ts";
import { groundHeight } from "./terrain.ts";

export interface Dock {
  land: LandId;
  /** Where the boat lies along the pier, and which way it turns to leave. */
  x: number;
  z: number;
  heading: number;
  leaving: number;
  /** Where you stand on the pier. */
  deck: { x: number; y: number; z: number };
  name: string;
}

export const DOCKS: Dock[] = [
  { land: "home", x: 3, z: 147.2, heading: 0, leaving: -0.6, deck: { x: 4.9, y: 1.45, z: 147.2 }, name: "your harbour" },
  { land: "shore", x: 3.2, z: 384, heading: Math.PI, leaving: Math.PI - 0.6, deck: { x: 1.2, y: 1.45, z: 384 }, name: "Bramble's harbour" },
];

/** Buoys with a bell and a light mark the way over. */
export const BUOYS = [{ x: -7, z: 192 }, { x: 12, z: 258 }, { x: -6, z: 336 }];

/** Places in the boat, from its middle: whoever steers sits at the back, the next one at the bow. */
export const SEATS: { x: number; z: number }[] = [{ x: 0, z: -1.62 }, { x: 0, z: 1.55 }, { x: -0.55, z: -0.3 }, { x: 0.55, z: -0.3 }];

export const FULL_SAIL = 12; // metres a second
const BACKWARDS = 1.6;
const HULL = 2.4; // how far bow and stern are from the middle
export const LEAST_DEPTH = 1;

export interface Vessel {
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** How far the sail is up, from 0 to 1. Below 0 it goes backwards. */
  sail: number;
  /** How full of water, from 0 to 1. */
  water: number;
}

export interface Helm {
  /** Each from -1 to 1: more or less sail, and to the left or right. */
  sail: number;
  turn: number;
}

const isDeepAt = (x: number, z: number) => groundHeight(x, z) < -LEAST_DEPTH;

/** Whether the whole hull has water under it. */
export function isAfloat({ x, z, heading }: { x: number; z: number; heading: number }): boolean {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  return [-HULL, -HULL / 2, 0, HULL / 2, HULL].every((along) => isDeepAt(x + sin * along, z + cos * along));
}

const EDGE = { left: -215, right: 215, top: -205, bottom: 690 };
const SOFT = 30;

/** How far beyond the sea you can sail in, from 0 to 1, and the way back. */
export function strayed(x: number, z: number): { share: number; back: number } {
  const over = Math.max(EDGE.left - x, x - EDGE.right, EDGE.top - z, z - EDGE.bottom, 0);
  return { share: Math.min(1, over / SOFT), back: Math.atan2(-x, 240 - z) };
}

const between = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/**
 * One step of sailing. push moves the hull out of piers and rocks. Returns how hard it bumped,
 * from 0 to 1.
 */
export function sail(boat: Vessel, helm: Helm, dt: number, push: (x: number, z: number, heading: number) => [number, number] = (x, z) => [x, z]): number {
  boat.sail = Math.max(-0.25, Math.min(1, boat.sail + helm.sail * dt * 0.9));
  // Letting go near nothing stops the boat for good
  if (!helm.sail && Math.abs(boat.sail) < 0.06) boat.sail = 0;
  const heavy = 1 - 0.55 * boat.water;
  const wanted = (boat.sail >= 0 ? boat.sail * FULL_SAIL : (boat.sail / 0.25) * BACKWARDS) * heavy;
  const change = (wanted < boat.speed ? (helm.sail < 0 ? 5.5 : 2.6) : 3.4) * dt;
  boat.speed += Math.max(-change, Math.min(change, wanted - boat.speed));

  const away = strayed(boat.x, boat.z);
  let turning = -helm.turn * 0.95 * Math.min(1, 0.3 + Math.abs(boat.speed) / 4.5) * (boat.speed < -0.2 ? -1 : 1);
  if (away.share > 0) turning += Math.max(-1, Math.min(1, between(boat.heading, away.back))) * 1.6 * away.share;

  const before = { x: boat.x, z: boat.z, heading: boat.heading };
  const heading = boat.heading + turning * dt;
  // Beyond the edge there is no wind to go farther, only back
  const isLeaving = Math.cos(between(heading, away.back)) * boat.speed < 0;
  const step = boat.speed * dt * (isLeaving ? 1 - away.share : 1);
  let x = boat.x + Math.sin(heading) * step, z = boat.z + Math.cos(heading) * step;
  const wish = { x, z };
  [x, z] = push(x, z, heading);
  // In the shallows it slides along to where it is deeper
  for (let i = 0; i < 10 && !isAfloat({ x, z, heading }); i++) {
    const slopeX = groundHeight(x + 2, z) - groundHeight(x - 2, z), slopeZ = groundHeight(x, z + 2) - groundHeight(x, z - 2);
    const steep = Math.hypot(slopeX, slopeZ);
    if (steep < 1e-4) break;
    x -= (slopeX / steep) * 0.12;
    z -= (slopeZ / steep) * 0.12;
  }
  const isFine = isAfloat({ x, z, heading }) && Math.hypot(...minus(push(x, z, heading), [x, z])) < 0.05;
  Object.assign(boat, isFine ? { x, z, heading } : before);
  const lost = isFine ? Math.hypot(x - wish.x, z - wish.z) / Math.max(1e-6, Math.abs(boat.speed) * dt) : 1;
  const bump = Math.abs(boat.speed) > 0.4 ? Math.min(1, lost) : 0;
  if (bump > 0.25) boat.speed *= Math.exp(-5 * bump * dt);
  return bump;
}

const minus = ([ax, az]: [number, number], [bx, bz]: [number, number]): [number, number] => [ax - bx, az - bz];

/** The dock that you can tie up at from here, or -1. */
export function dockNear(x: number, z: number, reach = 7): number {
  return DOCKS.findIndex((dock) => Math.hypot(dock.x - x, dock.z - z) < reach);
}

export const LEAK_S = 75; // until it is full, if nobody bails
export const BAIL = 0.22;
