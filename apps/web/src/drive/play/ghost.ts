// The ghost of an earlier drive: a car of pale light, that you drive through.

import * as THREE from "three";
import { CarView, newPoses } from "../car/car-view";
import type { CarModels } from "../car/models";
import type { Moving } from "../render/finish";
import { findCar } from "../rules/cars";
import type { Best } from "../rules/records";
import { Trace } from "../rules/trace";

const look = () => new THREE.ShaderMaterial({
  transparent: true,
  vertexShader: /* glsl */ `
    varying vec3 vNormal0, vEye;
    void main() {
      vec4 at = modelViewMatrix * vec4(position, 1.0);
      vNormal0 = normalMatrix * normal;
      vEye = -at.xyz;
      gl_Position = projectionMatrix * at;
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vNormal0, vEye;
    uniform float uShown;
    void main() {
      float edge = 1.0 - abs(dot(normalize(vNormal0), normalize(vEye)));
      gl_FragColor = vec4(mix(vec3(0.25, 0.62, 1.0), vec3(0.8, 1.0, 1.25), edge) * 1.1, (0.16 + 0.6 * edge * edge) * uShown);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  uniforms: { uShown: { value: 1 } },
});

export class GhostCar {
  readonly trace: Trace;
  private readonly view: CarView;
  private readonly material = look();
  private readonly poses = newPoses();
  private readonly before = new THREE.Vector3();
  /** Metres to the right that it drives beside its old way. */
  shift: { x: number; z: number } = { x: 0, z: 0 };

  constructor(scene: THREE.Scene, models: CarModels, readonly best: Best) {
    this.trace = Trace.read(best.trace, best.seconds)!;
    this.view = new CarView(findCar(best.car), models, best.paint, false);
    let order = 9;
    this.view.group.traverse((thing) => {
      if (!(thing instanceof THREE.Mesh)) return;
      thing.material = this.material;
      thing.castShadow = thing.receiveShadow = false;
      thing.renderOrder = order += 0.001; // the body first, so that it hides what is in it
    });
    this.view.group.visible = false;
    scene.add(this.view.group);
  }

  get isShown(): boolean {
    return this.view.group.visible;
  }

  get position(): THREE.Vector3 {
    return this.view.group.position;
  }

  get heading(): number {
    const { x, y, z, w } = this.view.group.quaternion;
    return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
  }

  /** seconds since the start of its drive, or null while it doesn't drive. eye: it fades where you sit in it. */
  update(dt: number, seconds: number | null, eye: THREE.Vector3) {
    const { group, spec } = this.view, pose = seconds === null ? null : this.trace.at(seconds);
    const wasShown = group.visible;
    group.visible = !!pose;
    if (!pose) return;
    group.position.set(pose.x + this.shift.x, pose.y, pose.z + this.shift.z);
    group.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
    const gone = wasShown ? Math.min(12, group.position.distanceTo(this.before)) : 0;
    this.before.copy(group.position);
    this.poses.forEach((wheel, i) => {
      const { tyreRadius } = i < 2 ? spec.front : spec.rear;
      wheel.spin += gone / tyreRadius;
      wheel.height = tyreRadius;
      wheel.steer = i < 2 ? pose.steer : 0;
    });
    this.view.update(this.poses, { lamps: 0, brake: 0, isFlying: true });
    group.updateMatrixWorld();
    this.material.uniforms.uShown.value = Math.max(0, Math.min(1, (eye.distanceTo(group.position) - 2.5) / 5));
  }

  moving(): Moving {
    return this.view.moving("ghost");
  }

  dispose() {
    this.view.dispose();
    this.material.dispose();
  }
}
