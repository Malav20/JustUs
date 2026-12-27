// What stands at the meeting points: a picnic, a buried treasure, two sets of bells, and lanterns.
// Each only shows how far the two of you are; the counting is in reunion.ts.

import * as THREE from "three";
import type { Activity, Role } from "../rules/paths";
import { BITES, LANTERNS_FLY, SONG, bellsOf, nextNote, seatOf, shareDone } from "../rules/reunions";
import { Solids } from "../rules/solids";
import { groundHeight } from "../rules/terrain";
import { Builder, makeBuildingMaterials, type BuildingMaterials } from "../world/builder";
import { softDot } from "../world/puffs";
import { freeObject } from "./campfire";
import { makeItem } from "./item-shapes";
import type { Stage } from "./stage";

export interface Now {
  dt: number;
  seconds: number;
  dark: number;
  role: Role;
  /** What each of you has done so far. */
  mine: number;
  theirs: number;
  /** Seconds since you have made it, or null. */
  over: number | null;
  /** Where each of you is. Null while nobody is there. */
  me: THREE.Vector3 | null;
  partner: THREE.Vector3 | null;
}

export abstract class Setting {
  protected readonly group = new THREE.Group();
  protected readonly materials: BuildingMaterials = makeBuildingMaterials();
  protected readonly y: number;

  constructor(protected readonly stage: Stage, protected readonly x: number, protected readonly z: number) {
    this.y = groundHeight(x, z);
    this.group.position.set(x, this.y, z);
    stage.scene.add(this.group);
  }

  protected build(make: (b: Builder) => void): THREE.Group {
    const b = new Builder(new Solids());
    make(b);
    const object = b.finish(this.materials);
    this.group.add(object);
    return object;
  }

  /** How high the ground is beside the middle. */
  protected ground(dx: number, dz: number): number {
    return groundHeight(this.x + dx, this.z + dz) - this.y;
  }

  protected burst(dx: number, dy: number, dz: number, colors: string[], count = 20, power = 2, seconds = 0.9) {
    this.stage.quests.sparkles.burst(this.x + dx, this.y + dy, this.z + dz, colors, count, power, seconds);
  }

  update(now: Now) {
    this.materials.glow.emissiveIntensity = 0.35 + 0.9 * now.dark;
    this.show(now);
  }

  protected abstract show(now: Now): void;

  dispose() {
    freeObject(this.group);
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}

const sideOf = (role: Role) => (role === "lion" ? -1 : 1);
const counted = ({ role, mine, theirs }: Now): Record<Role, number> => (role === "lion" ? { lion: mine, berry: theirs } : { lion: theirs, berry: mine });

// ── a picnic ────────────────────────────────────────────────────────────────
class Picnic extends Setting {
  /** The food in front of each of you, in the order in which it goes. */
  private readonly food: Record<Role, THREE.Object3D[]>;
  private eaten: Record<Role, number> = { lion: 0, berry: 0 };
  private untilPetals = 0;

