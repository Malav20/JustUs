// The places outside the village that are worth a walk.

import * as THREE from "three";
import { RACE_START } from "../rules/pastimes";
import { spotsOf } from "../rules/story";
import { LIGHTHOUSE_HEIGHT, PLACES, groundHeight } from "../rules/terrain";
import type { Builder } from "./builder";
import { DARK_WOOD, STONE, WOOD, barrel, bench, boatHull, crate, fence, flowerPot, lampPost, parasol, signpost } from "./furniture";
import type { LandMaps } from "./maps";
import { mushroomCap, mushroomGills, mushroomStem } from "./real/mushroom";
import { realLook } from "./real/mode";
import { buildHouse } from "./village";

const RED = "#d9483b";
const WHITE = "#fbf5ea";

/** A stair winds up round the outside to the gallery at the top. */
export function buildLighthouse(b: Builder, maps: LandMaps) {
  const { x, z } = PLACES.lighthouse;
  b.at(x, LIGHTHOUSE_HEIGHT, z, 0, () => {
    b.tube(0, -0.6, 0, 5.4, 5.1, 0.85, STONE, {}, 28);
    b.post(0, 0, 5.2, -0.6, 0.25);
    const height = 14.5;
    const bands = 6;
    const radius = (t: number) => 2.7 - 0.7 * t;
    const draw = () => {
    for (let i = 0; i < bands; i++) {
      b.tube(0, 0.25 + (i * height) / bands, 0, radius(i / bands), radius((i + 1) / bands), height / bands, i % 2 ? RED : WHITE, {}, 24);
    }
    b.post(0, 0, 2.55, 0.25, height + 0.25);
    b.box(0, 0.25, 2.62, 1.3, 2.2, 0.3, DARK_WOOD);
    b.box(0, 0.25, 2.7, 1.04, 2, 0.3, "#3f7f8c");
    for (const [turn, up] of [[1.2, 4], [3.6, 7], [5.4, 10]]) {
      b.at(0, up, 0, turn, () => b.box(0, 0, radius(up / height) - 0.05, 0.6, 0.95, 0.2, "#8fc4d6", { glows: true }));
    }

    };
    if (b.masons) {
      b.unseen(draw);
      const at = (i: number) => 0.25 + (i * height) / bands;
      b.masons.tower(b.spot, [[2.72, 0.25], [radius(0.5), at(3)], [2, at(bands)]], [[at(1), at(2)], [at(3), at(4)], [at(5), at(6)]], [
        { turn: 0, y: 0.25, w: 1.1, h: 2.05, isDoor: true }, ...[[1.2, 4], [3.6, 7], [5.4, 10]].map(([turn, y]) => ({ turn, y, w: 0.6, h: 0.95 })),
      ], new THREE.Color("#a5402f").multiplyScalar(1.25));
    } else draw();

    // The stair starts beside the door and ends at a gap in the gallery
    const steps = 43;
    const turnPerStep = 0.235;
    const rise = height / steps;
    const start = 0.75;
    for (let i = 0; i < steps; i++) {
      const up = 0.25 + (i + 1) * rise;
      b.at(0, 0, 0, start + i * turnPerStep, () => {
        b.box(0, up - 0.16, 3.25, 1.05, 0.16, 1.5, i % 2 ? "#c9beab" : "#bdb29f", { solid: true, of: "stone" });
        if (i % 2 === 0) b.box(0, up, 3.94, 0.07, 0.62, 0.07, "#5d5f66");
      });
    }
    const last = start + (steps - 1) * turnPerStep;
    const top = height + 0.25;
    const sides = 20;
    for (let i = 0; i < sides; i++) {
      const turn = last + ((i + 0.9) / sides) * Math.PI * 2;
      const isGap = i > sides - 7; // room for heads on the last steps
      b.at(0, 0, 0, turn, () => {
        const [from, to] = isGap ? [0, 2.5] : [0, 4.25];
        b.box(0, top - 0.22, (from + to) / 2, (Math.PI * 2 * to) / sides + 0.12, 0.22, to - from, "#cfc4b1", { solid: true });
        if (isGap) return;
        b.box(0, top, 4.15, 0.06, 0.8, 0.06, "#5d5f66");
        b.box(0, top + 0.76, 4.15, 1.36, 0.07, 0.07, RED);
        b.solid(0, 4.2, 1.36, 0.1, top, top + 0.8);
      });
    }
    b.tube(0, top, 0, 1.75, 1.75, 0.5, WHITE, {}, 16);
    b.tube(0, top + 0.5, 0, 0.5, 0.5, 1.7, "#8b93a3", {}, 10); // the lamp; its glass is in wonders.ts
    for (let i = 0; i < 6; i++) b.at(0, 0, 0, (i / 6) * Math.PI * 2, () => b.box(0, top + 0.5, 1.48, 0.1, 1.7, 0.1, "#5d5f66"));
    b.tube(0, top + 2.2, 0, 1.95, 0.25, 1.15, RED, {}, 16);
    b.ball(0, top + 3.45, 0, 0.24, "#f2c14e");
    b.post(0, 0, 1.8, top, top + 3.2);
    b.lamp(0, top + 1.3, 0, 14, (awake) => awake.light);
  });
  const cottage = { width: 5.4, depth: 4.6, height: 2.9, rise: 2.2, wall: WHITE, roof: "#4f6d8a", door: RED, shutters: "#4f6d8a" };
  buildHouse(b, maps, x - 11.5, groundHeight(x - 11.5, z - 9), z - 9, 0.9, cottage);
  lampPost(b, x - 7.2, groundHeight(x - 7.2, z + 5.4), z + 5.4);
  for (let i = 0; i < 7; i++) {
    const turn = -1.2 + i * 0.36;
    const [px, pz] = [x + Math.cos(turn) * 9.4, z + Math.sin(turn) * 9.4];
    fence(b, px, groundHeight(px, pz) - 0.05, pz, Math.PI / 2 - turn, 3.2);
  }
  bench(b, x + 6.6, groundHeight(x + 6.6, z + 2.4), z + 2.4, Math.PI / 2);
}

