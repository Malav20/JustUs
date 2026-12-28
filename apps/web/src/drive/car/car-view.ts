// A car as you see it. So far with a body from outline.ts; the finished models take its place behind
// the same functions.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { findPaint, type CarSpec } from "../rules/cars.ts";
import { bodyGeometry, bodyMaterial, liningMaterial, makeColors } from "./body";
import { OUTLINES } from "./outline";
import { wheelLooks, wheelShapes } from "./wheel";

export interface WheelPose { spin: number; height: number; steer: number }

export const newPoses = (): WheelPose[] => [0, 1, 2, 3].map(() => ({ spin: 0, height: 0.34, steer: 0 }));

const STEERING_RATIO = 13; // turns of the steering wheel for one of the front wheels

export class CarView {
  readonly group = new THREE.Group();
  readonly spec: CarSpec;
  private readonly colors = makeColors();
  private readonly wheels: { hub: THREE.Group; turning: THREE.Group; side: number }[] = [];
  private readonly things: { dispose(): void }[] = [];
  private readonly outside = new THREE.Group();
  private readonly inside = new THREE.Group();
  private readonly steering = new THREE.Group();

  constructor(spec: CarSpec, paint: string, isRich: boolean) {
    this.spec = spec;
    const keep = <T extends { dispose(): void }>(thing: T): T => { this.things.push(thing); return thing; };
    const add = (to: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, hasShadow = true) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = hasShadow;
      mesh.receiveShadow = true;
      to.add(mesh);
      return mesh;
    };
    const box = (x: number, y: number, z: number, round = 0.02) => keep(new RoundedBoxGeometry(x, y, z, 3, Math.min(round, x / 2.1, y / 2.1, z / 2.1)));
    this.group.add(this.outside, this.inside);
    this.inside.visible = false;

