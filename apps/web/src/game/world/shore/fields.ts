// The lavender field, with a hive, and bees once they have come home.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { randomFrom } from "../../rules/random";
import { SHORE_PLACES, SHORE_SPOTS } from "../../rules/shore";
import { groundHeight, natureAt } from "../../rules/terrain";
import type { Builder } from "../builder";
import { DARK_WOOD, WOOD, bench, crate, fence, lampPost } from "../furniture";
import { realLook } from "../real/mode";
import type { Site, WorldPart } from "../island";
import { leaves, makePlantMaterial, paint } from "../plants";

const ROW = 2.1, STEP = 0.72;
const BEES = 34;
const gap = (a: { x: number; z: number }, x: number, z: number) => Math.hypot(x - a.x, z - a.z);

/** One bush: a grey-green cushion with flowers standing out of it all round. */
function bushShape(low: string, high: string): THREE.BufferGeometry {
  const parts = [leaves(0, 0.16, 0, 0.36, "#53663f", "#8a9c6a", 1)];
  for (let i = 0; i < 17; i++) {
    const turn = i * 2.4, out = 0.07 + 0.3 * Math.sqrt(i / 17);
    const spike = new THREE.CylinderGeometry(0.012, 0.042, 0.3, 4, 1, true).translate(0, 0.52, 0);
    spike.rotateX(out * 1.5).rotateY(turn).translate(Math.sin(turn) * out * 0.35, 0.06 - out * 0.25, Math.cos(turn) * out * 0.35);
    parts.push(paint(spike, low, high));
  }
  return mergeGeometries(parts.map((part) => { part.deleteAttribute("uv"); return part; }));
}