export function buildWindmill(b: Builder, maps: LandMaps): THREE.Vector3 {
  const { x, z } = PLACES.windmill;
  const y = groundHeight(x, z) - 0.3;
  maps.clear(x, z, 6.6, 6.6, 0);
  b.at(x, y, z, -2.2, () => {
    b.tube(0, -0.6, 0, 3, 2.9, 1.3, STONE, {}, 8);
    const draw = () => {
    b.tube(0, 0.7, 0, 2.75, 1.75, 6.4, WHITE, {}, 8);
    b.tube(0, 7.1, 0, 2.15, 2.15, 0.25, DARK_WOOD, {}, 8);
    b.tube(0, 7.35, 0, 2.05, 0.15, 1.9, RED, {}, 8);
    b.post(0, 0, 2.75, -0.6, 7.1);
    b.at(0, 0, 0, Math.PI / 8, () => {
      b.box(0, 0.4, 2.55, 1.4, 2.2, 0.4, DARK_WOOD);
      b.box(0, 0.4, 2.62, 1.1, 2, 0.4, "#8fb56a");
    });
    for (const [turn, up] of [[0.4, 3.8], [2.6, 3], [4.5, 4.6]]) {
      b.at(0, up, 0, turn, () => b.box(0, 0, 2.5 - up * 0.15, 0.7, 0.9, 0.3, "#8fc4d6", { glows: true }));
    }
    };
    if (b.masons) {
      b.unseen(draw);
      b.masons.tower(b.spot, [[2.78, 0.6], [2.2, 3.8], [1.78, 7.1]], [], [
        { turn: Math.PI / 8, y: 0.62, w: 1.1, h: 1.95, isDoor: true }, ...[[0.4 + Math.PI / 8 + 0.9, 3.8], [2.6, 3], [4.5, 4.6]].map(([turn, y]) => ({ turn, y, w: 0.6, h: 0.8 })),
      ], new THREE.Color());
      // Thatch in ragged layers, on a ring of beams
      b.tube(0, 7.02, 0, 1.95, 1.95, 0.2, DARK_WOOD, {}, 28);
      for (let i = 0; i < 7; i++) {
        const [low, high] = [2.28 * (1 - i / 7) + 0.05, 2.28 * (1 - (i + 1.35) / 7)];
        b.tube(0, 7.12 + i * 0.29, 0, low, Math.max(0.02, high), 0.42, i % 2 ? "#a08a5e" : "#937d54", { of: "straw" }, 28);
      }
      b.tube(0, 9.05, 0, 0.09, 0.03, 0.5, DARK_WOOD, {}, 8);
    } else draw();
    crate(b, 3.4, 0.2, 1.2, 0.3);
    barrel(b, 3.5, 0.2, -0.2);
    b.tube(-3.4, 0.2, 0.8, 0.5, 0.42, 0.75, "#e2cfa4", { solid: true }, 9);
    b.tube(-3.6, 0.2, -0.4, 0.5, 0.42, 0.75, "#d8c193", { solid: true }, 9);
  });
  return b.world(x, y + 6.1, z);
}

