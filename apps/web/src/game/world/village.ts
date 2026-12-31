// The village: houses round a square with a fountain, a small market, and the harbour.

import * as THREE from "three";
import { PLACES, VILLAGE_HEIGHT, groundHeight } from "../rules/terrain";
import type { Builder } from "./builder";
import { DARK_WOOD, STONE, WOOD, barrel, bench, crate, fence, flowerPot, flowers, lampPost, signpost } from "./furniture";
import type { LandMaps } from "./maps";

const OVERHANG = 0.55;

export interface HouseStyle {
  width: number;
  depth: number;
  height: number;
  rise: number;
  wall: string;
  roof: string;
  door: string;
  shutters: string;
}

const HOUSES: (HouseStyle & { angle: number; distance: number })[] = [
  { angle: 27, distance: 19.5, width: 7, depth: 5.6, height: 3.2, rise: 2.7, wall: "#f7e6c8", roof: "#cf6545", door: "#3f7f8c", shutters: "#5fa3a8" },
  { angle: 59, distance: 20, width: 6.2, depth: 5.4, height: 3.9, rise: 2.5, wall: "#f3c9b5", roof: "#8f5a4a", door: "#7a4a34", shutters: "#fff3e0" },
  { angle: 121, distance: 20, width: 6.4, depth: 5.6, height: 3.2, rise: 2.8, wall: "#cfe0dc", roof: "#d98a45", door: "#b5483c", shutters: "#f7f0e2" },
  { angle: 153, distance: 19.5, width: 7.2, depth: 5.4, height: 3.6, rise: 2.5, wall: "#fbefd9", roof: "#5f7fa0", door: "#e0a03c", shutters: "#5f7fa0" },
  { angle: 207, distance: 19.5, width: 6.6, depth: 5.6, height: 3.4, rise: 2.7, wall: "#f0d49a", roof: "#b9543f", door: "#4c7a4f", shutters: "#4c7a4f" },
  { angle: 239, distance: 20, width: 6.2, depth: 5.4, height: 4, rise: 2.4, wall: "#e8dff0", roof: "#6d5d8c", door: "#b5647c", shutters: "#b99ccb" },
  { angle: 301, distance: 20, width: 6.4, depth: 5.6, height: 3.3, rise: 2.7, wall: "#f8dcc0", roof: "#c9713f", door: "#456a94", shutters: "#456a94" },
  { angle: 333, distance: 19.5, width: 7, depth: 5.6, height: 3.6, rise: 2.6, wall: "#d9e6c8", roof: "#a34d3c", door: "#f0e2c4", shutters: "#7fa36a" },
];

/** Height of the lowest edge of a roof. */
const eavesOf = ({ depth, height, rise }: HouseStyle) => 0.25 + height - (OVERHANG * rise) / (depth / 2) + 0.16;

