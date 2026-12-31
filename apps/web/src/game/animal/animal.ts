// One cat or dog: its body, face and movement. Whoever owns it says how it moves; how that
// looks is worked out here, the same for your own animal and for your partner's.

import * as THREE from "three";
import { makeBody, type AnimalBody } from "./body";
import { findCoat, type Coat } from "./coats";
import { makeFace, type Face } from "./face";
import { POSES, addSteps, airPose, blendPose, copyPose, strideLength, type Pose, type PoseName } from "./poses";
import { Rig } from "./rig";
import { findOutfit } from "../rules/outfits";
import { makeOutfit } from "../play/outfit-shapes";
import { makeBuildingMaterials, type BuildingMaterials } from "../world/builder";

export interface AnimalLook {
  /** From coats.ts; also decides whether it is a cat or a dog. */
  coat: string;
  /** Null for the coat's own eye colour. */
  eyes: string | null;
  collar: string | null;
  /** From rules/outfits.ts, at most one for each place to wear it. */
  outfits?: string[];
}

export interface Motion {
  /** Metres per second over the ground. */
  speed: number;
  /** Radians per second, positive to the left. */
  turning: number;
  isInAir: boolean;
  verticalSpeed: number;
  /** Compression before takeoff, and actual travel after collision response. */
  preload?: number;
  groundSpeed?: number;
  pose: PoseName;
  /** Where to look, from straight ahead. */
  lookYaw: number;
  lookPitch: number;
  /** Holding tails: where the other one is, from straight ahead. */
  tailTo?: number | null;
  isSwimming?: boolean;
  /** How high whatever paws can stand on is, for an animal that puts each one down by itself. */
  floor?: (x: number, z: number) => number;
}

/** What the game asks of an animal, however it is made. */
export interface Creature {
  readonly group: THREE.Group;
  readonly coat: Coat;
  readonly look: AnimalLook;
  setDistance(metres: number, quality?: number): void;
  speak(seconds: number): void;
  update(dt: number, motion: Motion): void;
  dispose(): void;
}

export const standingStill = (): Motion => ({
  speed: 0, turning: 0, isInAir: false, verticalSpeed: 0, pose: "stand", lookYaw: 0, lookPitch: 0,
});

/** A dog is the bigger one of the two. */
const SIZE = { cat: 1, dog: 1.3 };

/** How much of the way to go this frame, whatever the frame rate. */
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));

export class Animal implements Creature {
  readonly group: THREE.Group;
  readonly coat: Coat;
  private readonly size: number;
  private readonly poses: Record<PoseName, Pose>;
  private readonly body: AnimalBody;
  private readonly face: Face;
  private readonly rig: Rig;
  private readonly cloth: BuildingMaterials = makeBuildingMaterials();
  private readonly worn: THREE.Object3D[] = [];

  private readonly current: Pose;
  private readonly wanted: Pose;
  private readonly shown: Pose;
  private time = Math.random() * 100;
  private phase = 0;
  private steps = 0;
  private turning = 0;
  private squash = 0;
  private wasInAir = false;
  private fallSpeed = 0;
  private nextBlink = 1 + Math.random() * 3;
  private blink = 0;
  private voice = 0;
  private effort = 0;
  private holding = 0;
  private holdTo = 0;
  private glance = 0;
  private glanceTo = 0;
  private nextGlance = 2;

  constructor(readonly look: AnimalLook) {
    this.coat = findCoat(look.coat);
    this.poses = POSES[this.coat.species];
    this.size = SIZE[this.coat.species];
    this.current = copyPose(this.poses.stand);
    this.wanted = copyPose(this.poses.stand);
    this.shown = copyPose(this.poses.stand);
    this.body = makeBody(this.coat);
    this.group = this.body.group;
    this.group.scale.setScalar(this.size);
    this.face = makeFace(this.coat, look.eyes || this.coat.eyes, look.collar, this.body.bones, this.body.skeleton);
    this.rig = new Rig(this.body.bones, this.body.skeleton);
    this.rig.apply(this.current, 0);
    this.dress(look.outfits || []);
  }

