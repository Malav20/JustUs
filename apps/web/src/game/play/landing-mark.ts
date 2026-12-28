// Shows whoever steers the balloon where it would come down: a ring on the ground, and a thin line
// down to it.

import * as THREE from "three";

const GOOD = new THREE.Color("#ffe9a8"), BAD = new THREE.Color("#ff8b8b");

export class LandingMark {
  private readonly material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide });
  private readonly ring = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.95, 40).rotateX(-Math.PI / 2), this.material);
  private readonly line = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 5, 1, true).translate(0, 0.5, 0), this.material);
  private shown = 0;

  constructor(scene: THREE.Scene) {
    this.ring.renderOrder = this.line.renderOrder = 3;
    this.ring.visible = this.line.visible = false;
    scene.add(this.ring, this.line);
  }

  /** at is the basket, and floor how high the ground below it is. Null takes it away. */
  update(dt: number, seconds: number, at: { x: number; y: number; z: number; floor: number; isGood: boolean } | null) {
    const isWanted = at !== null && at.y - at.floor > 1.6;
    this.shown += ((isWanted ? 1 : 0) - this.shown) * (1 - Math.exp(-5 * dt));
    this.ring.visible = this.line.visible = this.shown > 0.02;
    this.material.opacity = 0.62 * this.shown;
    if (!at) return;
    this.material.color.lerp(at.isGood ? GOOD : BAD, 1 - Math.exp(-6 * dt));
    const height = Math.max(0.1, at.y - at.floor);
    this.ring.position.set(at.x, at.floor + 0.3, at.z);
    this.ring.scale.setScalar((1 + 0.05 * Math.sin(seconds * 3)) * (1 + Math.min(0.9, height / 40)));
    this.line.position.set(at.x, at.floor + 0.3, at.z);
    this.line.scale.y = Math.max(0.1, height - 0.5);
  }

  dispose() {
    for (const mesh of [this.ring, this.line]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.material.dispose();
  }
}
