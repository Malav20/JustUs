// Follows an animal from behind. The mouse or a finger turns it; after a drag it swings back behind you as you walk.

import * as THREE from "three";
import type { Input } from "./input";
import type { Solids } from "./rules/solids";
import { groundHeight } from "./rules/terrain";
import type { Walker } from "./walker";

const PANEL_PX = 600; // the panels' width with their margin (see beside.ts)

/** Where the animal has to be so that a panel doesn't cover it. */
export interface Room {
  place: "beside" | "above";
  /** Shows its face, and not its back. */
  isFacing: boolean;
}

export class FollowCamera {
  readonly camera = new THREE.PerspectiveCamera(48, 1, 0.12, 900);
  yaw = 0;
  pitch = 0.24;
  distance = 4.8;
  private shownDistance = 4.8;
  private restedFor = 0;
  private readonly target = new THREE.Vector3();
  private readonly eyeLine = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private hasTarget = false;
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
    this.hasTarget = false;
  }

  update(dt: number, walker: Walker, input: Input) {
    const drag = input.takeDrag();
    this.yaw -= drag.x * 0.0052;
    this.pitch = Math.max(-0.2, Math.min(1.3, this.pitch + drag.y * 0.004));
    this.distance = Math.max(1.9, Math.min(11, this.distance * Math.exp(drag.zoom * 0.001)));
    this.restedFor = input.isAiming ? 0 : this.restedFor + dt;

    if (walker.motion.speed > 0.5 && this.restedFor > 1.2) {
      const away = Math.atan2(Math.sin(walker.heading - this.yaw), Math.cos(walker.heading - this.yaw));
      // Not when walking towards the camera, or it would spin round
      if (Math.abs(away) < 2.3) this.yaw += away * (1 - Math.exp(-1.1 * dt));
    }

    this.eyeLine.copy(walker.position);
    this.eyeLine.y += 0.7 * walker.size;
    if (this.target.distanceTo(this.eyeLine) > 9) this.hasTarget = false; // it was put somewhere else
    if (this.hasTarget) this.target.lerp(this.eyeLine, 1 - Math.exp(-14 * dt));
    else this.target.copy(this.eyeLine);

    const share = this.makeRoom(dt, walker);
    const yaw = this.yaw + this.faceTurn * share, pitch = this.pitch + (0.1 - this.pitch) * share;
    const flat = Math.cos(pitch);
    this.back.set(-Math.sin(yaw) * flat, Math.sin(pitch), -Math.cos(yaw) * flat);
    const free = this.freeDistance(this.distance + (this.faceMetres - this.distance) * share);
    // Closer at once, so that no wall is ever in between; further away gently
    this.shownDistance = !this.hasTarget || free < this.shownDistance ? free : this.shownDistance + (free - this.shownDistance) * (1 - Math.exp(-4 * dt));
    this.hasTarget = true;

    const { position } = this.camera;
    position.copy(this.target).addScaledVector(this.back, this.shownDistance);
    position.y = Math.max(position.y, groundHeight(position.x, position.z) + 0.3, 0.3);
    this.camera.lookAt(this.target);
  }

  /** Moves the animal out of a panel's way, and turns to its face and back. Returns how far it has turned, 0 to 1. */
  private makeRoom(dt: number, walker: Walker): number {
    const { room, camera, shift } = this;
    const ease = 1 - Math.exp(-5 * dt);
    const isUpright = camera.aspect <= 1.15;
    const width = Math.min(PANEL_PX / window.innerWidth, 0.58);
    const x = room?.place === "beside" && !isUpright ? -width / 2 : 0;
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
      this.faceMetres = (room.place === "above" ? 3.8 : isUpright ? 4.6 : 3.2) * walker.size;
    }
    this.faceShare += ((room?.isFacing ? 1 : 0) - this.faceShare) * ease;
    return this.faceShare < 0.005 ? 0 : this.faceShare;
  }

  /** How far back the view is clear. */
  private freeDistance(wanted: number): number {
    const step = 0.2;
    for (let d = 0.5; d < wanted; d += step) {
      const { x, y, z } = this.target;
      if (this.solids.contains(x + this.back.x * d, y + this.back.y * d, z + this.back.z * d, 0.16)) return Math.max(0.6, d - step);
    }
    return wanted;
  }
}
