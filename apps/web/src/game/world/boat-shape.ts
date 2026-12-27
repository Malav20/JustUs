// The Bucket: a small sailing boat with room for four, and a leak.

import * as THREE from "three";
import { Solids } from "../rules/solids";
import { Builder, type BuildingMaterials } from "./builder";
import { DARK_WOOD, WOOD } from "./furniture";

const LONG = 2.6, WIDE = 1.15, HIGH = 0.95;
const RIM = 0.62; // height of the edge above the water
export const DECK = 0.16;
const MAST = { z: 0.62, height: 4.7 };

export interface BoatShape {
  object: THREE.Group;
  /** sail and wind from 0 to 1, water from 0 to 1, side is which way the sail swings. */
  update(seconds: number, sail: number, wind: number, side: number, water: number): void;
  dispose(): void;
}

function sailShape(): THREE.BufferGeometry {
  // A gaff sail: from the mast back to the end of the boom, bulging to one side
  const [across, up] = [8, 8];
  const spot = (u: number, v: number) => {
    const long = (1 - v) * 2.35 + v * 0.95;
    return [0.62 * Math.sin(Math.PI * Math.min(1, u * 0.95 + 0.05)) * Math.sin(Math.PI * (0.18 + v * 0.7)), v * 3.05 + u * v * 0.35, -u * long];
  };
  const points: number[] = [], colors: number[] = [];
  const [cream, red] = [new THREE.Color("#fff3dc"), new THREE.Color("#d9584a")];
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < up; j++) {
      const [a, b, c, d] = [spot(i / across, j / up), spot((i + 1) / across, j / up), spot((i + 1) / across, (j + 1) / up), spot(i / across, (j + 1) / up)];
      points.push(...a, ...b, ...c, ...a, ...c, ...d);
      const color = j % 4 === 1 ? red : cream;
      for (let k = 0; k < 6; k++) colors.push(color.r, color.g, color.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function hull(b: Builder) {
  const half = (size: number) => new THREE.SphereGeometry(1, 22, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(WIDE * size, HIGH * size, LONG * size);
  b.shape(half(1), 0, RIM, 0, "#3f7f8c");
  b.shape(half(0.92), 0, RIM + 0.01, 0, "#d9b98a");
  b.shape(new THREE.TorusGeometry(1, 0.05, 7, 34).rotateX(Math.PI / 2).scale(WIDE + 0.01, 1.2, LONG + 0.02), 0, RIM, 0, "#ffd25a");
  b.shape(new THREE.TorusGeometry(1, 0.025, 6, 34).rotateX(Math.PI / 2).scale(WIDE * 0.96, 1, LONG * 0.96), 0, RIM - 0.24, 0, "#fff3dc");
  b.shape(new THREE.CylinderGeometry(1, 1, 0.05, 22).scale(WIDE * 0.86, 1, LONG * 0.86), 0, DECK - 0.03, 0, "#c9a572");
  for (const [z, wide] of [[-1.62, 1.35], [1.5, 1.3]] as const) b.box(0, DECK + 0.02, z, wide, 0.1, 0.62, WOOD);
  // Two patches, because it leaks, and the bucket
  b.box(WIDE * 0.9, RIM - 0.2, -0.6, 0.06, 0.34, 0.5, "#e58aa5", { yaw: 0.12 });
  b.box(-WIDE * 0.86, RIM - 0.24, 0.9, 0.06, 0.3, 0.42, "#ffe08a", { yaw: 0.2 });
  b.tube(0.55, DECK, 0.72, 0.13, 0.18, 0.3, "#8f98a8", {}, 14);
  b.tube(0.55, DECK + 0.29, 0.72, 0.185, 0.185, 0.03, "#5d5f66", {}, 14);
  b.shape(new THREE.TorusGeometry(0.17, 0.012, 5, 14, Math.PI), 0.55, DECK + 0.31, 0.72, "#5d5f66", { pitch: 0.5 });
  // Rudder and tiller
  b.box(0, -0.35, -LONG - 0.02, 0.07, 1.05, 0.34, DARK_WOOD);
  b.box(0, RIM + 0.06, -LONG + 0.3, 0.06, 0.06, 0.75, DARK_WOOD);
  // Mast, with a flag on top
  b.tube(0, 0.05, MAST.z, 0.085, 0.06, MAST.height, DARK_WOOD, {}, 9);
  b.ball(0, MAST.height + 0.08, MAST.z, 0.09, "#ffd25a");
  const flag = new THREE.BufferGeometry().setFromPoints([[0, 0, 0], [0, 0.34, 0], [0, 0.17, -0.62]].map((p) => new THREE.Vector3(...(p as [number, number, number]))));
  b.shape(flag, 0, MAST.height - 0.4, MAST.z - 0.05, "#e4483f");
  const rope = (to: [number, number, number]) => {
    const from = new THREE.Vector3(0, MAST.height - 0.15, MAST.z), end = new THREE.Vector3(...to);
    const line = new THREE.CylinderGeometry(0.012, 0.012, from.distanceTo(end), 4);
    line.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, end.clone().sub(from).normalize()));
    from.lerp(end, 0.5);
    b.shape(line, from.x, from.y, from.z, "#efe6d5");
  };
  rope([0, RIM, LONG]);
  for (const s of [-1, 1]) rope([s * WIDE * 0.97, RIM, 0.35]);
  // A lantern at the bow, and the name in nail heads would be too small to read
  b.tube(0, RIM, LONG - 0.12, 0.04, 0.03, 0.5, DARK_WOOD, {}, 6);
  b.box(0, RIM + 0.5, LONG - 0.12, 0.2, 0.26, 0.2, "#fff1c9", { glows: true });
  b.tube(0, RIM + 0.76, LONG - 0.12, 0.17, 0.04, 0.12, "#3d4450", { yaw: Math.PI / 4 }, 4);
}

export function makeBoat(materials: BuildingMaterials): BoatShape {
  const b = new Builder(new Solids());
  hull(b);
  const object = b.finish(materials);
  const rig = new THREE.Group();
  rig.position.set(0, 1.15, MAST.z - 0.08);
  object.add(rig);
  const boom = new Builder(new Solids());
  boom.box(0, -0.06, -1.22, 0.07, 0.07, 2.5, DARK_WOOD);
  rig.add(boom.finish(materials));
  const cloth = new THREE.Mesh(sailShape(), materials.plain);
  cloth.castShadow = cloth.receiveShadow = true;
  rig.add(cloth);
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(1, 26).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: "#3fa9b8", roughness: 0.12, transparent: true, opacity: 0.78 }),
  );
  pool.renderOrder = 2;
  object.add(pool);
  object.rotation.order = "YXZ";
  return {
    object,
    update(seconds, sail, wind, side, water) {
      const up = Math.max(0, sail);
      cloth.scale.set((0.12 + wind * 0.95) * side * (1 + 0.06 * Math.sin(seconds * 5)), 0.1 + 0.9 * up, 1);
      rig.rotation.y = side * (0.05 + 0.44 * up);
      pool.visible = water > 0.03;
      const wide = 0.62 + 0.3 * water;
      pool.scale.set(WIDE * wide, 1, LONG * wide);
      pool.position.y = DECK + 0.01 + water * 0.34;
      pool.rotation.set(0.05 * Math.sin(seconds * 1.7), 0, 0.07 * Math.sin(seconds * 1.3));
    },
    dispose() {
      object.removeFromParent();
      object.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      pool.material.dispose();
    },
  };
}

