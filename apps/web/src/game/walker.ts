// Moves an animal over the island: speeding up, turning, jumping, climbing and paddling.

import * as THREE from "three";
import { Animal, standingStill, type AnimalLook, type Motion } from "./animal/animal";
import { RUN_SPEED, WALK_SPEED, type PoseName } from "./animal/poses";
import { STEP_UP, type Solids } from "./rules/solids";
import { groundHeight } from "./rules/terrain";

const GRAVITY = 17;
const JUMP = 6.5;
const SWIM_SPEED = 1.7;
/** How far from the middle of the island the sea turns you back. */
const FARTHEST = 158;
/** Poses that end by themselves, in seconds. */
const LASTS: Partial<Record<PoseName, number>> = { stretch: 2.6, shake: 1.1 };

export interface Steering {
  /** Which way to go, in the world; its length is how fast, from 0 to 1. */
  x: number;
  z: number;
  isRunning: boolean;
  isJumping: boolean;
}

export const STAY: Steering = { x: 0, z: 0, isRunning: false, isJumping: false };

export class Walker {
  animal: Animal;
  readonly position = new THREE.Vector3();
  readonly motion: Motion = standingStill();
  heading = 0;
  isSwimming = false;
  private verticalSpeed = 0;
  private poseLeft = Infinity;
  private wetFor = 0;
  /** Where the body is drawn: it glides up steps instead of popping. */
  private shownHeight = 0;
  /** How the ground tilts the body, forwards and sideways. */
  readonly tilt = new THREE.Vector2();
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");

  constructor(private readonly scene: THREE.Scene, private readonly solids: Solids, look: AnimalLook, x: number, z: number) {
    this.animal = new Animal(look);
    scene.add(this.animal.group);
    this.placeAt(x, z);
  }

  get size(): number {
    return this.animal.group.scale.x;
  }

  setLook(look: AnimalLook) {
    this.animal.dispose();
    this.animal = new Animal(look);
    this.scene.add(this.animal.group);
    this.stand(1);
  }

  placeAt(x: number, z: number, y = groundHeight(x, z)) {
    this.position.set(x, Math.max(y, this.floor(x, z, y)), z);
    this.shownHeight = this.position.y;
    this.verticalSpeed = 0;
    this.motion.isInAir = false;
    this.stand(1);
  }

  faceTo(target: THREE.Vector3) {
    this.heading = Math.atan2(target.x - this.position.x, target.z - this.position.z);
  }

  takePose(pose: PoseName) {
    if (this.isSwimming && pose !== "stand") return;
    this.motion.pose = this.motion.pose === pose ? "stand" : pose;
    this.poseLeft = LASTS[pose] ?? Infinity;
  }

  private get waterLine(): number {
    return -0.36 * this.size;
  }

  /** What there is to stand on: ground, things, or the water that carries a swimmer. */
  private floor(x: number, z: number, y: number): number {
    return Math.max(groundHeight(x, z), this.waterLine, this.solids.floorAt(x, z, y));
  }

  update(dt: number, steering: Steering) {
    const { motion, position } = this;
    const wish = Math.min(1, Math.hypot(steering.x, steering.z));
    if (wish > 0.05 || steering.isJumping) motion.pose = "stand";
    this.poseLeft -= dt;
    if (this.poseLeft < 0) {
      motion.pose = "stand";
      this.poseLeft = Infinity;
    }

    const before = this.heading;
    let away = 0;
    if (wish > 0.05) {
      away = Math.atan2(steering.x, steering.z) - this.heading;
      away = Math.atan2(Math.sin(away), Math.cos(away));
      const quickness = motion.isInAir ? 2.5 : 9;
      this.heading += away * (1 - Math.exp(-quickness * dt));
    }
    const top = this.isSwimming ? SWIM_SPEED : steering.isRunning ? RUN_SPEED : WALK_SPEED * 1.25;
    const wanted = wish * top * Math.max(0.15, Math.cos(Math.min(Math.PI / 2, Math.abs(away)))); // slow down in sharp turns
    const change = (wanted > motion.speed ? 9 : 13) * dt * (motion.isInAir ? 0.25 : 1);
    motion.speed += Math.max(-change, Math.min(change, wanted - motion.speed));
    motion.turning = dt > 0 ? Math.atan2(Math.sin(this.heading - before), Math.cos(this.heading - before)) / dt : 0;

    this.move(dt);
    this.rise(dt, steering.isJumping);
    this.dryOff(dt, wish);
    this.stand(dt);
    this.animal.update(dt, motion);
  }

