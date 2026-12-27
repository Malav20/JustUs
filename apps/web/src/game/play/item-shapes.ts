// Things to find and pick up. Each is built round its middle, about as big as a paw or a head.

import * as THREE from "three";
import { Solids } from "../rules/solids";
import { Builder, type BuildingMaterials } from "../world/builder";

export type ItemLook =
  | "bottle" | "glass" | "cog" | "pearl" | "cross" | "yarn" | "fish" | "present"
  | "compass" | "chick" | "mushroom" | "lily" | "shell" | "apple" | "musicbox";

const SHAPES: Record<Exclude<ItemLook, "glass">, (b: Builder, color: string) => void> = {
  bottle(b) {
    b.tube(0, -0.2, 0, 0.13, 0.13, 0.32, "#8fd6c4", {}, 14);
    b.tube(0, 0.12, 0, 0.13, 0.05, 0.1, "#8fd6c4", {}, 14);
    b.tube(0, 0.22, 0, 0.05, 0.05, 0.1, "#8fd6c4", {}, 10);
    b.tube(0, 0.3, 0, 0.045, 0.05, 0.07, "#b98a5c", {}, 10);
    b.tube(0, -0.14, 0, 0.09, 0.09, 0.24, "#fbf0d4", {}, 10);
    b.tube(0, -0.04, 0, 0.134, 0.134, 0.05, "#d9483b", {}, 14);
  },
  cog(b) {
    b.tube(0, -0.06, 0, 0.24, 0.24, 0.12, "#b98a5c", { pitch: Math.PI / 2 }, 16);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      b.box(Math.cos(a) * 0.27, Math.sin(a) * 0.27 - 0.055, 0, 0.11, 0.11, 0.12, "#a87546", { roll: a });
    }
    b.tube(0, -0.07, 0, 0.08, 0.08, 0.14, "#7a5233", { pitch: Math.PI / 2 }, 10);
  },
  pearl(b) {
    b.shape(new THREE.SphereGeometry(0.15, 18, 14), 0, 0, 0, "#fff4f6");
  },
  cross(b) {
    for (const yaw of [Math.PI / 4, -Math.PI / 4]) b.box(0, -0.02, 0, 1.3, 0.05, 0.26, "#c8443c", { yaw });
  },
  yarn(b, color) {
    b.shape(new THREE.SphereGeometry(0.19, 16, 12), 0, 0, 0, color);
    for (let i = 0; i < 6; i++) b.shape(new THREE.TorusGeometry(0.188, 0.014, 6, 22).rotateX(i * 0.52).rotateY(i * 1.1), 0, 0, 0, color);
    b.shape(new THREE.TorusGeometry(0.12, 0.013, 5, 12, 2.4).rotateX(Math.PI / 2), 0.15, -0.17, 0.05, color);
  },
  fish(b) {
    b.ball(0, 0, 0, 0.17, "#ffc53a", [0.5, 0.85, 1.35]);
    b.shape(new THREE.ConeGeometry(0.15, 0.2, 4).scale(0.3, 1, 1).rotateX(Math.PI / 2), 0, 0, -0.27, "#ffab2e");
    b.shape(new THREE.ConeGeometry(0.08, 0.13, 4).scale(0.3, 1, 1), 0, 0.17, -0.02, "#ffab2e");
    for (const s of [-1, 1]) b.ball(s * 0.07, 0.04, 0.13, 0.022, "#2a1c12");
  },
  present(b) {
    b.box(0, -0.28, 0, 0.56, 0.44, 0.56, "#e8566a");
    b.box(0, 0.12, 0, 0.64, 0.12, 0.64, "#f27a8b");
    b.box(0, -0.285, 0, 0.13, 0.54, 0.655, "#ffe08a");
    b.box(0, -0.285, 0, 0.655, 0.54, 0.13, "#ffe08a");
    for (const s of [-1, 1]) b.shape(new THREE.TorusGeometry(0.1, 0.032, 7, 16).scale(1.2, 0.85, 1), s * 0.12, 0.3, 0, "#ffd25a", { roll: s * 0.4 });
  },
  compass(b) {
    b.tube(0, -0.04, 0, 0.16, 0.16, 0.08, "#d9a93b", { pitch: 0.9 }, 20);
    b.tube(0, 0.0, 0.02, 0.13, 0.13, 0.05, "#fbf5ea", { pitch: 0.9 }, 20);
    b.box(0, 0.03, 0.045, 0.03, 0.02, 0.19, "#d9483b", { pitch: 0.9, yaw: 0.5 });
  },
  chick(b) {
    b.ball(0, 0, 0, 0.15, "#ffd84a", [1, 0.95, 1.1]);
    b.ball(0, 0.16, 0.06, 0.1, "#ffe06a");
    b.shape(new THREE.ConeGeometry(0.03, 0.065, 5), 0, 0.15, 0.175, "#f28c2e", { pitch: Math.PI / 2 });
    for (const s of [-1, 1]) {
      b.ball(s * 0.045, 0.185, 0.14, 0.016, "#201612");
      b.ball(s * 0.14, 0.01, -0.01, 0.08, "#f7c93a", [0.35, 0.75, 1.15]);
      b.tube(s * 0.05, -0.21, 0, 0.012, 0.012, 0.08, "#f28c2e", {}, 5);
    }
  },
  mushroom(b) {
    b.tube(0, -0.2, 0, 0.055, 0.045, 0.24, "#e6ecf7", {}, 9);
    b.shape(new THREE.SphereGeometry(0.17, 16, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.8, 1), 0, 0.02, 0, "#4f7fe0");
    for (let i = 0; i < 5; i++) b.ball(Math.cos(i * 1.3) * 0.1, 0.12, Math.sin(i * 1.3) * 0.1, 0.022, "#dbe8ff");
  },
  lily(b) {
    b.tube(0, -0.24, 0, 0.012, 0.012, 0.3, "#5f9a45", {}, 5);
    for (let k = 0; k < 6; k++) b.ball(Math.cos(k * 1.05) * 0.08, 0.09, Math.sin(k * 1.05) * 0.08, 0.075, "#fff0a8", [0.8, 1.2, 0.8]);
    b.ball(0, 0.12, 0, 0.045, "#f2a93b");
  },
  shell(b) {
    for (let i = 0; i < 7; i++) b.ball(Math.sin((i - 3) * 0.32) * 0.12, Math.cos((i - 3) * 0.32) * 0.12 - 0.06, 0, 0.06, i % 2 ? "#ffb7c5" : "#ff9fb4", [0.55, 1.6, 0.7], { roll: -(i - 3) * 0.32 });
    b.ball(0, -0.09, 0, 0.06, "#ff9fb4", [1.3, 0.6, 0.8]);
  },
  apple(b) {
    b.ball(0, 0, 0, 0.16, "#e4483f", [1, 0.92, 1]);
    b.tube(0, 0.12, 0, 0.012, 0.01, 0.08, "#7a5233", {}, 5);
    b.ball(0.05, 0.18, 0, 0.045, "#6fae48", [1.4, 0.3, 0.7], { roll: 0.4 });
  },
  musicbox(b) {
    b.box(0, -0.22, 0, 0.7, 0.36, 0.5, "#8a4a5c");
    b.box(0, -0.2, 0, 0.74, 0.06, 0.54, "#f2c14e");
    b.box(0, 0.14, -0.2, 0.7, 0.42, 0.06, "#a35a6e", { pitch: -0.35 });
    b.tube(0.42, -0.05, 0, 0.03, 0.03, 0.12, "#f2c14e", { roll: Math.PI / 2 }, 8);
  },
};

const YARN_COLORS = ["#ef6f7a", "#5fa3d8", "#f2b93b", "#8fbf5a", "#b58ae0", "#f28c5a"];

export function makeItem(look: ItemLook, materials: BuildingMaterials, color = "#ffffff"): THREE.Object3D {
  if (look === "glass") {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.75, roughness: 0.15, transparent: true, opacity: 0.88, flatShading: true });
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.28).scale(0.75, 1.25, 0.45), material);
    shard.castShadow = true;
    group.add(shard);
    return group;
  }
  const b = new Builder(new Solids());
  SHAPES[look](b, color);
  return b.finish(materials);
}

export const yarnColor = (i: number) => YARN_COLORS[i % YARN_COLORS.length];

/** Frees what an item had for itself. */
export function freeItem(object: THREE.Object3D, materials: BuildingMaterials) {
  object.removeFromParent();
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    if (o.material !== materials.plain && o.material !== materials.glow) (o.material as THREE.Material).dispose();
  });
}
