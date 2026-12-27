// Whoever you meet on the way over: dolphins, gulls and buoys with a bell, and things that float
// about and want to be fished out.

import * as THREE from "three";
import { BUOYS, DOCKS, type Dock, type Vessel } from "../rules/sailing";
import { FLOAT_COUNT, SEA_FLOATS, type SeaFloat } from "../rules/sea-finds";
import { countMarks } from "../rules/progress";
import { Solids, box, post, type Solid } from "../rules/solids";
import { makeBoat, type BoatShape } from "../world/boat-shape";
import { Builder, type BuildingMaterials } from "../world/builder";
import { DARK_WOOD, crate } from "../world/furniture";
import type { Stage } from "./stage";

const SCOOP = 2.8;
const DOLPHINS = 3;
const GULLS = 8;
const VISIT_MS = 15000;

const FLOATS: Record<SeaFloat["look"], (b: Builder) => void> = {
  barrel: (b) => b.at(0, 0.02, 0, 0.4, () => {
    b.tube(0, -0.45, 0, 0.32, 0.4, 0.45, "#a87546", { roll: 0 });
    b.tube(0, 0, 0, 0.4, 0.32, 0.45, "#a87546");
    for (const y of [-0.28, 0.22]) b.tube(0, y, 0, 0.395, 0.395, 0.07, "#5d5f66");
  }),
  crate: (b) => crate(b, 0, -0.3, 0, 0.3, 0.8),
  bottle(b) {
    b.tube(0, -0.25, 0, 0.17, 0.17, 0.42, "#8fd6c4", { roll: 0.3 }, 14);
    b.tube(-0.07, 0.12, 0, 0.17, 0.06, 0.14, "#8fd6c4", { roll: 0.3 }, 14);
    b.tube(-0.13, 0.22, 0, 0.06, 0.06, 0.16, "#b98a5c", { roll: 0.3 }, 10);
    b.tube(0, -0.16, 0, 0.12, 0.12, 0.3, "#fbf0d4", { roll: 0.3 }, 10);
  },
  ring(b) {
    for (let i = 0; i < 8; i++) b.shape(new THREE.TorusGeometry(0.42, 0.14, 9, 6, Math.PI / 4).rotateX(Math.PI / 2).rotateY((i * Math.PI) / 4), 0, 0.02, 0, i % 2 ? "#fbf5ea" : "#e4483f");
  },
  duck(b) {
    b.ball(0, 0.08, 0, 0.32, "#ffd84a", [0.9, 0.72, 1.2]);
    b.ball(0, 0.42, 0.22, 0.2, "#ffe06a");
    b.ball(0, 0.38, 0.44, 0.08, "#f28c2e", [1.2, 0.5, 1.1]);
    b.ball(0, 0.2, -0.36, 0.1, "#ffd84a", [0.8, 1, 1]);
    for (const s of [-1, 1]) b.ball(s * 0.1, 0.48, 0.38, 0.03, "#201612");
  },
  coconut(b) {
    b.ball(0, 0, 0, 0.27, "#7d5a3c");
    for (let i = 0; i < 3; i++) b.ball(Math.cos(i * 2.1) * 0.09, 0.05 + Math.sin(i * 2.1) * 0.07, 0.25, 0.035, "#3a2a22");
    // A paper umbrella: it is on holiday
    b.tube(0.05, 0.2, 0, 0.012, 0.012, 0.45, "#efe6d5", { roll: -0.25 }, 5);
    b.shape(new THREE.ConeGeometry(0.24, 0.12, 9), 0.11, 0.66, 0, "#ff8fa8", { roll: -0.25 });
  },
};

function dolphin(b: Builder) {
  const [back, belly] = ["#6f8fae", "#dfe9f1"];
  b.ball(0, 0, 0, 0.34, back, [0.85, 0.85, 2.3]);
  b.ball(0, -0.07, 0.08, 0.3, belly, [0.82, 0.8, 2.1]);
  b.ball(0, 0.02, 0.72, 0.22, back, [0.9, 0.85, 1.1]);
  b.ball(0, -0.04, 0.98, 0.09, back, [0.9, 0.6, 1.9]);
  b.shape(new THREE.ConeGeometry(0.16, 0.36, 5).scale(0.25, 1, 1), 0, 0.38, -0.08, back, { pitch: -0.5 });
  for (const s of [-1, 1]) {
    b.ball(s * 0.32, -0.16, 0.3, 0.14, back, [1.6, 0.2, 0.7], { roll: s * -0.5, yaw: s * 0.5 });
    b.ball(s * 0.2, 0.02, -0.95, 0.15, back, [1.5, 0.16, 0.8], { yaw: s * 0.5 });
    b.ball(s * 0.17, 0.06, 0.78, 0.028, "#1c2430");
  }
  b.ball(0, 0, -0.72, 0.17, back, [0.7, 0.75, 1.7]);
}