  constructor(stage: Stage, x: number, z: number) {
    super(stage, x, z);
    const tile = 0.3, [wide, deep] = [9, 7];
    this.build((b) => {
      // Every square lies on its own bit of ground, so the blanket follows the meadow
      for (let i = 0; i < wide; i++) {
        for (let j = 0; j < deep; j++) {
          const dx = (i - (wide - 1) / 2) * tile, dz = (j - (deep - 1) / 2) * tile;
          b.box(dx, this.ground(dx, dz) - 0.05, dz, tile + 0.004, 0.13, tile + 0.004, (i + j) % 2 ? "#fff4e6" : i % 2 ? "#e98a8a" : "#d8434a", { of: "cloth" });
        }
      }
      const top = (dx: number, dz: number) => this.ground(dx, dz) + 0.08;
      b.at(0.05, top(0, -0.72), -0.72, 0.2, () => {
        b.tube(0, 0, 0, 0.21, 0.26, 0.24, "#b98a4c", {}, 20);
        b.shape(new THREE.TorusGeometry(0.24, 0.018, 8, 22, Math.PI), 0, 0.22, 0, "#9a6f38");
        b.shape(new THREE.TorusGeometry(0.255, 0.02, 7, 24).rotateX(Math.PI / 2), 0, 0.24, 0, "#a87a40");
        b.box(0.05, 0.235, 0.06, 0.36, 0.02, 0.26, "#fff4e6", { roll: 0.12, yaw: 0.4 });
      });
      // A jug of flowers, a jar of honey and a big pie in the middle
      b.at(-0.5, top(-0.5, -0.62), -0.62, 0, () => {
        b.tube(0, 0, 0, 0.06, 0.05, 0.17, "#8fc6d8", {}, 14);
        for (let i = 0; i < 6; i++) {
          const a = i * 1.05;
          b.tube(Math.cos(a) * 0.03, 0.15, Math.sin(a) * 0.03, 0.006, 0.006, 0.16, "#5f9a45", { roll: -Math.cos(a) * 0.35, pitch: Math.sin(a) * 0.35 }, 5);
          b.ball(Math.cos(a) * 0.085, 0.32, Math.sin(a) * 0.085, 0.038, i % 2 ? "#ffe27a" : "#fff0a8", [1, 0.7, 1]);
        }
      });
      b.at(0.02, top(0, 0.02), 0.02, 0, () => {
        b.tube(0, 0, 0, 0.2, 0.24, 0.02, "#ffffff", {}, 26);
        b.tube(0, 0.02, 0, 0.17, 0.2, 0.06, "#d9994a", {}, 26);
        for (let i = -2; i <= 2; i++) for (const yaw of [0.8, -0.8]) b.box(Math.cos(yaw) * i * 0.062, 0.078, -Math.sin(yaw) * i * 0.062, 0.026, 0.014, 0.35 - Math.abs(i) * 0.05, "#edbb6a", { yaw });
      });
      for (const s of [-1, 1]) {
        b.at(s * 0.62, top(s * 0.62, 0.42), 0.42, 0, () => {
          b.tube(0, 0, 0, 0.05, 0.062, 0.1, s < 0 ? "#f2b93b" : "#ef7f8e", {}, 16);
          b.tube(0, 0.082, 0, 0.056, 0.056, 0.008, "#c8543c", {}, 16);
        });
        b.tube(s * 0.7, top(s * 0.7, 0), 0, 0.17, 0.2, 0.018, "#ffffff", {}, 24);
      }
      for (const [dx, dz] of [[-1.22, -0.92], [1.22, -0.92]]) {
        b.tube(dx, top(dx, dz), dz, 0.055, 0.055, 0.02, "#7a5233", {}, 12);
        b.tube(dx, top(dx, dz) + 0.02, dz, 0.045, 0.045, 0.13, "#fff1c4", { glows: true }, 12);
        b.tube(dx, top(dx, dz) + 0.15, dz, 0.055, 0.02, 0.04, "#7a5233", {}, 12);
      }
    });
    const plate = (role: Role) => (["pie", "roll", "apple"] as const).map((what, i) => {
      const dx = sideOf(role) * 0.7 + (i - 1) * 0.1, dz = [0.05, -0.07, 0.06][i];
      const piece = this.build((b) => {
        if (what === "pie") b.shape(new THREE.CylinderGeometry(0.12, 0.1, 0.055, 6, 1, false, 0, 0.9), 0, 0.028, 0, "#e0a552");
        if (what === "roll") {
          b.ball(0, 0.035, 0, 0.055, "#d08d45", [1.3, 0.75, 0.9]);
          b.ball(0, 0.062, 0, 0.03, "#f7c93a", [1.4, 0.4, 0.8]);
        }
        if (what === "apple") {
          b.ball(0, 0.05, 0, 0.052, "#d9483b", [1, 0.95, 1]);
          b.tube(0, 0.09, 0, 0.005, 0.005, 0.03, "#6b4a2e", {}, 5);
        }
      });
      piece.position.set(dx, this.ground(sideOf(role) * 0.7, 0) + 0.1, dz);
      return piece;
    });
    this.food = { lion: plate("lion"), berry: plate("berry") };
  }