/** The sails turn, so they are apart from the rest. Built round their own axle. */
export function buildSails(b: Builder) {
  b.tube(0, -0.45, 0, 0.16, 0.16, 0.9, DARK_WOOD, { pitch: Math.PI / 2 }, 8);
  for (let i = 0; i < 4; i++) {
    const roll = (i * Math.PI) / 2;
    const bar = (along: number, across: number, width: number, height: number, depth: number, color: string, z: number) => {
      const center = new THREE.Vector3(across, along, z).applyAxisAngle(new THREE.Vector3(0, 0, 1), roll);
      b.shape(new THREE.BoxGeometry(width, height, depth), center.x, center.y, center.z, color, { roll });
    };
    bar(2.7, 0, 0.13, 5.2, 0.12, DARK_WOOD, 0.45);
    if (realLook.isOn) {
      // Canvas laced to a lattice, not as far out on every arm
      const cloth = [3.9, 3.5, 3.9, 3.2][i];
      bar(1.15 + cloth / 2, 0.5, 0.84, cloth, 0.025, "#efe6d2", 0.46);
      for (let k = 0; k < 11; k++) bar(1.2 + k * 0.38, 0.47, 0.98, 0.03, 0.04, "#8a7050", 0.5);
      for (const across of [0.34, 0.66, 0.95]) bar(3.1, across, 0.028, 3.95, 0.035, "#8a7050", 0.52);
      continue;
    }
    bar(3.1, 0.5, 0.86, 3.9, 0.04, "#fff4e2", 0.48);
    for (let k = 0; k < 5; k++) bar(1.4 + k * 0.85, 0.47, 0.96, 0.07, 0.08, DARK_WOOD, 0.5);
  }
}

export function buildHilltop(b: Builder) {
  const { x, z } = PLACES.hill;
  const y = groundHeight(x, z);
  bench(b, x - 1.4, y, z + 2, Math.PI * 1.15, "#d9785a");
  signpost(b, x + 2.6, y, z + 3, [{ yaw: 2.6, color: "#ffd25a" }, { yaw: 0.6, color: "#8fc4d6" }]);
  lampPost(b, x - 3.6, groundHeight(x - 3.6, z + 1), z + 1);
  // A ring of old stones
  for (let i = 0; i < 9; i++) {
    const turn = (i / 9) * Math.PI * 2 + 0.2;
    const [px, pz] = [x + Math.cos(turn) * 6.6, z + Math.sin(turn) * 6.6];
    const height = 0.7 + ((i * 7) % 5) * 0.28;
    b.box(px, groundHeight(px, pz) - 0.4, pz, 0.95, height + 0.4, 0.6, i % 2 ? "#a8a297" : "#968f84", { yaw: -turn + 0.3, solid: true });
  }
}

