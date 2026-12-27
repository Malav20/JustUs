// The harbour of Bramble's island: houses round a small square, and a pier that looks to your island.

import * as THREE from "three";
import { HARBOUR_HEIGHT, SHORE_PLACES, SHORE_SPOTS } from "../../rules/shore";
import { groundHeight } from "../../rules/terrain";
import type { Builder } from "../builder";
import { DARK_WOOD, STONE, WOOD, barrel, bench, crate, fence, flowerPot, flowers, lampPost, signpost } from "../furniture";
import type { LandMaps } from "../maps";
import { buildHouse, cratesToRoof, type HouseStyle } from "../village";

export const DECK = 1.45;
const BONE = "#fff4e0";

const HOUSES: (HouseStyle & { angle: number; distance: number })[] = [
  { angle: 126, distance: 17, width: 6.6, depth: 5.4, height: 3.3, rise: 2.7, wall: "#fbe3c0", roof: "#3f8f94", door: "#d9713f", shutters: "#3f8f94" },
  { angle: 52, distance: 17.2, width: 7, depth: 5.6, height: 3.6, rise: 2.6, wall: "#f7cfae", roof: "#4a76a8", door: "#fff0d8", shutters: "#4a76a8" },
  { angle: 171, distance: 16.6, width: 6.2, depth: 5.2, height: 3.8, rise: 2.5, wall: "#fff0d8", roof: "#2f7f86", door: "#c9493f", shutters: "#e0a03c" },
  { angle: 13, distance: 17, width: 6.4, depth: 5.4, height: 3.3, rise: 2.8, wall: "#f3d9a8", roof: "#6f86b8", door: "#3d6f8c", shutters: "#fff4e0" },
];

/** A bone, lying across. */
function bone(b: Builder, x: number, y: number, z: number, length: number, yaw = 0) {
  b.at(x, y, z, yaw, () => {
    const thick = length * 0.13;
    b.box(0, -thick / 2, 0, length * 0.8, thick, thick, BONE);
    for (const s of [-1, 1]) for (const up of [-1, 1]) b.ball(s * length * 0.42, up * thick * 0.75, 0, thick * 0.85, BONE);
  });
}

export function buildHarbour(b: Builder, maps: LandMaps) {
  const { x: cx, z: cz } = SHORE_PLACES.harbour;
  const y = HARBOUR_HEIGHT;
  HOUSES.forEach((house, i) => {
    const a = (house.angle * Math.PI) / 180;
    const [x, z] = [cx + Math.cos(a) * house.distance, cz + Math.sin(a) * house.distance];
    const yaw = Math.atan2(cx - x, cz - z);
    buildHouse(b, maps, x, y, z, yaw, house);
    b.at(x, y, z, yaw, () => {
      const s = i % 2 ? 1 : -1;
      cratesToRoof(b, house, s);
      bone(b, 0, 3.12, house.depth / 2 + 0.14, 1.1);
      flowerPot(b, -1.35, 0, house.depth / 2 + 0.75, 1.1, i + 1);
      flowerPot(b, 1.35, 0, house.depth / 2 + 0.75, 1.1, i + 3);
      kennel(b, -s * (house.width / 2 + 1.7), house.depth / 2 - 1.1, house.roof, house.door);
      b.tube(-s * (house.width / 2 + 0.7), 0, house.depth / 2 + 0.7, 0.3, 0.24, 0.16, house.shutters, {}, 12); // a bowl
      b.tube(-s * (house.width / 2 + 0.7), 0.1, house.depth / 2 + 0.7, 0.2, 0.2, 0.07, "#8a5a34", {}, 12);
    });
  });

  statue(b, cx, y, cz);
  const lamps = 7;
  for (let i = 0; i < lamps; i++) {
    // The circle is open to the north, towards the sea
    const at = (k: number, height: number): [number, number, number] => {
      const turn = -Math.PI / 2 + 0.55 + (k / (lamps - 1)) * (Math.PI * 2 - 1.1);
      return [cx + Math.cos(turn) * 9.4, y + height, cz + Math.sin(turn) * 9.4];
    };
    const [x, , z] = at(i, 0);
    lampPost(b, x, y, z, 3.7);
    if (i < lamps - 1) b.bunting(at(i, 3.9), at(i + 1, 3.9), i % 2 ? ["#3f8f94", "#fff4ea", "#f2b45a"] : ["#4a76a8", "#fff4ea", "#e8735a"]);
  }
  for (const turn of [0.75, 2.4]) bench(b, cx + Math.cos(turn) * 6, y, cz + Math.sin(turn) * 6, Math.atan2(-Math.cos(turn), -Math.sin(turn)), "#7fb0b4");
  signpost(b, cx + 3.4, y, cz + 8.6, [{ yaw: 0, color: "#f2b45a" }, { yaw: 2.2, color: "#3f8f94" }, { yaw: Math.PI, color: "#fff4e0" }]);
  mailbox(b);

  // Fish drying on a rack, and a heap of rope beside the pier
  b.at(cx + 8.4, y, cz - 9.4, 0.5, () => {
    for (const s of [-1, 1]) b.box(s * 1.3, 0, 0, 0.12, 2, 0.12, DARK_WOOD, { solid: true });
    b.box(0, 1.85, 0, 2.9, 0.08, 0.08, DARK_WOOD);
    for (let i = 0; i < 6; i++) b.ball(-1 + i * 0.4, 1.45, 0, 0.15, ["#8fb8cc", "#c9a07a"][i % 2], [0.45, 1.5, 0.35]);
  });
  for (let i = 0; i < 3; i++) b.shape(new THREE.TorusGeometry(0.42 - i * 0.05, 0.08, 6, 18).rotateX(Math.PI / 2), cx - 3.6, y + 0.08 + i * 0.14, cz - 11.4, "#d8bd8a");
  crate(b, cx - 5.2, y, cz - 11, 0.3);
  crate(b, cx - 5.1, y + 1, cz - 11, -0.2, 0.75);
  barrel(b, cx - 6.3, y, cz - 10.4);
  barrel(b, cx + 5, y, cz - 11.2);
  fence(b, cx - 12.6, groundHeight(cx - 12.6, cz - 10.4) - 0.05, cz - 10.4, -0.45, 5.2);
  fence(b, cx + 13.8, groundHeight(cx + 13.8, cz - 10) - 0.05, cz - 10, 0.45, 5.2);
}

