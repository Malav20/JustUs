// How the hot-air balloon flies: you steer it, it drifts after your wishes, keeps clear of what is
// tall, and comes down softly wherever there is room: on grass, on sand, on a roof or on the sea.

import { whereIs } from "./places.ts";
import { SHORE_PLACES } from "./shore.ts";
import { strayed } from "./sailing.ts";
import { STEP_UP, post, surfaceAt, toLocal, type Solid } from "./solids.ts";
import { PLACES as HOME_PLACES, groundHeight, keepNear } from "./terrain.ts";

export interface Craft {
  /** The floor of the basket. */
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  vz: number;
  /** In the air, and not standing somewhere. */
  isUp: boolean;
}

export interface Wish {
  /** Which way to go, in the world; its length is how fast, from 0 to 1. */
  x: number;
  z: number;
  /** 1 is up with the burner, -1 is down, 0 keeps the height. */
  up: number;
  /** Come down by itself, until it stands. */
  isLanding: boolean;
}

export type Below = "ground" | "water" | "roof";
/** What the basket would stand on here. */
export interface Rest {
  y: number;
  on: Below;
  /** How the ground rises towards +x and +z. */
  slopeX: number;
  slopeZ: number;
  /** Too steep or half over an edge: which way to slide. */
  slide: { x: number; z: number } | null;
}

/** All solids whose middle or edge may be within reach of here. */
export type Near = (x: number, z: number, reach: number) => readonly Solid[];

export const FULL_SPEED = 10; // metres a second
export const CEILING = 60;
const RISE = 4.4;
const SINK = 3.6;
const CLEAR = 1.4; // above whatever is below, while nobody wants to land
const BASKET = 1.5; // from its middle to a corner
const WIDE = 4.3; // the envelope at its widest
const TALL = 13.4;
const MOST_LEAN = 0.22;
const LOOK_S = 0.9;
/** The way back when it has drifted into something: metres a second. */
const PUSH = 6;

/** How far the balloon reaches out, up to this height above the floor of the basket. */
export function reachAt(height: number): number {
  if (height <= STEP_UP) return 0;
  return height < 3.5 ? BASKET : Math.min(WIDE, BASKET + (height - 3.5) * 0.6);
}

/** Trunks, poles and fences: nothing to stand on, so the basket comes down beside them. */
const isThin = ({ halfWidth, halfDepth }: Solid) => Math.min(halfWidth, halfDepth) < 0.35 || Math.max(halfWidth, halfDepth) < 0.7;
const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));

// The windmill turns its sails here. For paws they are no solid
const SAILS = post(HOME_PLACES.windmill.x, HOME_PLACES.windmill.z, 5, 3, 13);

function nearby(near: Near, x: number, z: number): Solid[] {
  const list = near(x, z, WIDE + 1);
  return Math.hypot(SAILS.x - x, SAILS.z - z) < SAILS.radius + WIDE + 1 ? [...list, SAILS] : [...list];
}

function heightAt(list: readonly Solid[], x: number, z: number, y: number): { y: number; on: Below } {
  const ground = groundHeight(x, z);
  let best: { y: number; on: Below } = ground > 0 ? { y: ground, on: "ground" } : { y: 0, on: "water" };
  for (const solid of list) {
    if (isThin(solid)) continue;
    const [lx, lz] = toLocal(solid, x, z);
    const isOver = solid.radius ? Math.hypot(lx, lz) <= solid.radius : Math.abs(lx) <= solid.halfWidth && Math.abs(lz) <= solid.halfDepth;
    const top = isOver ? surfaceAt(solid, lz) : -Infinity;
    if (top > best.y && top <= y + STEP_UP) best = { y: top, on: top - ground > 0.8 || ground < 0 ? "roof" : "ground" };
  }
  return best;
}

const CORNERS = Array.from({ length: 8 }, (_, i) => ({ x: Math.sin((i * Math.PI) / 4), z: Math.cos((i * Math.PI) / 4) }));

