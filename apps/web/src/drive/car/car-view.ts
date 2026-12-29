// A car as you see it: the model, with wheels that turn, a steering wheel, lamps and paint.

import * as THREE from "three";
import { findPaint, type CarSpec } from "../rules/cars.ts";
import { makeColors, makeLooks, type CarLooks } from "./looks";
import type { Moving, TurningWheel } from "../render/finish";
import type { Live } from "../render/mirror";
import type { CarModel, CarModels } from "./models";

export interface WheelPose { spin: number; height: number; steer: number }

export const newPoses = (): WheelPose[] => [0, 1, 2, 3].map(() => ({ spin: 0, height: 0.34, steer: 0 }));

const STEERING_RATIO = 13; // turns of the steering wheel for one of the front wheels

export class CarView {
  readonly group = new THREE.Group();
  private readonly colors = makeColors();
  private readonly looks: CarLooks;
  private readonly model: CarModel;
  private readonly wheels: { hub: THREE.Group; turning: THREE.Group }[] = [];
  private readonly steering = new THREE.Group();
  private readonly axis: THREE.Vector3;
  /** What nobody sees from far away. */
  private readonly small: THREE.Object3D[] = [];
  private readonly shade: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  constructor(readonly spec: CarSpec, models: CarModels, paint: string, isRich: boolean, live: Live | null = null) {
    const model = (this.model = models[spec.id]), { about } = model;
    this.looks = makeLooks(spec.id, model, this.colors, isRich, live);
    const put = (place: string, to: THREE.Object3D) => {
      for (const { kind, geometry } of model.parts.get(place) ?? []) {
        const mesh = new THREE.Mesh(geometry, this.looks.of(kind, place));
        mesh.scale.setScalar(model.scale);
        const isClear = kind === "glass" || kind === "lens";
        // The sun falls into the cabin through the glass
        mesh.castShadow = !isClear && place !== "cabin" && place !== "steering" && !place.startsWith("still");
        mesh.receiveShadow = !isClear;
        if (isClear) mesh.renderOrder = kind === "glass" ? 8 : 7;
        to.add(mesh);
        if (place === "cabin" || place === "steering" || place.startsWith("still")) this.small.push(mesh);
      }
    };
    put("body", this.group);
    put("cabin", this.group);
    this.axis = new THREE.Vector3(...about.steering.axis);
    this.steering.position.set(...about.steering.at);
    put("steering", this.steering);
    this.group.add(this.steering);
    for (let i = 0; i < 4; i++) {
      const end = i < 2 ? "front" : "rear", side = i % 2 ? -1 : 1, [x, y, z] = about.hubs[end];
      const hub = new THREE.Group(), sided = new THREE.Group(), turning = new THREE.Group();
      // The tyre of the physics is a little larger or smaller than that of the model
      const size = spec[end].tyreRadius / about.radius[end];
      sided.scale.set(side, size, size); // those on the right are the mirror image
      put(`still-${end}`, sided);
      put(`turn-${end}`, turning);
      sided.add(turning);
      hub.add(sided);
      hub.position.set(side * x, y, z);
      this.group.add(hub);
      this.wheels.push({ hub, turning });
    }
    this.shade = this.makeShade();
    this.group.add(this.shade);
    this.repaint(paint);
  }

  /** The dark right under the car, where hardly any light from the sky arrives. */
  private makeShade() {
    const { width, length, wheelbase, frontOverhang } = this.spec, size = 128, canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const g = canvas.getContext("2d")!;
    g.filter = "blur(9px)";
    g.fillStyle = "#000";
    g.fillRect(28, 20, size - 56, size - 40);
    const shade = new THREE.Mesh(
      new THREE.PlaneGeometry((width * size) / (size - 50), (length * size) / (size - 34)).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, opacity: 0.8, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30 }),
    );
    shade.position.set(0, 0.03, wheelbase / 2 + frontOverhang - length / 2);
    shade.renderOrder = 6;
    return shade;
  }

  repaint(id: string) {
    const { color, metal } = findPaint(this.spec.id, id), { paint } = this.looks;
    paint.color.set(color);
    paint.metalness = metal * 0.85;
    if (paint instanceof THREE.MeshPhysicalMaterial) paint.roughness = metal ? 0.34 : 0.55;
    this.colors.uFlakes.value = metal;
  }

  /** Where the eyes are, seen from the car. */
  get eyes(): { x: number; y: number; z: number } {
    return this.model.about.eyes;
  }

  /** For the blur of what moves. */
  moving(id: string): Moving {
    const { width, length, height, wheelbase, frontOverhang } = this.spec;
    return { id, matrix: this.group.matrixWorld, half: new THREE.Vector3(width / 2 + 0.12, height / 2 + 0.05, length / 2 + 0.08), middle: new THREE.Vector3(0, height / 2 + 0.07, wheelbase / 2 + frontOverhang - length / 2) };
  }

  turningWheels(poses: WheelPose[]): TurningWheel[] {
    return this.wheels.map(({ hub: { position: { x, y, z } } }, i) => ({ x, y, z, steer: poses[i].steer, spin: poses[i].spin, radius: this.spec[i < 2 ? "front" : "rear"].tyreRadius * 0.985 }));
  }

  /** Metres from the middle of the car's place to its rear axle, forwards. */
  get rearHub(): number {
    return this.model.about.hubs.rear[2];
  }

  readonly setFar = (isFar: boolean) => { for (const thing of this.small) thing.visible = !isFar; };

  setInside(isInside: boolean) {
    this.colors.uInside.value = isInside ? 1 : 0;
  }

  /** lamps and brake from 0 to 1. */
  /** How deep in a tunnel it is, from 0 to 1. */
  set shelter(share: number) { this.colors.uShelter.value = share; }

  update(wheels: WheelPose[], { lamps, brake, isFlying }: { lamps: number; brake: number; isFlying: boolean }) {
    this.wheels.forEach(({ hub, turning }, i) => {
      hub.position.y = wheels[i].height;
      hub.rotation.y = wheels[i].steer;
      turning.rotation.x = wheels[i].spin;
    });
    this.steering.quaternion.setFromAxisAngle(this.axis, ((wheels[0].steer + wheels[1].steer) / 2) * (STEERING_RATIO / 2));
    this.colors.uLamps.value = lamps;
    this.colors.uBrake.value = brake;
    this.shade.visible = !isFlying;
  }

  dispose() {
    this.group.removeFromParent();
    this.looks.dispose();
    this.shade.geometry.dispose();
    this.shade.material.map?.dispose();
    this.shade.material.dispose();
  }
}
