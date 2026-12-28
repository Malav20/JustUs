// Puts the land into the physics engine: ground, roads, kerbs, rails, and cones to knock over.

import type Jolt from "jolt-physics/wasm";
import { Quaternion, Vector3 } from "three";
import type { Ground } from "../rules/ground.ts";
import { conePlaces, kerbShape, landShapes, railLines, roadShape, type RailPost, type Shape } from "../rules/shapes.ts";
import type { PhysicsWorld } from "./world.ts";

export const RAIL_HIGH = 0.78;
export const CONE = { high: 0.5, wide: 0.3 };

export interface LandShapes {
  land: Shape[];
  roads: Shape[];
  kerbs: Shape[];
  rails: RailPost[][];
}

export function makeShapes(ground: Ground): LandShapes {
  return {
    land: landShapes(ground),
    roads: ground.roads.map((road) => roadShape(ground, road)),
    kerbs: ground.roads.filter((road) => road.kind === "track").flatMap((road) => [kerbShape(ground, road, 0), kerbShape(ground, road, 1)]),
    rails: ground.roads.flatMap((road) => railLines(ground, road)),
  };
}

export class LandBodies {
  readonly cones: { id: Jolt.BodyID; start: { x: number; y: number; z: number } }[] = [];
  private readonly world: PhysicsWorld;
  private readonly fixed: Jolt.BodyID[] = [];

  constructor(world: PhysicsWorld, ground: Ground, shapes: LandShapes) {
    this.world = world;
    for (const shape of [...shapes.land, ...shapes.roads, ...shapes.kerbs]) this.fixed.push(world.addMesh(shape, 0.7));
    const from = new Vector3(), way = new Vector3(), ahead = new Vector3(0, 0, 1), turn = new Quaternion();
    for (const line of shapes.rails) for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i], line[i + 1]];
      way.set(b.x - a.x, b.y - a.y, b.z - a.z);
      from.set(a.x + b.x, a.y + b.y, a.z + b.z).multiplyScalar(0.5);
      turn.setFromUnitVectors(ahead, way.clone().normalize());
      this.fixed.push(world.addBox({ x: 0.16, y: RAIL_HIGH + 0.4, z: way.length() + 0.1 }, { x: from.x, y: from.y + (RAIL_HIGH - 0.4) / 2, z: from.z }, turn, 0, 0.25));
    }
    for (const { x, z } of conePlaces(ground)) {
      const start = { x, y: ground.heightAt(x, z) + CONE.high / 2 + 0.02, z };
      this.cones.push({ id: world.addBox({ x: CONE.wide, y: CONE.high, z: CONE.wide }, start, undefined, 3, 0.7), start });
    }
    world.surfaceAt = (x, _y, z) => ground.surfaceAt(x, z);
  }

  /** Stands the cones up again. */
  tidy() {
    const { kit, bodies } = this.world;
    const turn = new kit.Quat(0, 0, 0, 1), none = new kit.Vec3(0, 0, 0);
    for (const { id, start } of this.cones) {
      const at = new kit.RVec3(start.x, start.y, start.z);
      bodies.SetPositionAndRotation(id, at, turn, kit.EActivation_DontActivate);
      bodies.SetLinearAndAngularVelocity(id, none, none);
      kit.destroy(at);
    }
    [turn, none].forEach((thing) => kit.destroy(thing));
  }

  dispose() {
    [...this.fixed, ...this.cones.map(({ id }) => id)].forEach((id) => this.world.remove(id));
  }
}
