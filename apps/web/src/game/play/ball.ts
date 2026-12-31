// A big ball of yarn to bat back and forth. Whoever touched it last works out where it rolls,
// and tells the others.

import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as THREE from "three";
import { groundHeight } from "../rules/terrain";
import { Solids } from "../rules/solids";
import { Builder, makeBuildingMaterials } from "../world/builder";
import type { Loose, Physics } from "../physics/physics";
import { freeItem } from "./item-shapes";
import type { Offer } from "./quests";
import type { Frame, Part, Stage } from "./stage";

const RADIUS = 0.46;
const HOME = { x: -7, z: 21 };
const GRAVITY = 13;
const TELL_EVERY_MS = 80;
const WOOL_M = 30;
const RALLY_PAUSE_S = 9;
const GOAL_RALLY = 6;

export class Ball implements Part {
  private readonly materials = makeBuildingMaterials();
  private readonly object: THREE.Object3D;
  private readonly position = new THREE.Vector3(HOME.x, 0, HOME.z);
  private readonly speed = new THREE.Vector3();
  private readonly shown = new THREE.Vector3();
  private readonly spin = new THREE.Quaternion();
  private isMine = true;
  /** Counts touches, so that the newest one wins. */
  private touch = 0;
  private hits = 0;
  private lastBy: "me" | "other" | null = null;
  private sinceTouch = 99;
  private toldAt = 0;
  private lostFor = 0;
  private readonly plain = new THREE.Group();
  private wool: THREE.Object3D | null = null;

  /** With the physics engine it bounces off everything; without, it rolls by the rules below. */
  private readonly loose: Loose | null;

  constructor(private readonly stage: Stage, private readonly physics: Physics | null) {
    const b = new Builder(new Solids());
    // As pale as the wool, or you would see one take over from the other
    const [ball, dark, light] = physics ? ["#d3d3d3", "#dcdcdc", "#e7e7e7"] : ["#ef6f7a", "#e05563", "#f58a93"];
    b.shape(new THREE.SphereGeometry(RADIUS, 22, 16), 0, 0, 0, ball);
    for (let i = 0; i < 9; i++) b.shape(new THREE.TorusGeometry(RADIUS * 0.985, 0.032, 6, 34).rotateX(i * 0.7).rotateY(i * 1.15), 0, 0, 0, i % 3 ? light : dark);
    this.object = b.finish(this.materials);
    stage.scene.add(this.object);
    // The ball built in code is there until the wool is ready, if the download fails, and far away:
    // the wool has many thousand triangles.
    if (physics) new GLTFLoader().load("/models/yarn.glb", ({ scene }) => {
      if (!this.object.parent) return freeItem(scene, this.materials);
      scene.traverse((part) => {
        if (part instanceof THREE.Mesh) part.castShadow = part.receiveShadow = true;
      });
      this.plain.add(...this.object.children);
      this.object.add(this.plain, scene);
      this.wool = scene;
    }, undefined, () => {});
    this.position.y = groundHeight(HOME.x, HOME.z) + RADIUS;
    this.shown.copy(this.position);
    this.loose = physics && physics.add({ kind: "ball", radius: RADIUS }, "yarn", this.position.x, this.position.y, this.position.z);
    stage.partners.on("ball", (_, ball) => {
      if (ball.turn < this.touch) return;
      const isNewTouch = ball.turn > this.touch;
      this.touch = ball.turn;
      this.isMine = false;
      this.position.set(ball.x, ball.y, ball.z);
      this.speed.set(ball.vx, ball.vy, ball.vz);
      this.push();
      if (!isNewTouch) return;
      this.hits = ball.hits;
      this.lastBy = "other";
      this.sinceTouch = 0;
      this.cheer();
      const near = Math.max(0, 1 - this.position.distanceTo(stage.me.position) / 30);
      if (near > 0.1) stage.sound.play("jump", 1.3);
    });
  }

  /** For somebody who has just arrived. */
  tellAll() {
    if (this.touch) this.tell();
  }

  offers(): Offer[] {
    const distance = this.stage.me.position.distanceTo(this.position);
    return distance < 1.75 ? [{ distance: distance + 0.2, action: "Bat the ball", use: () => this.hit(8.6, 6.2) }] : [];
  }

  private hit(power: number, lift: number) {
    const { me, sound } = this.stage;
    const dx = this.position.x - me.position.x, dz = this.position.z - me.position.z;
    const gap = Math.hypot(dx, dz) || 1;
    // Mostly where you look, a little to the side you touched it on
    const x = Math.sin(me.heading) * 0.6 + (dx / gap) * 0.4, z = Math.cos(me.heading) * 0.6 + (dz / gap) * 0.4;
    const length = Math.hypot(x, z) || 1;
    this.speed.set((x / length) * power, lift, (z / length) * power);
    this.push();
    this.hits = this.lastBy === "other" && this.sinceTouch < RALLY_PAUSE_S ? this.hits + 1 : 1;
    this.lastBy = "me";
    this.sinceTouch = 0;
    this.isMine = true;
    this.touch++;
    sound.play("jump", 1.5);
    this.tell();
    this.cheer();
  }

  private cheer() {
    const { quests, shared, name, sound } = this.stage;
    if (this.hits < 3) return;
    const best = shared.read("best", "rally");
    if (this.hits % 5 === 0 || this.hits === 3) quests.toast("🧶", `${this.hits} times back and forth!`);
    if (this.hits === GOAL_RALLY) {
      this.stage.grant("rally");
      sound.play("heart");
    }
    if (!best || this.hits > best.score) shared.change("best", "rally", { score: this.hits, who: name });
  }

