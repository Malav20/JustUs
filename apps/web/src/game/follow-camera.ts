// Follows an animal from behind. Drag to look around; it swings back behind you as you walk.

import * as THREE from "three";
import type { Input } from "./input";
import type { Solids } from "./rules/solids";
import { groundHeight } from "./rules/terrain";
import type { Walker } from "./walker";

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
    this.restedFor = input.isDragging ? 0 : this.restedFor + dt;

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

    const flat = Math.cos(this.pitch);
    this.back.set(-Math.sin(this.yaw) * flat, Math.sin(this.pitch), -Math.cos(this.yaw) * flat);
    const free = this.freeDistance();
    // Closer at once, so that no wall is ever in between; further away gently
    this.shownDistance = !this.hasTarget || free < this.shownDistance ? free : this.shownDistance + (free - this.shownDistance) * (1 - Math.exp(-4 * dt));
    this.hasTarget = true;

    const { position } = this.camera;
    position.copy(this.target).addScaledVector(this.back, this.shownDistance);
    position.y = Math.max(position.y, groundHeight(position.x, position.z) + 0.3, 0.3);
    this.camera.lookAt(this.target);
  }

  /** How far back the view is clear. */
  private freeDistance(): number {
    const step = 0.2;
    for (let d = 0.5; d < this.distance; d += step) {
      const { x, y, z } = this.target;
      if (this.solids.contains(x + this.back.x * d, y + this.back.y * d, z + this.back.z * d, 0.16)) return Math.max(0.6, d - step);
    }
    return this.distance;
  }
}
