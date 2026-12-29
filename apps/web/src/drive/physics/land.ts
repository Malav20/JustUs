// Puts the land into the physics engine: ground, roads, kerbs, rails, and cones to knock over.

import type Jolt from "jolt-physics/wasm";
import { Euler, Quaternion } from "three";
import type { Ground } from "../rules/ground.ts";
import { BUSH, plantForest, type Tree } from "../rules/forest.ts";
import { furnish, type Solid, type Thing } from "../rules/trackside.ts";
import { conePlaces, deckShape, kerbShape, landShapes, railLines, roadShape, runOffShape, type Shape } from "../rules/shapes.ts";
import { furnishWild, type Sign } from "../rules/roadside.ts";
import type { BakedLand } from "../rules/land-file.ts";
import { cityShapes, type CityShapes } from "../rules/city-shapes.ts";
import { tunnelShape } from "../rules/tunnel.ts";
import type { PhysicsWorld } from "./world.ts";

export const CONE = { high: 0.5, wide: 0.3 };

export interface LandShapes {
  /** The tiles of each piece of land. */
  lands: Shape[][];
  tubes: Shape[];
  bridges: Shape[];
  city: CityShapes | null;
  roads: Shape[];
  kerbs: Shape[];
  /** The level ground beside the roads. */
  runOffs: Shape[];
  /** What stands along the roads, and what of it is solid. */
  things: Thing[];
  solids: Solid[];
  signs: Sign[];
  trees: Tree[];
}

/** baked: what models/drive/world/land-pack.mjs has worked out before, as that takes a while. */
export function makeShapes(ground: Ground, baked?: BakedLand): LandShapes {
  const track = furnish(ground, ground.roads.flatMap((road) => railLines(ground, road))), wild = furnishWild(ground);
  return {
    things: [...track.things, ...wild.things],
    solids: [...track.solids, ...wild.solids],
    signs: wild.signs,
    trees: baked?.trees ?? plantForest(ground),
    lands: baked?.lands ?? ground.place.lands.map((land) => landShapes(ground, land)),
    tubes: ground.tunnels.map(tunnelShape),
    bridges: ground.bridges.map((road) => deckShape(ground, road)),
    city: ground.city && cityShapes(ground.city),
    roads: ground.roads.map((road) => roadShape(ground, road)),
    runOffs: baked?.runOffs ?? ground.roads.flatMap((road) => [runOffShape(ground, road, 0), runOffShape(ground, road, 1)]),
    kerbs: ground.roads.filter((road) => road.kind === "track").flatMap((road) => [kerbShape(ground, road, 0), kerbShape(ground, road, 1)]),
  };
}

/** Something that a car can knock over. */
export interface Loose {
  id: Jolt.BodyID;
  start: { x: number; y: number; z: number };
  heading: number;
  /** Which of the things it is. */
  thing: number;
  high: number;
  /** Since when it lies somewhere else, or 0. */
  moved: number;
}

const FAR = 130; // metres from every car, where a lamp may stand up again without anybody seeing it

export class LandBodies {
  readonly cones: { id: Jolt.BodyID; start: { x: number; y: number; z: number } }[] = [];
  readonly loose: Loose[] = [];
  private readonly world: PhysicsWorld;
  private readonly fixed: Jolt.BodyID[] = [];

  constructor(world: PhysicsWorld, ground: Ground, shapes: LandShapes) {
    this.world = world;
    for (const shape of [...shapes.lands.flat(), ...shapes.runOffs, ...shapes.roads, ...shapes.kerbs, ...shapes.tubes, ...shapes.bridges]) this.fixed.push(world.addMesh(shape, 0.7));
    const { city } = ground;
    if (city && shapes.city) {
      // One large box is flatter than any triangles
      const { ring: { x, z, width }, y } = city.plan;
      this.fixed.push(world.addBox({ x: x[1] - x[0] + width, y: 2, z: z[1] - z[0] + width }, { x: (x[0] + x[1]) / 2, y: y - 1, z: (z[0] + z[1]) / 2 }, undefined, 0, 0.7));
      const { kerbs, walks, lawns, lots } = shapes.city;
      for (const shape of [kerbs, walks, lawns, lots]) this.fixed.push(world.addMesh(shape, 0.7));
    }
    const turn = new Quaternion(), way = new Euler(0, 0, 0, "YXZ");
    for (const { x, y, z, heading, climb, size } of shapes.solids) this.fixed.push(world.addBox(size, { x, y, z }, turn.setFromEuler(way.set(-climb, heading, 0)), 0, 0.25));
    // The trunks that a car can get to
    for (const { x, y, z, kind, size } of shapes.trees) {
      if (kind === BUSH) continue;
      const road = ground.nearest(x, z);
      if ((road && Math.abs(road.across) - road.half < 60) || ground.outsidePads(x, z) < 60 || (city && city.outside(x, z) < 45)) this.fixed.push(world.addBox({ x: 0.5 * size, y: 5, z: 0.5 * size }, { x, y: y + 2, z }, undefined, 0, 0.5));
    }
    for (const { x, z } of conePlaces(ground)) {
      const start = { x, y: ground.heightAt(x, z) + CONE.high / 2 + 0.02, z };
      this.cones.push({ id: world.addBox({ x: CONE.wide, y: CONE.high, z: CONE.wide }, start, undefined, 3, 0.7), start });
    }
    shapes.things.forEach(({ x, y, z, heading, loose }, thing) => {
      if (!loose) return;
      const start = { x, y: y + loose.high / 2 + 0.01, z };
      this.loose.push({ id: world.addBox({ x: loose.wide, y: loose.high, z: loose.deep }, start, turn.setFromEuler(way.set(0, heading, 0)), loose.mass, 0.6, true), start, heading, thing, high: loose.high, moved: 0 });
    });
    world.surfaceAt = (x, y, z) => ground.surfaceUnder(x, z, y);
  }

  /** Stands up again what was knocked over, once no car is near. now: seconds. */
  mend(now: number, cars: { x: number; z: number }[]): Loose[] {
    const { kit, bodies } = this.world, back: Loose[] = [];
    for (const it of this.loose) {
      if (!it.moved || now - it.moved < 15 || cars.some(({ x, z }) => Math.hypot(x - it.start.x, z - it.start.z) < FAR)) continue;
      const at = new kit.RVec3(it.start.x, it.start.y, it.start.z), turn = new kit.Quat(0, Math.sin(it.heading / 2), 0, Math.cos(it.heading / 2)), none = new kit.Vec3(0, 0, 0);
      bodies.SetPositionAndRotation(it.id, at, turn, kit.EActivation_DontActivate);
      bodies.SetLinearAndAngularVelocity(it.id, none, none);
      bodies.DeactivateBody(it.id);
      [at, turn, none].forEach((thing) => kit.destroy(thing));
      it.moved = 0;
      back.push(it);
    }
    return back;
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
    [...this.fixed, ...this.cones.map(({ id }) => id), ...this.loose.map(({ id }) => id)].forEach((id) => this.world.remove(id));
  }
}