  private move(dt: number) {
    const { motion, position } = this;
    const radius = 0.24 * this.size;
    const wantedX = position.x + Math.sin(this.heading) * motion.speed * dt;
    const wantedZ = position.z + Math.cos(this.heading) * motion.speed * dt;
    let [x, z] = this.solids.pushOut(wantedX, wantedZ, position.y, radius, 0.85 * this.size);
    // Too steep to run up; sliding along the slope is fine
    if (!motion.isInAir && !this.isSwimming && groundHeight(x, z) - position.y > Math.max(0.06, motion.speed * dt * 1.6) && position.y - groundHeight(position.x, position.z) < 0.1) {
      motion.speed *= Math.exp(-6 * dt);
    }
    const out = Math.hypot(x, z);
    if (out > FARTHEST) {
      x *= FARTHEST / out;
      z *= FARTHEST / out;
    }
    // Running into a wall stops you, brushing past it hardly does. In a jump you keep your speed,
    // so that you land on a ledge once you are high enough.
    const got = Math.hypot(x - position.x, z - position.z);
    if (dt > 0 && motion.speed > 0.5 && !motion.isInAir) motion.speed = Math.min(motion.speed, got / dt + 0.4);
    position.x = x;
    position.z = z;
  }

  private rise(dt: number, isJumping: boolean) {
    const { motion, position } = this;
    if (isJumping && !motion.isInAir) {
      this.verticalSpeed = this.isSwimming ? JUMP * 0.86 : JUMP;
      motion.isInAir = true;
    }
    if (motion.isInAir) {
      this.verticalSpeed -= GRAVITY * dt;
      const ceiling = this.solids.ceilingAt(position.x, position.z, position.y + 0.3) - 0.8 * this.size;
      position.y += this.verticalSpeed * dt;
      if (position.y > ceiling && this.verticalSpeed > 0) {
        position.y = ceiling;
        this.verticalSpeed = 0;
      }
    }
    const floor = this.floor(position.x, position.z, position.y);
    if (motion.isInAir ? position.y <= floor && this.verticalSpeed <= 0 : position.y - floor <= STEP_UP + 0.1) {
      motion.isInAir = false;
      position.y = floor;
      this.verticalSpeed = 0;
    } else if (!motion.isInAir) {
      motion.isInAir = true; // walked off an edge
      this.verticalSpeed = 0;
    }
    motion.verticalSpeed = this.verticalSpeed;
    this.isSwimming = !motion.isInAir && floor === this.waterLine;
  }

  /** Back on land after a swim, an animal shakes its fur. */
  private dryOff(dt: number, wish: number) {
    if (this.isSwimming) {
      this.wetFor = Math.min(3, this.wetFor + dt * 3);
      this.motion.pose = "stand";
    } else if (this.wetFor > 0.6 && this.position.y > 0.12 && !this.motion.isInAir && wish < 0.05 && this.motion.speed < 0.1) {
      this.wetFor = 0;
      this.takePose("shake");
    }
  }

  /** Tilts the body to whatever it stands on. */
  private stand(dt: number) {
    const { x, y, z } = this.position;
    const sin = Math.sin(this.heading), cos = Math.cos(this.heading);
    const tilt = (dx: number, dz: number, reach: number) => {
      const [ahead, behind] = [this.floor(x + dx * reach, z + dz * reach, y), this.floor(x - dx * reach, z - dz * reach, y)];
      // Beside an edge there is nothing to lean on
      return Math.abs(ahead - y) > 0.5 || Math.abs(behind - y) > 0.5 ? 0 : Math.atan((ahead - behind) / (2 * reach));
    };
    const isFlat = this.motion.isInAir || this.isSwimming;
    const share = 1 - Math.exp(-12 * dt);
    this.tilt.x += ((isFlat ? 0 : tilt(sin, cos, 0.32 * this.size)) - this.tilt.x) * share;
    this.tilt.y += ((isFlat ? 0 : tilt(cos, -sin, 0.14 * this.size)) - this.tilt.y) * share;
    if (this.motion.isInAir) this.shownHeight = y;
    else this.shownHeight += (y - this.shownHeight) * (1 - Math.exp(-20 * dt));
    const { group } = this.animal;
    const bob = this.isSwimming ? 0.03 * Math.sin(performance.now() * 0.003) : 0;
    group.position.set(x, this.shownHeight + bob, z);
    group.quaternion.setFromEuler(this.euler.set(-this.tilt.x - (this.isSwimming ? 0.22 : 0), this.heading, this.tilt.y * 0.7));
  }

  dispose() {
    this.animal.dispose();
  }
}
