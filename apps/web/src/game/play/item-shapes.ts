// Things to find and pick up. Each is built round its middle, about as big as a paw or a head.

import { realLook } from "../world/real/mode";
import * as THREE from "three";
import { Solids } from "../rules/solids";
import { Builder, type BuildingMaterials } from "../world/builder";

export type ItemLook =
  | "bottle" | "glass" | "cog" | "pearl" | "cross" | "yarn" | "fish" | "present"
  | "compass" | "chick" | "mushroom" | "lily" | "shell" | "apple" | "musicbox"
  | "plank" | "cloth" | "honeycomb" | "crystal" | "page" | "bee" | "bell" | "float" | "hammer" | "leaf" | "jar" | "towel"
  | "note" | "firefly";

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
  plank(b) {
    for (const [i, color] of ["#b98a5c", "#c99b6a"].entries()) {
      b.at(0, -0.12 + i * 0.09, 0, i * 0.35 - 0.15, () => {
        b.box(0, 0, 0, 1.25, 0.07, 0.26, color);
        for (const s of [-1, 1]) b.box(s * 0.628, 0.004, 0, 0.012, 0.062, 0.24, "#e2c08e");
        for (const x of [-0.5, 0.5]) b.ball(x, 0.075, 0.05, 0.018, "#5d5f66", [1, 0.5, 1]);
      });
    }
  },
  cloth(b) {
    // Sailcloth, rolled up and tied with a rope
    const long = { roll: Math.PI / 2 };
    b.tube(0, -0.42, 0, 0.17, 0.17, 0.84, "#fff6e6", long, 18);
    for (const x of [-1, 1]) for (const [radius, color] of [[0.13, "#ead9bd"], [0.085, "#fffaf0"], [0.04, "#ead9bd"]] as const) b.tube(x * 0.425, -0.006, 0, radius, radius, 0.012 + (0.13 - radius) * 0.08, color, long, 16);
    for (const x of [-0.22, 0.22]) b.shape(new THREE.TorusGeometry(0.176, 0.02, 7, 22).rotateY(Math.PI / 2), x, 0, 0, "#c0935c");
    b.box(0, -0.005, 0.09, 0.16, 0.18, 0.17, "#4f8fb0"); // a patch
    b.box(0.0, -0.17, -0.12, 0.8, 0.02, 0.24, "#fffaf0", { pitch: 0.12 }); // the loose end
  },
  honeycomb(b) {
    for (let q = -2; q <= 2; q++) {
      for (let r = -2; r <= 2; r++) {
        if (Math.abs(q + r) > 2) continue;
        const [x, y] = [0.155 * (q + r / 2), 0.134 * r];
        b.tube(x, y - 0.06, 0, 0.086, 0.086, 0.12, (q + r * 2) % 3 ? "#f5b638" : "#ffd366", { pitch: Math.PI / 2 }, 6);
        b.tube(x, y - 0.065, 0, 0.056, 0.056, 0.13, (q * 3 + r) % 4 ? "#d98a1e" : "#fff0b8", { pitch: Math.PI / 2 }, 6);
      }
    }
    b.ball(0.12, -0.36, 0.02, 0.045, "#ffc53a", [0.7, 1.5, 0.7]);
  },
  crystal(b) {
    const shard = (x: number, y: number, z: number, size: number, color: string, roll = 0) =>
      b.shape(new THREE.OctahedronGeometry(size).scale(0.55, 1.5, 0.55), x, y, z, color, { roll, glows: true });
    shard(0, 0.06, 0, 0.27, "#9ff0ea");
    shard(-0.17, -0.1, 0.05, 0.16, "#c7b6ff", 0.45);
    shard(0.17, -0.12, -0.03, 0.15, "#ffc4e4", -0.5);
    b.ball(0, -0.32, 0, 0.17, "#7d7a86", [1.4, 0.45, 1.1]);
  },
  page(b) {
    b.at(0, 0, 0, 0, () => {
      b.box(0, -0.24, 0, 0.36, 0.48, 0.012, "#fbf0d4", { roll: 0.12 });
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.box(i === 5 ? -0.05 : 0, 0.14 - i * 0.062, s * 0.009, i === 5 ? 0.14 : 0.25, 0.014, 0.004, "#8a6a4a", { roll: 0.12 });
      for (const s of [-1, 1]) b.ball(0.1, -0.17, s * 0.009, 0.03, "#c8443c", [1, 1, 0.15]); // a paw for a signature
    });
  },
  bee(b) {
    b.ball(0, 0, 0, 0.15, "#ffc53a", [0.85, 0.85, 1.25]);
    for (const z of [-0.07, 0.03]) b.shape(new THREE.TorusGeometry(0.118, 0.026, 7, 18), 0, 0, z, "#33261c");
    b.ball(0, 0.03, 0.17, 0.085, "#33261c");
    for (const s of [-1, 1]) {
      b.ball(s * 0.045, 0.06, 0.235, 0.022, "#ffffff");
      b.tube(s * 0.035, 0.1, 0.2, 0.007, 0.005, 0.09, "#33261c", { roll: -s * 0.35 }, 5);
      b.ball(s * 0.15, 0.13, -0.01, 0.12, "#e8f6ff", [1, 0.1, 0.62], { roll: s * 0.45, yaw: s * 0.4 });
    }
    b.shape(new THREE.ConeGeometry(0.025, 0.08, 6), 0, 0, -0.215, "#33261c", { pitch: -Math.PI / 2 });
  },
  bell(b) {
    b.tube(0, -0.12, 0, 0.17, 0.085, 0.2, "#f2c14e", {}, 18);
    b.tube(0, -0.15, 0, 0.19, 0.175, 0.04, "#ffd976", {}, 18);
    b.shape(new THREE.SphereGeometry(0.086, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.08, 0, "#f2c14e");
    b.shape(new THREE.TorusGeometry(0.035, 0.012, 6, 14), 0, 0.185, 0, "#d9a93b");
    b.ball(0, -0.17, 0, 0.042, "#a87c2a");
    for (const s of [-1, 1]) b.shape(new THREE.TorusGeometry(0.055, 0.018, 7, 14).scale(1.3, 0.85, 1), s * 0.075, 0.13, 0.05, "#5f9fd0", { roll: s * 0.5 });
  },
  float(b) {
    b.ball(0, 0, 0, 0.24, "#d9483b", [1, 0.92, 1]);
    b.tube(0, -0.055, 0, 0.243, 0.243, 0.12, "#fbf5ea", {}, 20);
    b.tube(0, 0.18, 0, 0.045, 0.04, 0.12, "#5d5f66", {}, 8);
    b.shape(new THREE.TorusGeometry(0.05, 0.014, 6, 14), 0, 0.33, 0, "#c0935c");
  },
  hammer(b) {
    b.tube(0, -0.34, 0, 0.032, 0.036, 0.6, "#c99b6a", { roll: 0.35 }, 8);
    b.at(-0.1, 0.24, 0, 0, () => {
      b.box(0, -0.06, 0, 0.3, 0.12, 0.12, "#6b7280", { roll: 0.35 });
      b.tube(-0.15, -0.105, 0, 0.075, 0.075, 0.07, "#8b93a3", { roll: 0.35 + Math.PI / 2 }, 10);
    });
    b.tube(0.105, -0.36, 0, 0.042, 0.042, 0.12, "#d9483b", { roll: 0.35 }, 8);
  },
  leaf(b) {
    const leaf = new THREE.Shape();
    leaf.moveTo(0, -0.3).bezierCurveTo(-0.32, -0.12, -0.24, 0.2, 0, 0.36).bezierCurveTo(0.24, 0.2, 0.32, -0.12, 0, -0.3);
    b.shape(new THREE.ExtrudeGeometry(leaf, { depth: 0.012, bevelEnabled: false, curveSegments: 8 }), 0, 0, 0, "#e2452f", { pitch: -0.9 });
    b.shape(new THREE.BoxGeometry(0.018, 0.74, 0.02), 0, -0.005, 0.014, "#a82c20", { pitch: -0.9 });
    for (let i = 0; i < 4; i++) b.shape(new THREE.BoxGeometry(i === 3 ? 0.12 : 0.24, 0.016, 0.006).translate(0.005, 0.13 - i * 0.085, 0.022), 0, 0, 0, "#ffe9c9", { pitch: -0.9 });
  },
  jar(b) {
    b.tube(0, -0.2, 0, 0.135, 0.145, 0.27, "#f0a52a", {}, 16);
    b.tube(0, 0.07, 0, 0.145, 0.11, 0.05, "#f7c565", {}, 16);
    b.tube(0, 0.12, 0, 0.13, 0.13, 0.06, "#b58ae0", {}, 16);
    b.tube(0, 0.09, 0, 0.175, 0.125, 0.045, "#cdb0ee", {}, 16);
    b.box(0, -0.13, 0.132, 0.15, 0.12, 0.03, "#fff6e6");
    b.ball(0, -0.07, 0.15, 0.026, "#ffc53a", [1.3, 0.9, 0.4]);
  },
  towel(b) {
    for (let i = 0; i < 3; i++) b.box(0, -0.16 + i * 0.105, 0, 0.52 - i * 0.015, 0.095, 0.34 - i * 0.012, ["#bfe3ea", "#fffaf0", "#bfe3ea"][i]);
    b.box(0.12, -0.165, 0, 0.055, 0.325, 0.352, "#4f8fb0");
  },
  note(b, color) {
    // Two notes that hold hands
    for (const s of [-1, 1]) {
      b.ball(s * 0.15 - 0.03, -0.17, 0, 0.085, color, [1.25, 0.9, 0.8], { roll: 0.35 });
      b.tube(s * 0.15 + 0.055, -0.16, 0, 0.014, 0.014, 0.42, color, {}, 8);
    }
    b.box(0.055, 0.2, 0, 0.33, 0.075, 0.035, color, { roll: 0.12 });
  },
  firefly(b) {
    b.ball(0, 0, -0.05, 0.075, "#e9ff8a", [1, 1, 1.35], { glows: true });
    b.ball(0, 0.015, 0.075, 0.055, "#4a3a2a");
    for (const s of [-1, 1]) {
      b.ball(s * 0.085, 0.075, -0.01, 0.075, "#eef6ff", [1.1, 0.12, 0.7], { roll: s * 0.45 });
      b.ball(s * 0.024, 0.04, 0.12, 0.014, "#ffffff");
      b.tube(s * 0.02, 0.055, 0.09, 0.004, 0.004, 0.07, "#4a3a2a", { roll: -s * 0.4 }, 5);
    }
  },
};

