// Moves the bones into a pose: the back from the hips forward, then legs that reach for where
// their feet should be, then the tail, which stays above the ground.

import * as THREE from "three";
import type { Pose } from "./poses";
import { LEGS, TAIL_BONES, type Leg, type Skeleton } from "./skeleton";

const { Vector3, Quaternion, Euler } = THREE;
const vec = (v: readonly number[]) => new Vector3(v[0], v[1], v[2]);
const X_AXIS = new Vector3(1, 0, 0);
const TAIL_CLEARANCE = 0.034;
// The dog's mouth is a little open at rest
const JAW_SHUT = 0.1;
const JAW_RANGE = 0.42;

interface LegBones {
  upper: number;
  lower: number;
  paw: number;
  parent: number;
  isFront: boolean;
  side: number;
  foot: THREE.Vector3;
  footToAnkle: THREE.Vector3;
  upperLength: number;
  lowerLength: number;
  upperRest: THREE.Vector3;
  lowerRest: THREE.Vector3;
  /** Where the foot goes when folded under the body, from the top of the leg. */
  tucked: THREE.Vector3;
}

export class Rig {
  private readonly position: THREE.Vector3[];
  private readonly rotation: THREE.Quaternion[];
  private readonly offset: THREE.Vector3[];
  private readonly legs: Record<Leg, LegBones>;
  private readonly spine: number[];
  private readonly neck: number;
  private readonly head: number;
  private readonly jaw: number;
  private readonly ears: number[];
  private readonly tail: number;
  private time = 0;
  private wag = 0;

  // Scratch, so that no frame allocates anything
  private readonly q = new Quaternion();
  private readonly q2 = new Quaternion();
  private readonly footTurn = new Quaternion();
  private readonly euler = new Euler(0, 0, 0, "YXZ");
  private readonly target = new Vector3();
  private readonly folded = new Vector3();
  private readonly root = new Vector3();
  private readonly reach = new Vector3();
  private readonly knee = new Vector3();
  private readonly pole = new Vector3();

  constructor(private readonly bones: THREE.Bone[], private readonly skeleton: Skeleton) {
    const plan = skeleton.bones;
    this.position = plan.map(() => new Vector3());
    this.rotation = plan.map(() => new Quaternion());
    this.offset = plan.map(({ parent, position }) => vec(position).sub(parent < 0 ? new Vector3() : vec(plan[parent].position)));
    this.legs = Object.fromEntries(LEGS.map((leg) => [leg, describeLeg(leg, skeleton)])) as Record<Leg, LegBones>;
    this.spine = ["spine1", "spine2", "chest"].map(skeleton.index);
    [this.neck, this.head, this.jaw, this.tail] = ["neck", "head", "jaw", "tail0"].map(skeleton.index);
    this.ears = ["earL", "earR"].map(skeleton.index);
  }