    // ── body ──────────────────────────────────────────────────────────────────
    const shell = keep(bodyGeometry(spec, isRich ? 150 : 84));
    const skin = keep(bodyMaterial(spec, this.colors, isRich));
    add(this.outside, shell, skin);
    const plastic = keep(new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.6 }));
    const middle = spec.wheelbase / 2, nose = middle + spec.frontOverhang, tail = nose - spec.length;
    // Under the car, and what is dark behind the wheels
    add(this.outside, box(spec.width - 0.62, 0.2, spec.length - 0.5), plastic, false).position.set(0, 0.24, (nose + tail) / 2);
    const dark = keep(new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.25 }));
    for (const [z, axle] of [[middle, spec.front], [-middle, spec.rear]] as const) {
      const r = axle.tyreRadius + 0.05;
      for (const side of [1, -1]) {
        // A round box, open to the outside
        const well = keep(new THREE.CylinderGeometry(r, r, 0.38, 28, 1, true).rotateZ(Math.PI / 2)), back = keep(new THREE.CircleGeometry(r, 28).rotateY((side * Math.PI) / 2));
        const x = side * (spec.width / 2 - 0.26);
        add(this.outside, well, dark, false).position.set(x, axle.tyreRadius + 0.012, z);
        add(this.outside, back, dark, false).position.set(x - side * 0.19, axle.tyreRadius + 0.012, z);
      }
    }
    const painted = keep(isRich ? new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.03 }) : new THREE.MeshStandardMaterial());
    this.repaint = (id) => {
      const { color, metal } = findPaint(spec.id, id);
      this.colors.uPaint.value.set(color);
      this.colors.uMetal.value = metal;
      painted.color.set(color);
      painted.metalness = metal * 0.85;
      painted.roughness = isRich ? 0.5 : 0.18;
    };
    this.repaint(paint);

    // Mirrors, wing and exhaust
    const isPorsche = spec.id === "porsche";
    const steel = keep(new THREE.MeshStandardMaterial({ color: 0x55585c, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }));
    for (const side of [1, -1]) {
      const [y, z] = isPorsche ? [0.95, 0.56] : [1.02, 0.6];
      const mirror = add(this.outside, box(0.2, 0.125, 0.11, 0.05), painted);
      mirror.position.set(side * (spec.width / 2 + 0.02), y, z);
      mirror.rotation.y = side * -0.12;
      add(this.outside, box(0.16, 0.025, 0.05), plastic).position.set(side * (spec.width / 2 - 0.09), y - 0.06, z);
      const glass = add(this.outside, box(0.16, 0.09, 0.01), steel, false);
      glass.position.set(side * (spec.width / 2 + 0.02), y, z - 0.055);
      for (const x of isPorsche ? [0.42, 0.55] : [0.47, 0.60]) {
        const pipe = keep(new THREE.CylinderGeometry(0.043, 0.043, 0.12, 20, 1, true).rotateX(Math.PI / 2));
        add(this.outside, pipe, steel, false).position.set(side * x, isPorsche ? 0.3 : 0.285, tail + 0.05);
        const hole = keep(new THREE.CircleGeometry(0.04, 20).rotateY(Math.PI));
        add(this.outside, hole, plastic, false).position.set(side * x, isPorsche ? 0.3 : 0.285, tail + 0.03);
      }
    }
    if (isPorsche) {
      const wing = add(this.outside, box(1.34, 0.03, 0.2, 0.014), painted);
      wing.position.set(0, 0.985, tail + 0.24);
      wing.rotation.x = 0.06;
      for (const side of [1, -1]) add(this.outside, box(0.035, 0.1, 0.13), plastic).position.set(side * 0.5, 0.935, tail + 0.27);
    } else add(this.outside, box(1.5, 0.022, 0.1, 0.01), plastic).position.set(0, 1.052, tail + 0.12);
    add(this.outside, box(1.24, 0.03, 0.26, 0.014), plastic).position.set(0, 0.195, nose - 0.17);

    // ── wheels ────────────────────────────────────────────────────────────────
    const looks = wheelLooks(spec.id);
    Object.values(looks).forEach(keep);
    const shapes = [spec.front, spec.rear].map((axle, i) => wheelShapes(spec.id, axle, i === 0, isRich));
    shapes.forEach((set) => Object.values(set).forEach(keep));
    for (let i = 0; i < 4; i++) {
      const isFront = i < 2, side = i % 2 ? -1 : 1, axle = isFront ? spec.front : spec.rear, set = shapes[isFront ? 0 : 1];
      const hub = new THREE.Group(), turning = new THREE.Group(), sided = new THREE.Group();
      // The outer face of both sides is the same part, turned round
      if (side < 0) sided.rotation.y = Math.PI;
      add(turning, set.tyre, looks.tyre);
      add(turning, set.rim, looks.rim);
      add(turning, set.disc, looks.disc, false);
      add(sided, set.caliper, looks.caliper, false);
      sided.add(turning);
      hub.add(sided);
      hub.position.set(side * (axle.track / 2), axle.tyreRadius, isFront ? middle : -middle);
      this.group.add(hub);
      this.wheels.push({ hub, turning, side });
    }

    // ── what the driver sees ──────────────────────────────────────────────────
    const { eyes } = OUTLINES[spec.id];
    add(this.inside, shell, keep(liningMaterial(spec, this.colors)), false);
    const leather = keep(new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.82 })), trim = keep(new THREE.MeshStandardMaterial({ color: 0x33363b, roughness: 0.4, metalness: 0.5 }));
    const dash = add(this.inside, box(1.36, 0.2, 0.5, 0.08), leather, false);
    dash.position.set(0, eyes.y - 0.34, eyes.z + 0.98);
    add(this.inside, box(1.34, 0.018, 0.02), trim, false).position.set(0, eyes.y - 0.33, eyes.z + 0.735);
    add(this.inside, box(0.44, 0.13, 0.3, 0.06), leather, false).position.set(eyes.x, eyes.y - 0.22, eyes.z + 0.86);
    add(this.inside, box(0.2, 0.5, 0.9, 0.05), leather, false).position.set(0, eyes.y - 0.72, eyes.z + 0.4);
    add(this.inside, box(0.2, 0.055, 0.02, 0.02), leather, false).position.set(0, eyes.y + 0.09, eyes.z + 0.52);
    const rim = keep(new THREE.TorusGeometry(0.178, 0.0165, 14, 56));
    add(this.steering, rim, leather, false);
    add(this.steering, box(0.13, 0.1, 0.04, 0.03), leather, false);
    for (const turn of [0, Math.PI, -Math.PI / 2]) {
      const bar = add(this.steering, box(0.125, 0.026, 0.014, 0.006), trim, false);
      bar.position.set(Math.cos(turn) * 0.105, Math.sin(turn) * 0.105, 0);
      bar.rotation.z = turn;
    }
    const mark = add(this.steering, box(0.012, 0.034, 0.034, 0.005), keep(new THREE.MeshStandardMaterial({ color: isPorsche ? 0xd8b400 : 0xb01217, roughness: 0.5 })), false);
    mark.position.y = 0.178;
    const column = new THREE.Group();
    column.position.set(eyes.x, eyes.y - 0.275, eyes.z + 0.56);
    column.rotation.x = 0.36;
    column.add(this.steering);
    this.inside.add(column);

    // ── the shadow right under it, where hardly any light from the sky arrives ────
    const size = 128, canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const g = canvas.getContext("2d")!;
    g.filter = "blur(9px)";
    g.fillStyle = "#000";
    g.fillRect(28, 20, size - 56, size - 40);
    const soft = keep(new THREE.CanvasTexture(canvas));
    this.shade = new THREE.Mesh(keep(new THREE.PlaneGeometry((spec.width * size) / (size - 50), (spec.length * size) / (size - 34)).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ map: soft, transparent: true, opacity: 0.8, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30 })));
    this.shade.position.set(0, 0.03, (nose + tail) / 2);
    this.shade.renderOrder = 6;
    this.group.add(this.shade);
  }

  private readonly shade: THREE.Mesh;

  repaint: (paint: string) => void;

  /** Where the eyes are, seen from the car. */
  get eyes(): { x: number; y: number; z: number } {
    return OUTLINES[this.spec.id].eyes;
  }

  setInside(isInside: boolean) {
    this.inside.visible = isInside;
    this.colors.uInside.value = isInside ? 1 : 0;
  }

  /** lamps and brake from 0 to 1. */
  update(wheels: WheelPose[], { lamps, brake, isFlying }: { lamps: number; brake: number; isFlying: boolean }) {
    this.wheels.forEach(({ hub, turning, side }, i) => {
      hub.position.y = wheels[i].height;
      hub.rotation.y = wheels[i].steer;
      turning.rotation.x = wheels[i].spin * side;
    });
    this.steering.rotation.z = -((wheels[0].steer + wheels[1].steer) / 2) * (STEERING_RATIO / 2);
    this.colors.uLamps.value = lamps;
    this.colors.uBrake.value = brake;
    this.shade.visible = !isFlying;
  }

  dispose() {
    this.group.removeFromParent();
    this.things.forEach((thing) => thing.dispose());
  }
}