  protected show(now: Now) {
    const eaten = counted(now);
    for (const role of ["lion", "berry"] as const) {
      this.food[role].forEach((piece, i) => { piece.visible = i >= eaten[role]; });
      if (eaten[role] > this.eaten[role]) {
        const { x, y, z } = this.food[role][Math.min(BITES, eaten[role]) - 1].position;
        this.burst(x, y + 0.1, z, ["#f3c987", "#ffe9c4"], 14, 0.9, 0.6);
        this.stage.sound.play("yum", role === "lion" ? 0.8 : 1.15);
      }
      this.eaten[role] = eaten[role];
    }
    if (now.over === null) return;
    this.untilPetals -= now.dt;
    if (this.untilPetals > 0 || now.over > 7) return;
    this.untilPetals = 0.13;
    const a = Math.random() * Math.PI * 2, r = Math.random() * 2.6;
    this.burst(Math.cos(a) * r, 2.2 + Math.random(), Math.sin(a) * r, ["#ffc1d0", "#fff0f4", "#ff9fb4"], 7, 0.7, 1.9);
  }
}

// ── a buried treasure ───────────────────────────────────────────────────────
class Treasure extends Setting {
  private readonly cross: THREE.Object3D;
  private readonly heaps: THREE.Object3D[];
  private readonly hole: THREE.Object3D;
  private readonly chest = new THREE.Group();
  private readonly lid = new THREE.Group();
  private readonly gold: THREE.Object3D;
  private dug: Record<Role, number> = { lion: 0, berry: 0 };
  private open = 0;
  private untilCoins = 0;

  constructor(stage: Stage, x: number, z: number) {
    super(stage, x, z);
    this.cross = makeItem("cross", this.materials);
    this.cross.position.y = 0.05;
    this.group.add(this.cross);
    const sand = ["#e6cf9c", "#dcc28a"];
    this.heaps = [-1, 1].map((s) => {
      const heap = this.build((b) => {
        b.ball(0, 0, 0, 0.62, sand[0], [1, 0.42, 1.15], { of: "plain" });
        b.ball(0.2, 0.02, 0.4, 0.34, sand[1], [1, 0.45, 1], { of: "plain" });
        b.ball(-0.12, 0.04, -0.42, 0.3, sand[0], [1, 0.45, 1], { of: "plain" });
      });
      heap.position.set(s * 0.16, 0, s * -1.15);
      return heap;
    });
    this.hole = this.build((b) => {
      b.shape(new THREE.CircleGeometry(0.86, 30).rotateX(-Math.PI / 2), 0, 0.03, 0, "#8a6f45", { of: "plain" });
      b.shape(new THREE.TorusGeometry(0.88, 0.09, 8, 34).rotateX(Math.PI / 2).scale(1, 0.55, 1), 0, 0.03, 0, sand[1], { of: "plain" });
    });
    const [wood, dark, band] = ["#8a5a34", "#6b4327", "#e0ad3c"];
    const part = (into: THREE.Group, make: (b: Builder) => void) => { into.add(this.build(make)); };
    part(this.chest, (b) => {
      b.box(0, 0, 0, 1, 0.46, 0.62, wood, { of: "wood" });
      b.box(0, 0.4, 0, 0.9, 0.065, 0.52, dark, { of: "plain" });
      for (const s of [-0.42, 0, 0.42]) b.box(s, -0.005, 0, 0.075, 0.475, 0.645, band, { of: "metal" });
      b.box(0, 0.2, 0.325, 0.15, 0.17, 0.03, band, { of: "metal" });
    });
    part(this.lid, (b) => {
      b.shape(new THREE.CylinderGeometry(0.31, 0.31, 1, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI), 0, 0, 0.31, wood, { of: "wood" });
      for (const s of [-0.42, 0, 0.42]) b.shape(new THREE.CylinderGeometry(0.323, 0.323, 0.075, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI), s, 0, 0.31, band, { of: "metal" });
    });
    this.gold = this.build((b) => {
      for (let i = 0; i < 46; i++) {
        const a = i * 2.4, r = 0.27 * Math.sqrt(i / 46);
        b.shape(new THREE.CylinderGeometry(0.052, 0.052, 0.015, 12), Math.cos(a) * r * 1.5, 0.5 + 0.11 * (1 - r / 0.27) + 0.012 * (i % 3), Math.sin(a) * r * 0.85, i % 4 ? "#f6c945" : "#ffe08a", { pitch: Math.sin(i * 1.7) * 0.6, roll: Math.cos(i * 2.3) * 0.6, glows: true });
      }
      b.ball(0.2, 0.62, 0.05, 0.06, "#ff5a6e", [1, 0.8, 1], { glows: true });
      b.ball(-0.23, 0.61, 0.02, 0.05, "#5fc7f0", [1, 0.8, 1], { glows: true });
    });
    this.lid.position.set(0, 0.46, -0.31);
    this.chest.add(this.lid, this.gold);
    this.group.add(this.chest);
  }