  private dress(outfits: string[]) {
    this.cloth.glow.emissiveIntensity = 1;
    for (const id of outfits) {
      const outfit = findOutfit(id);
      const made = outfit && makeOutfit(id, outfit.slot, this.coat.species, this.cloth);
      if (!made) continue;
      this.body.bones[this.body.skeleton.index(made.bone)].add(made.object);
      this.worn.push(made.object);
      if (outfit.slot === "neck") this.face.setCollar(null);
    }
  }

  /** Fur and whiskers cost the most to draw and can't be seen from afar. */
  setDistance(metres: number, quality = 1) {
    const share = 1 / (1 + (Math.max(0, metres - 3) / 5) ** 2);
    const farthest = Math.min(40, 160 * quality ** 2); // on a phone it is too small to see much sooner
    this.body.setFur(metres > farthest ? 0 : Math.max(0.13, share * quality));
    this.face.setDetail(metres < 14);
  }

  /** Opens the mouth for a meow or a bark. */
  speak(seconds: number) {
    this.voice = seconds;
  }

  update(dt: number, motion: Motion) {
    this.time += dt;
    const { wanted, current, shown } = this;
    const speed = motion.speed / this.size;
    const isStanding = motion.pose === "stand" || speed > 0.15;

    Object.assign(wanted, isStanding || motion.isInAir ? this.poses.stand : this.poses[motion.pose]);
    if (motion.isInAir) airPose(wanted, motion.verticalSpeed);
    else this.lookAround(dt, motion, isStanding);
    // Lying down takes longer than getting ready to land
    blendPose(current, current, wanted, ease(motion.isInAir ? 13 : isStanding ? 10 : 5.5, dt));

    // Quick movements go on top, unblended, or they would lag behind
    Object.assign(shown, current);
    if (!isStanding && !motion.isInAir) this.wiggle(motion.pose);
    this.steps += ((motion.isInAir ? 0 : Math.min(1, speed / 0.7)) - this.steps) * ease(12, dt);
    this.phase += (speed / strideLength(speed)) * dt;
    if (this.steps > 0.01) addSteps(shown, this.phase, speed, this.steps);

    this.turning += (clamp(motion.turning, 5) - this.turning) * ease(8, dt);
    shown.roll -= this.turning * Math.min(1, speed / 3) * 0.045;
    shown.side += this.turning * 0.075 * this.steps;
    shown.neckYaw += this.turning * 0.09;
    shown.headYaw += this.turning * 0.12;
    shown.tailSwing += this.turning * 0.13;
    this.holding += ((motion.tailTo == null ? 0 : 1) - this.holding) * ease(5, dt);
    if (motion.tailTo != null) this.holdTo = Math.atan2(Math.sin(motion.tailTo + Math.PI), Math.cos(motion.tailTo + Math.PI));
    if (this.holding > 0.01) {
      // Up and over to the other side, so that the two tips meet
      const share = this.holding;
      shown.tailSwing += (clamp(this.holdTo, 1.75) - shown.tailSwing) * share;
      shown.tailLift += (0.62 - shown.tailLift) * share;
      shown.tailCurl += (0.1 - shown.tailCurl) * share;
      shown.tailSway *= 1 - 0.85 * share;
    }

    this.land(dt, motion);
    shown.y -= this.squash * 0.09;
    shown.headPitch -= this.squash * 0.15;

    this.breathe(dt, speed);
    const lids = Math.max(shown.lids, this.blink);
    this.face.setLids(lids);
    this.face.setMouth(shown.mouth, this.time);
    this.body.setFace(shown.mouth, lids);
    this.rig.apply(shown, dt);
  }

  private lookAround(dt: number, motion: Motion, isStanding: boolean) {
    if (["nap", "nuzzle", "wash", "eat"].includes(motion.pose) && !isStanding) return;
    const { wanted } = this;
    this.nextGlance -= dt;
    if (this.nextGlance < 0) {
      this.glanceTo = Math.random() < 0.4 ? 0 : (Math.random() - 0.5) * 1.1;
      this.nextGlance = 1.5 + Math.random() * 4;
    }
    const interest = motion.speed > 0.2 ? 0.2 : motion.pose === "paw" ? 0 : 1;
    this.glance += (this.glanceTo * interest - this.glance) * ease(5, dt);
    const yaw = clamp(motion.lookYaw || this.glance, 1.1);
    wanted.headYaw += yaw;
    wanted.neckYaw += yaw * 0.45;
    wanted.headPitch += clamp(motion.lookPitch, 0.6);
    wanted.headRoll -= yaw * 0.08;
  }

