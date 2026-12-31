// Follows an animal from behind. The mouse or a finger turns it; after a drag it swings back behind you as you walk.

import * as THREE from "three";
import type { Input } from "./input";
import type { Solids } from "./rules/solids";
import { groundHeight } from "./rules/terrain";
import type { Walker } from "./walker";

const UNDER_M = 0.3; // the lens is never right at the water, which would cut the picture in two
const PANEL_PX = 600; // the panels' width with their margin (see beside.ts)
const PHONE_PANEL_PX = 355; // on a phone they are smaller
const CALL_PX = 110; // the call on the right, a good part of what is left there

/** Where the animal has to be so that a panel doesn't cover it. */
export interface Room {
  place: "beside" | "above";
  /** Shows its face, and not its back. */
  isFacing: boolean;
}

/** For something bigger that carries you: the view turns with it, from farther away. */
export interface Ride {
  heading: number;
  speed: number;
  metres: number;
}

export class FollowCamera {
  readonly camera = new THREE.PerspectiveCamera(48, 1, 0.12, 900);
  yaw = 0;
  pitch = 0.24;
  distance = 4.8;
  private clearancePitch = 0;
  private shownDistance = 4.8;
  private restedFor = 0;
  private readonly target = new THREE.Vector3();
  private readonly eyeLine = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private hasTarget = false;
  /** Looks at this and not at the animal, for example at the middle between two dancers. */
  focus: THREE.Vector3 | null = null;
  /** Tilts the view up by this angle, towards the stars. While it is set, dragging moves the sky a little. */
  gaze: number | null = null;
  /** Lower than the ground the view can't go, so from there on it tilts up into the sky. */
  private lookUp = 0;
  private gazeShare = 0;
  private gazeAngle = 0;
  /** Set in every frame while you sail. */
  ride: Ride | null = null;
  private lastRide: number | null = null;
  private rideShare = 0;
  private rideMetres = 9;
  private isUnder = false;
  /** Set while a panel is open. */
  room: Room | null = null;
  private readonly shift = { x: 0, y: 0 };
  private faceShare = 0;
  private faceTurn = 0;
  private faceMetres = 3.2;

  constructor(private readonly solids: Solids) {}

  /** Jump to the animal instead of gliding there. */
  reset(yaw: number) {
    this.yaw = yaw;
    this.clearancePitch = 0;
    this.hasTarget = false;
  }

