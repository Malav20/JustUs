// The loose things of rules/things.ts. Whoever touched one last works out where it goes, and tells
// the others: they let it move by itself in between, so that it never stands still on the way.

import * as THREE from "three";
import type { Loose, Physics } from "../physics/physics";
import { Solids } from "../rules/solids";
import { groundHeight } from "../rules/terrain";
import { THINGS, THING_KINDS, type Thing, type ThingLook } from "../rules/things";
import { Builder, makeBuildingMaterials } from "../world/builder";
import { freeItem } from "./item-shapes";
import type { Frame, Part, Stage } from "./stage";

const TELL_EVERY_S = 0.09;
const MOST_AT_ONCE = 8;
const SEEN_FROM = 90;
const LOST_AFTER_S = 40;

const SHAPES: Record<ThingLook, (b: Builder) => void> = {
  crate(b) {
    const half = 0.31;
    b.box(0, -half + 0.03, 0, 0.56, 0.56, 0.56, "#a9804f");
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.box(x * 0.27, -half, z * 0.27, 0.08, 0.62, 0.08, "#8a6238");
    for (const y of [-half, half - 0.08]) for (const s of [1, -1]) {
      b.box(0, y, s * 0.285, 0.5, 0.08, 0.05, "#8a6238");
      b.box(s * 0.285, y, 0, 0.05, 0.08, 0.5, "#8a6238");
    }
    for (const s of [1, -1]) b.box(0, -0.04, s * 0.29, 0.66, 0.07, 0.03, "#946b3f", { roll: s * 0.78 });
  },
  barrel(b) {
    b.tube(0, -0.41, 0, 0.25, 0.3, 0.41, "#9a6b3c", {}, 20);
    b.tube(0, 0, 0, 0.3, 0.25, 0.41, "#9a6b3c", {}, 20);
    for (const [y, r] of [[-0.32, 0.268], [-0.12, 0.292], [0.07, 0.292], [0.27, 0.268]]) b.tube(0, y, 0, r + 0.006, r + 0.006, 0.045, "#4a4642", { of: "metal" }, 20);
  },
  beachball(b) {
    const colors = ["#f4f1ea", "#d9483b", "#f4f1ea", "#3f8fc4", "#f4f1ea", "#f0b93a"];
    colors.forEach((color, i) => b.shape(new THREE.SphereGeometry(0.36, 6, 20, (i / 6) * Math.PI * 2, Math.PI / 3), 0, 0, 0, color, { of: "plain" }));
  },
  hay(b) {
    b.box(0, -0.275, 0, 1.1, 0.55, 0.6, "#d9b96a", { of: "straw" });
    for (const x of [-0.28, 0.28]) b.box(x, -0.281, 0, 0.022, 0.562, 0.612, "#8d6f3a", { of: "straw" });
  },
  pumpkin(b) {
    for (let i = 0; i < 9; i++) b.ball(Math.cos(i * 0.698) * 0.085, 0, Math.sin(i * 0.698) * 0.085, 0.13, "#d9762b", [1, 1.3, 1], { of: "plain" });
    b.tube(0.01, 0.13, 0, 0.028, 0.018, 0.1, "#6d7a3a", { roll: 0.2 }, 7);
  },
  coconut(b) {
    b.ball(0, 0, 0, 0.1, "#6b4a30", [1, 1.06, 1], { of: "straw" });
    for (let i = 0; i < 3; i++) b.ball(Math.cos(i * 2.1) * 0.028, 0.095, Math.sin(i * 2.1) * 0.028, 0.012, "#2c1e14");
  },
  bucket(b) {
    b.shape(new THREE.CylinderGeometry(0.16, 0.12, 0.32, 22, 1, true), 0, 0, 0, "#8f979c", { of: "plain" });
    b.shape(new THREE.CylinderGeometry(0.15, 0.112, 0.31, 22, 1, true).scale(-1, 1, 1), 0, 0.004, 0, "#6f767a", { of: "plain" });
    b.tube(0, -0.16, 0, 0.12, 0.12, 0.012, "#7b8387", {}, 20);
    b.shape(new THREE.TorusGeometry(0.16, 0.007, 6, 28).rotateX(Math.PI / 2), 0, 0.16, 0, "#a7afb3", { of: "plain" });
  },
  log(b) {
    b.tube(0, -0.65, 0, 0.145, 0.13, 1.3, "#7a5b3e", {}, 14);
    for (const y of [-0.652, 0.65]) b.tube(0, y, 0, 0.125, 0.125, 0.006, "#c9a87a", {}, 14);
    b.tube(0.13, 0.12, 0, 0.04, 0.03, 0.12, "#7a5b3e", { roll: -1 }, 8);
  },
  stone: (b) => b.shape(new THREE.IcosahedronGeometry(0.17, 3).scale(1.05, 0.9, 1), 0, 0.02, 0, "#9a9690", { of: "stone" }),
};