  protected show(now: Now) {
    const { sound } = this.stage;
    const dug = counted(now);
    const share = shareDone("treasure", now.mine, now.theirs);
    for (const role of ["lion", "berry"] as const) {
      if (dug[role] > this.dug[role]) {
        this.burst(sideOf(role) * 0.7, 0.2, 0, ["#e6cf9c", "#cdb27c", "#f4e3bb"], 24, 2.7, 0.8);
        sound.crackle(0.35);
        if (dug[role] % 3 === 0) sound.play("talk", 0.6 + share * 0.8);
      }
      this.dug[role] = dug[role];
    }
    const grow = (object: THREE.Object3D, to: number) => {
      const size = object.scale.x + (Math.max(0.001, to) - object.scale.x) * (1 - Math.exp(-7 * now.dt));
      object.scale.setScalar(size);
      object.visible = size > 0.02;
    };
    this.cross.visible = share === 0;
    grow(this.hole, share ? 0.45 + 0.55 * share : 0);
    this.heaps.forEach((heap) => grow(heap, share ? 0.3 + 0.7 * share : 0));
    // It comes up out of the sand
    this.chest.visible = share > 0.4;
    const up = Math.max(0, (share - 0.4) / 0.6);
    this.chest.position.y += ((now.over === null ? -0.95 + 0.6 * up : 0.02) - this.chest.position.y) * (1 - Math.exp(-3.5 * now.dt));
    this.chest.rotation.z = now.over === null ? 0.1 * Math.sin(share * 9) : this.chest.rotation.z * Math.exp(-4 * now.dt);
    if (now.over !== null && now.over > 0.9) this.open = Math.min(1, this.open + now.dt * 1.3);
    this.lid.rotation.x = -1.95 * this.open * this.open * (3 - 2 * this.open);
    this.gold.visible = this.open > 0;
    this.materials.glow.emissiveIntensity = 0.55 + 0.35 * this.open;
    if (now.over === null || now.over < 1.2 || now.over > 5) return;
    this.untilCoins -= now.dt;
    if (this.untilCoins > 0) return;
    this.untilCoins = 0.22;
    this.burst(0, 0.75, 0, ["#ffd84a", "#fff3b0", "#ffb52e"], 16, 3.6, 1.1);
    sound.play("twinkle", 0.9 + Math.random() * 0.5);
  }
}

// ── two sets of bells ───────────────────────────────────────────────────────
const BELL_COLORS = ["#e05a4e", "#ef8f3c", "#f2c53d", "#79b851", "#3fa9a0", "#4f8fe0", "#9a6be0"];
const colorOf = (pitch: number) => BELL_COLORS[[0, 2, 4, 5, 7, 9].indexOf(pitch)] ?? BELL_COLORS[6];
const ENCORE_S = 0.36;

class Bells extends Setting {
  private readonly bells: { role: Role; pitch: number; object: THREE.Object3D; at: THREE.Vector3; swing: number }[] = [];
  private rung = 0;
  private encore = 0;

