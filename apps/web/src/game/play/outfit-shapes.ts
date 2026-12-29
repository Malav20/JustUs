// Hats, glasses and scarves, built where they sit on the resting animal.

import * as THREE from "three";
import { SKELETONS, type Species } from "../animal/skeleton";
import { Solids } from "../rules/solids";
import type { Slot } from "../rules/outfits";
import { Builder, type BuildingMaterials } from "../world/builder";
import { DATE_HATS, DATE_NECKS } from "./date-outfits";
import { PATH_HATS, PATH_NECKS } from "./path-outfits";
import { SHORE_FACES, SHORE_HATS, SHORE_NECKS } from "./shore-outfits";

export interface Fit {
  /** Top of the head, between the ears. */
  crown: [number, number, number];
  hatSize: number;
  eye: [number, number, number];
  lens: number;
  neck: [number, number, number];
  neckRadius: number;
  /** For a neck that isn't round: from throat to nape, and how far it leans forward. */
  neckDepth?: number;
  neckTilt?: number;
  /** How far the fur of the neck is from its middle, all the way around from the throat. */
  neckOutline?: number[];
}

const FIT: Record<Species, Fit> = {
  cat: { crown: [0, 0.762, 0.425], hatSize: 1, eye: [0.069, 0.637, 0.58], lens: 0.056, neck: [0, 0.486, 0.308], neckRadius: 0.128 },
  dog: { crown: [0, 0.876, 0.44], hatSize: 1.12, eye: [0.06, 0.792, 0.594], lens: 0.05, neck: [0, 0.6, 0.335], neckRadius: 0.143 },
};

export type Make = (b: Builder, fit: Fit) => void;

export const dome = (radius: number, height: number) => new THREE.SphereGeometry(radius, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, height / radius, 1);
export const ring = (radius: number, thickness: number) => new THREE.TorusGeometry(radius, thickness, 8, 28).rotateX(Math.PI / 2);