export function buildHouse(b: Builder, maps: LandMaps, x: number, y: number, z: number, yaw: number, style: HouseStyle) {
  const { width: w, depth: d, height: h, rise } = style;
  maps.clear(x, z, w + 1.3, d + 1.3, yaw);
  const draw = () => {
    b.box(0, -0.8, 0, w + 0.35, 1.05, d + 0.35, STONE, { solid: true, of: "masonry" });
    b.box(0, 0.25, 0, w, h, d, style.wall, { solid: true, of: "plaster" });
    const eaves = 0.25 + h;
    b.gable(0, eaves, 0, w, d, rise, style.wall, "plaster");
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box((sx * w) / 2, 0.25, (sz * d) / 2, 0.24, h, 0.24, DARK_WOOD);
    for (const sz of [-1, 1]) b.box(0, eaves - 0.2, (sz * d) / 2, w, 0.2, 0.14, DARK_WOOD);

    // Roof: two slopes with rows of tiles, sticking out over the walls
    const slope = rise / (d / 2);
    const over = OVERHANG;
    const length = Math.hypot(d / 2 + over, (d / 2 + over) * slope);
    const tilt = Math.atan(slope);
    const rows = 6;
    for (const s of [-1, 1]) {
      for (let i = 0; i < rows; i++) {
        const t = (i + 0.5) / rows;
        const out = (d / 2 + over) * t;
        b.box(0, eaves + rise - out * slope, s * out, w + 1, 0.15, length / rows + 0.09, i % 2 ? style.roof : shade(style.roof, 0.9), { pitch: s * (tilt - 0.06), of: "roof" });
      }
    }
    b.box(0, eaves + rise + 0.04, 0, w + 1.1, 0.2, 0.34, shade(style.roof, 0.8));
    const lowest = eaves - over * slope;
    b.solid(0, 0, w + 1, d + over * 2, lowest - 0.05, lowest + 0.16, 0, rise + over * slope + 0.1);

    // Chimney
    b.box(w * 0.28, eaves + rise * 0.35, -d * 0.18, 0.8, rise * 0.65 + 0.9, 0.8, "#b57a5e", { solid: true, of: "masonry" });
    b.box(w * 0.28, eaves + rise + 0.9, -d * 0.18, 0.98, 0.18, 0.98, "#8d5a45", { of: "stone" });

    door(b, d / 2, style.door);
    const side = w * 0.32;
    for (const sx of [-1, 1]) window(b, sx * side, 1.35, d / 2, 0, style.shutters, true, sx + 2);
    for (const sx of [-1, 1]) window(b, (sx * w) / 2, 1.35, 0, (sx * Math.PI) / 2, style.shutters, sx > 0, 3);
    window(b, 0, 1.35, -d / 2, Math.PI, style.shutters, false, 0);
    for (const sx of [-1, 1]) {
      b.at((sx * w) / 2, eaves + rise * 0.32, 0, (sx * Math.PI) / 2, () => {
        b.box(0, -0.36, 0.03, 0.72, 0.72, 0.1, DARK_WOOD);
        b.box(0, -0.28, 0.07, 0.56, 0.56, 0.06, "#8fc4d6", { glows: true });
      });
    }
  };
  b.at(x, y, z, yaw, () => {
    if (!b.masons) return draw();
    b.unseen(draw);
    b.masons.house(b.spot, style);
  });
}

export const shade = (color: string, by: number) => `#${new THREE.Color(color).multiplyScalar(by).getHexString()}`;

function door(b: Builder, front: number, color: string) {
  b.box(0, 0.25, front + 0.03, 1.5, 2.3, 0.14, DARK_WOOD);
  b.box(0, 0.25, front + 0.09, 1.2, 2.1, 0.1, color);
  b.box(0, 1.5, front + 0.13, 0.55, 0.5, 0.06, "#8fc4d6", { glows: true });
  b.ball(0.42, 1.2, front + 0.17, 0.07, "#e9c25b");
  b.box(0, 0, front + 0.6, 1.9, 0.22, 0.95, STONE, { solid: true });
  b.box(0, 2.7, front + 0.5, 2, 0.12, 1.15, color, { pitch: 0.28 });
}

function window(b: Builder, x: number, y: number, z: number, yaw: number, shutters: string, hasFlowers: boolean, kind: number) {
  b.at(x, y, z, yaw, () => {
    b.box(0, 0, 0.02, 1.16, 1.3, 0.12, "#fff8ea");
    b.box(0, 0.1, 0.06, 0.94, 1.1, 0.08, "#8fc4d6", { glows: true });
    b.box(0, 0.1, 0.09, 0.07, 1.1, 0.06, "#fff8ea");
    b.box(0, 0.62, 0.09, 0.94, 0.07, 0.06, "#fff8ea");
    for (const s of [-1, 1]) b.box(s * 0.84, 0.02, 0.05, 0.46, 1.26, 0.08, shutters);
    if (!hasFlowers) return;
    b.box(0, -0.22, 0.26, 1.2, 0.24, 0.36, WOOD);
    b.solid(0, 0.26, 1.2, 0.36, -0.22, 0.04);
    for (let i = 0; i < 3; i++) flowers(b, -0.38 + i * 0.38, 0.08, 0.27, 0.19, kind + i);
  });
}

/** Crates like stairs, from the back up to the front corner, where the roof is lowest. Returns where they stand. */
export function cratesToRoof(b: Builder, house: HouseStyle, side: number): number {
  const wall = side * (house.width / 2 + 0.88);
  const top = eavesOf(house) + 0.05;
  const steps = Math.ceil(top / 0.95);
  for (let k = 0; k < steps; k++) {
    const height = (top * (k + 1)) / steps;
    const pile = Math.max(1, Math.round(height));
    for (let c = 0; c < pile; c++) crate(b, wall + 0.04 * side * (c % 2), (c * height) / pile, house.depth / 2 + 0.42 - (steps - 1 - k) * 1.08, 0.06 * ((c + k) % 3) - 0.06, 1, height / pile);
  }
  return wall;
}