  update(dt: number, walker: Walker, input: Input) {
    const moved = input.takeDrag();
    const drag = this.gaze === null ? moved : { x: 0, y: 0, zoom: 0 };
    if (this.gaze !== null) {
      // You take hold of the sky and pull it along
      this.yaw += moved.x * 0.0016;
      this.gaze += moved.y * 0.0016;
    }
    this.yaw -= drag.x * 0.0052;
    // A diver looks up as well. Back in the air, the view comes down again by itself
    const lowest = walker.isDiving ? -1.25 : -0.2;
    let tilt = drag.y * 0.004;
    if (this.lookUp > 0 && tilt > 0) {
      const back = Math.min(this.lookUp, tilt);
      this.lookUp -= back;
      tilt -= back;
    } else if (!walker.isDiving && tilt < 0 && this.pitch + tilt < lowest && this.pitch >= lowest) {
      this.lookUp = Math.min(0.85, this.lookUp + lowest - this.pitch - tilt);
      tilt = lowest - this.pitch;
    }
    if (walker.isDiving || this.gaze !== null || this.ride === null && walker.motion.speed > 0.5 && this.restedFor > 1.2) this.lookUp *= Math.exp(-2.5 * dt);
    this.pitch = Math.min(1.3, this.pitch + tilt);
    if (this.pitch < lowest) this.pitch = walker.isDiving || this.pitch - tilt >= lowest ? lowest : this.pitch + (lowest - this.pitch) * (1 - Math.exp(-4 * dt));
    this.distance = Math.max(1.9, Math.min(11, this.distance * Math.exp(drag.zoom * 0.001)));
    this.restedFor = input.isAiming ? 0 : this.restedFor + dt;

    const { ride } = this;
    if (ride) {
      // Turns with the boat, so that you go on looking the same way from it
      if (this.lastRide !== null) this.yaw += Math.atan2(Math.sin(ride.heading - this.lastRide), Math.cos(ride.heading - this.lastRide));
      this.rideMetres = ride.metres;
    }
    this.lastRide = ride?.heading ?? null;
    this.rideShare += ((ride ? 1 : 0) - this.rideShare) * (1 - Math.exp(-2.2 * dt));

    const speed = ride ? ride.speed : walker.motion.speed;
    if (speed > 0.5 && this.restedFor > (ride ? 1.6 : 1.2)) {
      const heading = ride ? ride.heading : walker.heading;
      const away = Math.atan2(Math.sin(heading - this.yaw), Math.cos(heading - this.yaw));
      // Not when walking towards the camera, or it would spin round. In a boat you steer from behind
      if (ride || Math.abs(away) < 2.3) this.yaw += away * (1 - Math.exp(-1.1 * dt));
    }

    this.eyeLine.copy(this.focus ?? walker.position);
    this.eyeLine.y += 0.7 * walker.size;
    if (ride) this.eyeLine.y += 0.5;
    if (this.target.distanceTo(this.eyeLine) > 9) this.hasTarget = false; // it was put somewhere else
    // In a fast boat the view may not lag behind
    if (this.hasTarget && !ride) this.target.lerp(this.eyeLine, 1 - Math.exp(-14 * dt));
    else if (this.hasTarget) this.target.set(this.eyeLine.x, this.target.y + (this.eyeLine.y - this.target.y) * (1 - Math.exp(-6 * dt)), this.eyeLine.z);
    else this.target.copy(this.eyeLine);

    const share = this.makeRoom(dt, walker);
    const yaw = this.yaw + this.faceTurn * share, pitch = this.pitch + (0.1 - this.pitch) * share;
    const aim = (angle: number) => this.back.set(-Math.sin(yaw) * Math.cos(angle), Math.sin(angle), -Math.cos(yaw) * Math.cos(angle));
    const wanted = this.distance + (this.rideMetres * Math.max(0.6, this.distance / 4.8) - this.distance) * this.rideShare;
    const reach = wanted + (this.faceMetres - wanted) * share;
    // When backing into a wall, lift the camera above the spine before zooming
    // into the head. Keep the compass heading and the player's pitch preference.
    const safe = Math.min(reach, 2.18 * walker.size);
    this.clearancePitch *= Math.exp(-4 * dt);
    // Probe from the requested angle each time. Starting from the slowly
    // receding correction makes a stationary view bob against the same wall.
    aim(pitch);
    let free = this.freeDistance(reach);
    if (!walker.isDiving && !ride && !this.focus && free < safe) {
      let best = pitch;
      for (let trial = pitch; trial < 1.49 && free < safe;) {
        trial = Math.min(1.49, trial + 0.095);
        aim(trial);
        const available = this.freeDistance(reach);
        if (available > free) {
          free = available;
          best = trial;
        }
      }
      this.clearancePitch = Math.max(0, best - pitch);
      aim(best);
    } else if (this.clearancePitch > 0.001) {
      aim(Math.min(1.49, pitch + this.clearancePitch));
      free = this.freeDistance(reach);
    } else this.clearancePitch = 0;

    // Closer at once, so that no wall is ever in between; further away gently
    this.shownDistance = !this.hasTarget || free < this.shownDistance ? free : this.shownDistance + (free - this.shownDistance) * (1 - Math.exp(-4 * dt));
    if (this.clearancePitch > 0) this.shownDistance = Math.max(this.shownDistance, Math.min(free, safe));
    this.hasTarget = true;

    const { position } = this.camera;
    position.copy(this.target).addScaledVector(this.back, this.shownDistance);
    this.isUnder = walker.isDiving;
    const lowestY = groundHeight(position.x, position.z) + 0.3;
    position.y = this.isUnder ? Math.min(-UNDER_M, Math.max(position.y, lowestY)) : Math.max(position.y, lowestY, UNDER_M);
    // Nothing farther than the haze has to be drawn under water
    const far = this.isUnder ? 90 : 900;
    if (this.camera.far !== far) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.target);
    if (this.gaze !== null) this.gazeAngle = this.gaze;
    this.gazeShare += ((this.gaze === null ? 0 : 1) - this.gazeShare) * (1 - Math.exp(-1.6 * dt));
    const up = this.gazeAngle * this.gazeShare + this.lookUp;
    if (up > 0.002) this.camera.rotateX(up);
  }

  /** Moves the animal out of a panel's way, and turns to its face and back. Returns how far it has turned, 0 to 1. */
  private makeRoom(dt: number, walker: Walker): number {
    const { room, camera, shift } = this;
    const ease = 1 - Math.exp(-5 * dt);
    const isUpright = camera.aspect <= 1.15;
    const isPhone = window.innerHeight < 500;
    const width = isPhone ? Math.max(PHONE_PANEL_PX / window.innerWidth, 0.46) : Math.min(PANEL_PX / window.innerWidth, 0.58);
    const call = isPhone ? CALL_PX / window.innerWidth : 0;
    const x = room?.place === "beside" && !isUpright ? -(width - call) / 2 : 0;
    const y = !room ? 0 : room.place === "above" ? (room.isFacing ? 0.24 : 0.12) : isUpright ? 0.33 : 0;
    shift.x += (x - shift.x) * ease;
    shift.y += (y - shift.y) * ease;
    if (Math.abs(shift.x) + Math.abs(shift.y) > 0.003) {
      const w = camera.aspect * 1000;
      camera.setViewOffset(w, 1000, shift.x * w, shift.y * 1000, w, 1000);
    } else if (camera.view?.enabled) camera.clearViewOffset();

    if (room?.isFacing) {
      // A little from the side. The turn is fixed at the start, so that it can't flip halfway
      const turn = walker.heading + Math.PI + 0.5 - this.yaw;
      if (this.faceShare < 0.01) this.faceTurn = Math.atan2(Math.sin(turn), Math.cos(turn));
      this.faceMetres = (room.place === "above" ? 3.8 : isUpright || isPhone ? 4.6 : 3.2) * walker.size;
    }
    this.faceShare += ((room?.isFacing ? 1 : 0) - this.faceShare) * ease;
    return this.faceShare < 0.005 ? 0 : this.faceShare;
  }

  /** How far back the view is clear. */
  private freeDistance(wanted: number): number {
    const step = 0.14;
    for (let d = 0.26; d < wanted; d += step) {
      const x = this.target.x + this.back.x * d, y = this.target.y + this.back.y * d, z = this.target.z + this.back.z * d;
      // Over a bump it rises by itself, but a cliff stops it
      if (this.solids.contains(x, y, z, 0.16) || groundHeight(x, z) > y + 1.3) return Math.max(0.6, d - step);
    }
    return wanted;
  }
}