  /** The parts of a pose that keep moving. */
  private wiggle(pose: PoseName) {
    const { shown, time } = this;
    if (pose === "paw" && this.coat.species === "cat") {
      const lick = Math.sin(time * 9);
      shown.headPitch += lick * 0.11;
      shown.neckPitch += lick * 0.05;
      shown.mouth = lick > 0.2 ? 0.45 : 0;
    } else if (pose === "paw") {
      shown.frontRY += Math.sin(time * 5) * 0.025;
      shown.frontRHeel += Math.sin(time * 5 + 0.8) * 0.18;
    } else if (pose === "shake") {
      const swing = Math.sin(time * 30);
      shown.roll += swing * 0.16;
      shown.twist += swing * -0.5;
      shown.headRoll += Math.sin(time * 30 + 1.2) * 0.38;
      shown.tailSwing += Math.sin(time * 30 + 2) * 0.35;
    } else if (pose === "nuzzle") {
      const rub = Math.sin(time * 3.4);
      shown.headRoll += rub * 0.16;
      shown.neckYaw += rub * 0.12;
      shown.z += rub * 0.012;
    } else if (pose === "wash") {
      const lick = Math.sin(time * 9);
      shown.headPitch += lick * 0.1;
      shown.neckPitch += lick * 0.05;
      shown.mouth = lick > 0.1 ? 0.6 : 0.1;
    } else if (pose === "eat") {
      // Bite, chew, and now and then a look up
      const chew = Math.sin(time * 11);
      const isUp = Math.sin(time * 1.3) > 0.86 ? 1 : 0;
      shown.headPitch += chew * 0.05 + isUp * 0.25;
      shown.neckPitch += Math.sin(time * 2.6) * 0.07 + isUp * 0.2;
      shown.mouth = Math.max(0, chew) * 0.6;
    } else if (pose === "nap") {
      // Slow breaths
      const breath = Math.sin(time * 1.5);
      shown.y += breath * 0.007;
      shown.bend2 += breath * 0.035;
    } else if (pose === "crouch") {
      shown.roll += Math.sin(time * 14) * 0.03; // the wiggle before a pounce
      shown.yaw += Math.sin(time * 14) * 0.05;
    }
  }

  private land(dt: number, motion: Motion) {
    if (motion.isInAir) this.fallSpeed = Math.max(0, -motion.verticalSpeed);
    else if (this.wasInAir) this.squash = Math.min(1, this.fallSpeed / 6);
    this.wasInAir = motion.isInAir;
    this.squash *= Math.exp(-9 * dt);
  }

  /** Blinking, panting and speaking. */
  private breathe(dt: number, speed: number) {
    const { shown } = this;
    this.nextBlink -= dt;
    if (this.nextBlink < 0) this.nextBlink = Math.random() < 0.2 ? 0.3 : 2 + Math.random() * 4;
    this.blink = this.nextBlink < 0.16 ? 1 - Math.abs(this.nextBlink - 0.08) / 0.08 : 0;

    if (this.coat.species === "dog" && shown.lids < 0.5) {
      this.effort += (Math.min(1, speed / 4) - this.effort) * ease(speed > 3 ? 0.4 : 0.12, dt);
      shown.mouth += (1 - shown.mouth) * this.effort * 0.8;
    }
    this.voice = Math.max(0, this.voice - dt);
    if (this.voice > 0) {
      shown.mouth = Math.max(shown.mouth, Math.min(1, this.voice * 8));
      shown.headPitch += 0.14 * Math.min(1, this.voice * 5);
    }
  }

  dispose() {
    this.group.removeFromParent();
    for (const object of this.worn) object.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.cloth.plain.dispose();
    this.cloth.glow.dispose();
    this.face.dispose();
    this.body.dispose();
  }
}