  apply(p: Pose, dt: number) {
    this.time += dt;
    this.wag += dt * p.tailSpeed;
    const { time } = this;
    const hips = 0;
    const breath = Math.sin(time * 2.1) * 0.012;
    this.bones[hips].position.copy(this.offset[hips]).add(this.target.set(p.x, p.y, p.z));
    this.position[hips].copy(this.bones[hips].position);
    this.turnTo(hips, this.angles(p.pitch, p.yaw, p.roll));
    const bends = [p.bend1, p.bend2, p.bend3 + breath];
    for (let i = 0; i < 3; i++) this.turnBy(this.spine[i], this.angles(bends[i], p.side / 3, p.twist / 3));
    this.turnTo(this.neck, this.angles(p.neckPitch, p.neckYaw, p.headRoll * 0.4));
    this.turnTo(this.head, this.angles(p.headPitch, p.headYaw, p.headRoll));
    this.turnBy(this.jaw, this.angles(JAW_SHUT - p.mouth * JAW_RANGE, 0, 0));
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1;
      // Pointed ears turn back; hanging ears lift away from the head
      if (this.skeleton.species === "dog") this.turnBy(this.ears[i], this.angles(0, p.ears * 0.4 * side, p.ears * 0.9 * side));
      else this.turnBy(this.ears[i], this.angles(p.ears * 0.9, p.ears * 0.5 * side, -p.ears * 0.5 * side));
    }
    for (const leg of LEGS) this.placeLeg(leg, p);
    this.placeTail(p);
  }

  private angles(pitch: number, yaw: number, roll: number): THREE.Quaternion {
    return this.q.setFromEuler(this.euler.set(-pitch, yaw, roll));
  }

  private place(i: number) {
    const { parent } = this.skeleton.bones[i];
    if (parent < 0) return;
    this.position[i].copy(this.offset[i]).applyQuaternion(this.rotation[parent]).add(this.position[parent]);
  }

  /** Turns a bone relative to the one it hangs on. */
  private turnBy(i: number, turn: THREE.Quaternion) {
    this.place(i);
    this.rotation[i].copy(this.rotation[this.skeleton.bones[i].parent]).multiply(turn);
    this.bones[i].quaternion.copy(turn);
  }

  /** Turns a bone to face a way of its own, whatever the one it hangs on does. */
  private turnTo(i: number, turn: THREE.Quaternion) {
    this.place(i);
    this.rotation[i].copy(turn);
    const { parent } = this.skeleton.bones[i];
    this.bones[i].quaternion.copy(turn);
    if (parent >= 0) this.bones[i].quaternion.premultiply(this.q2.copy(this.rotation[parent]).invert());
  }

  private placeLeg(name: Leg, p: Pose) {
    const leg = this.legs[name];
    const tuck = leg.isFront ? p.tuckFront : p.tuckHind;
    const parentTurn = this.rotation[leg.parent];
    this.place(leg.upper);
    this.root.copy(this.position[leg.upper]);

    // Where the foot goes, and from there the ankle
    const heel = p[`${name}Heel`] + (-1.05 - p[`${name}Heel`]) * tuck;
    const footTurn = this.footTurn.setFromAxisAngle(X_AXIS, heel);
    this.target.set(p[`${name}X`], p[`${name}Y`], p[`${name}Z`]).add(leg.foot);
    if (tuck > 0) {
      this.folded.copy(leg.tucked).applyQuaternion(parentTurn).add(this.root);
      this.folded.y = Math.max(this.folded.y, 0.012);
      this.target.lerp(this.folded, tuck);
      footTurn.slerp(this.q2.copy(parentTurn).multiply(footTurn), tuck);
    }
    this.reach.copy(leg.footToAnkle).applyQuaternion(footTurn).add(this.target).sub(this.root);

    const longest = (leg.upperLength + leg.lowerLength) * 0.995;
    const shortest = Math.abs(leg.upperLength - leg.lowerLength) + 0.02;
    const distance = Math.max(shortest, Math.min(longest, this.reach.length()));
    this.reach.normalize();

    // Front elbows bend back, hind knees bend forward
    this.pole.set(0, 0, leg.isFront ? -1 : 1).applyQuaternion(parentTurn);
    if (tuck > 0) this.pole.x += leg.side * 0.5 * tuck;
    this.pole.addScaledVector(this.reach, -this.pole.dot(this.reach)).normalize();
    const cos = (leg.upperLength ** 2 + distance ** 2 - leg.lowerLength ** 2) / (2 * leg.upperLength * distance);
    const angle = Math.acos(Math.max(-1, Math.min(1, cos)));
    this.knee.copy(this.reach).multiplyScalar(Math.cos(angle)).addScaledVector(this.pole, Math.sin(angle));

    this.turnTo(leg.upper, this.q.setFromUnitVectors(leg.upperRest, this.knee));
    this.reach.multiplyScalar(distance).addScaledVector(this.knee, -leg.upperLength).normalize();
    this.turnTo(leg.lower, this.q.setFromUnitVectors(leg.lowerRest, this.reach));
    this.turnTo(leg.paw, this.q.copy(footTurn));
  }

  private placeTail(p: Pose) {
    const { time, wag } = this;
    const step = this.skeleton.measures.tailStep;
    for (let i = 0; i < TAIL_BONES; i++) {
      const bone = this.tail + i;
      this.place(bone);
      const wave = Math.sin(wag - i * 0.55) * p.tailSway * (0.4 + i * 0.22);
      const yaw = p.tailSwing + p.tailSweep * i + wave;
      let pitch = p.tailLift + p.tailCurl * i + Math.sin(time * 1.1 - i * 0.5) * 0.03 * i * (p.tailSway > 0 ? 1 : 0);
      const lowest = (TAIL_CLEARANCE - this.position[bone].y) / step;
      if (Math.sin(pitch) < lowest) pitch = Math.asin(Math.min(0.95, lowest));
      this.turnTo(bone, this.q.setFromEuler(this.euler.set(pitch, yaw, 0)));
    }
  }
}

function describeLeg(name: Leg, { bones, feet, index }: Skeleton): LegBones {
  const [upper, lower, paw] = ["Upper", "Lower", "Paw"].map((part) => index(name + part));
  const [a, b, c] = [upper, lower, paw].map((bone) => vec(bones[bone].position));
  const foot = vec(feet[name]);
  const isFront = name.startsWith("front");
  const side = name.endsWith("L") ? 1 : -1;
  return {
    upper, lower, paw, parent: bones[upper].parent, isFront, side, foot,
    footToAnkle: c.clone().sub(foot),
    upperLength: a.distanceTo(b),
    lowerLength: b.distanceTo(c),
    upperRest: b.clone().sub(a).normalize(),
    lowerRest: c.clone().sub(b).normalize(),
    tucked: isFront ? new Vector3(-0.03 * side, -0.1, 0.1) : new Vector3(0.025 * side, -0.09, 0.1),
  };
}
