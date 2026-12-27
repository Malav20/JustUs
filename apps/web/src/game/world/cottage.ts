// Your cottage: the house on the island, and the room high above it that its door leads to.

import * as THREE from "three";
import { COTTAGE, ROOM } from "../rules/pastimes";
import { groundHeight } from "../rules/terrain";
import type { Builder } from "./builder";
import { DARK_WOOD, WOOD, fence, flowerPot, lampPost } from "./furniture";
import type { LandMaps } from "./maps";
import { buildHouse, type HouseStyle } from "./village";

const STYLE: HouseStyle = { width: 6.6, depth: 5.4, height: 3.2, rise: 2.8, wall: "#fff1dc", roof: "#c95f7c", door: "#5fa3a8", shutters: "#ffb7c5" };

/** A point given from the cottage's middle, with its front towards +z. */
function besideCottage(x: number, z: number): { x: number; z: number } {
  const [cos, sin] = [Math.cos(COTTAGE.yaw), Math.sin(COTTAGE.yaw)];
  return { x: COTTAGE.x + x * cos + z * sin, z: COTTAGE.z - x * sin + z * cos };
}

/** Where you stand to go in, and where you come out. */
export const COTTAGE_DOOR = besideCottage(0, STYLE.depth / 2 + 1.5);
export const ROOM_DOOR = { x: COTTAGE.x, z: COTTAGE.z + ROOM.depth / 2 - 0.9 };

export function buildCottage(b: Builder, maps: LandMaps) {
  const y = groundHeight(COTTAGE.x, COTTAGE.z);
  buildHouse(b, maps, COTTAGE.x, y, COTTAGE.z, COTTAGE.yaw, STYLE);
  b.at(COTTAGE.x, y, COTTAGE.z, COTTAGE.yaw, () => {
    // A heart over the door
    const heart = new THREE.Shape();
    heart.moveTo(0, -1).bezierCurveTo(-1.6, 0.2, -0.9, 1.25, 0, 0.5).bezierCurveTo(0.9, 1.25, 1.6, 0.2, 0, -1);
    b.shape(new THREE.ExtrudeGeometry(heart, { depth: 0.3, bevelEnabled: false, curveSegments: 7 }).scale(0.3, 0.3, 0.3), 0, 3.28, STYLE.depth / 2 + 0.02, "#e0455a");
    // A bench for two under the window
    b.box(2.1, 0.42, STYLE.depth / 2 + 0.75, 1.6, 0.08, 0.5, WOOD);
    for (const s of [-1, 1]) b.box(2.1 + s * 0.65, 0, STYLE.depth / 2 + 0.75, 0.1, 0.42, 0.44, DARK_WOOD);
    b.solid(2.1, STYLE.depth / 2 + 0.75, 1.6, 0.5, 0, 0.5);
  });
  const ground = (x: number, z: number, build: (px: number, py: number, pz: number) => void) => {
    const p = besideCottage(x, z);
    build(p.x, groundHeight(p.x, p.z), p.z);
  };
  ground(-1.5, STYLE.depth / 2 + 0.9, (x, py, z) => flowerPot(b, x, py, z, 1.2, 1));
  ground(-2.6, STYLE.depth / 2 + 0.8, (x, py, z) => flowerPot(b, x, py, z, 0.95, 4));
  ground(-2.6, STYLE.depth / 2 + 3.4, (x, py, z) => lampPost(b, x, py, z, 2.7));
  for (const [x, z, turn, length] of [[-3.6, 6.4, 0, 3.6], [3.6, 6.4, 0, 3.6], [-5.6, 3.8, Math.PI / 2, 5], [5.6, 3.8, Math.PI / 2, 5]]) {
    ground(x, z, (px, py, pz) => fence(b, px, py - 0.05, pz, COTTAGE.yaw + turn, length));
  }
  for (const [x, z, kind] of [[-4.5, 4.6, 0], [4.4, 5, 2], [-4.7, 1.6, 3], [4.8, 1.8, 1]]) ground(x, z, (px, py, pz) => flowerPot(b, px, py - 0.28, pz, 1.6, kind));
}