/** What is below the basket when it hangs at this height. */
export function restAt(near: Near, x: number, z: number, y: number): Rest {
  const list = near(x, z, BASKET + 1);
  const middle = heightAt(list, x, z, y);
  const around = CORNERS.map((corner) => ({ ...corner, h: heightAt(list, x + corner.x * 1.3, z + corner.z * 1.3, y) }));
  const highest = around.reduce((best, { h }) => (h.y > best.y ? h : best), middle);
  const slopeX = around.reduce((sum, { x: cx, h }) => sum + cx * h.y, 0) / (4 * 1.3);
  const slopeZ = around.reduce((sum, { z: cz, h }) => sum + cz * h.y, 0) / (4 * 1.3);
  const step = highest.y - middle.y;
  const steep = Math.hypot(slopeX, slopeZ);
  const isUneven = step > (highest.on === "roof" ? 1.3 : 0.72) && steep > 0.05;
  return {
    // It leans with the ground, so that the basket stands on it and not in it
    y: middle.y + Math.max(0, step - MOST_LEAN * 1.3), on: highest.on, slopeX, slopeZ,
    slide: isUneven ? { x: -slopeX / steep, z: -slopeZ / steep } : null,
  };
}

/** How a balloon that stands here leans, forwards and sideways, as it looks this way. */
export function leanAt({ slopeX, slopeZ, on }: Rest, heading: number): { pitch: number; roll: number } {
  if (on === "water") return { pitch: 0, roll: 0 };
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const lean = (slope: number) => clamp(Math.atan(slope), MOST_LEAN);
  return { pitch: -lean(slopeX * sin + slopeZ * cos), roll: lean(slopeX * cos - slopeZ * sin) };
}