interface Live {
  thing: Thing;
  loose: Loose;
  object: THREE.Object3D;
  /** Counts who took it over, so that the newest one wins. */
  turn: number;
  isMine: boolean;
  /** The last word is out: it lies still. */
  isTold: boolean;
  lostFor: number;
  /** When a partner last told where it is. */
  heardAt: number;
}

export class Things implements Part {
  private readonly materials = makeBuildingMaterials();
  private readonly all: Live[];
  private untilTell = 0;
  private next = 0;
  private readonly goal = new THREE.Vector3();
  private readonly turnGoal = new THREE.Quaternion();

  constructor(private readonly stage: Stage, private readonly physics: Physics) {
    const { plain } = this.materials;
    plain.side = THREE.DoubleSide;
    this.all = THINGS.map((thing) => {
      const { shape, material, isLying } = THING_KINDS[thing.look];
      const [x, y, z] = this.homeOf(thing);
      const b = new Builder(new Solids());
      SHAPES[thing.look](b);
      const object = b.finish(this.materials);
      object.traverse((part) => { if (part instanceof THREE.Mesh) part.castShadow = part.receiveShadow = true; });
      stage.scene.add(object);
      const loose = physics.add(shape, material, x, y, z, thing.yaw, isLying);
      loose.body.sleep();
      object.position.set(x, y, z);
      object.quaternion.copy(loose.body.rotation());
      return { thing, loose, object, turn: 0, isMine: true, isTold: true, lostFor: 0, heardAt: -1e9 };
    });
    stage.partners.on("play", (_, { part, what, n }) => { if (part === "things") this.hear(what, n); });
  }

  private homeOf({ x, z, up = 0, look }: Thing): [number, number, number] {
    const { shape, isLying } = THING_KINDS[look];
    const floor = Math.max(groundHeight(x, z), this.stage.island.solids.floorAt(x, z, groundHeight(x, z)));
    return [x, floor + (shape.kind === "ball" || (shape.kind === "tube" && isLying) ? shape.radius : shape.height / 2) + up + 0.005, z];
  }

  /** Where a partner's thing is and how fast: x y z, its turn without w, vx vy vz, and whose turn. */
  private hear(id: string, n: number[]) {
    const live = this.all.find(({ thing }) => thing.id === id);
    if (!live || n.length !== 10 || n[9] < live.turn || n[9] > 1e9 || n.slice(0, 3).some((v) => Math.abs(v) > 1000) || n.slice(3, 9).some((v) => Math.abs(v) > 40)) return;
    // Both took it at the same moment: both agree on the one that is further east
    if (n[9] === live.turn && live.isMine && n[0] <= live.loose.body.translation().x) return;
    live.heardAt = performance.now();
    const { body } = live.loose;
    const [x, y, z, qx, qy, qz, vx, vy, vz, turn] = n;
    live.turn = turn;
    live.isMine = false;
    const at = body.translation(), r = body.rotation();
    const off = Math.hypot(x - at.x, y - at.y, z - at.z);
    // A little off is put right little by little
    const share = off > 2 ? 1 : 0.35;
    this.goal.set(at.x, at.y, at.z).lerp(new THREE.Vector3(x, y, z), share);
    this.turnGoal.set(r.x, r.y, r.z, r.w).slerp(new THREE.Quaternion(qx, qy, qz, Math.sqrt(Math.max(0, 1 - qx * qx - qy * qy - qz * qz))).normalize(), share);
    body.setTranslation(this.goal, true);
    body.setRotation(this.turnGoal, true);
    body.setLinvel({ x: vx, y: vy, z: vz }, true);
  }

