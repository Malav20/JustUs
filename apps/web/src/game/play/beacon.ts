// A shaft of light over something you are looking for.

import * as THREE from "three";

export class Beacons {
  readonly material: THREE.MeshBasicMaterial;
  private readonly shape = makeShape();

  constructor(private readonly scene: THREE.Scene, color: string) {
    this.material = new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  }

  put(at: THREE.Vector3): THREE.Mesh {
    const beacon = new THREE.Mesh(this.shape, this.material);
    beacon.position.copy(at);
    beacon.renderOrder = 3;
    this.scene.add(beacon);
    return beacon;
  }

  shimmer(seconds: number) {
    this.material.opacity = 0.2 + 0.06 * Math.sin(seconds * 2.4);
  }

  /** Thinner as you come close, so that it never hides what it points at. */
  static thin(beacon: THREE.Mesh, camera: THREE.Vector3) {
    beacon.scale.x = beacon.scale.z = Math.max(0.001, Math.min(1.6, (camera.distanceTo(beacon.position) - 5) / 14));
  }

  dispose() {
    this.shape.dispose();
    this.material.dispose();
  }
}

/** It fades out towards the top. */
function makeShape(): THREE.BufferGeometry {
  const shape = new THREE.CylinderGeometry(0.34, 0.42, 16, 16, 6, true).translate(0, 8, 0);
  const position = shape.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) colors.fill(Math.max(0, 1 - position.getY(i) / 16) ** 1.5, i * 3, i * 3 + 3);
  shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return shape;
}