export function buildBeach(b: Builder) {
  const { x, z } = PLACES.beach;
  const on = (dx: number, dz: number, build: (px: number, y: number, pz: number) => void) => build(x + dx, groundHeight(x + dx, z + dz), z + dz);
  on(-6, 6, (px, y, pz) => parasol(b, px, y, pz, [RED, WHITE]));
  on(5, 12, (px, y, pz) => parasol(b, px, y, pz, ["#4f8fb0", "#ffe08a"]));
  on(-15, -2, (px, y, pz) => parasol(b, px, y, pz, ["#8fb56a", WHITE]));
  on(-7.4, 7.2, (px, y, pz) => b.box(px, y, pz, 1.2, 0.05, 2.3, "#ffd25a", { yaw: 0.5 }));
  on(-4.6, 7.4, (px, y, pz) => b.box(px, y, pz, 1.2, 0.05, 2.3, "#ef8f9a", { yaw: 0.35 }));
  on(6.4, 13.2, (px, y, pz) => b.box(px, y, pz, 1.2, 0.05, 2.3, "#5fa3a8", { yaw: -0.3 }));
  on(1, 5, (px, y, pz) => {
    b.at(px, y, pz, 0.3, () => {
      const sand = "#e6c88e";
      b.box(0, -0.2, 0, 2, 0.6, 1.7, sand, { solid: true });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        b.tube(sx, -0.2, sz * 0.85, 0.36, 0.32, 1, sand, { solid: true }, 9);
        b.shape(new THREE.ConeGeometry(0.36, 0.4, 9), sx, 1, sz * 0.85, "#d9b877");
      }
      b.tube(0, 0.4, 0, 0.42, 0.36, 0.8, sand, { solid: true }, 9);
      b.box(0, 1.2, 0, 0.03, 0.5, 0.03, DARK_WOOD);
      b.box(0.17, 1.5, 0, 0.32, 0.2, 0.02, RED);
    });
  });
  // A striped hut, and a fire to sit round
  on(12, -10, (px, y, pz) => {
    b.at(px, y, pz, 0.5, () => {
      for (let i = 0; i < 7; i++) b.box(-1.5 + i * 0.5, 0, 0, 0.5, 2.3, 2.6, i % 2 ? WHITE : "#4f8fb0");
      b.solid(0, 0, 3.5, 2.6, 0, 2.3);
      b.gable(0, 2.3, 0, 3.5, 2.6, 1.1, WHITE);
      for (const s of [-1, 1]) b.box(0, 2.72, s * 0.78, 3.9, 0.12, 1.95, RED, { pitch: s * 0.7 });
      b.solid(0, 0, 3.9, 3.2, 1.95, 2.12, 0, 1.4);
      b.box(0, 0, 1.33, 1, 1.9, 0.06, "#ffd25a");
      crate(b, 2.4, 0, 0.6, 0.2);
    });
  });
  on(-16, 9, (px, y, pz) => {
    b.at(px, y, pz, 0, () => {
      for (let i = 0; i < 9; i++) b.ball(Math.cos(i * 0.7) * 0.8, 0.08, Math.sin(i * 0.7) * 0.8, 0.2, STONE);
      for (let i = 0; i < 3; i++) b.tube(0, -0.32, 0, 0.09, 0.09, 1.1, DARK_WOOD, { pitch: 1.15, yaw: i * 2.1 }, 6);
      b.lamp(0, 0.8, 0, 8, (awake) => awake.fire);
      for (const turn of [0.4, 2.4, 4.4]) {
        b.at(0, 0, 0, turn, () => {
          b.tube(0, 0.25 - 1, 2.2, 0.27, 0.27, 2, WOOD, { roll: Math.PI / 2 }, 9);
          b.solid(0, 2.2, 2, 0.5, 0, 0.5);
        });
      }
    });
  });
  on(-3, 20, (px, y, pz) => {
    b.at(px, y, pz, 1.1, () => {
      boatHull(b, "#5fa3a8", WHITE);
      b.solid(0, 0, 1.5, 3.5, -0.2, 0.5);
    });
  });
}

