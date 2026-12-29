// Barnaby's open workshop, and the boat that Bramble never finished. It grows with the story.

import * as THREE from "three";
import { HARBOUR_HEIGHT, SHORE_SPOTS } from "../../rules/shore";
import { groundHeight } from "../../rules/terrain";
import type { Builder } from "../builder";
import { DARK_WOOD, WOOD, barrel, crate, lampPost } from "../furniture";
import type { Site, WorldPart } from "../island";
import { bar } from "./ropes";

const LONG = 2.75, WIDE = 1.12, DEEP = 0.98; // half its length and width, and how deep it is
const KEEL = 0.62; // how high it stands on its trestles
const RIM = KEEL + DEEP;

const hull = (size: number) => new THREE.SphereGeometry(1, 26, 9, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(WIDE * size, DEEP * size, LONG * size);
/** A ring round the hull, so far below the rim. */
const strake = (down: number, thick: number) => {
  const wide = Math.sqrt(1 - (down / DEEP) ** 2);
  return new THREE.TorusGeometry(1, thick, 6, 40).rotateX(Math.PI / 2).scale(WIDE * wide, 0.9, LONG * wide);
};

function ribs(b: Builder) {
  b.box(0, KEEL - 0.06, 0, 0.14, 0.18, LONG * 1.5, DARK_WOOD);
  for (let i = -4; i <= 4; i++) {
    const z = i * 0.58;
    const share = Math.sqrt(1 - (z / LONG) ** 2);
    b.shape(new THREE.TorusGeometry(1, 0.055, 6, 14, Math.PI).rotateZ(Math.PI).scale(WIDE * share, DEEP * share, 1), 0, RIM, z, i % 2 ? "#c79a63" : "#b98a52");
  }
  for (const s of [-1, 1]) b.box(0, KEEL + 0.25, s * (LONG - 0.32), 0.12, 0.95, 0.12, DARK_WOOD, { pitch: s * 0.75 });
  b.shape(new THREE.TorusGeometry(1, 0.045, 6, 36).rotateX(Math.PI / 2).scale(WIDE, 1, LONG), 0, RIM, 0, "#c79a63");
}

function shell(b: Builder, color: string, band: string, trim: string) {
  b.shape(hull(1), 0, RIM, 0, color);
  b.shape(hull(0.93), 0, RIM + 0.01, 0, "#d9b98a");
  b.shape(new THREE.CylinderGeometry(1, 1, 0.05, 22).scale(WIDE * 0.86, 1, LONG * 0.86), 0, KEEL + 0.42, 0, "#c9a572");
  for (const down of [0.24, 0.48, 0.7]) b.shape(strake(down, 0.018), 0, RIM - down, 0, band);
  b.shape(new THREE.TorusGeometry(1, 0.065, 6, 40).rotateX(Math.PI / 2).scale(WIDE * 1.01, 1, LONG * 1.01), 0, RIM, 0, trim);
  for (const z of [-1.35, 0.1, 1.3]) b.box(0, KEEL + 0.62, z, 1.95 * Math.sqrt(1 - (z / LONG) ** 2), 0.08, 0.36, WOOD);
}

function sail(b: Builder) {
  b.tube(0, KEEL + 0.3, 0.55, 0.075, 0.05, 5.1, "#8a6240", {}, 8);
  b.tube(0, RIM + 0.66 - 1.35, -0.88, 0.045, 0.04, 2.7, "#8a6240", { pitch: Math.PI / 2 }, 7);
  const sheet = (points: [number, number, number][], color: string) => b.shape(new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p))), 0, 0, 0, color);
  // Three pieces of cloth, sewn together, with patches
  const [mast, foot, top] = [0.44, RIM + 0.72, KEEL + 5.1];
  const at = (up: number, back: number): [number, number, number] => [0.1 * Math.sin(back * 2.6) * (1 - up), foot + (top - foot) * up, mast - 2.4 * back * (1 - up)];
  const bands = ["#fff3dd", "#f6dcae", "#fbe9cf"];
  for (let i = 0; i < 3; i++) {
    const [low, high] = [i / 3, (i + 1) / 3];
    for (let k = 0; k < 4; k++) {
      const [p, q] = [k / 4, (k + 1) / 4];
      sheet([at(low, p), at(low, q), at(high, q)], bands[i]);
      if (i < 2) sheet([at(low, p), at(high, q), at(high, p)], bands[i]);
    }
  }
  for (const [up, back, color] of [[0.2, 0.3, "#d9713f"], [0.42, 0.55, "#3f8f94"], [0.12, 0.7, "#e0a03c"]] as const) {
    const [x, y, z] = at(up, back);
    b.box(x, y - 0.2, z, 0.05, 0.4, 0.42, color, { roll: 0.1 });
  }
}