/** One bird; its wings beat in the shader. */
function gullShape(): THREE.BufferGeometry {
  const w = [0.96, 0.97, 1], g = [0.62, 0.68, 0.76], y = [1, 0.66, 0.2];
  const points: number[] = [], colors: number[] = [];
  const face = (color: number[], ...p: number[][]) => { points.push(...p.flat()); for (let i = 0; i < 3; i++) colors.push(...color); };
  for (const s of [-1, 1]) {
    face(w, [0, 0.05, 0.34], [s * 0.09, 0, 0], [0, -0.06, 0.05]);
    face(w, [0, 0.05, 0.34], [0, 0.08, 0], [s * 0.09, 0, 0]);
    face(w, [0, 0.08, 0], [0, 0.02, -0.42], [s * 0.09, 0, 0]);
    face(w, [s * 0.09, 0, 0], [0, 0.02, -0.42], [0, -0.06, 0.05]);
    face(g, [s * 0.05, 0.04, 0.16], [s * 0.5, 0.1, 0.1], [s * 0.05, 0.04, -0.14]);
    face(g, [s * 0.5, 0.1, 0.1], [s * 0.46, 0.09, -0.1], [s * 0.05, 0.04, -0.14]);
    face(w, [s * 0.5, 0.1, 0.1], [s * 1.0, 0.02, -0.1], [s * 0.46, 0.09, -0.1]);
    face(w, [0, 0.02, -0.38], [s * 0.12, 0.02, -0.56], [0, 0.02, -0.54]);
  }
  face(y, [0.03, 0.04, 0.34], [-0.03, 0.04, 0.34], [0, 0.01, 0.46]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export class SeaCompany {
  private readonly floats: { float: SeaFloat; object: THREE.Object3D }[];
  private readonly buoys: { x: number; z: number; object: THREE.Object3D; light: THREE.MeshBasicMaterial; rung: number }[];
  private readonly dolphins: THREE.Object3D[];
  private readonly wet: boolean[] = Array(DOLPHINS).fill(true);
  private readonly gulls: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly flap = { value: 0 };
  private readonly spot = new THREE.Object3D();
  private readonly middle = new THREE.Vector3(6, 0, 150);
  private readonly glowShape = new THREE.SphereGeometry(0.17, 12, 8);

  constructor(private readonly stage: Stage, materials: BuildingMaterials) {
    const { scene, island } = stage;
    const make = (work: (b: Builder) => void) => {
      const b = new Builder(new Solids());
      work(b);
      const object = b.finish(materials);
      object.rotation.order = "YXZ";
      scene.add(object);
      return object;
    };
    this.floats = SEA_FLOATS.map((float) => ({ float, object: make(FLOATS[float.look]) }));
    this.buoys = BUOYS.map(({ x, z }, i) => {
      const object = make((b) => {
        b.tube(0, -0.5, 0, 0.75, 0.85, 0.75, i % 2 ? "#4f9a72" : "#d9483b", {}, 14);
        b.tube(0, 0.25, 0, 0.85, 0.7, 0.14, "#fbf5ea", {}, 14);
        for (let k = 0; k < 4; k++) b.tube(Math.cos(k * 1.57 + 0.78) * 0.32, 0.35, Math.sin(k * 1.57 + 0.78) * 0.32, 0.04, 0.035, 1.5, "#fbf5ea", { roll: Math.cos(k * 1.57 + 0.78) * 0.16, pitch: -Math.sin(k * 1.57 + 0.78) * 0.16 }, 6);
        b.tube(0, 1.8, 0, 0.32, 0.26, 0.1, DARK_WOOD, {}, 10);
        b.tube(0, 1.18, 0, 0.21, 0.09, 0.28, "#f2c14e", {}, 12);
        b.ball(0, 1.16, 0, 0.06, "#8a5a34");
      });
      const light = new THREE.MeshBasicMaterial({ color: "#fff3c0", fog: false });
      const lamp = new THREE.Mesh(this.glowShape, light);
      lamp.position.y = 2.05;
      object.add(lamp);
      object.position.set(x, 0, z);
      island.solids.add(post(x, z, 0.85, -0.6, 2));
      return { x, z, object, light, rung: 0 };
    });
    this.dolphins = Array.from({ length: DOLPHINS }, () => make(dolphin));

    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uFlap = this.flap;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uFlap;")
        .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
          float own = instanceMatrix[3].x * 0.05 + float(gl_InstanceID) * 1.7;
          float beat = sin(uFlap * 7.0 + own) * smoothstep(-0.2, 0.5, sin(uFlap * 0.55 + own));
          transformed.y += abs(position.x) * (0.12 + 0.62 * beat) - 0.25 * position.x * position.x;`);
    };
    this.gulls = new THREE.InstancedMesh(gullShape(), material, GULLS);
    this.gulls.frustumCulled = false;
    scene.add(this.gulls);
  }

  update(dt: number, seconds: number, dark: number, boat: Vessel | null) {
    const { me, quests, sound, view } = this.stage;
    const { position: eye } = view.camera;
    const isUp = eye.y > 0;
    const heave = (x: number, z: number) => 0.09 * Math.sin(seconds * 1.3 + x) + 0.05 * Math.sin(seconds * 2.2 + z);

    for (const { float, object } of this.floats) {
      const { x, z, id } = float;
      object.visible = !quests.has(id) && isUp && Math.hypot(eye.x - x, eye.z - z) < 170;
      if (!object.visible) continue;
      object.position.set(x + Math.sin(seconds * 0.2 + z) * 0.8, heave(x, z), z + Math.cos(seconds * 0.17 + x) * 0.8);
      object.rotation.set(0.14 * Math.sin(seconds * 1.1 + z), seconds * 0.12 + x, 0.16 * Math.sin(seconds * 0.9 + x));
      const from = boat ?? me.position;
      if (Math.hypot(from.x - object.position.x, from.z - object.position.z) > (boat ? SCOOP : 1.5) || (!boat && !me.isSwimming)) continue;
      quests.sparkles.burst(object.position.x, 0.6, object.position.z, ["#c8f1f7", "#ffffff", "#ffe08a"], 30, 3);
      sound.play("splash");
      sound.play("find");
      quests.toast(float.icon, `Fished out: ${float.name}!  ${countMarks(quests.read().marks, "sea-float-") + 1} of ${FLOAT_COUNT}  +3 ❤`);
      quests.add(id);
    }

    for (const buoy of this.buoys) {
      const { x, z, object, light } = buoy;
      const distance = Math.hypot(me.position.x - x, me.position.z - z);
      object.visible = Math.hypot(eye.x - x, eye.z - z) < 300 && isUp;
      const roll = 0.13 * Math.sin(seconds * 1.15 + z);
      object.position.y = heave(x, z);
      object.rotation.set(0.1 * Math.sin(seconds * 0.9 + x), 0, roll);
      light.color.setScalar(0.35 + (0.65 + dark * 0.6) * (Math.sin(seconds * 1.6 + z) > 0.2 ? 1 : 0.15));
      // It rings whenever it leans over
      if (Math.sign(roll) !== Math.sign(buoy.rung)) {
        buoy.rung = roll;
        if (distance < 34 && !me.isDiving) sound.play("buoy", 0.9 + (z % 5) * 0.05);
      }
    }

    this.jump(seconds, boat, isUp);

    // Gulls sleep at night. By day they follow the boat, or hang about over the nearest pier
    const pier = DOCKS.reduce((best, dock) => (Math.hypot(dock.x - me.position.x, dock.z - me.position.z) < Math.hypot(best.x - me.position.x, best.z - me.position.z) ? dock : best));
    const home = boat ?? pier;
    if (Math.hypot(this.middle.x - home.x, this.middle.z - home.z) > 150) this.middle.set(home.x, 0, home.z);
    this.middle.x += (home.x - this.middle.x) * (1 - Math.exp(-0.9 * dt));
    this.middle.z += (home.z - this.middle.z) * (1 - Math.exp(-0.9 * dt));
    this.gulls.visible = dark < 0.7 && isUp && Math.hypot(eye.x - this.middle.x, eye.z - this.middle.z) < 150;
    if (!this.gulls.visible) return;
    this.flap.value = seconds;
    for (let i = 0; i < GULLS; i++) {
      const wide = 7 + ((i * 5) % 11), turn = seconds * (0.24 + (i % 3) * 0.05) * (i % 2 ? 1 : -1) + i * 2.1;
      const { spot } = this;
      spot.position.set(this.middle.x + Math.cos(turn) * wide, 7 + (i % 4) * 1.6 + Math.sin(seconds * 0.6 + i) * 0.9, this.middle.z + Math.sin(turn) * wide * 0.8);
      spot.rotation.set(0, -turn + (i % 2 ? 0 : Math.PI), i % 2 ? 0.35 : -0.35);
      spot.scale.setScalar(0.85);
      spot.updateMatrix();
      this.gulls.setMatrixAt(i, spot.matrix);
    }
    this.gulls.instanceMatrix.needsUpdate = true;
  }

  /** Dolphins jump beside a fast boat. When and where comes from the clock, so both of you see them. */
  private jump(seconds: number, boat: Vessel | null, isUp: boolean) {
    const now = Date.now();
    const visit = Math.floor(now / VISIT_MS);
    const luck = Math.abs(Math.sin(visit * 91.7) * 43758.5) % 1;
    const age = (now % VISIT_MS) / 1000;
    const isHere = boat !== null && boat.speed > 5 && luck < 0.75 && age < 9.5 && isUp;
    const side = luck < 0.37 ? 1 : -1;
    this.dolphins.forEach((object, i) => {
      const t = (age - i * 0.55) / 1.9;
      const u = (t % 1) / 0.62; // most of each leap is in the air
      object.visible = isHere && t > 0 && t < 4 && u < 1;
      if (!boat || !isHere || t < 0 || t > 4) return;
      const [sin, cos] = [Math.sin(boat.heading), Math.cos(boat.heading)];
      const ahead = -3.5 + i * 2.6 + (t % 1) * 4 + Math.sin(age * 0.5) * 1.5, out = side * (4.2 + (i % 2) * 1.9);
      const y = 5.6 * u * (1 - u) - 0.45;
      object.position.set(boat.x + sin * ahead + cos * out, y, boat.z + cos * ahead - sin * out);
      object.rotation.set(-Math.atan(2.0 * (1 - 2 * u)) * 0.85, boat.heading, 0.2 * Math.sin(seconds * 2 + i));
      const isWet = !object.visible || y < 0.05;
      if (isWet !== this.wet[i]) {
        this.stage.quests.sparkles.burst(object.position.x, 0.2, object.position.z, ["#dff6fb", "#ffffff"], 14, 2.6, 0.7);
        if (i === 0) this.stage.sound.play("splash");
      }
      this.wet[i] = isWet;
    });
  }

  dispose() {
    const objects = [...this.floats, ...this.buoys].map(({ object }) => object).concat(this.dolphins);
    for (const object of objects) {
      object.removeFromParent();
      object.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    }
    this.buoys.forEach(({ light }) => light.dispose());
    this.glowShape.dispose();
    this.gulls.removeFromParent();
    this.gulls.geometry.dispose();
    this.gulls.material.dispose();
    this.gulls.dispose();
  }
}

/** The boats that wait at both docks. Each is away while a sailing boat needs its place. */
export class Moorings {
  readonly slips: { dock: Dock; shape: BoatShape; solid: Solid; isThere: boolean }[];

  constructor(private readonly stage: Stage, materials: BuildingMaterials) {
    this.slips = DOCKS.map((dock) => {
      const shape = makeBoat(materials);
      shape.object.position.set(dock.x, 0, dock.z);
      stage.scene.add(shape.object);
      return { dock, shape, solid: box(dock.x, dock.z, 1.9, 4.6, -0.4, 0.62, dock.heading), isThere: false };
    });
  }

  update(seconds: number, boats: Vessel[]) {
    const { island, view } = this.stage;
    for (const slip of this.slips) {
      const { dock, shape: { object }, solid } = slip;
      const isThere = !boats.some(({ x, z }) => Math.hypot(x - dock.x, z - dock.z) < 10);
      if (isThere !== slip.isThere) {
        slip.isThere = isThere;
        if (isThere) island.solids.add(solid);
        else island.solids.remove(solid);
      }
      object.visible = isThere && view.camera.position.distanceTo(object.position) < 260;
      if (!object.visible) continue;
      object.position.y = 0.05 * Math.sin(seconds * 1.1 + dock.z) - 0.03;
      object.rotation.set(0.02 * Math.sin(seconds * 0.8 + dock.z), dock.heading, 0.035 * Math.sin(seconds * 0.95 + dock.z));
      slip.shape.update(seconds, 0, 0, 1, 0.08);
    }
  }

  dispose() {
    this.slips.forEach(({ shape }) => shape.dispose());
  }
}