export function buildVillage(b: Builder, maps: LandMaps, carved = false) {
  const { x: cx, z: cz } = PLACES.village;
  const y = VILLAGE_HEIGHT;
  HOUSES.forEach((house, i) => {
    const a = (house.angle * Math.PI) / 180;
    const [x, z] = [cx + Math.cos(a) * house.distance, cz + Math.sin(a) * house.distance];
    const yaw = Math.atan2(cx - x, cz - z);
    buildHouse(b, maps, x, y, z, yaw, house);
    b.at(x, y, z, yaw, () => {
      const s = i % 2 ? 1 : -1;
      const wall = cratesToRoof(b, house, s);
      barrel(b, wall + s * 1.15, 0, house.depth / 2 + 0.2);
      flowerPot(b, -1.35, 0, house.depth / 2 + 0.75, 1.15, i);
      flowerPot(b, 1.35, 0, house.depth / 2 + 0.75, 1.15, i + 2);
      if (i % 2) fence(b, -s * (house.width / 2 + 2), 0, house.depth / 2 - 0.4, 0, 2.8);
    });
  });

  if (carved) {
    b.at(cx, y, cz, 0, () => {
      for (let i = 0; i < 32; i++) b.at(0, 0, 0, i * Math.PI / 16, () => b.solid(0, 2.35, 0.50, 0.43, 0, 0.62));
      b.post(0, 0, 0.43, 0, 1.29);
      b.post(0, 0, 1.045, 1.29, 1.61);
      b.post(0, 0, 0.21, 1.61, 2.34);
    });
  } else fountain(b, cx, y, cz);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const at = (turn: number, height: number): [number, number, number] => [cx + Math.cos(turn) * 10.6, y + height, cz + Math.sin(turn) * 10.6];
    const [x, , z] = at(a, 0);
    lampPost(b, x, y, z, 3.9);
    if (!carved) b.bunting(at(a, 4.1), at(a + Math.PI / 4, 4.1), i % 2 ? ["#ef6f7a", "#fff4ea", "#5fa3a8"] : ["#ffd25a", "#fff4ea", "#8fb56a"]);
  }
  for (const turn of [0.6, 2.3, 3.9, 5.5]) bench(b, cx + Math.cos(turn) * 5.6, y, cz + Math.sin(turn) * 5.6, Math.atan2(-Math.cos(turn), -Math.sin(turn)));
  stall(b, cx - 8.2, y, cz - 4.6, 1.05, ["#e4574c", "#fff4ea"], "fruit");
  stall(b, cx + 8, y, cz + 4.4, -2.0, ["#4f8fb0", "#fff4ea"], "fish");
  signpost(b, cx - 2.6, y, cz - 11.5, [{ yaw: 0, color: "#8fc4d6" }, { yaw: Math.PI, color: "#8fb56a" }, { yaw: Math.PI / 2, color: "#e4574c" }, { yaw: -Math.PI / 2, color: "#ffd25a" }]);
  harbour(b);
}

function fountain(b: Builder, x: number, y: number, z: number) {
  b.at(x, y, z, 0, () => {
    const sides = 12;
    for (let i = 0; i < sides; i++) {
      b.at(0, 0, 0, (i / sides) * Math.PI * 2, () => b.box(0, 0, 2.35, 1.32, 0.62, 0.42, STONE, { solid: true }));
    }
    b.tube(0, 0.02, 0, 2.25, 2.25, 0.3, "#62b8c4", {}, 24);
    b.tube(0, 0, 0, 0.45, 0.3, 1.3, STONE, {}, 10);
    b.tube(0, 1.3, 0, 0.35, 1.05, 0.3, STONE, {}, 16);
    b.tube(0, 1.52, 0, 0.92, 0.92, 0.09, "#7ccbd4", {}, 16);
    b.post(0, 0, 1.05, 1.3, 1.6);
    b.post(0, 0, 0.45, 0, 1.3);
    b.tube(0, 1.59, 0, 0.22, 0.16, 0.21, STONE, {}, 12);
    b.post(0, 0, 0.21, 1.6, 2.4);
    // A stone fish, for every cat's dreams
    b.ball(0, 2.02, 0, 0.34, "#cdbf9f", [0.55, 0.8, 1.25], { pitch: -0.9 });
    b.shape(new THREE.ConeGeometry(0.24, 0.42, 4).scale(0.35, 1, 1), 0, 2.32, 0.28, "#cdbf9f", { pitch: -2.47 });
  });
}