function finery(b: Builder) {
  const top: [number, number, number] = [0, KEEL + 5.3, 0.55];
  b.bunting(top, [0, RIM + 0.25, LONG - 0.1], ["#e8735a", "#fff4ea", "#f2b45a", "#3f8f94"]);
  b.bunting(top, [0, RIM + 0.25, -LONG + 0.1], ["#3f8f94", "#fff4ea", "#e8735a", "#f2b45a"]);
  b.box(0, RIM, -LONG + 0.35, 0.05, 0.75, 0.05, "#3d4450");
  b.box(0, RIM + 0.72, -LONG + 0.35, 0.22, 0.3, 0.22, "#fff1c9", { glows: true });
  b.tube(0, RIM + 1.02, -LONG + 0.35, 0.23, 0.04, 0.14, "#3d4450", { yaw: Math.PI / 4 }, 4);
  const pennant = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, KEEL + 5.75, 0.55), new THREE.Vector3(0, KEEL + 5.35, 0.55), new THREE.Vector3(0, KEEL + 5.55, -0.35)]);
  b.shape(pennant, 0, 0, 0, "#d9483b");
  b.tube(0, KEEL + 5.3, 0.55, 0.025, 0.025, 0.5, "#8a6240", {}, 5);
  // Its name is a heart
  for (const s of [-1, 1]) b.ball(s * 1.02, RIM - 0.2, 1.05, 0.13, "#ffd76a", [0.35, 1, 1]);
}

export function buildBoathouse(site: Site): WorldPart {
  const { x, z } = SHORE_SPOTS.boat;
  const y = HARBOUR_HEIGHT;
  site.build(workshop);
  // The boat, bow to the sea, one group for each step of the work
  const step = (work: (b: Builder) => void) => site.build((b) => b.at(x, y, z, Math.PI, () => work(b)));
  const groups = {
    ribs: step(ribs),
    planks: step((b) => shell(b, "#cfa36b", "#a87b48", "#b98a52")),
    painted: step((b) => shell(b, "#2f7f86", "#1f5f66", "#fff0d6")),
    sail: step(sail),
    finery: step(finery),
  };
  return {
    update({ awake }) {
      const stage = awake.shore.boat;
      groups.ribs.visible = stage < 1;
      groups.planks.visible = stage === 1;
      groups.painted.visible = stage >= 2;
      groups.sail.visible = stage >= 3;
      groups.finery.visible = stage >= 4;
    },
    dispose() {},
  };
}