/** A little house for a very little dog. */
function kennel(b: Builder, x: number, z: number, roof: string, door: string) {
  b.at(x, 0, z, 0, () => {
    b.box(0, 0, 0, 1.3, 0.95, 1.5, "#d9a566", { solid: true });
    b.gable(0, 0.95, 0, 1.5, 1.3, 0.55, "#d9a566");
    for (const s of [-1, 1]) b.box(0, 1.13, s * 0.42, 1.75, 0.09, 1.02, roof, { pitch: s * 0.7 });
    b.tube(0, 0.28, 0.74, 0.32, 0.32, 0.06, "#3a2a22", { pitch: Math.PI / 2 }, 16);
    b.box(0, 0, 0.76, 0.64, 0.32, 0.05, "#3a2a22");
    b.box(0, 0.8, 0.79, 0.62, 0.14, 0.04, door);
  });
}

/** A stone dog who sits and looks across the sea, with a lantern that waits. */
function statue(b: Builder, x: number, y: number, z: number) {
  const stone = "#c9bfa9";
  b.at(x, y, z, Math.PI, () => {
    b.tube(0, 0, 0, 2.3, 2.3, 0.28, STONE, { solid: true }, 20);
    b.tube(0, 0.28, 0, 1.75, 1.75, 0.28, "#a89f8f", { solid: true }, 20);
    b.tube(0, 0.56, 0, 1.05, 0.95, 0.9, STONE, { solid: true }, 14);
    b.at(0, 1.46, -0.1, 0, () => {
      b.ball(0, 0.5, -0.32, 0.52, stone, [0.92, 0.95, 1.05]); // haunches
      b.ball(0, 0.92, 0.02, 0.44, stone, [0.9, 1.35, 0.85], { pitch: 0.28 }); // chest
      for (const s of [-1, 1]) {
        b.tube(s * 0.2, 0, 0.32, 0.12, 0.1, 0.95, stone, {}, 8);
        b.ball(s * 0.2, 0.06, 0.4, 0.15, stone, [0.9, 0.6, 1.3]);
        b.ball(s * 0.42, 0.14, -0.05, 0.2, stone, [0.7, 0.8, 1.7]);
        b.ball(s * 0.3, 1.6, 0.05, 0.2, "#b8ad95", [0.4, 1.5, 0.8], { roll: s * 0.25 }); // ears
      }
      b.ball(0, 1.62, 0.16, 0.34, stone);
      b.ball(0, 1.54, 0.46, 0.18, stone, [0.9, 0.75, 1.3]);
      b.ball(0, 1.6, 0.68, 0.06, "#6d6558");
      b.ball(0, 0.35, -0.95, 0.14, stone, [0.8, 0.8, 2.6], { pitch: 0.5 }); // tail
      b.shape(new THREE.TorusGeometry(0.33, 0.07, 7, 20).rotateX(Math.PI / 2 - 0.25), 0, 1.3, 0.1, "#c9493f");
      b.box(0.02, 0.98, 0.5, 0.16, 0.34, 0.06, "#c9493f", { pitch: -0.2 });
    });
    b.post(0, -0.1, 0.62, 1.46, 3.6);
    // The lantern at his feet
    b.box(0.78, 0.56, 1.05, 0.3, 0.06, 0.3, "#3d4450");
    b.box(0.78, 0.62, 1.05, 0.24, 0.34, 0.24, "#fff1c9", { glows: true });
    b.tube(0.78, 0.96, 1.05, 0.25, 0.04, 0.16, "#3d4450", { yaw: Math.PI / 4 }, 4);
    b.lamp(0.78, 0.82, 1.05, 6);
    for (let i = 0; i < 10; i++) {
      const a = 0.9 + (i / 9) * (Math.PI * 2 - 1.8) - Math.PI / 2 + Math.PI;
      flowers(b, Math.cos(a) * 1.98, 0.36, Math.sin(a) * 1.98, 0.2, i);
    }
  });
}