export function buildForest(b: Builder) {
  const { x, z } = PLACES.forest;
  // Mushrooms big enough to jump on
  const mushroom = (dx: number, dz: number, height: number, width: number, cap: string) => {
    const [px, pz] = [x + dx, z + dz];
    const y = groundHeight(px, pz) - 0.05;
    if (realLook.isOn) {
      const seed = dx * 7 + dz;
      b.round(mushroomStem(width * 0.24, height, seed), px, y, pz, "#cfc3aa", { of: "plaster" });
      b.round(mushroomCap(width, seed), px, y + height - 0.12, pz, cap === RED || cap === "#e4574c" ? "#8f3a26" : cap === "#d9783b" ? "#a5673a" : "#7d5636", { of: "plaster" });
      b.round(mushroomGills(width, seed), px, y + height - 0.12, pz, "#c9b998", { of: "plain" });
    } else {
    b.tube(px, y, pz, width * 0.3, width * 0.2, height, "#f3e6cf", {}, 10);
    b.shape(new THREE.SphereGeometry(width, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 1), px, y + height - 0.12, pz, cap, { of: "plain" });
    b.tube(px, y + height - 0.16, pz, width * 0.75, width * 0.98, 0.06, "#ead9bd", {}, 18);
    for (let i = 0; i < 6; i++) {
      const turn = i * 1.05 + dx;
      const out = width * (i % 2 ? 0.45 : 0.75);
      b.ball(px + Math.cos(turn) * out, y + height - 0.12 + width * 0.42 * Math.sqrt(1 - (out / width) ** 2), pz + Math.sin(turn) * out, width * 0.11, "#fff8ea", [1, 0.5, 1]);
    }
    }
    b.post(px, pz, width * 0.28, y, y + height - 0.2);
    b.post(px, pz, width * 0.86, y + height - 0.2, y + height + width * 0.24);
  };
  mushroom(7, 3.5, 0.55, 0.75, "#e4574c");
  mushroom(8.7, 4.6, 1.15, 1.0, "#d9483b");
  mushroom(10.4, 3, 1.85, 1.25, "#e4574c");
  mushroom(12.9, 4.2, 2.6, 1.5, "#d9783b");
  mushroom(-9, -13, 0.6, 0.8, "#c58a4a");
  mushroom(-10.6, -12.2, 1.2, 1.05, "#b9743b");

  // A hollow log to run through
  const [lx, lz] = [x - 6, z + 9];
  b.at(lx, groundHeight(lx, lz) - 0.12, lz, 0.6, () => {
    const bark = "#7d5a3c";
    b.shape(new THREE.CylinderGeometry(1.12, 1.18, 5, 12, 1, true).rotateX(Math.PI / 2), 0, 1, 0, bark);
    b.shape(new THREE.CylinderGeometry(0.95, 0.99, 5, 12, 1, true).rotateX(Math.PI / 2), 0, 1, 0, "#b98d5e");
    for (const s of [-1, 1]) b.shape(new THREE.RingGeometry(0.95, 1.17, 12), 0, 1, s * 2.5, "#d9b586");
    for (const s of [-1, 1]) b.solid(s * 1.08, 0, 0.3, 5, 0, 1.7);
    b.solid(0, 0, 1.7, 5, 1.94, 2.12);
    b.ball(0.5, 2.05, 1.2, 0.5, "#6f9a45", [1.2, 0.35, 1.5]);
    b.ball(-0.5, 2, -1.1, 0.42, "#6f9a45", [1.1, 0.35, 1.3]);
  });
  // A clearing with a stump for a table
  const [sx, sz] = [-58, -74];
  const y = groundHeight(sx, sz);
  b.tube(sx, y - 0.2, sz, 1.05, 0.95, 0.8, WOOD, { solid: true }, 14);
  b.tube(sx, y + 0.6, sz, 0.85, 0.85, 0.02, "#e2c08e", {}, 14);
  for (let i = 0; i < 5; i++) {
    const turn = i * 1.26;
    b.tube(sx + Math.cos(turn) * 2.3, y - 0.1, sz + Math.sin(turn) * 2.3, 0.4, 0.36, 0.55, DARK_WOOD, { solid: true }, 10);
  }
  lampPost(b, sx + 3.4, groundHeight(sx + 3.4, sz + 1), sz + 1, 2.4);
}

/** A banner over the path, where races begin and end. */
export function buildRaceStart(b: Builder) {
  const { x, z } = RACE_START;
  const y = groundHeight(x, z);
  b.at(x, y, z, 0.1, () => {
    for (const s of [-1, 1]) {
      b.box(s * 2.5, -0.3, 0, 0.18, 3.5, 0.18, s > 0 ? RED : "#4f8fb0", { solid: true });
      b.ball(s * 2.5, 3.32, 0, 0.17, "#f2c14e");
    }
    if (realLook.isOn) {
      // A strip of linen on a rope, with a checked hem
      b.box(0, 3.12, 0, 5, 0.035, 0.035, "#cbb68e", { of: "straw" });
      for (let i = 0; i < 12; i++) b.box(-2.13 + i * 0.388, 2.5 + 0.03 * Math.sin(i * 1.3), 0.03 * Math.sin(i * 1.9), 0.39, 0.6, 0.02, "#e8dcc2", { of: "cloth", yaw: 0.12 * Math.sin(i * 1.9) });
      for (let i = 0; i < 24; i++) b.box(-2.23 + i * 0.194, 2.5 + 0.03 * Math.sin((i / 2) * 1.3) + (i % 2) * 0.12, 0.03 * Math.sin((i / 2) * 1.9) + 0.012, 0.19, 0.12, 0.022, "#4a3a32", { of: "cloth" });
    } else for (let i = 0; i < 16; i++) for (let k = 0; k < 2; k++) b.box(-2.33 + i * 0.31, 2.5 + k * 0.31, 0, 0.31, 0.31, 0.05, (i + k) % 2 ? "#2b2a30" : WHITE);
    for (let i = 0; i < 8; i++) b.box(-1.92 + i * 0.55, 0.01, 0, 0.5, 0.03, 0.5, i % 2 ? "#3a3940" : WHITE);
  });
}