/** Out of everything that it touches at this height. deep is how far it is still in something firm. */
function keepClear(list: readonly Solid[], x: number, y: number, z: number): { x: number; z: number; softX: number; softZ: number; deep: number } {
  let [px, pz, softX, softZ, deep] = [0, 0, 0, 0, 0];
  for (const solid of list) {
    if (solid.bottom > y + TALL) continue;
    const thin = isThin(solid);
    const [lx, lz] = toLocal(solid, x + px, z + pz);
    const cx = clamp(lx, solid.halfWidth), cz = clamp(lz, solid.halfDepth);
    const height = surfaceAt(solid, cz) - y;
    if (height < (thin ? -0.5 : STEP_UP)) continue;
    const firm = thin ? BASKET : reachAt(height);
    let [dx, dz, away] = [lx - cx, lz - cz, 0];
    if (solid.radius) {
      [dx, dz] = [lx, lz];
      away = Math.hypot(lx, lz) - solid.radius;
    } else if (dx || dz) away = Math.hypot(dx, dz);
    else {
      // Inside: out through the nearest side
      const [outX, outZ] = [solid.halfWidth - Math.abs(lx), solid.halfDepth - Math.abs(lz)];
      [dx, dz, away] = outX < outZ ? [Math.sign(lx || 1), 0, -outX] : [0, Math.sign(lz || 1), -outZ];
    }
    const length = Math.hypot(dx, dz) || 1;
    const [cos, sin] = [Math.cos(solid.yaw), Math.sin(solid.yaw)];
    const [nx, nz] = dx || dz ? [(dx * cos + dz * sin) / length, (-dx * sin + dz * cos) / length] : [1, 0];
    if (away < firm) {
      px += nx * (firm - away);
      pz += nz * (firm - away);
      deep = Math.max(deep, firm - away);
    } else if (thin && away < reachAt(height)) {
      // Leaves only brush against it: it leans gently towards a clearing
      softX += nx * (reachAt(height) - away);
      softZ += nz * (reachAt(height) - away);
    }
  }
  return { x: px, z: pz, softX, softZ, deep };
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export interface Flown {
  /** What is below, as it is now. */
  rest: Rest;
  /** It has just touched down. */
  hasLanded: boolean;
  /** It is on its way down, but something is in the way. */
  isBlocked: boolean;
}

/** One step of flying. */
export function fly(craft: Craft, wish: Wish, dt: number, near: Near): Flown {
  const isSinking = wish.up < 0 || (wish.isLanding && wish.up <= 0);
  let rest = restAt(near, craft.x, craft.z, craft.y);
  if (!craft.isUp) {
    if (wish.up <= 0) return { rest, hasLanded: false, isBlocked: false };
    craft.isUp = true;
  }
  const height = craft.y - rest.y;

  // The wind takes it where you want, slowly near the ground
  const top = FULL_SPEED * (isSinking ? Math.max(0.2, Math.min(1, height / 12)) : Math.max(0.3, Math.min(1, height / 5)));
  const share = 1 - Math.exp(-dt / 1.1);
  const away = strayed(craft.x, craft.z);
  craft.vx += (wish.x * top * (1 - away.share) + Math.sin(away.back) * 14 * away.share - craft.vx) * share;
  craft.vz += (wish.z * top * (1 - away.share) + Math.cos(away.back) * 14 * away.share - craft.vz) * share;

  let up = wish.up > 0 ? Math.min(RISE * wish.up, (CEILING - craft.y) * 0.6) : isSinking ? -Math.min(SINK, 0.55 + 0.5 * Math.max(0, height)) : 0;
  if (!isSinking) {
    // Up over whatever comes next
    const ahead = restAt(near, craft.x + craft.vx * LOOK_S, craft.z + craft.vz * LOOK_S, craft.y + 6);
    const missing = Math.max(rest.y, ahead.y) + CLEAR - craft.y;
    if (missing > 0) up = Math.max(up, Math.min(RISE * 1.6, missing * 2.5));
  }
  craft.vy += (up - craft.vy) * (1 - Math.exp(-dt / (isSinking && height < 3 ? 0.25 : 0.55)));

  const before = { x: craft.x, y: craft.y, z: craft.z };
  let y = craft.y + craft.vy * dt;
  let x = craft.x + craft.vx * dt, z = craft.z + craft.vz * dt;
  const push = keepClear(nearby(near, x, z), x, y, z);
  const far = Math.hypot(push.x, push.z);
  if (far > 0) {
    const step = Math.min(1, (PUSH * dt) / far);
    x += push.x * step;
    z += push.z * step;
    // No farther into it
    const into = (craft.vx * push.x + craft.vz * push.z) / far;
    if (into < 0) {
      craft.vx -= (into * push.x) / far;
      craft.vz -= (into * push.z) / far;
    }
  }
  const soft = Math.hypot(push.softX, push.softZ);
  if (soft > 0) {
    const pace = (Math.min(1.2, soft * 0.8) / soft) * dt;
    x += push.softX * pace;
    z += push.softZ * pace;
  }
  const isBlocked = isSinking && push.deep > 0.3;
  if (isBlocked) {
    y = Math.max(y, before.y);
    craft.vy = Math.max(0, craft.vy);
  }

  rest = restAt(near, x, z, Math.max(y, before.y));
  if (rest.y > y + 1) {
    // A cliff right in front: stay before it, and go up
    [x, z] = [before.x, before.z];
    craft.vx = craft.vz = 0;
    rest = restAt(near, x, z, before.y);
    y = isSinking ? Math.max(rest.y, y) : before.y + RISE * dt;
  }
  let hasLanded = false;
  if (y <= rest.y + 0.02) {
    y = rest.y;
    // Down a slope that is too steep, for as long as it goes down
    const [sx, sz] = [x + (rest.slide?.x ?? 0) * 2.4 * dt, z + (rest.slide?.z ?? 0) * 2.4 * dt];
    const lower = restAt(near, sx, sz, y + 0.2);
    if (isSinking && rest.slide && lower.y < rest.y - 0.001) [x, y, z, rest] = [sx, lower.y > rest.y - 0.5 ? lower.y : y, sz, lower];
    else if (isSinking && !isBlocked) hasLanded = true;
    craft.vy = Math.max(0, craft.vy);
  }
  Object.assign(craft, { x, y, z });
  if (hasLanded) Object.assign(craft, { vx: 0, vy: 0, vz: 0, isUp: false });
  else if (Math.hypot(wish.x, wish.z) > 0.15 && Math.hypot(craft.vx, craft.vz) > 0.6) {
    // It turns slowly to where it goes, so that you see what is coming
    craft.heading += clamp(wrap(Math.atan2(craft.vx, craft.vz) - craft.heading) * 1.1, 0.7) * dt;
  }
  return { rest, hasLanded, isBlocked };
}

/** Whether you can get out here: not so far out at sea that nobody could swim back. */
export function canGetOut(x: number, z: number): boolean {
  if (groundHeight(x, z) > 0) return true;
  const [nx, nz] = keepNear(x, z);
  return Math.hypot(nx - x, nz - z) < 0.01;
}

/** Where to step down from a basket that stands: near this side, on whatever is about as high. */
export function stepDownAt({ x, y, z }: { x: number; y: number; z: number }, side: number, near: Near): { x: number; y: number; z: number } {
  let best = { x, y, z, cost: Infinity };
  for (let k = 0; k < 12; k++) {
    const angle = side + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6);
    const spot = { x: x + Math.sin(angle) * 2, z: z + Math.cos(angle) * 2 };
    const list = near(spot.x, spot.z, 1);
    const floor = heightAt(list, spot.x, spot.z, y);
    const isInside = list.some((solid) => {
      const [lx, lz] = toLocal(solid, spot.x, spot.z);
      const cx = clamp(lx, solid.halfWidth), cz = clamp(lz, solid.halfDepth);
      return Math.hypot(lx - cx, lz - cz) < 0.3 && surfaceAt(solid, cz) > floor.y + STEP_UP && solid.bottom < floor.y + 0.8;
    });
    const cost = Math.abs(floor.y - y) + (isInside ? 100 : 0) + k * 0.05;
    if (cost < best.cost) best = { ...spot, y: floor.y, cost };
  }
  return { x: best.x, y: best.y, z: best.z };
}

