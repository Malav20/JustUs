// Moves an animal over the island: speeding up, turning, jumping, climbing and paddling.

import * as THREE from "three";
import { standingStill, type AnimalLook, type Creature, type Motion } from "./animal/animal";
import { makeAnimal } from "./animal/make";
import { STROLL } from "./animal/real/gaits";
import { RUN_SPEED, WALK_SPEED, type PoseName } from "./animal/poses";
import { STEP_UP, type Solids } from "./rules/solids";
import { underPaws, type Material } from "./rules/materials";
import { alongSlope, groundHeight, keepNear } from "./rules/terrain";

const GRAVITY = 17;
const JUMP = 6.5;
const SWIM_SPEED = 1.7;
export const DIVE_SPEED = 3.2;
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

/** Holds an animal somewhere, such as in a boat or a hammock. It then doesn't walk or fall. */
export interface Seat {
  x: number;
  y: number;
  z: number;
  heading: number;
  pose: PoseName;
  /** How whatever it sits on leans, forwards and sideways. */
  pitch?: number;
  roll?: number;
  /** How fast it carries you, for the others who see you ride by. */
  speed?: number;
}

export class Walker {
  animal: Creature;
  readonly position = new THREE.Vector3();
  readonly motion: Motion = standingStill();
  heading = 0;
  /** Its name among the loose things, see physics/physics.ts. */
  key = "";
  /** Which way it goes: on slippery ground that takes a moment to follow the heading. */
  private course = 0;
  isSwimming = false;
  isDiving = false;
  /** Multiply the top speed on land, and the jump. A good meal changes them for a while. */
  speedFactor = 1;
  jumpFactor = 1;
  /** While diving: how much you want to go up or down, from -1 to 1. */
  rising = 0;
  private readonly drift = new THREE.Vector3();
  /** Set it anew every frame if it moves. Null lets go. */
  seat: Seat | null = null;
  impact = 0;
  private queuedJump = 0;
  private windup = 0;
  private verticalSpeed = 0;
  private poseLeft = Infinity;
  private wetFor = 0;
  /** Where the body is drawn: it glides up steps instead of popping. */
  private shownHeight = 0;
  /** How the ground tilts the body, forwards and sideways. */
  readonly tilt = new THREE.Vector2();
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");

  constructor(private readonly scene: THREE.Scene, private readonly solids: Solids, look: AnimalLook, x: number, z: number) {
    this.animal = makeAnimal(look);
    scene.add(this.animal.group);
    this.motion.floor = (x, z) => this.floor(x, z, this.position.y);
    this.placeAt(x, z);
  }

  get size(): number {
    return this.animal.group.scale.x;
  }

  setLook(look: AnimalLook) {
    this.animal.dispose();
    this.animal = makeAnimal(look);
    this.scene.add(this.animal.group);
    this.stand(1);
  }

  placeAt(x: number, z: number, y = groundHeight(x, z)) {
    this.position.set(x, Math.max(y, this.floor(x, z, y)), z);
    this.shownHeight = this.position.y;
    this.course = this.heading;
    this.motion.speed = this.motion.verticalSpeed = 0;
    this.queuedJump = this.windup = this.motion.preload = 0;
    this.verticalSpeed = 0;
    this.motion.isInAir = false;
    this.stand(1);
  }

  faceTo(target: THREE.Vector3) {
    this.heading = Math.atan2(target.x - this.position.x, target.z - this.position.z);
  }

