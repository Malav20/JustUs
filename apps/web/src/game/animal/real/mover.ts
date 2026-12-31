// Mixes the moves of a real animal into one, and turns its bones. What it is doing comes from
// recorded movements; where it looks, how it leans and what its tail does is put on top here.

import * as THREE from "three";
import type { Move, RealModel } from "./model";
import { reachFor } from "./reach";

const { Vector3, Quaternion, Euler } = THREE;
const BACK = new Vector3(0, 0, -1);

export interface Extra {
  /** Added to the head and neck, in radians, seen from the front of the animal. */
  neckPitch: number; neckYaw: number; headPitch: number; headYaw: number; headRoll: number;
  /** The whole body, and the back from side to side and around itself. */
  roll: number; side: number; twist: number;
  lift: number;
  breath: number;
  /** 1 as in the photo, 0 shut. */
  mouth: number;
  ears: number;
  tailLift: number; tailCurl: number; tailSwing: number; tailSweep: number; tailSway: number;
}

export const LEGS = ["frontL", "frontR", "hindL", "hindR"] as const;
/** How far a paw reaches up or down to what is under it. More than that is an edge. */
const REACH = 0.24;
/** How far the body may move away from a paw that stands before it has to give in. */
const LEASH = 0.15;

/** How far a dog's mouth stands open in its photo, and how far a cat can open its own. */
const JAW = { dog: { shut: -0.3, open: 0.06 }, cat: { shut: 0, open: 0.16 } };

export class Mover {
  /** The mix that is being put together. */
  readonly now: Float32Array;
  readonly hips = new Vector3();
  private readonly from: Float32Array;
  private readonly hipsFrom = new Vector3();
  private readonly world: THREE.Quaternion[];
  private readonly place: THREE.Vector3[];
  private readonly offset: THREE.Vector3[];
  private readonly at: Record<string, number>;
  private readonly tail: number;
  private readonly tailRest: THREE.Quaternion[] = [];
  private readonly tailStep: number[] = [];
  private readonly clearance: number;

  private readonly legs: { upper: number; lower: number; paw: number; toe: number; /** How far the ground is above where the body thinks it is. */ rise: number; /** The spot in the world that the paw stands on, while it stands. */ spot: THREE.Vector3; isHeld: boolean; /** How far that is from where its step would have it. */ off: THREE.Vector3 }[];
  private sunk = 0;
  pitch = 0;
  earBias = 0;
  counterTurn = 0;
  tailHold = 0;
  readonly front = new Vector3();
  readonly hind = new Vector3();

  // Scratch, so that no frame allocates anything
  private readonly q = new Quaternion();
  private readonly q2 = new Quaternion();
  private readonly euler = new Euler(0, 0, 0, "YXZ");
  private readonly v = new Vector3();
  private readonly up = new Vector3();
  private readonly w = new Vector3();

  constructor(private readonly model: RealModel, private readonly bones: THREE.Bone[]) {
    const { joints, moved } = model;
    const point = (i: number) => new Vector3(...joints[i].at);
    this.now = new Float32Array(moved * 4);
    this.from = new Float32Array(moved * 4);
    this.world = joints.map(() => new Quaternion());
    this.place = joints.map(() => new Vector3());
    this.offset = joints.map(({ parent }, i) => (parent < 0 ? point(i) : point(i).sub(point(parent))));
    this.at = Object.fromEntries(joints.map(({ name }, i) => [name, i]));
    this.tail = this.at.tail0;
    this.legs = LEGS.map((leg) => ({ upper: this.at[`${leg}Upper`], lower: this.at[`${leg}Lower`], paw: this.at[`${leg}Paw`], toe: this.at[`${leg}Toe`], rise: 0, spot: new Vector3(), isHeld: false, off: new Vector3() }));
    this.clearance = model.species === "dog" ? 0.06 : 0.032;
    const count = joints.length - this.tail;
    for (let i = 0; i < count; i++) {
      const here = Math.min(i, count - 2); // the last one goes on like the one before
      const way = point(this.tail + here + 1).sub(point(this.tail + here));
      this.tailStep.push(way.length());
      this.tailRest.push(new Quaternion().setFromUnitVectors(way.normalize(), BACK));
    }
  }