// ── what there is to see ────────────────────────────────────────────────────
interface View {
  x: number;
  z: number;
  reach: number;
  /** Said once in a flight, as you pass over it. */
  icon: string;
  text: string;
}

export const VIEWS: View[] = [
  { ...HOME_PLACES.hill, reach: 24, icon: "🌸", text: "The hill, with its cherry tree and the singing stones" },
  { ...HOME_PLACES.lighthouse, reach: 26, icon: "🗼", text: "Hello, lighthouse! From up here it looks like a toy" },
  { ...HOME_PLACES.village, reach: 26, icon: "🏘️", text: "Your village. Somebody down there is waving" },
  { x: -34, z: 52, reach: 14, icon: "🏡", text: "There's your cottage!" },
  { ...HOME_PLACES.beach, reach: 24, icon: "🏖️", text: "The beach. Those are your own footprints down there" },
  { ...HOME_PLACES.forest, reach: 30, icon: "🌲", text: "All those treetops, like a green sea" },
  { ...HOME_PLACES.pond, reach: 15, icon: "🪷", text: "The pond holds a small piece of the sky" },
  { ...HOME_PLACES.meadow, reach: 22, icon: "🌼", text: "The meadow, full of flowers" },
  { x: 0, z: 255, reach: 50, icon: "🌊", text: "All that sea, and none of it between you two" },
  { ...SHORE_PLACES.harbour, reach: 26, icon: "🏝️", text: "And there it is, the other shore" },
  { ...SHORE_PLACES.beacon, reach: 20, icon: "🔥", text: "Bramble's tower, looking out for you" },
  { ...SHORE_PLACES.tree, reach: 22, icon: "🌳", text: "The great tree. You could almost pick a leaf" },
  { ...SHORE_PLACES.lavender, reach: 16, icon: "🪻", text: "Smell that? Lavender, all the way up here" },
  { ...SHORE_PLACES.falls, reach: 20, icon: "💦", text: "The waterfall. You can hear it from here" },
  { ...SHORE_PLACES.camp, reach: 18, icon: "⛺", text: "Bramble's camp. The kettle is on" },
];

export const viewAt = (x: number, z: number): number => VIEWS.findIndex((view) => Math.hypot(view.x - x, view.z - z) < view.reach);

export function landedText(x: number, z: number, on: Below): { icon: string; text: string } {
  if (on === "water") return { icon: "💦", text: "Splash! Don't worry, the basket floats" };
  if (on === "roof") return { icon: "🏠", text: "You've landed on top of something! Mind the edge" };
  return { icon: "🎈", text: `A soft landing ${whereIs(x, 0, z)}` };
}

/** Which way each basket looks at its own place. */
export const PAD_HEADINGS = [2.4, 2.1];
/** So long until the sun has set and the first stars are out. */
export const EVENING_S = 170;

/** The time of day that you see: golden at first, the sunset over the sea, and the first stars. */
export function moodAt(share: number): number {
  const steps = [[0, 0.692], [0.3, 0.72], [0.75, 0.75], [1, 0.784]];
  const next = steps.findIndex(([at]) => at >= share);
  const i = next < 0 ? steps.length - 1 : Math.max(1, next);
  const [[a, from], [b, to]] = [steps[i - 1], steps[i]];
  return from + (to - from) * Math.max(0, Math.min(1, (share - a) / (b - a)));
}