  private tell() {
    this.toldAt = performance.now();
    const [p, v] = [this.position, this.speed];
    const cap = (value: number) => Math.max(-39, Math.min(39, value));
    this.stage.partners.send({ type: "ball", x: p.x, y: p.y, z: p.z, vx: cap(v.x), vy: cap(v.y), vz: cap(v.z), hits: this.hits, turn: this.touch });
  }

  update({ dt, camera }: Frame) {
    this.sinceTouch += dt;
    const { me } = this.stage;
    this.roll(dt);
    const isRolling = this.speed.lengthSq() > 0.02;

    // Running into it gives it a push
    const flat = Math.hypot(this.position.x - me.position.x, this.position.z - me.position.z);
    const isBeside = this.position.y - me.position.y < 1.2 * me.size && this.position.y > me.position.y - 0.4;
    if (isBeside && flat < RADIUS + (this.loose ? 0.46 : 0.3) * me.size && me.motion.speed > 0.5 && this.sinceTouch > 0.35) this.hit(2.6 + me.motion.speed * 1.15, 2.2 + me.motion.speed * 0.42);

    if (this.isMine) {
      if (isRolling && performance.now() - this.toldAt > TELL_EVERY_MS) this.tell();
      // From the sea, or from far away after a while, it finds its way back
      const isLost = this.position.y < 0.2 || Math.hypot(this.position.x - HOME.x, this.position.z - HOME.z) > 45;
      this.lostFor = isLost && !isRolling ? this.lostFor + dt : 0;
      if (this.lostFor > 14) {
        this.position.set(HOME.x, groundHeight(HOME.x, HOME.z) + RADIUS + 3, HOME.z);
        this.speed.set(0, 0, 0);
        this.push();
        this.lostFor = 0;
        this.touch++;
        this.tell();
      }
    }
    if (this.shown.distanceTo(this.position) > 8) this.shown.copy(this.position);
    else this.shown.lerp(this.position, 1 - Math.exp(-(this.isMine ? 40 : 14) * dt));
    this.object.position.copy(this.shown);
    const away = camera.distanceTo(this.shown);
    this.object.visible = away < 110;
    if (this.wool) {
      this.wool.visible = away < WOOL_M;
      this.plain.visible = !this.wool.visible;
    }
  }

  /** Tells the engine where the ball is now, and how fast. */
  private push() {
    this.loose?.body.setTranslation(this.position, true);
    this.loose?.body.setLinvel(this.speed, true);
  }

  private roll(dt: number) {
    if (this.loose) {
      const { body } = this.loose;
      const r = body.rotation();
      this.position.copy(body.translation() as THREE.Vector3);
      this.speed.copy(body.linvel() as THREE.Vector3);
      this.object.quaternion.set(r.x, r.y, r.z, r.w);
      return;
    }
    const { position: p, speed: v } = this;
    const { solids } = this.stage.island;
    const floorAt = (x: number, z: number) => Math.max(groundHeight(x, z), solids.floorAt(x, z, p.y - RADIUS + 0.05), -0.12);
    const from = { x: p.x, z: p.z };
    v.y -= GRAVITY * dt;
    p.addScaledVector(v, dt);
    const [x, z] = solids.pushOut(p.x, p.z, p.y - RADIUS, RADIUS * 0.9, RADIUS * 2);
    const [nx, nz] = [x - p.x, z - p.z];
    const pushed = Math.hypot(nx, nz);
    if (pushed > 1e-4) {
      const into = (v.x * nx + v.z * nz) / pushed;
      if (into < 0) {
        v.x -= (1.6 * into * nx) / pushed;
        v.z -= (1.6 * into * nz) / pushed;
      }
      p.x = x;
      p.z = z;
    }
    const floor = floorAt(p.x, p.z) + RADIUS;
    if (p.y <= floor) {
      p.y = floor;
      if (v.y < 0) v.y = v.y < -1.6 ? -v.y * 0.56 : 0;
      const isInWater = floor - RADIUS < 0;
      // Downhill it speeds up, but gentle slopes don't set it off
      const reach = 0.4;
      const slopeX = (floorAt(p.x + reach, p.z) - floorAt(p.x - reach, p.z)) / (2 * reach), slopeZ = (floorAt(p.x, p.z + reach) - floorAt(p.x, p.z - reach)) / (2 * reach);
      if (Math.hypot(slopeX, slopeZ) > 0.22 && Math.hypot(slopeX, slopeZ) < 2) {
        v.x -= slopeX * 6.5 * dt;
        v.z -= slopeZ * 6.5 * dt;
      }
      const drag = Math.exp(-(isInWater ? 2.6 : 1.05) * dt);
      v.x *= drag;
      v.z *= drag;
      if (Math.hypot(v.x, v.z) < 0.12 && Math.abs(v.y) < 0.1) v.set(0, v.y, 0);
    }
    const moved = Math.hypot(p.x - from.x, p.z - from.z);
    if (moved > 1e-4) {
      const axis = new THREE.Vector3((p.z - from.z) / moved, 0, -(p.x - from.x) / moved);
      this.object.quaternion.premultiply(this.spin.setFromAxisAngle(axis, Math.min(1, moved / RADIUS)));
    }
    if (v.lengthSq() < 0.02 && p.y <= floor + 0.001) v.set(0, 0, 0);
  }

  dispose() {
    if (this.loose) this.physics?.remove(this.loose);
    freeItem(this.object, this.materials);
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}