const HATS: Record<string, Make> = {
  straw(b) {
    b.tube(0, -0.012, 0, 0.19, 0.185, 0.012, "#ecc878", {}, 22);
    b.shape(dome(0.105, 0.1), 0, 0, 0, "#f0d08a");
    b.tube(0, 0.004, 0, 0.108, 0.102, 0.026, "#c8443c", {}, 22);
  },
  cap(b) {
    b.tube(0, -0.012, 0, 0.1, 0.1, 0.045, "#24406b", {}, 20);
    b.tube(0, 0.033, 0, 0.1, 0.135, 0.04, "#fbf5ea", {}, 20);
    b.shape(dome(0.135, 0.03), 0, 0.073, 0, "#fbf5ea");
    b.tube(0, -0.014, 0.07, 0.09, 0.085, 0.012, "#1a2a45", { pitch: 0.18 }, 18);
    b.ball(0, 0.022, 0.102, 0.018, "#f2c14e", [1, 1, 0.5]);
  },
  beret(b) {
    b.tube(0, -0.012, 0, 0.09, 0.095, 0.022, "#a83a4d", {}, 20);
    b.shape(new THREE.SphereGeometry(0.135, 18, 9).scale(1, 0.34, 1), 0.02, 0.03, 0, "#c74b60", { roll: -0.16 });
    b.tube(0.025, 0.068, 0, 0.007, 0.005, 0.03, "#a83a4d", {}, 6);
  },
  flowers(b) {
    b.shape(ring(0.108, 0.012), 0, 0.0, 0, "#5f9a45");
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const [x, z] = [Math.cos(a) * 0.11, Math.sin(a) * 0.11];
      const petals = ["#ffd9e2", "#fff6e6", "#ffd25a", "#c9a6f0"][i % 4];
      for (let k = 0; k < 5; k++) b.ball(x + Math.cos(k * 1.26) * 0.017, 0.014, z + Math.sin(k * 1.26) * 0.017, 0.014, petals, [1, 0.6, 1]);
      b.ball(x, 0.022, z, 0.009, "#f2a93b");
    }
  },
  lily(b) {
    for (let k = 0; k < 6; k++) b.ball(0.078 + Math.cos(k * 1.05) * 0.028, 0.02 + Math.sin(k * 1.05) * 0.028, 0.05, 0.024, "#fff0a8", [0.8, 0.8, 0.45]);
    b.ball(0.078, 0.02, 0.064, 0.013, "#f2a93b");
    b.ball(0.1, -0.012, 0.035, 0.026, "#5f9a45", [1.3, 0.5, 0.4], { roll: -0.6 });
  },
  crown(b) {
    b.tube(0, -0.01, 0, 0.088, 0.094, 0.05, "#f2c14e", {}, 20);
    const colors = ["#ff5a52", "#ff9f3d", "#5fd068", "#4fb4f0", "#b07cf0", "#ffd84a"];
    colors.forEach((color, i) => {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 2;
      b.shape(new THREE.ConeGeometry(0.026, 0.06, 5), Math.cos(a) * 0.09, 0.066, Math.sin(a) * 0.09, "#f2c14e");
      b.ball(Math.cos(a) * 0.092, 0.1, Math.sin(a) * 0.092, 0.012, color);
      b.ball(Math.cos(a) * 0.096, 0.016, Math.sin(a) * 0.096, 0.012, color);
    });
  },
  chick(b) {
    b.ball(0, 0.045, 0, 0.055, "#ffd84a", [1, 0.92, 1.1]);
    b.ball(0, 0.1, 0.025, 0.038, "#ffe06a");
    b.shape(new THREE.ConeGeometry(0.011, 0.024, 5), 0, 0.097, 0.068, "#f28c2e", { pitch: Math.PI / 2 });
    for (const s of [-1, 1]) {
      b.ball(s * 0.017, 0.108, 0.055, 0.006, "#201612");
      b.ball(s * 0.052, 0.048, -0.005, 0.03, "#f7c93a", [0.35, 0.75, 1.15]);
    }
  },
  party(b) {
    b.shape(new THREE.ConeGeometry(0.075, 0.18, 16), 0, 0.075, 0, "#4fb4f0");
    for (let i = 0; i < 9; i++) {
      const t = i / 9;
      b.ball(Math.cos(i * 2.4) * 0.07 * (1 - t), t * 0.16, Math.sin(i * 2.4) * 0.07 * (1 - t), 0.011, ["#ffd84a", "#ff7a8a", "#ffffff"][i % 3]);
    }
    b.ball(0, 0.17, 0, 0.024, "#ff7a8a");
  },
  berry(b) {
    b.shape(dome(0.112, 0.13), 0, -0.014, 0, "#e8384a");
    for (let i = 0; i < 16; i++) {
      const [a, up] = [i * 2.4, 0.15 + (i % 4) * 0.2];
      const r = 0.113 * Math.sqrt(1 - up * up);
      b.ball(Math.cos(a) * r, -0.014 + up * 0.13, Math.sin(a) * r, 0.007, "#ffe08a", [1, 1.4, 1]);
    }
    for (let k = 0; k < 6; k++) b.ball(Math.cos(k * 1.05) * 0.038, 0.116, Math.sin(k * 1.05) * 0.038, 0.03, "#5fae48", [1.2, 0.3, 0.6], { yaw: -k * 1.05 });
    b.tube(0, 0.115, 0, 0.008, 0.006, 0.035, "#4c8f3a", {}, 6);
  },
  mango(b) {
    b.shape(dome(0.112, 0.145).rotateZ(0.08), 0, -0.014, 0, "#ffb02e");
    b.shape(dome(0.09, 0.125).rotateZ(0.1), -0.03, 0.004, 0.012, "#ff7d4a");
    b.tube(0.012, 0.125, 0, 0.008, 0.007, 0.03, "#7a5233", {}, 6);
    b.ball(0.045, 0.148, 0, 0.042, "#5fae48", [1.2, 0.18, 0.5], { roll: 0.3 });
  },
  wizard(b) {
    b.tube(0, -0.012, 0, 0.18, 0.175, 0.012, "#4a3a8c", {}, 22);
    b.shape(new THREE.ConeGeometry(0.1, 0.17, 16), 0, 0.075, 0, "#5a48a6");
    b.shape(new THREE.ConeGeometry(0.05, 0.13, 12), 0.028, 0.185, -0.012, "#5a48a6", { roll: -0.5 });
    b.tube(0, 0.002, 0, 0.102, 0.09, 0.024, "#f2c14e", {}, 20);
    for (let i = 0; i < 6; i++) b.ball(Math.cos(i * 1.9) * 0.062, 0.05 + (i % 3) * 0.024, Math.sin(i * 1.9) * 0.062, 0.01, "#ffe08a");
  },
  halo(b) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      b.ball(Math.cos(a) * 0.13, 0.11 + 0.014 * Math.sin(a * 3), Math.sin(a) * 0.13, 0.013, "#f4ff9a", [1, 1, 1], { glows: true });
    }
  },
};

const FACES: Record<string, Make> = {
  glasses: (b, fit) => frames(b, fit, "#3a2a22", null),
  shades(b, fit) {
    frames(b, fit, "#23201f", "#1b1a22");
  },
  hearts(b, fit) {
    frames(b, fit, "#ff5a7e", null);
    for (const s of [-1, 1]) {
      const heart = new THREE.Shape();
      heart.moveTo(0, -1).bezierCurveTo(-1.6, 0.2, -0.9, 1.25, 0, 0.5).bezierCurveTo(0.9, 1.25, 1.6, 0.2, 0, -1);
      const size = fit.lens * 1.05;
      b.shape(new THREE.ExtrudeGeometry(heart, { depth: 0.12, bevelEnabled: false, curveSegments: 6 }).scale(size, size, size), s * fit.eye[0], fit.eye[1], fit.eye[2], "#ff6f92");
    }
  },
};