/** Bramble's red mailbox, with a bone for a flag. */
function mailbox(b: Builder) {
  const { x, z } = SHORE_SPOTS.mailbox;
  b.at(x, groundHeight(x, z), z, 0.9, () => {
    b.box(0, 0, 0, 0.13, 1.05, 0.13, DARK_WOOD);
    b.box(0, 1.02, 0, 0.42, 0.3, 0.72, "#d9483b");
    b.shape(new THREE.CylinderGeometry(0.21, 0.21, 0.72, 14, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), 0, 1.32, 0, "#e2574a");
    b.box(0, 1.06, 0.37, 0.34, 0.36, 0.03, "#b93a30");
    b.ball(0, 1.24, 0.4, 0.035, "#f2c14e");
    bone(b, 0.27, 1.5, -0.1, 0.4, Math.PI / 2);
    b.post(0, 0, 0.22, 0, 1.5);
    flowers(b, 0.35, 0.12, 0.25, 0.22, 2);
    flowers(b, -0.35, 0.1, 0.1, 0.18, 4);
  });
}

/** Runs north into the sea. The boat docks on its east side, so that side has no lamps. */
export function buildPier(b: Builder) {
  const { x } = SHORE_PLACES.pier;
  const [from, to] = [404.4, 374.6];
  let plank = 0;
  for (let at = from; at > to; at -= 0.42) b.box(x, DECK - 0.1, at, 3.3, 0.1, 0.38, plank++ % 3 ? "#b9a07c" : "#a98f6b");
  b.solid(x, (from + to) / 2, 3.3, from - to + 0.4, DECK - 0.3, DECK);
  b.box(x, DECK - 0.1, 372.75, 8, 0.1, 4.5, "#b39873");
  for (let i = 0; i < 10; i++) b.box(x - 3.6 + i * 0.8, DECK, 372.75, 0.05, 0.012, 4.5, "#8f7552");
  b.solid(x, 372.75, 8, 4.5, DECK - 0.3, DECK);
  // Two steps up from the square
  b.box(x, HARBOUR_HEIGHT - 0.32, 405.2, 3.3, 0.12, 1.3, "#b9a07c", { solid: true });
  b.box(x, DECK + 0.2, 404.2, 3.3, 0.12, 0.9, "#a98f6b", { solid: true });
  for (let at = 402; at > 372; at -= 4) {
    for (const s of [-1, 1]) {
      const isBerth = s > 0 && at > 379 && at < 389; // nothing in the way of whoever steps ashore
      b.tube(x + s * 1.6, -6.4, at, 0.17, 0.17, DECK + (isBerth ? 6.3 : 6.85), "#6a5a48", {}, 8);
    }
  }
  for (const px of [-3.8, 3.8]) for (const pz of [370.8, 374.7]) b.tube(x + px, -6.4, pz, 0.2, 0.2, DECK + 6.8, "#6a5a48", {}, 8);
  for (const s of [-1, 1]) b.shape(new THREE.TorusGeometry(0.27, 0.05, 6, 14).rotateX(Math.PI / 2), x + 1.6 * s, DECK + 0.2, 390, "#e6d3a8");
  lampPost(b, x - 1.45, DECK, 402.6, 2.6);
  lampPost(b, x - 1.45, DECK, 390.6, 2.6);
  lampPost(b, x - 3.6, DECK, 374.3, 2.6);
  crate(b, x - 3.3, DECK, 372.6, 0.2);
  barrel(b, x + 3.4, DECK, 374.3);
  bench(b, x - 1.4, DECK, 374.35, Math.PI, "#7fb0b4");
  bone(b, x, DECK + 3.05, 404.6, 1.9);
  for (const s of [-1, 1]) b.box(x + s * 1.75, DECK - 0.4, 404.6, 0.16, 3.6, 0.16, DARK_WOOD, { solid: true });
  b.box(x, DECK + 2.6, 404.6, 3.7, 0.16, 0.16, DARK_WOOD);
  b.box(x, DECK + 2.76, 404.6, 0.06, 0.26, 0.06, DARK_WOOD);
  // A low step on each side, to climb out of the water
  b.box(x - 2.2, 0.35, 396.5, 1.2, 0.12, 2.2, "#a9834f", { solid: true });
  b.box(x + 2.2, 0.35, 396.5, 1.2, 0.12, 2.2, "#a9834f", { solid: true });
  b.box(x - 1.95, 0.9, 396.5, 0.7, 0.12, 1.6, WOOD, { solid: true });
  b.box(x + 1.95, 0.9, 396.5, 0.7, 0.12, 1.6, WOOD, { solid: true });
}