const YARN_COLORS = ["#ef6f7a", "#5fa3d8", "#f2b93b", "#8fbf5a", "#b58ae0", "#f28c5a"];

/** A chased brass fish charm. Raised ribs catch the light even lying on its side. */
function brassFish() {
  const charm = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0xc19349, roughness: 0.34, metalness: 0.54 });
  function cast(shape: THREE.BufferGeometry, x = 0, y = 0, z = 0, material = brass) {
    const part = new THREE.Mesh(shape, material);
    part.position.set(x, y, z);
    part.castShadow = part.receiveShadow = true;
    charm.add(part);
  }
  const profile = [[0, -0.19], [0.024, -0.18], [0.032, -0.13], [0.075, -0.052], [0.094, 0.025], [0.087, 0.09], [0.056, 0.153], [0.016, 0.2], [0, 0.202]];
  cast(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 28).rotateX(Math.PI / 2).scale(0.44, 1, 1));
  const fin = new THREE.Shape();
  fin.moveTo(-0.17, 0);
  fin.quadraticCurveTo(-0.22, 0.078, -0.304, 0.095);
  fin.quadraticCurveTo(-0.226, 0, -0.304, -0.095);
  fin.quadraticCurveTo(-0.22, -0.078, -0.17, 0);
  cast(new THREE.ExtrudeGeometry(fin, { depth: 0.012, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 3 }).translate(0, 0, -0.006).rotateY(-Math.PI / 2));
  for (const [r, z] of profile.slice(2, 6)) cast(new THREE.TorusGeometry(r, 0.004, 6, 28).scale(0.44, 1, 1), 0, 0, z);
  for (const side of [-1, 1]) cast(new THREE.SphereGeometry(0.013, 12, 8), side * 0.029, 0.022, 0.122, new THREE.MeshStandardMaterial({ color: 0x312716, roughness: 0.25 }));
  cast(new THREE.TorusGeometry(0.024, 0.004, 6, 20).rotateY(Math.PI / 2), 0, 0, 0.22);
  return charm;
}

export function makeItem(look: ItemLook, materials: BuildingMaterials, color = "#ffffff"): THREE.Object3D {
  if (look === "fish" && realLook.isOn) return brassFish();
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
