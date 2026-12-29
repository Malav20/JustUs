// Puts the land into the physics engine: ground, roads, kerbs, rails, and cones to knock over.

import type Jolt from "jolt-physics/wasm";
import { Euler, Quaternion } from "three";
import type { Ground } from "../rules/ground.ts";
import { BUSH, plantForest, type Tree } from "../rules/forest.ts";
import { furnish, type Solid, type Thing } from "../rules/trackside.ts";
import { conePlaces, kerbShape, landShapes, railLines, roadShape, runOffShape, type Shape } from "../rules/shapes.ts";
import type { PhysicsWorld } from "./world.ts";

export const CONE = { high: 0.5, wide: 0.3 };

export interface LandShapes {
  land: Shape[];
  roads: Shape[];
  kerbs: Shape[];
  /** The level ground beside the roads. */
  runOffs: Shape[];
  /** What stands along the roads, and what of it is solid. */
  things: Thing[];
  solids: Solid[];
  trees: Tree[];
}

export function makeShapes(ground: Ground): LandShapes {
  return {
    ...furnish(ground, ground.roads.flatMap((road) => railLines(ground, road))),
    trees: plantForest(ground),
    land: landShapes(ground),
    roads: ground.roads.map((road) => roadShape(ground, road)),
    runOffs: ground.roads.flatMap((road) => [runOffShape(ground, road, 0), runOffShape(ground, road, 1)]),
    kerbs: ground.roads.filter((road) => road.kind === "track").flatMap((road) => [kerbShape(ground, road, 0), kerbShape(ground, road, 1)]),
  };
}

export class LandBodies {
  readonly cones: { id: Jolt.BodyID; start: { x: number; y: number; z: number } }[] = [];
  private readonly world: PhysicsWorld;
  private readonly fixed: Jolt.BodyID[] = [];

  constructor(world: PhysicsWorld, ground: Ground, shapes: LandShapes) {
    this.world = world;
    for (const shape of [...shapes.land, ...shapes.runOffs, ...shapes.roads, ...shapes.kerbs]) this.fixed.push(world.addMesh(shape, 0.7));
    const turn = new Quaternion(), way = new Euler(0, 0, 0, "YXZ");
    for (const { x, y, z, heading, climb, size } of shapes.solids) this.fixed.push(world.addBox(size, { x, y, z }, turn.setFromEuler(way.set(-climb, heading, 0)), 0, 0.25));
    // The trunks that a car can get to
    for (const { x, y, z, kind, size } of shapes.trees) {
      if (kind === BUSH) continue;
      const road = ground.nearest(x, z);
      if ((road && Math.abs(road.across) - road.half < 60) || ground.outsidePads(x, z) < 60) this.fixed.push(world.addBox({ x: 0.5 * size, y: 5, z: 0.5 * size }, { x, y: y + 2, z }, undefined, 0, 0.5));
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