const TRAIL = 44;

/** Foam behind the boat: two lines that drift apart and fade. */
export class Wake {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly trail: { x: number; z: number; sin: number; cos: number; age: number; strong: number }[] = [];

  constructor(scene: THREE.Scene) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL * 4 * 3), 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(TRAIL * 4 * 4).fill(1), 4));
    const index: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) for (const s of [0, 2]) index.push(i * 4 + s, i * 4 + s + 1, i * 4 + s + 4, i * 4 + s + 1, i * 4 + s + 5, i * 4 + s + 4);
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: "#f2fbff", vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }

  update(dt: number, x: number, z: number, heading: number, speed: number, light: number) {
    const { trail, mesh } = this;
    trail.forEach((spot) => { spot.age += dt; });
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const now = { x: x - sin * 1.2, z: z - cos * 1.2, sin, cos, age: 0, strong: Math.min(1, Math.max(0, speed - 0.6) / 6) };
    const last = trail[1];
    if (!last || Math.hypot(now.x - last.x, now.z - last.z) > 0.7) trail.unshift(now);
    else trail[0] = now;
    if (trail.length > TRAIL) trail.length = TRAIL;
    while (trail.length && trail[trail.length - 1].age > 5) trail.pop();
    const position = mesh.geometry.getAttribute("position"), color = mesh.geometry.getAttribute("color");
    mesh.material.color.setScalar(0.35 + 0.65 * light);
    for (let i = 0; i < TRAIL; i++) {
      const spot = trail[Math.min(i, trail.length - 1)] ?? now;
      const fade = spot.strong * Math.max(0, 1 - spot.age / 4.2) ** 1.4 * 0.75;
      const apart = 0.75 + spot.age * 0.55, wide = 0.16 + spot.age * 0.32;
      [-apart - wide, -apart + wide * 0.4, apart - wide * 0.4, apart + wide].forEach((out, k) => {
        position.setXYZ(i * 4 + k, spot.x + spot.cos * out, 0.045, spot.z - spot.sin * out);
        color.setW(i * 4 + k, k === 0 || k === 3 ? 0 : fade);
      });
    }
    position.needsUpdate = color.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