  clear() {
    this.now.fill(0);
    this.hips.set(0, 0, 0);
  }

  /** Adds a share of a move at a moment, counted in frames. */
  add({ frames, turns, hips }: Move, frame: number, share: number, isRound: boolean) {
    if (share < 0.001) return;
    const { now } = this;
    const whole = Math.floor(frame);
    const t = frame - whole;
    const wrap = (i: number) => (isRound ? ((i % frames) + frames) % frames : Math.max(0, Math.min(frames - 1, i)));
    const a = wrap(whole) * now.length, b = wrap(whole + 1) * now.length;
    for (let i = 0; i < now.length; i += 4) {
      const x = turns[a + i], y = turns[a + i + 1], z = turns[a + i + 2], w = turns[a + i + 3];
      const x2 = turns[b + i], y2 = turns[b + i + 1], z2 = turns[b + i + 2], w2 = turns[b + i + 3];
      // The same turn can be written in two ways: take the one that is nearer
      const s = (x * x2 + y * y2 + z * z2 + w * w2 < 0 ? -1 : 1) * t;
      const mx = x * (1 - t) + x2 * s, my = y * (1 - t) + y2 * s, mz = z * (1 - t) + z2 * s, mw = w * (1 - t) + w2 * s;
      const side = now[i] * mx + now[i + 1] * my + now[i + 2] * mz + now[i + 3] * mw < 0 ? -share : share;
      now[i] += mx * side;
      now[i + 1] += my * side;
      now[i + 2] += mz * side;
      now[i + 3] += mw * side;
    }
    const h = wrap(whole) * 3, k = wrap(whole + 1) * 3;
    this.hips.x += (hips[h] * (1 - t) + hips[k] * t) * share;
    this.hips.y += (hips[h + 1] * (1 - t) + hips[k + 1] * t) * share;
    this.hips.z += (hips[h + 2] * (1 - t) + hips[k + 2] * t) * share;
  }

  /** Remembers how the body is now, to go on from there. */
  keep() {
    this.from.set(this.now);
    this.hipsFrom.copy(this.hips);
  }

  /** Goes from what was kept to the mix, from 0 to 1. */
  arrive(share: number) {
    const { now, from } = this;
    for (let i = 0; i < now.length; i += 4) {
      const size = Math.hypot(now[i], now[i + 1], now[i + 2], now[i + 3]) || 1;
      const same = now[i] * from[i] + now[i + 1] * from[i + 1] + now[i + 2] * from[i + 2] + now[i + 3] * from[i + 3] < 0 ? -1 : 1;
      let length = 0;
      for (let k = i; k < i + 4; k++) {
        now[k] = from[k] * (1 - share) + (now[k] / size) * same * share;
        length += now[k] * now[k];
      }
      length = Math.sqrt(length) || 1;
      for (let k = i; k < i + 4; k++) now[k] /= length;
    }
    this.hips.lerpVectors(this.hipsFrom, this.hips, share);
  }