  constructor(stage: Stage, x: number, z: number) {
    super(stage, x, z);
    for (const role of ["lion", "berry"] as const) {
      const pitches = bellsOf(role), side = sideOf(role), width = 0.42 * pitches.length + 0.2;
      const middle = side * 1.15, ground = this.ground(middle, -0.35);
      this.build((b) => b.at(middle, ground, -0.35, 0, () => {
        for (const s of [-1, 1]) {
          b.tube((s * width) / 2, -0.2, 0, 0.045, 0.04, 1.62, "#8a5a34", { of: "wood" }, 10);
          b.ball((s * width) / 2, 1.45, 0, 0.065, "#e0ad3c", [1, 1, 1], { of: "metal" });
        }
        b.shape(new THREE.CylinderGeometry(0.035, 0.035, width + 0.16, 10).rotateZ(Math.PI / 2), 0, 1.36, 0, "#9b6840", { of: "wood" });
      }));
      pitches.forEach((pitch, i) => {
        const size = 1.18 - pitch * 0.045;
        const object = this.build((b) => {
          b.tube(0, -0.14, 0, 0.006, 0.006, 0.14, "#5a4634", {}, 6);
          b.shape(new THREE.LatheGeometry([[0.001, 0], [0.05, -0.005], [0.075, -0.05], [0.085, -0.12], [0.12, -0.185], [0.125, -0.2], [0.112, -0.2]].map(([r, h]) => new THREE.Vector2(r * size, h * size)), 22), 0, -0.13, 0, colorOf(pitch), { of: "metal" });
          b.ball(0, -0.13 - 0.2 * size, 0, 0.03 * size, "#5a4634");
        });
        const at = new THREE.Vector3(middle + (i - (pitches.length - 1) / 2) * 0.42, ground + 1.34, -0.35);
        object.position.copy(at);
        this.bells.push({ role, pitch, object, at, swing: 0 });
      });
    }
  }

  private ring(index: number) {
    const { who, pitch } = SONG[index];
    const bell = this.bells.find((b) => b.role === who && b.pitch === pitch);
    if (!bell) return;
    bell.swing = 1;
    this.stage.sound.play("bell", 0.5 * 2 ** (pitch / 12));
    this.burst(bell.at.x, bell.at.y - 0.25, bell.at.z, [colorOf(pitch), "#ffffff"], 16, 1.5, 0.8);
  }

  protected show(now: Now) {
    const count = Math.min(SONG.length, now.mine + now.theirs);
    if (count > this.rung && now.over === null) this.ring(count - 1);
    this.rung = count;
    // Once more from the start, by itself and without waiting
    if (now.over !== null) {
      const at = Math.floor((now.over - 1.1) / ENCORE_S);
      if (at >= this.encore && at < SONG.length) this.ring((this.encore = at + 1) - 1);
    }
    const next = now.over === null && now.me && now.partner ? nextNote(now.mine, now.theirs) : null;
    for (const bell of this.bells) {
      bell.swing *= Math.exp(-1.5 * now.dt);
      bell.object.rotation.z = 0.55 * bell.swing * Math.sin(now.seconds * 11);
      // The one that comes next hops a little
      const isNext = next?.who === bell.role && next.pitch === bell.pitch;
      bell.object.scale.setScalar(isNext ? 1.13 + 0.09 * Math.sin(now.seconds * 7) : 1);
    }
  }
}

// ── lanterns ────────────────────────────────────────────────────────────────
const SKY_LANTERNS = 90;
const HUES = ["#ffb04a", "#ff8a5c", "#ffd06a", "#ff9fb0", "#ffc07a"];

/** The flame is at the bottom, so there the paper is brightest. */
function litPaper(): THREE.BufferGeometry {
  const paper = new THREE.CylinderGeometry(0.3, 0.2, 0.52, 14, 5);
  const position = paper.getAttribute("position");
  const light = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) light.fill(0.68 + 0.85 * (0.5 - position.getY(i) / 0.52) ** 1.6, i * 3, i * 3 + 3);
  return paper.setAttribute("color", new THREE.BufferAttribute(light, 3));
}

