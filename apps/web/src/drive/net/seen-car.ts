// What the picture, the sounds and the map need to know of a car that isn't yours: that of a friend, or of a
// computer driver.

import * as THREE from "three";
import type { CarView } from "../car/car-view";
import type { CarState } from "../rules/messages.ts";

export interface SeenCar {
  readonly id: string;
  readonly view: CarView;
  readonly position: THREE.Vector3;
  readonly state: Pick<CarState, "rpm" | "gas" | "hasHorn"> | null;
  readonly body: { readonly position: THREE.Vector3; readonly velocity: THREE.Vector3 };
  /** Nobody sits in it now. */
  readonly isAway: boolean;
  readonly hasArrived: boolean;
}

const FAR_M = 55; // from here on nobody sees the seats and brakes
const seenFrom = new THREE.Vector3(), turnBack = new THREE.Quaternion();

/** Right behind you, your camera would sit in its roof and see little else. Far away it needs less detail. */
export function showTo(camera: THREE.Vector3, { group, spec, setFar }: CarView) {
  const inside = seenFrom.copy(camera).sub(group.position).applyQuaternion(turnBack.copy(group.quaternion).invert());
  group.visible = !(Math.abs(inside.x) < spec.width / 2 + 0.25 && Math.abs(inside.z) < spec.length / 2 + 0.35 && inside.y < spec.height + 1.1);
  setFar(camera.distanceTo(group.position) > FAR_M);
}

/** The name above a car. */
export class NameTag {
  private readonly sprite: THREE.Sprite;

  constructor(scene: THREE.Scene, name: string, private readonly reach = 900) {
    this.sprite = makeLabel(name);
    this.sprite.visible = false;
    scene.add(this.sprite);
  }

  update(camera: THREE.Vector3, { group: { position }, spec }: CarView, opacity: number) {
    const { sprite } = this, distance = camera.distanceTo(position), size = Math.max(0.3, distance * 0.034);
    sprite.visible = distance > 7 && distance < this.reach;
    sprite.position.copy(position).y += spec.height + 0.45 + size * 0.5;
    sprite.scale.set(size * 4, size, 1);
    sprite.material.opacity = opacity;
  }

  dispose() {
    this.sprite.removeFromParent();
    this.sprite.material.map?.dispose();
    this.sprite.material.dispose();
  }
}

function makeLabel(name: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext("2d")!;
  g.font = "600 58px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const wide = Math.min(480, g.measureText(name).width + 60);
  g.fillStyle = "rgba(10,12,18,0.62)";
  g.beginPath();
  g.roundRect(256 - wide / 2, 20, wide, 88, 44);
  g.fill();
  g.fillStyle = "#ffffff";
  g.fillText(name, 256, 67, 440);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  label.renderOrder = 20;
  return label;
}