export function buildField(site: Site): WorldPart {
  const { lavender } = SHORE_PLACES;
  const { hive, blossoms } = SHORE_SPOTS;
  site.build((b) => {
    skep(b, hive.x, groundHeight(hive.x, hive.z), hive.z);
    bench(b, 41.2, groundHeight(41.2, 479), 479, Math.PI / 2, "#9a7fb8");
    cart(b, 33.4, groundHeight(33.4, 488.2), 488.2);
    dryingShed(b, 63.2, groundHeight(63.2, 474.5), 474.5);
    lampPost(b, 35.6, groundHeight(35.6, 479.6), 479.6, 2.5);
    for (const [x, z, yaw, length] of [[30, 470.5, 1.1, 5], [36.5, 463, 0.55, 5.5], [57, 463.4, -0.5, 5.5], [63.4, 492.5, -1.05, 5], [31.4, 494.4, -0.95, 4]]) fence(b, x, groundHeight(x, z) - 0.06, z, yaw, length);
  });

  // Rows of bushes; four of them have flowers that a bee can't pass by
  const random = randomFrom(88);
  const spot = new THREE.Object3D();
  const [plain, special]: [THREE.Matrix4[], THREE.Matrix4[]] = [[], []];
  const place = (x: number, z: number, size: number, list: THREE.Matrix4[]) => {
    spot.position.set(x, groundHeight(x, z) - 0.04, z);
    spot.rotation.set(0, random() * 6.28, 0);
    spot.scale.set(size, size * (0.9 + random() * 0.25), size);
    spot.updateMatrix();
    list.push(spot.matrix.clone());
  };
  const flowers: THREE.Vector3[] = [];
  for (let z = lavender.z - 17; z <= lavender.z + 17; z += ROW) {
    for (let x = lavender.x - 19; x <= lavender.x + 19; x += STEP) {
      const [px, pz, size] = [x + (random() - 0.5) * 0.16, z + (random() - 0.5) * 0.2, 0.9 + random() * 0.35];
      const isFree = gap(lavender, px, pz) < 18.5 && gap(hive, px, pz) > 2.7 && Math.abs(px - 41.2) > 1 && gap({ x: 63.2, z: 474.5 }, px, pz) > 3.4 && gap({ x: 33.4, z: 488.2 }, px, pz) > 2.6;
      if (!isFree || natureAt(px, pz).path > 0.25 || blossoms.some((at) => gap(at, px, pz) < 0.75) || gap(SHORE_SPOTS.villagers.juniper, px, pz) < 1.6) continue;
      place(px, pz, size, plain);
      if (plain.length % 9 === 0) flowers.push(new THREE.Vector3(px, groundHeight(px, pz) + 0.75, pz));
    }
  }
  blossoms.forEach(({ x, z }) => place(x, z, 1.55, special));

  // Photos of flowers stand in the same rows
  const isReal = Boolean(site.trees?.take("lavender", plain) && site.trees.take("blossom", special));
  const material = makePlantMaterial(site.sky);
  const shapes = [bushShape("#6a4fb0", "#b49af2"), bushShape("#e0a53a", "#fff0b0")];
  const bushes = (isReal ? [] : [plain, special]).map((matrices, i) => {
    const mesh = new THREE.InstancedMesh(shapes[i], material, matrices.length);
    const tint = new THREE.Color();
    matrices.forEach((matrix, k) => { mesh.setMatrixAt(k, matrix); mesh.setColorAt(k, tint.setScalar(0.88 + random() * 0.22)); });
    mesh.receiveShadow = true;
    mesh.castShadow = i === 1;
    site.scene.add(mesh);
    return mesh;
  });

  const body = mergeGeometries([
    paint(new THREE.SphereGeometry(0.055, 8, 6).scale(0.8, 0.8, 1.25), "#f2b32e", "#ffd34d"),
    paint(new THREE.SphereGeometry(0.047, 8, 5).scale(0.95, 0.95, 0.45).translate(0, 0, -0.022), "#2b2018", "#3a2a1e"),
    paint(new THREE.SphereGeometry(0.03, 7, 5).translate(0, 0, 0.066), "#2b2018", "#3a2a1e"),
    ...[-1, 1].map((s) => paint(new THREE.SphereGeometry(0.05, 7, 5).scale(1, 0.16, 0.55).translate(s * 0.06, 0.05, 0), "#e8f3fa", "#ffffff")),
  ]);
  const fur = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const bees = new THREE.InstancedMesh(body, fur, BEES);
  bees.frustumCulled = false;
  site.scene.add(bees);
  const door = new THREE.Vector3(hive.x, groundHeight(hive.x, hive.z) + 1.2, hive.z);
  const bee = new THREE.Object3D(), ahead = new THREE.Vector3();
  /** Where a bee is: from the hive to a flower, round it for a while, and on to the next. */
  const fly = (i: number, seconds: number, at: THREE.Vector3) => {
    const pace = seconds * (0.085 + (i % 5) * 0.012) + i * 3.7;
    const leg = Math.floor(pace), t = pace - leg;
    const stop = (n: number) => (n % 4 === 0 ? door : flowers[(i * 13 + n * 7) % flowers.length]);
    const way = Math.min(1, t / 0.45);
    const soft = way * way * (3 - 2 * way);
    at.copy(stop(leg)).lerp(stop(leg + 1), soft);
    const wide = 0.18 + 0.12 * (i % 3);
    at.x += Math.sin(seconds * 2.6 + i) * wide;
    at.z += Math.cos(seconds * 2.2 + i * 2) * wide;
    at.y += 0.5 * Math.sin(Math.PI * soft) + 0.08 * Math.sin(seconds * 5 + i);
    return at;
  };

  return {
    update({ seconds, awake, focus, dark }) {
      const away = gap(lavender, focus.x, focus.z);
      const isNear = away < 230 && focus.y < 200;
      bushes.forEach((mesh) => { mesh.visible = isNear; });
      bees.visible = awake.shore.bees && away < 60 && dark < 0.7;
      if (!bees.visible) return;
      for (let i = 0; i < BEES; i++) {
        fly(i, seconds, bee.position);
        bee.lookAt(fly(i, seconds + 0.08, ahead));
        bee.updateMatrix();
        bees.setMatrixAt(i, bee.matrix);
      }
      bees.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      [...bushes, bees].forEach((mesh) => { mesh.removeFromParent(); mesh.dispose(); });
      [...shapes, body, material, fur].forEach((thing) => thing.dispose());
    },
  };
}

