// The camera: behind the car, on its bonnet or inside. Behind, it follows where the car goes rather
// than where it points, so that you see a slide.

import * as THREE from "three";
import type { CarBody } from "../physics/car.ts";
import type { CarView } from "../car/car-view";

export type ViewId = "behind" | "near" | "bonnet" | "inside";
export const VIEWS: ViewId[] = ["behind", "near", "bonnet", "inside"];

const CHASE = { behind: { back: 5.7, up: 1.72, aim: 0.92 }, near: { back: 4.4, up: 1.38, aim: 0.88 } };
const UP = new THREE.Vector3(0, 1, 0);
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class DriveCamera {
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.12, 4000);
  view: ViewId = "behind";
  /** Looks to the back while held. */
  isLookingBack = false;
  /** The finger or mouse turns it, and it swings back by itself. */
  private readonly turned = { yaw: 0, pitch: 0, for: 0 };
  private yaw = 0;
  private lift = 0;
  /** How far it looks into a bend, in radians. */
  private into = 0;
  private readonly push = new THREE.Vector3();
  private height = 0;
  private shake = 0;
  private seconds = 0;
  private wide = 55;
  private aspect = 1;

  /** Turned by hand: in radians. */
  look(yaw: number, pitch: number) {
    this.turned.yaw += yaw;
    this.turned.pitch = Math.max(-0.25, Math.min(0.9, this.turned.pitch + pitch));
    this.turned.for = 2.2;
  }

  /** Right behind the car, without swinging there. */
  reset(heading: number, height: number) {
    this.yaw = heading;
    this.height = height;
    this.turned.yaw = this.turned.pitch = 0;
    this.push.set(0, 0, 0);
  }

  update(dt: number, body: CarBody, car: CarView, heightAt: (x: number, z: number) => number) {
    const { camera, turned } = this, { position, quaternion } = car.group;
    this.seconds += dt;
    const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
    const speed = body.velocity.length(), heading = Math.atan2(ahead.x, ahead.z);
    turned.for -= dt;
    if (turned.for < 0) {
      const back = Math.exp(-3 * dt);
      turned.yaw *= back;
      turned.pitch *= back;
    }
    // Forces that the driver feels, softened
    const local = body.push.clone().applyQuaternion(quaternion.clone().invert());
    local.clampLength(0, 30);
    this.push.lerp(local, 1 - Math.exp(-6 * dt));
    const rough = Math.max(...body.wheels.map((wheel) => (wheel.hasContact ? wheel.surface.rough : 0)));
    this.shake += (Math.min(1, speed / 28) * (0.01 + rough) * 0.02 - this.shake) * (1 - Math.exp(-8 * dt));
    const t = this.seconds * 31;
    const jolt = new THREE.Vector3(Math.sin(t * 1.1) * Math.sin(t * 0.37), Math.sin(t * 1.43 + 1) * Math.sin(t * 0.53), 0).multiplyScalar(this.shake);

    const isInside = this.view === "inside" && !this.isLookingBack;
    car.setInside(isInside);
    let wide: number;
    if (this.view === "inside" || this.view === "bonnet") {
      const eyes = this.view === "inside" ? car.eyes : { x: 0, y: car.eyes.y + 0.06, z: 0.75 };
      const at = new THREE.Vector3(eyes.x, eyes.y, eyes.z);
      if (this.view === "inside") at.add(new THREE.Vector3(-this.push.x * 0.0035, -this.push.y * 0.002, -this.push.z * 0.0035));
      if (this.isLookingBack) at.set(0, car.eyes.y + 0.25, -1.9);
      camera.position.copy(at.applyMatrix4(car.group.matrixWorld)).add(jolt.multiplyScalar(0.5));
      camera.quaternion.copy(quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.045 + turned.pitch * 0.7, Math.PI * (this.isLookingBack ? 0 : 1) + turned.yaw, 0, "YXZ")));
      wide = this.view === "inside" ? 62 : 58;
    } else {
      const { back, up, aim } = CHASE[this.view];
      // Between where it points and where it goes. Backwards it stays where it is
      const goes = Math.atan2(body.velocity.x, body.velocity.z);
      const share = Math.min(1, Math.max(0, (body.speed - 4) / 10));
      const wanted = heading + turnTo(heading, goes) * 0.55 * share;
      this.yaw += turnTo(this.yaw, wanted) * (1 - Math.exp(-(4.2 + speed * 0.09) * dt));
      const yaw = this.yaw + turned.yaw + (this.isLookingBack ? Math.PI : 0);
      this.height += (position.y - this.height) * (1 - Math.exp(-14 * dt));
      this.lift += (Math.asin(Math.max(-0.6, Math.min(0.6, ahead.y))) - this.lift) * (1 - Math.exp(-4 * dt));
      // Falls back when it pulls away, and comes closer when it brakes
      const distance = back + Math.max(-0.7, Math.min(0.8, this.push.z * 0.055)) + speed * 0.006;
      const rise = up + turned.pitch * distance - this.lift * distance * 0.75;
      const at = camera.position.set(position.x - Math.sin(yaw) * distance, this.height + rise, position.z - Math.cos(yaw) * distance);
      at.y = Math.max(at.y, heightAt(at.x, at.z) + 0.45);
      at.add(jolt.applyAxisAngle(UP, yaw));
      camera.lookAt(position.x + Math.sin(yaw) * 1.6, this.height + aim + this.lift * 1.6, position.z + Math.cos(yaw) * 1.6);
      // A driver looks to where the bend goes
      this.into += (Math.max(-0.12, Math.min(0.12, body.spin.y * 0.2)) * share - this.into) * (1 - Math.exp(-5 * dt));
      if (!this.isLookingBack) camera.rotateOnWorldAxis(UP, this.into);
      wide = 50 + Math.min(20, speed * 0.24);
    }
    // On an upright or narrow picture, as much as possible to both sides
    if (camera.aspect < 1.4) wide *= 1 + (1.4 - camera.aspect) * 0.35;
    this.wide += (wide - this.wide) * (1 - Math.exp(-5 * dt));
    camera.fov = this.wide;
    camera.updateProjectionMatrix();
  }

  /** Round the car while you choose it. */
  orbit(dt: number, middle: THREE.Vector3, shift: { x: number; y: number }) {
    const { camera, turned } = this;
    this.seconds += dt;
    turned.for -= dt;
    if (turned.for < 0) this.yaw += dt * 0.16;
    const yaw = this.yaw + turned.yaw, pitch = 0.2 + turned.pitch * 0.8;
    // The panel takes some of the picture, and the whole car has to fit into the rest
    const free = (this.aspect * (1 + 2 * shift.x)) / Math.max(0.3, 1 - 2 * shift.y);
    const distance = 6.2 * Math.max(1, 1.16 / free) * (1 + shift.y * 1.3);
    camera.position.set(middle.x + Math.sin(yaw) * Math.cos(pitch) * distance, middle.y + 0.35 + Math.sin(pitch) * distance, middle.z + Math.cos(yaw) * Math.cos(pitch) * distance);
    camera.lookAt(middle.x, middle.y + 0.55, middle.z);
    camera.fov = 40;
    // Moves the picture aside, next to the panel. Three takes the shape of the picture from these numbers, so
    // they need the real one: with a square, the car would be stretched
    const { aspect } = this;
    camera.setViewOffset(aspect, 1, shift.x * aspect, shift.y, aspect, 1);
  }

  setAspect(aspect: number) {
    this.aspect = this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
