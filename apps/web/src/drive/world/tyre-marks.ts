// What tyres leave behind when they slide: smoke in the air and black marks on the road, and dust from
// the grass and gravel. For your car the physics knows how much each wheel slides. For the others it is
// worked out from the way they go and the way they point.

import * as THREE from "three";
import type { CarBody } from "../physics/car";
import type { SeenCar } from "../net/seen-car";
import type { Surface } from "../rules/surfaces.ts";
import { Skids } from "./skids";
import { Smoke } from "./smoke";
import type { Sky } from "./sky";

const HEAT_S = 0.3; // a tyre has to rub for a moment before it smokes
const COOL_S = 0.45;
const clamp = (v: number) => Math.max(0, Math.min(1, v));

export interface MarksQuality { puffs: number; marks: number }

export class TyreMarks {
  private readonly smoke: Smoke;
  private readonly skids: Skids;
  private readonly heat = new Map<string, number>();
  private readonly spot = new THREE.Vector3();
  private readonly way = new THREE.Vector3();

  constructor(scene: THREE.Scene, picture: THREE.Texture, sky: Sky, private readonly surfaceAt: (x: number, y: number, z: number) => Surface, quality: MarksQuality) {
    this.smoke = new Smoke(picture, sky.sun, sky.light.color.clone().multiplyScalar(sky.light.intensity / Math.PI), sky.shade, quality.puffs);
    this.skids = new Skids(quality.marks);
    scene.add(this.smoke.mesh, this.skids.mesh);
  }

  private wheel(dt: number, key: string, { x, y, z }: THREE.Vector3, vx: number, vz: number, surface: Surface, sliding: number, wide: number) {
    const speed = Math.hypot(vx, vz), isHard = surface.dry > 0.8, before = this.heat.get(key) ?? 0;
    const rubs = isHard ? clamp((sliding - 1.25) / 3) : clamp(speed / 28) * 0.45 + clamp((sliding - 1) / 3) * 0.55;
    const heat = before + (rubs - before) * Math.min(1, dt / (rubs > before ? HEAT_S : COOL_S));
    this.heat.set(key, heat);
    this.smoke.rub(dt, key, { x, y, z, vx, vz, much: isHard || speed > 3 ? heat : 0, surface });
    this.skids.rub(key, x, y, z, wide, isHard ? clamp((sliding - 1.05) / 1.6) : 0);
  }

  update(dt: number, body: CarBody, others: Iterable<SeenCar>, camera: THREE.Camera) {
    const { spec, velocity } = body, { spot, way } = this;
    body.wheels.forEach((wheel, i) => {
      const wide = (i < 2 ? spec.front : spec.rear).tyreWidth * 0.92, sliding = wheel.hasContact ? wheel.sliding : 0;
      if (wheel.hasContact) this.wheel(dt, `me${i}`, wheel.contact, velocity.x, velocity.z, wheel.surface, sliding, wide);
      else { this.heat.delete(`me${i}`); this.skids.rub(`me${i}`, 0, 0, 0, 0, 0); }
    });
    for (const { id, view, body: other, state } of others) {
      if (!state || !view.group.visible) continue;
      const { x: vx, z: vz } = other.velocity, speed = Math.hypot(vx, vz), { group } = view;
      way.set(0, 0, 1).applyQuaternion(group.quaternion);
      const angle = speed > 4 ? Math.abs(Math.atan2(way.x * vz - way.z * vx, way.x * vx + way.z * vz)) : 0;
      for (const i of [2, 3]) {
        spot.set((i % 2 ? -1 : 1) * view.spec.width * 0.42, 0, view.rearHub).applyQuaternion(group.quaternion).add(group.position);
        // Driving backwards is no slide
        const sliding = angle < Math.PI * 0.75 ? 1 + (angle - 0.12) * 12 : 0;
        this.wheel(dt, `${id}${i}`, spot, vx, vz, this.surfaceAt(spot.x, spot.y, spot.z), sliding, view.spec.rear.tyreWidth * 0.92);
      }
    }
    this.smoke.update(dt, camera);
  }

  setShown(isShown: boolean) {
    if (!isShown) this.smoke.mesh.visible = this.skids.mesh.visible = false;
    else this.skids.mesh.visible = true; // the smoke shows itself again
  }

  dispose() {
    this.smoke.dispose();
    this.skids.dispose();
  }
}