  takePose(pose: PoseName) {
    if ((this.isSwimming || this.isDiving) && pose !== "stand") return;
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
    this.impact = 0;
    motion.preload = 0;
    motion.groundSpeed = undefined;
    if (this.seat || this.isDiving) this.queuedJump = this.windup = 0;
    else if (steering.isJumping && !this.windup) this.queuedJump = 0.12;
    else this.queuedJump = Math.max(0, this.queuedJump - dt);
    if (this.seat) return this.sit(dt, this.seat);
    if (this.isDiving) return this.swim(dt, steering);
    const wish = Math.min(1, Math.hypot(steering.x, steering.z));
    if (wish > 0.05 || steering.isJumping) motion.pose = "stand";
    this.poseLeft -= dt;
    if (this.poseLeft < 0) {
      motion.pose = "stand";
      this.poseLeft = Infinity;
    }

    const under = this.feel();
    const before = this.heading;
    let away = 0;
    if (wish > 0.05) {
      away = Math.atan2(steering.x, steering.z) - this.heading;
      away = Math.atan2(Math.sin(away), Math.cos(away));
      const quickness = motion.isInAir ? 2.5 : (under ? 6.5 * Math.sqrt(under.grip) : 9);
      const turn = away * (1 - Math.exp(-quickness * dt));
      // Nor does it spin round faster than its paws can follow
      const most = under ? 5.2 * dt : Infinity;
      this.heading += Math.max(-most, Math.min(most, turn));
    }
    const top = this.isSwimming ? SWIM_SPEED : (steering.isRunning ? RUN_SPEED : under ? STROLL[this.animal.coat.species] : WALK_SPEED * 1.25) * this.speedFactor * (under?.pace ?? 1);
    const wanted = wish * top * Math.max(0.15, Math.cos(Math.min(Math.PI / 2, Math.abs(away)))); // slow down in sharp turns
    // A real body takes a step or two to get going
    const change = (wanted > motion.speed ? (under ? 5.5 : 9) : under ? 8 : 13) * dt * (motion.isInAir ? 0.25 : under?.grip ?? 1);
    motion.speed += Math.max(-change, Math.min(change, wanted - motion.speed));
    motion.turning = dt > 0 ? Math.atan2(Math.sin(this.heading - before), Math.cos(this.heading - before)) / dt : 0;

    const fromX = position.x, fromZ = position.z;
    this.move(dt, under);
    if (dt > 0) motion.groundSpeed = Math.min(motion.speed, Math.hypot(position.x - fromX, position.z - fromZ) / dt);
    // A stationary leap loads both hind legs. A running bound needs only a brief push.
    if (!motion.isInAir && this.queuedJump > 0 && !this.windup) {
      this.windup = this.isSwimming ? 0 : Math.max(0.035, 0.095 - motion.speed * 0.014);
    }
    this.windup = motion.isInAir ? 0 : Math.max(0, this.windup - dt);
    if (this.windup > 0) motion.preload = Math.sin(Math.PI * 0.5 * (1 - this.windup / 0.1));
    this.rise(dt, this.queuedJump > 0 && !this.windup);
    this.dryOff(dt, wish);
    this.stand(dt);
    motion.isSwimming = this.isSwimming || this.isDiving;
    this.animal.update(dt, motion);
  }

  private sit(dt: number, { x, y, z, heading, pose, pitch = 0, roll = 0 }: Seat) {
    const { motion, position } = this;
    position.set(x, y, z);
    this.heading = heading;
    this.isSwimming = this.isDiving = false;
    this.verticalSpeed = 0;
    this.shownHeight = y;
    this.tilt.set(pitch, roll);
    Object.assign(motion, { speed: 0, turning: 0, isInAir: false, verticalSpeed: 0, pose });
    this.animal.group.position.copy(position);
    this.animal.group.quaternion.setFromEuler(this.euler.set(-pitch, heading, roll * 0.7));
    motion.isSwimming = this.isSwimming || this.isDiving;
    this.animal.update(dt, motion);
  }

  /** Puts you back on a seat that has moved since the last update. */
  settle() {
    if (this.seat) this.sit(0, this.seat);
  }

  dive() {
    if (!this.isSwimming) return;
    this.isDiving = true;
    this.isSwimming = false;
    this.rising = 0;
    this.motion.pose = "stand";
    this.drift.set(Math.sin(this.heading) * this.motion.speed, -3.2, Math.cos(this.heading) * this.motion.speed);
  }