  private tell(live: Live) {
    const { body } = live.loose;
    const p = body.translation(), r = body.rotation(), v = body.linvel();
    const side = r.w < 0 ? -1 : 1;
    const round = (value: number) => Math.round(value * 1000) / 1000;
    const cap = (value: number) => round(Math.max(-39, Math.min(39, value)));
    this.stage.partners.send({ type: "play", part: "things", what: live.thing.id, n: [round(p.x), round(p.y), round(p.z), round(r.x * side), round(r.y * side), round(r.z * side), cap(v.x), cap(v.y), cap(v.z), live.turn] });
  }

  /** For somebody who has just arrived: what isn't where it was. */
  tellAll() {
    for (const live of this.all) if (live.turn) this.tell(live);
  }

  private take(loose: Loose, quietFor = 0) {
    const live = this.all.find((other) => other.loose === loose);
    if (!live || (live.isMine && live.turn) || performance.now() - live.heardAt < quietFor) return;
    live.isMine = true;
    live.isTold = false;
    live.turn++;
  }

  update({ dt, camera }: Frame) {
    const { physics } = this;
    for (const loose of physics.touching("me")) this.take(loose);
    // What one of mine bumps into is mine as well, unless a partner is busy with it
    for (const live of this.all) if (live.isMine && live.turn && !live.loose.body.isSleeping()) {
      for (const next of physics.neighbours(live.loose)) this.take(next, 600);
    }
    this.untilTell -= dt;
    let words = this.untilTell < 0 ? MOST_AT_ONCE : 0;
    if (words) this.untilTell = TELL_EVERY_S;
    for (let i = 0; i < this.all.length; i++) {
      const live = this.all[(i + this.next) % this.all.length];
      const { loose: { body }, object } = live;
      const isAsleep = body.isSleeping();
      if (live.isMine && live.turn && words > 0 && !(isAsleep && live.isTold)) {
        this.tell(live);
        live.isTold = isAsleep;
        if (!--words) this.next = (i + this.next + 1) % this.all.length;
      }
      const p = body.translation();
      object.visible = camera.distanceToSquared(object.position) < SEEN_FROM ** 2;
      if (!isAsleep || live.lostFor) {
        const r = body.rotation();
        object.position.set(p.x, p.y, p.z);
        object.quaternion.set(r.x, r.y, r.z, r.w);
      }
      if (live.isMine && live.turn) this.bringBack(live, p, dt);
    }
  }

  /** What floats at sea or lies far from its place is back there after a while. */
  private bringBack(live: Live, p: { x: number; y: number; z: number }, dt: number) {
    const [x, y, z] = this.homeOf(live.thing);
    const isLost = p.y < 0.15 || Math.hypot(p.x - x, p.z - z) > 60;
    live.lostFor = isLost ? live.lostFor + dt : 0;
    if (live.lostFor < LOST_AFTER_S || this.stage.me.position.distanceTo(this.goal.set(p.x, p.y, p.z)) < 12) return;
    const { body } = live.loose;
    body.setTranslation({ x, y: y + 0.4, z }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    live.lostFor = 0;
    live.turn++;
    live.isTold = false;
  }

  dispose() {
    for (const { object, loose } of this.all) {
      freeItem(object, this.materials);
      this.physics.remove(loose);
    }
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}