  /**
   * Feels for the ground under every paw. It must be told how the animal stands in the world; share is
   * how much it stands at all: 0 in the air and in water.
   */
  feel(dt: number, body: THREE.Object3D, floor: ((x: number, z: number) => number) | undefined, share: number) {
    const size = body.scale.x;
    let lowest = Infinity;
    for (const leg of this.legs) {
      let rise = 0;
      if (floor && share > 0.01) {
        const toe = this.place[leg.toe];
        this.v.set(toe.x * size, 0, toe.z * size).applyQuaternion(body.quaternion).add(body.position);
        rise = (floor(this.v.x, this.v.z) - this.v.y) / size;
        // During swing, clear the next stair before the toe crosses its edge.
        if (!leg.isHeld && share > 0.8 && toe.y > this.clearance) {
          this.w.set(0, 0, Math.min(0.13, toe.y) * size).applyQuaternion(body.quaternion);
          const ahead = (floor(this.v.x + this.w.x, this.v.z + this.w.z) - this.v.y - this.w.y) / size;
          if (ahead > rise + 0.055 && ahead <= 0.37) rise = ahead;
        }
        if (rise > REACH && rise <= 0.37) rise = REACH;
        else if (Math.abs(rise) > REACH) rise = 0;
      }
      leg.rise += (rise * share - leg.rise) * (1 - Math.exp(-18 * dt));
      lowest = Math.min(lowest, leg.rise);
    }
    // The body follows the lowest paw most of the way, so that no leg has to stretch
    const sunk = lowest * (lowest < 0 ? 0.75 : 0.9);
    this.sunk += (sunk - this.sunk) * (1 - Math.exp(-12 * dt));
    this.up.set(0, 1, 0).applyQuaternion(this.q.copy(body.quaternion).invert());
  }

  /**
   * Keeps every paw that is down on its spot, however the body above it goes on or turns. A paw in the air
   * goes for where the body will be: turnAhead is how far it turns until halfway through the next stand.
   */
  hold(dt: number, body: THREE.Object3D, turnAhead: number, isDown: (leg: number) => boolean) {
    const size = body.scale.x;
    this.legs.forEach((leg, i) => {
      const here = this.v.copy(this.place[leg.toe]).multiplyScalar(size).applyQuaternion(body.quaternion).add(body.position);
      if (!isDown(i)) {
        leg.isHeld = false;
        const toe = this.place[leg.toe];
        this.w.set(toe.z * turnAhead, 0, -toe.x * turnAhead).clampLength(0, LEASH * 0.85);
        leg.off.lerp(this.w, 1 - Math.exp(-13 * dt));
        return;
      }
      if (!leg.isHeld) {
        // From where it is drawn, so that it doesn't jump when it lands
        leg.spot.copy(here).add(this.w.copy(leg.off).multiplyScalar(size).applyQuaternion(body.quaternion));
        leg.isHeld = true;
      }
      this.w.subVectors(leg.spot, here).setY(0).divideScalar(size);
      if (this.w.length() > LEASH) {
        this.w.setLength(LEASH);
        leg.spot.copy(this.w).multiplyScalar(size).add(here);
      }
      leg.off.copy(this.w).applyQuaternion(this.q.copy(body.quaternion).invert());
    });
  }

  /** The paws go to the ground, however the body above them moves. */
  private plant(lift: number) {
    const { place, world, bones, model: { joints } } = this;
    for (let i = 0; i < this.legs.length; i++) {
      const { upper, lower, paw, toe, rise, off: aside } = this.legs[i];
      const flight = i < 2 ? this.front : this.hind;
      const off = rise - this.sunk;
      if (Math.abs(off) < 5e-4 && Math.abs(lift) < 5e-4 && aside.lengthSq() + flight.lengthSq() < 1e-7) continue;
      const goal = this.v.copy(place[paw]).addScaledVector(this.up, off).add(aside).add(flight);
      goal.y -= lift;
      reachFor(goal, place[upper], place[lower], place[paw], world[upper], world[lower]);
      // The paw itself keeps the way it points
      for (const i of [upper, lower, paw]) bones[i].quaternion.copy(world[i]).premultiply(this.q2.copy(world[joints[i].parent]).invert());
      place[toe].copy(this.offset[toe]).applyQuaternion(world[paw]).add(place[paw]);
    }
  }