  /** Under water: gliding in every direction. */
  private swim(dt: number, steering: Steering) {
    const { motion, position, drift } = this;
    const wish = Math.min(1, Math.hypot(steering.x, steering.z));
    const flat = Math.sqrt(Math.max(0, 1 - this.rising * this.rising)) * wish;
    const length = Math.hypot(steering.x, steering.z) || 1;
    const share = 1 - Math.exp(-2.4 * dt);
    drift.x += ((steering.x / length) * flat * DIVE_SPEED - drift.x) * share;
    drift.y += (this.rising * DIVE_SPEED - drift.y) * share;
    drift.z += ((steering.z / length) * flat * DIVE_SPEED - drift.z) * share;

    const before = this.heading;
    if (wish > 0.05) {
      const away = Math.atan2(steering.x, steering.z) - this.heading;
      this.heading += Math.atan2(Math.sin(away), Math.cos(away)) * (1 - Math.exp(-4.5 * dt));
    }
    motion.turning = dt > 0 ? Math.atan2(Math.sin(this.heading - before), Math.cos(this.heading - before)) / dt : 0;

    const height = 0.8 * this.size;
    let [x, z] = this.solids.travel(position.x, position.z, drift.x * dt, drift.z * dt, position.y, 0.32 * this.size, height);
    [x, z] = keepNear(x, z, 0.32 * this.size);
    let y = position.y + drift.y * dt;
    const floor = Math.max(groundHeight(x, z), this.solids.floorAt(x, z, position.y)) + 0.16;
    const ceiling = this.solids.ceilingAt(x, z, position.y + 0.3, 0.32 * this.size) - height;
    if (y < floor || y > ceiling) {
      y = Math.max(floor, Math.min(ceiling, y));
      drift.y *= Math.exp(-10 * dt);
    }
    // A slope in the way lifts you over it, but not through a wall of rock
    if (floor - position.y > 1.2) [x, y, z] = [position.x, position.y, position.z];
    position.set(x, y, z);
    this.wetFor = 3;
    motion.speed = Math.max(0.35, drift.length()); // paws are never quite still down here
    Object.assign(motion, { isInAir: false, verticalSpeed: 0, pose: "stand" });

    const lean = Math.atan2(drift.y, Math.max(0.8, Math.hypot(drift.x, drift.z)));
    this.tilt.x += (lean * 0.85 - this.tilt.x) * (1 - Math.exp(-5 * dt));
    this.tilt.y += (Math.max(-0.5, Math.min(0.5, motion.turning * 0.16)) - this.tilt.y) * (1 - Math.exp(-4 * dt));
    this.shownHeight = y;
    if (y >= this.waterLine - 0.02 && drift.y > -0.4) {
      this.isDiving = false;
      this.isSwimming = true;
      position.y = this.waterLine;
      motion.speed = Math.min(SWIM_SPEED, Math.hypot(drift.x, drift.z));
    }
    const { group } = this.animal;
    group.position.set(x, position.y + 0.04 * Math.sin(performance.now() * 0.0021), z);
    group.quaternion.setFromEuler(this.euler.set(-this.tilt.x, this.heading, this.tilt.y * 0.7));
    motion.isSwimming = this.isSwimming || this.isDiving;
    this.animal.update(dt, motion);
  }

  /** What is under its paws, on an island where that makes a difference. */
  private feel(): Material | null {
    const { loose } = this.solids;
    const { x, y, z } = this.position;
    return loose && !this.motion.isInAir && !this.isSwimming ? underPaws(x, y, z, loose.snow) : null;
  }

  private move(dt: number, under: Material | null) {
    const { motion, position } = this;
    // On sand and grass paws go where they point; on wet stone and snow they slide on for a moment
    const grip = under?.grip ?? 1;
    if (motion.speed < 0.3 && !motion.isInAir) this.course = this.heading;
    else {
      const off = Math.atan2(Math.sin(this.heading - this.course), Math.cos(this.heading - this.course));
      this.course += off * (1 - Math.exp(-(motion.isInAir ? 1.8 : this.isSwimming ? 4 : 15 * grip ** 2) * dt));
    }
    const met = this.solids.loose?.meet(this.key, this.heading);
    if (met && met.ease < 1) motion.speed = Math.min(motion.speed, motion.speed * (1 - 8 * dt * (1 - met.ease)) );
    const radius = 0.24 * this.size;
    let dx = Math.sin(this.course) * motion.speed * dt + (met?.x ?? 0);
    let dz = Math.cos(this.course) * motion.speed * dt + (met?.z ?? 0);
    if (!motion.isInAir && !this.isSwimming && position.y - groundHeight(position.x, position.z) < 0.1) {
      [dx, dz] = alongSlope(position.x, position.z, dx, dz);
    }
    let [x, z] = this.solids.travel(position.x, position.z, dx, dz, position.y, radius, 0.85 * this.size, this.heading);
    [x, z] = keepNear(x, z, radius * 1.7);
    // Do not step up into an overhang that leaves no space for the animal.
    const top = this.solids.floorAt(x, z, position.y);
    if (top > position.y && this.solids.ceilingAt(x, z, top + 0.001, radius) < top + 0.85 * this.size) {
      x = position.x;
      z = position.z;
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
      this.queuedJump = 0;
      this.verticalSpeed = JUMP * this.jumpFactor * (this.isSwimming ? 0.86 : 1);
      motion.isInAir = true;
    }
    if (motion.isInAir) {
      const lift = (this.verticalSpeed - 0.5 * GRAVITY * dt) * dt;
      this.verticalSpeed -= GRAVITY * dt;
      const ceiling = this.solids.ceilingAt(position.x, position.z, position.y + 0.3, 0.24 * this.size) - 0.85 * this.size;
      position.y += lift;
      if (position.y > ceiling && this.verticalSpeed > 0) {
        position.y = ceiling;
        this.verticalSpeed = 0;
      }
    }
    const floor = this.floor(position.x, position.z, position.y);
    if (motion.isInAir ? position.y <= floor && this.verticalSpeed <= 0 : position.y - floor <= STEP_UP + 0.1) {
      if (motion.isInAir) this.impact = Math.max(0, -this.verticalSpeed);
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
