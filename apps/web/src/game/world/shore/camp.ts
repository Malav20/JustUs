// The camp in the middle of the island: seats in a wide ring. The fire itself is lit in play/campfire.ts.

import * as THREE from "three";
import { CAMP_HEIGHT, SHORE_PLACES } from "../../rules/shore";
import { groundHeight } from "../../rules/terrain";
import type { Builder } from "../builder";
import { DARK_WOOD, STONE, WOOD, lampPost, signpost } from "../furniture";

export function buildCamp(b: Builder) {
  const { x, z } = SHORE_PLACES.camp;
  b.at(x, CAMP_HEIGHT, z, 0, () => {
    for (let i = 0; i < 13; i++) {
      const turn = (i / 13) * Math.PI * 2;
      b.ball(Math.cos(turn) * 1.5, 0.07, Math.sin(turn) * 1.5, 0.2 + (i % 3) * 0.035, i % 2 ? STONE : "#9a978f", [1.1, 0.75, 1]);
    }
    // Between the paths, which come from the north, the west, the south and the east
    for (const [turn, length] of [[0.55, 2.3], [1.32, 1.8], [2.15, 2], [3.55, 2.4], [4.2, 1.7], [5.55, 2.1]]) {
      b.at(0, 0, 0, turn, () => {
        b.tube(0, 0.3 - length / 2, 3.7, 0.33, 0.31, length, WOOD, { roll: Math.PI / 2 }, 10);
        for (const s of [-1, 1]) b.tube(s * (length / 2 + 0.005), 0.29, 3.7, 0.29, 0.29, 0.02, "#e2c08e", { roll: Math.PI / 2 }, 10);
        b.solid(0, 3.7, length, 0.6, 0, 0.6);
      });
    }
    // Stumps for a table, and firewood under a little roof
    b.tube(-3.1, 0, 1.6, 0.42, 0.38, 0.45, DARK_WOOD, { solid: true }, 11);
    b.tube(-3.1, 0.45, 1.6, 0.34, 0.34, 0.015, "#e2c08e", {}, 11);
    b.at(5.6, 0, -4.2, -0.9, () => {
      for (const s of [-1, 1]) for (const e of [-1, 1]) b.box(s * 0.95, 0, e * 0.4, 0.1, e > 0 ? 1.25 : 1.5, 0.1, DARK_WOOD);
      b.box(0, 1.36, 0, 2.3, 0.08, 1.2, "#3d6f8c", { pitch: 0.24 });
      for (let row = 0; row < 3; row++) for (let i = 0; i < 6 - row; i++) b.tube(-0.68 + i * 0.27 + row * 0.13, 0.13 + row * 0.23 - 0.4, 0, 0.125, 0.125, 0.8, i % 2 ? WOOD : "#8a6240", { pitch: Math.PI / 2 }, 7);
      b.solid(0, 0, 2.1, 1, 0, 1.45);
    });
  });
  const onGround = (dx: number, dz: number, build: (px: number, py: number, pz: number) => void) => build(x + dx, groundHeight(x + dx, z + dz), z + dz);
  onGround(-6.2, -4.6, (px, py, pz) => signpost(b, px, py, pz, [{ yaw: -1.2, color: "#e8735a" }, { yaw: 1.6, color: "#b58ae0" }, { yaw: 0.4, color: "#7fd4ff" }]));
  onGround(6.8, 1.6, (px, py, pz) => lampPost(b, px, py, pz, 2.5));
  onGround(-6.6, 3.4, (px, py, pz) => lampPost(b, px, py, pz, 2.5));
  // Two poles with a string of flags over the seats
  const poles: [number, number, number][] = [[-7.6, 0, -1.2], [-2.4, 0, -7.4], [6.2, 0, -6.6]].map(([dx, , dz]) => [x + dx, groundHeight(x + dx, z + dz), z + dz]);
  for (const [px, py, pz] of poles) {
    b.tube(px, py - 0.2, pz, 0.09, 0.07, 4.2, DARK_WOOD, { solid: true }, 7);
    b.ball(px, py + 4.05, pz, 0.12, "#f2c14e");
  }
  const top = ([px, py, pz]: [number, number, number]): [number, number, number] => [px, py + 3.85, pz];
  b.bunting(top(poles[0]), top(poles[1]), ["#e8735a", "#fff4ea", "#f2b45a"]);
  b.bunting(top(poles[1]), top(poles[2]), ["#b58ae0", "#fff4ea", "#7fb0b4"]);
  b.shape(new THREE.RingGeometry(1.2, 1.32, 24).rotateX(-Math.PI / 2), x, CAMP_HEIGHT + 0.02, z, "#6d6558");
}