function stall(b: Builder, x: number, y: number, z: number, yaw: number, stripes: [string, string], goods: "fruit" | "fish") {
  b.at(x, y, z, yaw, () => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * 1.7, 0, sz * 0.75, 0.12, sz > 0 ? 2.15 : 2.55, 0.12, DARK_WOOD);
    b.box(0, 0, 0.35, 3.3, 0.95, 0.95, WOOD, { solid: true });
    for (let i = 0; i < 8; i++) b.box(-1.75 + i * 0.5, 2.28, 0.05, 0.5, 0.08, 2.25, stripes[i % 2], { pitch: 0.2, of: "cloth" });
    b.solid(0, 0.05, 4, 2.2, 2.2, 2.42);
    for (let i = 0; i < 3; i++) {
      b.box(-1.05 + i * 1.05, 0.95, 0.35, 0.92, 0.14, 0.8, "#d8b27c");
      for (let k = 0; k < 6; k++) {
        const [px, pz] = [-1.3 + i * 1.05 + (k % 3) * 0.26, 0.2 + Math.floor(k / 3) * 0.32];
        if (goods === "fruit") b.ball(px, 1.17, pz, 0.13, ["#e4483f", "#f2a93b", "#8fbf4d"][i]);
        else b.ball(px, 1.13, pz, 0.14, ["#8fb8cc", "#f29a7a", "#b9c4cc"][i], [0.5, 0.4, 1.15], { yaw: 0.2 });
      }
    }
  });
  crate(b, x + Math.cos(yaw) * 2.5, y, z - Math.sin(yaw) * 2.5, yaw + 0.2);
}

function harbour(b: Builder) {
  const { x, z } = PLACES.pier;
  const deck = 1.45;
  const [from, to] = [z + 2.5, z + 28];
  for (let at = from; at < to; at += 0.42) b.box(x, deck - 0.1, at, 3.3, 0.1, 0.38, (Math.round(at * 10) % 3) ? "#c09a6b" : "#b18a5c");
  b.solid(x, (from + to) / 2, 3.3, to - from + 0.4, deck - 0.3, deck);
  b.box(x, deck - 0.1, to + 1.4, 7.4, 0.1, 3.4, "#b9925f");
  b.solid(x, to + 1.4, 7.4, 3.4, deck - 0.3, deck);
  for (let at = from + 1.5; at < to + 3; at += 4) {
    for (const s of [-1, 1]) {
      const px = x + s * 1.6;
      b.tube(px, -5, at, 0.17, 0.17, deck + 5.45, DARK_WOOD, { solid: true }, 8);
      b.tube(px, deck + 0.34, at, 0.175, 0.175, 0.055, "#57504a", { of: "metal" });
    }
  }
  lampPost(b, x - 1.45, deck, from + 0.6, 2.6);
  lampPost(b, x + 1.45, deck, from + 12, 2.6);
  lampPost(b, x - 3.3, deck, to + 2.7, 2.6);
  crate(b, x + 2.9, deck, to + 0.5, 0.2);
  crate(b, x + 2.8, deck, to + 1.7, -0.15, 0.9);
  barrel(b, x - 3, deck, to + 0.4);
  bench(b, x, deck, to + 0.95, 0);
  // A low step on each side, to climb out of the water
  for (const s of [-1, 1]) b.box(x + s * 2.2, 0.35, from + 9, 1.2, 0.12, 2.4, "#a9834f", { solid: true });
  // Nets and floats on the shore
  const shore = groundHeight(x + 7, z);
  for (let i = 0; i < 4; i++) b.ball(x + 6 + i * 0.5, shore + 0.16, z + 0.4 * (i % 2), 0.2, ["#e4574c", "#ffd25a"][i % 2]);
}