class Lanterns extends Setting {
  private readonly held: Record<Role, { object: THREE.Group; lift: number; letGo: number }>;
  private readonly paper = litPaper();
  private readonly skin = new THREE.MeshBasicMaterial({ color: "#ffb75e", vertexColors: true, fog: false });
  private readonly halo = new THREE.SpriteMaterial({ map: softDot(), color: "#ffb060", transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  private readonly sky: THREE.InstancedMesh;
  private readonly from: { x: number; y: number; z: number; at: number; fast: number }[];
  private readonly dummy = new THREE.Object3D();
  private presses: Record<Role, number> = { lion: 0, berry: 0 };
  /** Away from you, to where they fly. */
  private readonly ahead = { x: Math.sin(LANTERNS_FLY), z: Math.cos(LANTERNS_FLY) };

  constructor(stage: Stage, x: number, z: number) {
    super(stage, x, z);
    const { ahead } = this;
    const make = () => {
      const object = new THREE.Group();
      const glow = new THREE.Sprite(this.halo);
      glow.scale.setScalar(1.9);
      object.add(new THREE.Mesh(this.paper, this.skin), glow);
      this.group.add(object);
      return { object, lift: 0, letGo: -99 };
    };
    this.held = { lion: make(), berry: make() };
    this.build((b) => {
      // A few wait along the edge of the cliff
      for (const [dx, dz] of [[1.5, -2.3], [2, -1.2], [2.1, 1.3], [1.5, 2.4], [-1.6, -2.1], [-1.5, 2.2]]) {
        const y = this.ground(dx, dz);
        b.tube(dx, y - 0.05, dz, 0.13, 0.13, 0.07, "#7a5233", {}, 12);
        b.tube(dx, y + 0.02, dz, 0.105, 0.12, 0.24, "#ffcf86", { glows: true }, 12);
        b.tube(dx, y + 0.26, dz, 0.125, 0.06, 0.05, "#7a5233", {}, 12);
      }
    });
    this.sky = new THREE.InstancedMesh(this.paper, new THREE.MeshBasicMaterial({ color: "#ffffff", vertexColors: true, fog: false }), SKY_LANTERNS);
    this.sky.frustumCulled = false;
    this.sky.visible = false;
    this.from = Array.from({ length: SKY_LANTERNS }, (_, i) => {
      // From the shore below you and from boats on the water
      const a = i * 2.4, r = 26 * Math.sqrt(i / SKY_LANTERNS);
      this.sky.setColorAt(i, new THREE.Color(HUES[i % HUES.length]));
      return { x: ahead.x * 30 + Math.cos(a) * r, y: -3 - (i % 5), z: ahead.z * 30 + Math.sin(a) * r, at: 0.4 + (i % 17) * 0.36, fast: 0.95 + (i % 7) * 0.09 };
    });
    this.group.add(this.sky);
  }

  protected show(now: Now) {
    const presses = counted(now);
    for (const role of ["lion", "berry"] as const) {
      const holder = role === now.role ? now.me : now.partner;
      const { held } = this;
      const lantern = held[role];
      if (presses[role] > this.presses[role]) {
        lantern.letGo = now.seconds;
        this.stage.sound.play("twinkle", role === "lion" ? 0.8 : 1);
      }
      this.presses[role] = presses[role];
      const isFree = now.over !== null || now.seconds - lantern.letGo < 1.5;
      // Alone it only gets as high as its string
      lantern.lift += now.over !== null ? now.dt * 1.15 : ((isFree ? 1.3 : 0) - lantern.lift) * (1 - Math.exp(-2.6 * now.dt));
      lantern.object.visible = now.over !== null || holder !== null;
      const { dx, dz } = seatOf("lanterns", role);
      const sway = 0.16 * Math.min(1, lantern.lift) * Math.sin(now.seconds * 1.1 + sideOf(role));
      const away = 0.72 + lantern.lift * (now.over !== null ? 0.55 : 0.05);
      lantern.object.position.set(dx + this.ahead.x * away, this.ground(dx, dz) + 0.62 + lantern.lift, dz + this.ahead.z * away + sway);
      lantern.object.rotation.set(sway * 0.4, now.seconds * 0.3, 0);
    }
    this.halo.opacity = 0.35 + 0.35 * now.dark;
    this.sky.visible = now.over !== null;
    if (now.over === null) return;
    this.from.forEach(({ x, y, z, at, fast }, i) => {
      const age = Math.max(0, now.over! - at);
      this.dummy.position.set(x + this.ahead.x * age * 0.5, y + age * fast * 1.6, z + Math.sin(age * 0.5 + i) * 0.7);
      this.dummy.rotation.set(0.08 * Math.sin(age + i), i, 0);
      this.dummy.scale.setScalar(Math.min(1, age * 1.4) * 1.5);
      this.dummy.updateMatrix();
      this.sky.setMatrixAt(i, this.dummy.matrix);
    });
    this.sky.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    super.dispose();
    this.paper.dispose();
    this.skin.dispose();
    this.halo.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.sky.dispose();
  }
}

const SETTINGS: Record<Activity, new (stage: Stage, x: number, z: number) => Setting> = { picnic: Picnic, treasure: Treasure, song: Bells, lanterns: Lanterns };

export const setUp = (activity: Activity, stage: Stage, x: number, z: number): Setting => new SETTINGS[activity](stage, x, z);