  apply(p: Extra, time: number, wag: number, stand?: () => void) {
    const { model, bones, at, world } = this;
    const { joints, moved } = model;
    for (let i = 0; i < moved; i++) {
      const bone = bones[i].quaternion.fromArray(this.now, i * 4);
      const { parent } = joints[i];
      if (parent < 0) {
        this.place[i].copy(this.offset[i]).add(this.hips);
        this.place[i].y += p.lift;
        this.place[i].addScaledVector(this.up, this.sunk);
        bones[i].position.copy(this.place[i]);
        world[i].copy(bone);
      } else {
        this.place[i].copy(this.offset[i]).applyQuaternion(world[parent]).add(this.place[parent]);
        world[i].copy(world[parent]).multiply(bone);
      }
      // Turned on top of that, as seen from the front of the animal
      if (i === at.hips) this.turn(i, this.pitch, 0, p.roll);
      else if (i === at.spine1 || i === at.spine2 || i === at.chest) this.turn(i, i === at.chest ? p.breath : 0, p.side / 3, p.twist / 3);
      else if (i === at.neck) this.turn(i, p.neckPitch, p.neckYaw, p.headRoll * 0.4);
      else if (i === at.head) this.turn(i, p.headPitch - p.neckPitch, p.headYaw - p.neckYaw, p.headRoll * 0.6);
      else if (i === at.jaw) this.jaw(i, p.mouth);
      else if (i === at.earL || i === at.earR) this.ear(i, p.ears, i === at.earL ? 1 : -1);
    }
    stand?.();
    this.plant(p.lift);
    // Cub tails are part of the Blender action. Add steering at the base,
    // preserving the travelling bend and timing of the rest of the chain.
    if (moved > this.tail && this.tailHold < 0.01) {
      this.turn(this.tail, 0, this.counterTurn, 0);
    } else this.placeTail(p, time, wag);
  }

  private turn(i: number, pitch: number, yaw: number, roll: number) {
    if (!pitch && !yaw && !roll) return;
    this.world[i].premultiply(this.q.setFromEuler(this.euler.set(-pitch, yaw, roll)));
    const { parent } = this.model.joints[i];
    const bone = this.bones[i].quaternion.copy(this.world[i]);
    if (parent >= 0) bone.premultiply(this.q2.copy(this.world[parent]).invert());
  }

  private jaw(i: number, mouth: number) {
    const { shut, open } = JAW[this.model.species];
    this.bones[i].quaternion.setFromEuler(this.euler.set(shut + (open - shut) * mouth, 0, 0));
  }

  private ear(i: number, back: number, side: number) {
    back += this.earBias * side;
    if (this.model.species === "dog") this.euler.set(0, back * 0.25 * side, back * 0.6 * side);
    else this.euler.set(-back * 0.7, back * 0.45 * side, -back * 0.35 * side);
    this.bones[i].quaternion.multiply(this.q.setFromEuler(this.euler));
  }

  private placeTail(p: Extra, time: number, wag: number) {
    const { world, place, joints } = { world: this.world, place: this.place, joints: this.model.joints };
    // Behind the hips, whichever way they point
    this.v.set(0, 0, 1).applyQuaternion(world[0]);
    const heading = Math.hypot(this.v.x, this.v.z) > 0.2 ? Math.atan2(this.v.x, this.v.z) : 0;
    for (let i = 0; i < this.tailStep.length; i++) {
      const bone = this.tail + i;
      const { parent } = joints[bone];
      place[bone].copy(this.offset[bone]).applyQuaternion(world[parent]).add(place[parent]);
      const wave = Math.sin(wag - i * 0.55) * p.tailSway * (0.4 + i * 0.22);
      const yaw = heading + p.tailSwing + p.tailSweep * i + wave;
      let pitch = p.tailLift + p.tailCurl * i + Math.sin(time * 1.1 - i * 0.5) * 0.03 * i;
      const lowest = (this.clearance - place[bone].y) / this.tailStep[i];
      if (Math.sin(pitch) < lowest) pitch = Math.asin(Math.min(0.95, lowest));
      world[bone].setFromEuler(this.euler.set(pitch, yaw, 0)).multiply(this.tailRest[i]);
      this.bones[bone].quaternion.copy(world[bone]).premultiply(this.q2.copy(world[parent]).invert());
    }
  }
}