/** A hive of woven straw, on a stand. */
function skep(b: Builder, x: number, y: number, z: number) {
  b.at(x, y, z, -0.6, () => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * 0.42, 0, sz * 0.42, 0.12, 0.6, 0.12, DARK_WOOD);
    b.box(0, 0.6, 0, 1.2, 0.1, 1.2, WOOD, { solid: true });
    b.solid(0, 0, 1, 1, 0, 0.6);
    for (let i = 0; i < 7; i++) {
      const wide = [0.46, 0.48, 0.46, 0.41, 0.33, 0.22, 0.1][i];
      b.shape(new THREE.TorusGeometry(wide, 0.085, 7, 22).rotateX(Math.PI / 2), 0, 0.78 + i * 0.145, 0, i % 2 ? "#e0b45c" : "#edc777");
    }
    b.tube(0, 0.7, 0, 0.46, 0.12, 0.98, "#d9aa52", {}, 16);
    b.tube(0, 0.74, 0.53, 0.11, 0.11, 0.06, "#3a2a1e", { pitch: Math.PI / 2 }, 12);
    b.post(0, 0, 0.5, 0.7, 1.7);
  });
}

function bunch(b: Builder, x: number, y: number, z: number, size = 1) {
  b.tube(x, y, z, 0.05 * size, 0.09 * size, 0.22 * size, "#8a9c6a", {}, 6);
  b.tube(x, y + 0.2 * size, z, 0.11 * size, 0.15 * size, 0.24 * size, "#8a6fd0", {}, 7);
}

function cart(b: Builder, x: number, y: number, z: number) {
  b.at(x, y, z, 0.5, () => {
    b.box(0, 0.55, 0, 2, 0.1, 1.15, WOOD, { solid: true });
    b.solid(0, 0, 1.8, 1, 0, 0.9);
    for (const s of [-1, 1]) {
      b.box(0, 0.65, s * 0.56, 2, 0.28, 0.07, "#b98a52");
      b.shape(new THREE.TorusGeometry(0.42, 0.055, 7, 20), 0.25, 0.44, s * 0.68, DARK_WOOD);
      for (let i = 0; i < 3; i++) b.box(0.25, 0.41, s * 0.68, 0.82, 0.06, 0.05, DARK_WOOD, { roll: (i * Math.PI) / 3 });
      b.box(-1.55, 0.5, s * 0.4, 1.3, 0.08, 0.08, DARK_WOOD, { roll: 0.2 });
    }
    for (let i = 0; i < 12; i++) bunch(b, -0.75 + (i % 6) * 0.3, 0.66, i < 6 ? -0.26 : 0.24, 1.15);
  });
}

function dryingShed(b: Builder, x: number, y: number, z: number) {
  b.at(x, y - 0.05, z, -Math.PI / 2 + 0.3, () => {
    const [w, d, h] = [3.6, 2.2, 2.5];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * w / 2, 0, sz * d / 2, 0.15, sz > 0 ? h : h + 0.45, 0.15, DARK_WOOD, { solid: true });
    for (let i = 0; i < 7; i++) b.box(-w / 2 - 0.15 + i * 0.65, h + 0.18, 0, 0.62, 0.09, d + 0.9, realLook.isOn ? (i % 2 ? "#8a7a62" : "#9a8a70") : i % 2 ? "#8a6fb0" : "#9a7fc0", { pitch: 0.2 });
    b.solid(0, 0, w + 0.6, d + 0.8, h + 0.02, h + 0.3);
    for (const pz of [-0.6, 0.3]) {
      b.box(0, h - 0.35, pz, w, 0.06, 0.06, DARK_WOOD);
      for (let i = 0; i < 8; i++) bunch(b, -1.5 + i * 0.43, h - 0.85, pz, 1.1);
    }
    crate(b, 1.1, 0, -0.6, 0.1, 0.8);
    for (let i = 0; i < 3; i++) b.tube(-1.2 + i * 0.38, 0, -0.7, 0.14, 0.14, 0.24, "#f0b84a", {}, 10);
  });
}
