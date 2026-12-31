// What stands along the roads in the north: guard rails where it goes down, the bridge, signs, rocks at the foot of
// the cliffs, and the houses at the beach. Blender made the models (models/drive/wild/models.py).

import { BRIDGE, ISLANDS, SEA, beachAt, inlandAt, noise } from "./coast.ts";
import { dice } from "./forest.ts";
import type { Ground } from "./ground.ts";
import type { Road } from "./roads.ts";
import type { Solid, Thing } from "./trackside.ts";

const PIECE = 4; // metres, the length of a piece of rail
const STEEP = 0.17; // a rail is needed where it goes down more than this for each metre beside the road
const MEDIAN = 11.4; // a road with more than this to each side has a barrier in its middle

interface At { x: number; y: number; z: number }
/** Words on a board: its place, which way it faces, and its size. */
export interface Sign { text: string; x: number; y: number; z: number; heading: number; wide: number; high: number; look: "blue" | "brown" }

/** Something long from one place to another. */
export function between(model: string, a: At, b: At, piece = PIECE): Thing {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, flat = Math.hypot(dx, dz);
  return { model, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, heading: Math.atan2(dx, dz), climb: Math.atan2(dy, flat), long: Math.hypot(flat, dy) / piece };
}

export function furnishWild(ground: Ground): { things: Thing[]; solids: Solid[]; signs: Sign[] } {
  const things: Thing[] = [], solids: Solid[] = [], signs: Sign[] = [], roll = dice(41);
  const [highway, coast, pass] = ["highway", "coast", "pass"].map((id) => ground.roads.find((road) => road.id === id));
  if (!highway || !coast || !pass) return { things, solids, signs };
  const hold = ({ x, y, z, heading, climb = 0, long = 1 }: Thing, high: number, wide: number) => solids.push({ x, y: y + high / 2 - 0.2, z, heading, climb, size: { x: wide, y: high + 0.4, z: long * PIECE + 0.1 } });

  // ── rails and posts ────────────────────────────────────────────────────────
  for (const road of [highway, coast, pass]) for (const side of [-1, 1]) {
    const out = (along: number) => road.half[road.step(Math.round(along / road.spacing), 0)];
    const count = Math.floor(road.length / PIECE), needs = Array.from({ length: count }, (_, k) => {
      const along = (k + 0.5) * PIECE, half = out(along), y = road.at(along).y;
      return isOnBridge(road, along) || [9, 16, 27].some((far) => { const { x, z } = road.at(along, side * (half + far)); return y - ground.landAt(x, z) > STEEP * far; });
    });
    // It starts before the danger, and small gaps are closed
    const isRailed = needs.map((_, k) => needs.slice(Math.max(0, k - 4), k + 5).some(Boolean));
    const place = (along: number, extra: number) => { const { x, z, heading } = road.at(along, side * (out(along) + extra)); return { x, y: ground.heightAt(x, z), z, heading }; };
    for (let k = 0; k < count; k++) {
      const [from, to] = [k * PIECE, (k + 1) * PIECE], middle = place(from + PIECE / 2, 1.1), other = ground.nearest(middle.x, middle.z, road);
      const isTaken = (other && Math.abs(other.across) - other.half < 6) || ground.outsidePads(middle.x, middle.z) < 4 || (ground.city && ground.city.outside(middle.x, middle.z) < 12);
      if (isRailed[k] && !isTaken) {
        const isDeck = isOnBridge(road, from) && isOnBridge(road, to), isWall = road === pass && !isDeck;
        const [a, b] = [place(from, isDeck ? 0.75 : 1.1), place(to, isDeck ? 0.75 : 1.1)], rail = between(isDeck ? "parapet" : isWall ? "stonewall" : "guard", ...(side < 0 ? [b, a] : [a, b]) as [At, At]);
        things.push(rail);
        hold(rail, isDeck ? 1.3 : 0.85, isDeck || isWall ? 0.4 : 0.2);
      } else if (!isTaken && k % (road === highway ? 12 : 7) === 3) {
        const { x, y, z, heading } = place(from, 1.3);
        things.push({ model: "marker", x, y, z, heading: side > 0 ? heading + Math.PI : heading, loose: { wide: 0.14, high: 1, deep: 0.14, mass: 4 } });
      }
    }
  }

  // Between the two ways of the highway
  for (let along = 26; along < highway.length; along += PIECE) {
    if (highway.half[highway.step(Math.round((along + 2 * PIECE) / highway.spacing), 0)] < MEDIAN) break;
    const block = between("median", highway.at(along), highway.at(along + PIECE));
    things.push(block);
    hold(block, 0.95, 0.5);
  }

  // ── bends ──────────────────────────────────────────────────────────────────
  // Boards with arrows on the outside of tight bends. They face whoever comes along
  for (const road of [coast, pass]) for (let i = 10; i < road.count - 10; i += 5) {
    const curve = road.curve[i], bend = Math.abs(curve);
    if (bend < 1 / 75 || (bend < 1 / 30 && i % 10)) continue;
    const side = curve > 0 ? 1 : -1;
    for (const way of [0, Math.PI]) {
      const along = i * road.spacing, { x, z, heading } = road.at(along, side * (road.half[i] + 2.2));
      if (ground.outsidePads(x, z) < 6 || (way && i % 10)) continue;
      // Driving there it bends to the left when it curves up, and the other way round on the way back
      things.push({ model: (curve > 0) === (way === 0) ? "arrow-left" : "arrow-right", x, y: ground.heightAt(x, z), z, heading: heading + Math.PI + way + side * (way ? -0.3 : 0.3), loose: { wide: 0.8, high: 1.6, deep: 0.1, mass: 18 } });
    }
  }

  // ── the bridge ─────────────────────────────────────────────────────────────
  const [from, to] = BRIDGE, TOWERS = [from + (to - from) * 0.27, from + (to - from) * 0.73];
  for (const along of TOWERS) {
    const { x, y, z, heading } = highway.at(along);
    things.push({ model: "pylon", x, y, z, heading });
    for (const side of [-1, 1]) for (const way of [-1, 1]) for (let k = 0; k < 7; k++) {
      const foot = highway.at(along + way * (13 + k * 11.5), side * 13.15), head = highway.at(along + way * 0.7, side * (2.4 + (6 - k) * 0.15));
      things.push(between("cable", { ...foot, y: foot.y + 0.4 }, { ...head, y: y + 25 + k * 3.4 }));
    }
  }
  for (const along of [from + 6, to - 6]) { const { x, y, z, heading } = highway.at(along); things.push({ model: "pier", x, y, z, heading }); }

  // ── signs ──────────────────────────────────────────────────────────────────
  const gantry = (along: number, way: 1 | -1, words: string) => {
    const { x, y, z, heading } = highway.at(along), facing = heading + (way > 0 ? Math.PI : 0);
    things.push({ model: "gantry-wide", x, y, z, heading: facing });
    const right = highway.at(along, way * 6.4);
    signs.push({ text: words, x: right.x + Math.sin(facing) * 0.36, y: y + 7.1, z: right.z + Math.cos(facing) * 0.36, heading: facing, wide: 8.6, high: 2.5, look: "blue" });
  };
  gantry(150, 1, "COAST ROAD|BAY BRIDGE");
  gantry(1130, 1, "OCEAN BEACH|MOUNTAIN PASS");
  gantry(1790, -1, "CITY CENTRE|BAY BRIDGE");
  gantry(420, -1, "CITY CENTRE|CIRCUIT");
  const board = (road: Road, along: number, way: 1 | -1, words: string) => {
    const i = road.step(Math.round(along / road.spacing), 0), { x, z, heading } = road.at(along, way * (road.half[i] + 3.4)), y = ground.heightAt(x, z), facing = heading + (way > 0 ? Math.PI : 0) - way * 0.1;
    things.push({ model: "board", x, y, z, heading: facing, loose: { wide: 2.6, high: 2.5, deep: 0.12, mass: 45 } });
    signs.push({ text: words, x: x + Math.sin(facing) * 0.075, y: y + 1.85, z: z + Math.cos(facing) * 0.075, heading: facing, wide: 2.7, high: 1.15, look: "brown" });
  };
  board(coast, 470, 1, "OCEAN BEACH");
  board(coast, 1200, -1, "OCEAN BEACH");
  board(coast, 60, 1, "LIGHTHOUSE POINT");
  board(pass, 60, 1, "MOUNTAIN PASS|10 % UPHILL");
  board(pass, pass.length - 90, -1, "MOUNTAIN PASS|OCEAN BEACH");
  board(pass, 1180, 1, "4 HAIRPIN BENDS");
  board(coast, coast.length - 40, -1, "BAY BRIDGE|CITY");

  // ── the shore ──────────────────────────────────────────────────────────────
  const free = (x: number, z: number) => { const road = ground.nearest(x, z); return !road || Math.abs(road.across) - road.half > 7; };
  /** From the land to the water. */
  const outwards = (x: number, z: number) => Math.atan2(inlandAt(x - 5, z) - inlandAt(x + 5, z), inlandAt(x, z - 5) - inlandAt(x, z + 5));
  /** A cliff of rock, sunk so far that only its upper part stands out of the slope behind it. */
  const crag = (x: number, z: number, y: number, [a, b, c]: number[], heading: number, size = 1) => things.push({ model: `crag${Math.floor(c * 3)}`, x, y, z, heading: heading + (c - 0.5) * 0.9, long: size * (0.8 + 0.5 * a), wide: size * (0.8 + 0.7 * b) });
  for (const [cx, cz, wide] of ISLANDS) for (let k = 0; k < 9; k++) {
    const turn = (k + roll() * 0.7) * 0.7, out = wide * (0.35 + 0.5 * roll()), x = cx + Math.sin(turn) * out, z = cz + Math.cos(turn) * out * 0.75;
    crag(x, z, Math.max(ground.landAt(x, z), SEA) - 13 - 3 * roll(), [roll(), roll(), roll()], turn, 0.7 + wide / 60);
  }
  for (let z = -2280; z < -1170; z += 11) for (let x = -780; x < 2460; x += 11) {
    const px = x + (roll() - 0.5) * 9, pz = z + (roll() - 0.5) * 9, [a, b, c] = [roll(), roll(), roll()], inland = inlandAt(px, pz);
    if (inland < -62 || inland > 20 || ground.deckAt(px, pz) !== null) continue;
    const beach = beachAt(px), isBeach = beach > 0.35, y = ground.landAt(px, pz);
    // Single stacks that the sea has left standing
    if (inland < -34) { if (!isBeach && beach < 0.05 && z < -1850 && a < 0.022) crag(px, pz, SEA - 6 - 5 * b, [b, c, c], b * 6.28, 1 + b); continue; }
    if (isBeach ? a > 0.012 : a > (inland > 3 ? 0.62 : inland > -12 ? 0.5 : 0.09)) continue;
    // Broken rock along the foot of the cliffs, single ones further out
    if (!isBeach && inland > 2 && b < 0.55) { if (inland < 15) crag(px, pz, Math.max(y - 14, SEA - 5) - 5 * b, [a, b, c], outwards(px, pz)); }
    else things.push({ model: `boulder${Math.floor(c * 4)}`, x: px, y: inland > 3 ? y - 1.1 : Math.max(y, SEA - 2.2) - 0.4, z: pz, heading: b * 6.28, long: 0.7 + 1.5 * a, wide: 0.7 + 1.5 * a });
  }
  // Loose rocks on the mountain
  for (let k = 0; k < 900; k++) {
    const x = -760 + roll() * 1500, z = -1560 + roll() * 640, [a, b, c] = [roll(), roll(), roll()], y = ground.landAt(x, z);
    if (y < 40 + a * 70 || !free(x, z) || ground.outsidePads(x, z) < 12) continue;
    const size = 0.35 + 1.1 * b * b, road = ground.nearest(x, z);
    things.push({ model: `boulder${Math.floor(c * 4)}`, x, y: y - 0.45 * size, z, heading: a * 6.28, long: size, wide: size });
    if (road && Math.abs(road.across) - road.half < 40) solids.push({ x, y: y + 0.4 * size, z, heading: a * 6.28, climb: 0, size: { x: 2.6 * size, y: 2.2 * size, z: 2.4 * size } });
  }

  // ── at the beach ───────────────────────────────────────────────────────────
  const stand = (model: string, x: number, z: number, heading: number, more: Partial<Thing> = {}, down = 0) => things.push({ model, x, y: ground.heightAt(x, z) - down, z, heading, ...more });
  const NORTH = Math.PI;
  for (let k = 0; k < 9; k++) {
    // Houses in a row behind the road, their fronts to the sea
    const x = 712 + k * 15.5 + (k > 4 ? 6 : 0), spot = coast.find(x, -1735);
    if (!spot) continue;
    const { x: px, z: pz, heading } = coast.at(spot.along, -(spot.half + 15.5 + 1.5 * noise(x, 3, 9))), facing = heading - Math.PI / 2 + Math.PI;
    stand(`cottage${k % 3}`, px, pz, facing, { tint: ["#f2ede2", "#e9c9a8", "#dfe6e4", "#f0dca8", "#e6b7a0"][(k * 2) % 5] });
    solids.push({ x: px - Math.sin(facing) * 4, y: ground.heightAt(px, pz) + 3, z: pz - Math.cos(facing) * 4, heading: facing, climb: 0, size: { x: 11, y: 7, z: 8 } });
  }
  for (let k = 0; k < 46; k++) {
    const x = 500 + roll() * 300, inland = 12 + roll() * 20, a = roll();
    let z = -1700;
    while (inlandAt(x, z) > inland && z > -1900) z -= 0.5;
    if (free(x, z)) stand(`parasol${Math.floor(a * 3)}`, x, z, NORTH + (a - 0.5) * 0.5, { loose: { wide: 1.6, high: 2.2, deep: 1.6, mass: 9 } });
  }
  stand("lookout", 610, -1766, NORTH);
  // A wooden pier with boats
  const JETTY = 24;
  let foot = -1740;
  while (inlandAt(792, foot) > 14) foot -= 1;
  for (let k = 0; k < JETTY; k++) things.push({ model: "jetty", x: 792, y: SEA + 1.7, z: foot - k * PIECE, heading: 0 });
  for (let k = 0; k < 7; k++) things.push({ model: `boat${k % 2}`, x: 792 + (k % 2 ? -6.4 : 6.4), y: SEA, z: foot - 46 - k * 7.4, heading: (k % 2 ? 1 : -1) * 1.5 + (roll() - 0.5) * 0.2 });
  // Sails further out
  for (const [x, z, heading] of [[560, -2060, 0.8], [1420, -2240, 2.2], [160, -2230, 4], [2050, -1840, 1.2], [780, -2420, 5.4]]) things.push({ model: "boat1", x, y: SEA, z, heading });

  // The lighthouse, on the point that reaches furthest out
  stand("lighthouse", 1177, -1990, NORTH, {}, 0.5);
  solids.push({ x: 1177, y: ground.heightAt(1177, -1990) + 5, z: -1990, heading: 0, climb: 0, size: { x: 7, y: 12, z: 7 } });
  return { things, solids, signs };
}

const isOnBridge = (road: Road, along: number) => !!road.bridge && along > road.bridge[0] - 14 && along < road.bridge[1] + 14;