function workshop(b: Builder) {
  const { boat, workbench } = SHORE_SPOTS;
  const y = HARBOUR_HEIGHT;
  // Trestles, and a slip down into the water
  b.at(boat.x, y, boat.z, 0, () => {
    for (const s of [-1, 1]) {
      b.box(0, 0.6, s * 1.35, 1.7, 0.14, 0.2, DARK_WOOD);
      for (const side of [-1, 1]) b.box(side * 0.74, -0.02, s * 1.35, 0.13, 0.68, 0.13, DARK_WOOD, { roll: side * 0.16 });
    }
    b.solid(0, 0, WIDE * 1.7, LONG * 1.85, 0, RIM);
  });
  // The slip lies on the ground, down into the water
  const slip = (side: number, i: number) => new THREE.Vector3(boat.x + side, groundHeight(boat.x + side, boat.z - i * 0.7) + 0.05, boat.z - i * 0.7);
  for (let i = 0; i < 15; i++) {
    for (const s of [-0.62, 0.62]) bar(b, slip(s, i), slip(s, i + 1), 0.09, "#8a6b48", 6);
    if (i % 2) bar(b, slip(-0.95, i), slip(0.95, i), 0.07, "#75593b", 6);
  }

  // The open shed behind it
  b.at(27, y, 414, 0, () => {
    const [w, d, h, rise] = [8.4, 5.2, 3.1, 1.9];
    for (const sx of [-1, 1]) for (const sz of [-1, 0, 1]) b.box(sx * (w / 2 - 0.15), 0, sz * (d / 2 - 0.15), 0.26, h, 0.26, DARK_WOOD, { solid: true });
    for (let i = 0; i < 14; i++) b.box(-w / 2 + 0.3 + i * 0.6, 0, d / 2 - 0.1, 0.57, h, 0.1, i % 3 ? "#8fb7b8" : "#7fa9ab", { of: "wood" });
    b.solid(0, d / 2 - 0.1, w, 0.2, 0, h);
    b.box(0, h - 0.2, -d / 2 + 0.15, w, 0.22, 0.2, DARK_WOOD);
    const slope = rise / (d / 2), long = Math.hypot(d / 2 + 0.6, (d / 2 + 0.6) * slope);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
      const out = (d / 2 + 0.6) * ((i + 0.5) / 5);
      b.box(0, h + rise - out * slope, s * out, w + 1, 0.13, long / 5 + 0.08, i % 2 ? "#3d6f8c" : "#35627c", { pitch: s * (Math.atan(slope) - 0.05) });
    }
    b.solid(0, 0, w + 1, d + 1.2, h - 0.6 * slope - 0.05, h - 0.6 * slope + 0.15, 0, rise + 0.6 * slope + 0.05);
    for (const s of [-1, 1]) b.at(s * (w / 2 - 0.14), h, 0, Math.PI / 2, () => {
      const wall = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-d / 2, 0, 0), new THREE.Vector3(d / 2, 0, 0), new THREE.Vector3(0, rise, 0)]);
      b.shape(wall, 0, 0, 0, "#8fb7b8", { of: "wood" });
    });
    // An anchor on the gable, planks against the wall, and buckets of tar
    b.shape(new THREE.TorusGeometry(0.34, 0.06, 6, 12, Math.PI).rotateZ(Math.PI), 0, h + 0.75, -d / 2 - 0.62, "#3d4450");
    b.box(0, h + 0.4, -d / 2 - 0.62, 0.09, 0.95, 0.07, "#3d4450");
    for (let i = 0; i < 5; i++) b.box(1.4 + i * 0.22, 0, d / 2 - 0.55 - i * 0.03, 0.2, 2.6 - (i % 2) * 0.3, 0.06, i % 2 ? WOOD : "#c79a63", { pitch: -0.16 });
    for (const [px, color] of [[2.9, "#2b2a30"], [3.35, "#2f7f86"]] as const) {
      b.tube(px, 0, 0.4, 0.17, 0.21, 0.34, "#8b93a3", {}, 12);
      b.tube(px, 0.3, 0.4, 0.18, 0.18, 0.03, color, {}, 12);
    }
    for (let i = 0; i < 3; i++) b.tube(-3.4 + i * 0.36, 0, 1.9, 0.15, 0.15, 1.5, ["#fff3dd", "#f6dcae", "#e8d6b4"][i], { roll: 0.08 }, 9);
    b.box(0.4, h - 0.55, 0, 0.26, 0.36, 0.26, "#fff1c9", { glows: true });
    b.lamp(0.4, h - 0.4, 0, 8);
  });
  b.at(workbench.x, y, workbench.z, 0, () => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * 0.95, 0, sz * 0.32, 0.12, 0.8, 0.12, DARK_WOOD);
    b.box(0, 0.8, 0, 2.2, 0.1, 0.85, WOOD, { solid: true });
    b.solid(0, 0, 2.1, 0.75, 0, 0.8);
    b.box(-0.75, 0.9, 0.1, 0.36, 0.09, 0.12, "#8b93a3", { yaw: 0.4 });
    b.tube(-0.75, 0.94 - 0.2, 0.22, 0.025, 0.025, 0.4, DARK_WOOD, { pitch: Math.PI / 2, yaw: 0.4 }, 6);
    b.box(0.78, 0.9, -0.1, 0.5, 0.05, 0.3, "#fbf1da", { yaw: -0.2 });
  });
  crate(b, 32.4, y, 412.6, 0.2);
  crate(b, 32.5, y + 1, 412.7, -0.1, 0.7);
  crate(b, 32.6, y, 411.4, -0.15, 0.8);
  barrel(b, 21.8, y, 412.6);
  lampPost(b, 21.6, y, 409.4, 2.7);
}