/** The room itself. Its own builder, so that snow never falls on this floor. */
export function buildRoom(b: Builder) {
  const { width: w, depth: d, height: h, y } = ROOM;
  b.at(COTTAGE.x, y, COTTAGE.z, 0, () => {
    const planks = 13;
    for (let i = 0; i < planks; i++) b.box(-w / 2 + ((i + 0.5) * w) / planks, -0.2, 0, w / planks - 0.02, 0.2, d, i % 2 ? "#c99a66" : "#bf8f5b");
    b.solid(0, 0, w + 1, d + 1, -0.5, 0);
    const wall = "#fbe9cf", rim = "#a87546";
    for (const s of [-1, 1]) {
      b.box(s * (w / 2 + 0.15), 0, 0, 0.3, h, d + 0.6, wall, { solid: true, of: "plaster" });
      b.box(0, 0, s * (d / 2 + 0.15), w + 0.6, h, 0.3, wall, { solid: true, of: "plaster" });
      b.box(s * (w / 2 - 0.02), 0, 0, 0.06, 0.24, d, rim);
      b.box(0, 0, s * (d / 2 - 0.02), w, 0.24, 0.06, rim);
      b.box(s * (w / 2 - 0.03), 1.32, 0, 0.05, 0.08, d, rim);
      b.box(0, 1.32, s * (d / 2 - 0.03), w, 0.08, 0.05, rim);
    }
    b.box(0, h, 0, w + 0.6, 0.2, d + 0.6, "#f3dcb8", { solid: true, of: "plaster" });
    for (let i = 0; i < 5; i++) b.box(-w / 2 + ((i + 0.5) * w) / 5, h - 0.28, 0, 0.26, 0.28, d, "#8a6140");

    // Windows on three sides, with curtains
    const window = (x: number, z: number, yaw: number) => b.at(x, 1.55, z, yaw, () => {
      b.box(0, 0, 0, 1.9, 1.7, 0.1, "#fffaf0");
      b.box(0, 0.12, 0.03, 1.64, 1.46, 0.08, "#a9dcf0", { glows: true });
      b.box(0, 0.12, 0.07, 0.07, 1.46, 0.06, "#fffaf0");
      b.box(0, 0.8, 0.07, 1.64, 0.07, 0.06, "#fffaf0");
      b.box(0, 1.76, 0.12, 2.6, 0.06, 0.06, rim);
      for (const s of [-1, 1]) b.box(s * 1.05, -0.08, 0.1, 0.42, 1.84, 0.1, "#ef9fb0", { of: "cloth" });
    });
    window(-3.1, -d / 2 + 0.03, 0);
    window(3.1, -d / 2 + 0.03, 0);
    window(-w / 2 + 0.03, 0.4, Math.PI / 2);
    window(w / 2 - 0.03, 0.4, -Math.PI / 2);

    // The way out, with a mat in front of it
    b.at(0, 0, d / 2 - 0.03, Math.PI, () => {
      b.box(0, 0, 0, 1.6, 2.5, 0.1, DARK_WOOD);
      b.box(0, 0.05, 0.05, 1.3, 2.3, 0.1, "#5fa3a8");
      b.ball(0.48, 1.2, 0.14, 0.07, "#e9c25b");
      b.box(0, 0, 0.95, 1.5, 0.03, 0.9, "#c9764f", { of: "straw" });
    });
    // A garland of hearts along the back wall
    for (let i = 0; i < 9; i++) b.ball((i - 4) * 0.62, 3.62 - 0.09 * (16 - (i - 4) ** 2) * 0.2, -d / 2 + 0.1, 0.09, i % 2 ? "#ef6f7a" : "#ffd25a", [1, 1, 0.5]);
  });
}