function frames(b: Builder, { eye, lens }: Fit, color: string, glass: string | null) {
  for (const s of [-1, 1]) {
    b.shape(new THREE.TorusGeometry(lens, 0.0062, 7, 24), s * eye[0], eye[1], eye[2], color, { yaw: s * 0.14 });
    if (glass) b.shape(new THREE.CylinderGeometry(lens, lens, 0.006, 22).rotateX(Math.PI / 2), s * eye[0], eye[1], eye[2], glass, { yaw: s * 0.14 });
    b.box(s * (eye[0] + lens + 0.004), eye[1] + 0.004, eye[2] - 0.075, 0.006, 0.01, 0.13, color, { yaw: s * -0.16 });
  }
  const gap = Math.max(0.012, eye[0] * 2 - lens * 2);
  b.box(0, eye[1] + 0.012, eye[2] + 0.004, gap + 0.012, 0.009, 0.009, color);
}

const NECKS: Record<string, Make> = {
  scarf: (b, fit) => scarf(b, fit, ["#d9483b", "#fff4ea"]),
  stars(b, fit) {
    scarf(b, fit, ["#33307a", "#33307a"]);
    const r = fit.neckRadius + 0.024;
    for (let i = 0; i < 14; i++) b.ball(Math.cos(i * 0.45) * r, (i % 2) * 0.018 - 0.008, Math.sin(i * 0.45) * r, 0.0085, "#ffe48a");
  },
  bow(b, { neckRadius }) {
    const r = neckRadius - 0.014;
    b.shape(ring(r, 0.0105), 0, 0, 0, "#23201f");
    for (const s of [-1, 1]) b.shape(new THREE.ConeGeometry(0.042, 0.07, 4).rotateZ(s * (Math.PI / 2)), s * 0.036, -0.012, r + 0.026, "#c8324a");
    b.ball(0, -0.012, r + 0.028, 0.018, "#e24a62");
  },
  shells(b, { neckRadius }) {
    const r = neckRadius - 0.01;
    b.shape(ring(r + 0.004, 0.005), 0, 0, 0, "#f4e6cf");
    for (let i = 0; i < 7; i++) {
      const a = Math.PI / 2 + (i - 3) * 0.32;
      b.ball(Math.cos(a) * (r + 0.02), -0.012 - (3 - Math.abs(i - 3)) * 0.007, Math.sin(a) * (r + 0.02), 0.021, ["#ffb7c5", "#fff0e0"][i % 2], [1, 1.1, 0.55], { yaw: Math.PI / 2 - a });
    }
  },
};

function scarf(b: Builder, { neckRadius: r }: Fit, [color, stripe]: [string, string]) {
  b.shape(new THREE.TorusGeometry(r + 0.004, 0.027, 9, 26).rotateX(Math.PI / 2).scale(1, 0.95, 1), 0, 0, 0, color);
  b.at(0.045, -0.07, r + 0.008, 0.25, () => {
    for (let i = 0; i < 4; i++) b.box(0.006 * i, -0.028 * i, 0.004 * i, 0.062, 0.03, 0.022, i % 2 ? stripe : color);
  });
  b.ball(0.035, -0.014, r + 0.022, 0.03, color);
}

/** Something to wear, and the bone it hangs on. */
export function makeOutfit(id: string, slot: Slot, species: Species, materials: BuildingMaterials, body?: { fit: Fit; at: (bone: string) => [number, number, number] }): { object: THREE.Object3D; bone: string } | null {
  const make = { head: { ...HATS, ...SHORE_HATS, ...DATE_HATS, ...PATH_HATS }, face: { ...FACES, ...SHORE_FACES }, neck: { ...NECKS, ...SHORE_NECKS, ...DATE_NECKS, ...PATH_NECKS } }[slot][id];
  if (!make) return null;
  const { fit, at } = body ?? { fit: FIT[species], at: SKELETONS[species].at };
  const b = new Builder(new Solids());
  make(b, fit);
  const object = b.finish(materials);
  const bone = slot === "neck" ? "neck" : "head";
  const from = at(bone);
  if (slot === "head") {
    object.position.set(fit.crown[0] - from[0], fit.crown[1] - from[1], fit.crown[2] - from[2]);
    object.scale.setScalar(fit.hatSize);
    object.rotation.x = -0.08;
  } else if (slot === "face") {
    object.position.set(-from[0], -from[1], -from[2]);
  } else {
    object.position.set(fit.neck[0] - from[0], fit.neck[1] - from[1], fit.neck[2] - from[2]);
    object.rotation.x = fit.neckTilt ?? 0.55;
    if (fit.neckDepth) object.scale.z = fit.neckDepth / fit.neckRadius;
  }
  return { object, bone };
}