/** Old lanterns on crooked posts. They have to be lit one by one. */
export function buildWoodLanterns(b: Builder) {
  spotsOf("lantern").forEach(({ x, z }, i) => {
    const y = groundHeight(x, z);
    b.tube(x, y - 0.3, z, 0.12, 0.09, 2.5, DARK_WOOD, { roll: 0.05 }, 7);
    b.box(x + 0.28, y + 2.02, z, 0.75, 0.09, 0.09, DARK_WOOD);
    b.box(x + 0.55, y + 1.92, z, 0.03, 0.12, 0.03, "#3d4450");
    b.box(x + 0.55, y + 1.42, z, 0.36, 0.05, 0.36, "#3d4450");
    b.tube(x + 0.55, y + 1.86, z, 0.29, 0.05, 0.13, "#3d4450", { yaw: Math.PI / 4 }, 4);
    b.post(x, z, 0.16, y - 0.3, y + 2.2);
    b.lamp(x + 0.55, y + 1.65, z, 9, (awake) => awake.lanterns[i]);
  });
}

export function buildMeadowAndPond(b: Builder) {
  const { meadow, pond } = PLACES;
  const [px, pz] = [meadow.x + 13, meadow.z + 9];
  b.at(px, groundHeight(px, pz) + 0.02, pz, 0.4, () => {
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) b.box(-1.2 + i * 0.6, 0, -0.9 + j * 0.6, 0.6, 0.04, 0.6, (i + j) % 2 ? RED : WHITE);
    b.box(0.9, 0.04, -0.5, 0.8, 0.42, 0.55, "#c79a5e", { solid: true });
    b.shape(new THREE.TorusGeometry(0.3, 0.03, 5, 12, Math.PI), 0.9, 0.46, -0.5, DARK_WOOD);
    b.ball(-0.5, 0.14, 0.2, 0.12, "#e4483f");
    b.ball(-0.25, 0.14, 0.35, 0.12, "#8fbf4d");
  });
  for (const [dx, dz, yaw] of [[-13, 12, 0.3], [-15.6, 11.2, 0.3], [18, -9, 1.2], [18.9, -11.4, 1.2]]) {
    fence(b, meadow.x + dx, groundHeight(meadow.x + dx, meadow.z + dz), meadow.z + dz, yaw, 2.7);
  }
  // Lily pads that carry a cat across the pond, and a small jetty
  [[-6.4, 1.5], [-4.8, 0.2], [-3.1, 1.1], [-1.4, 0], [0.4, 1], [2, -0.4], [3.7, 0.6], [5.4, -0.6], [0.8, -2.6], [-2.4, -2.4]].forEach(([dx, dz], i) => {
    const size = 0.72 + (i % 3) * 0.1;
    b.tube(pond.x + dx, 0.03, pond.z + dz, size, size, 0.07, i % 2 ? "#5d9a48" : "#6dab52", {}, 13);
    b.post(pond.x + dx, pond.z + dz, size, -0.1, 0.1);
    if (i % 3 === 1) for (let k = 0; k < 6; k++) b.ball(pond.x + dx + Math.cos(k * 1.05) * 0.13, 0.2, pond.z + dz + Math.sin(k * 1.05) * 0.13, 0.12, "#f7b8c6", [0.7, 1, 0.7]);
  });
  const jetty = pond.z + 9.2;
  for (let i = 0; i < 9; i++) b.box(pond.x, 0.52, jetty - i * 0.42, 1.9, 0.09, 0.38, i % 2 ? "#c09a6b" : "#b18a5c");
  b.solid(pond.x, jetty - 1.7, 1.9, 3.9, 0.3, 0.61);
  for (const s of [-1, 1]) for (const back of [0.4, 3.2]) b.tube(pond.x + s * 0.9, -1.5, jetty - back, 0.1, 0.1, 2.3, DARK_WOOD, {}, 7);
  bench(b, pond.x - 9.5, groundHeight(pond.x - 9.5, pond.z + 9), pond.z + 9, 2.3);
  flowerPot(b, pond.x + 1.9, groundHeight(pond.x + 1.9, pond.z + 11), pond.z + 11, 1.2, 3);
}
