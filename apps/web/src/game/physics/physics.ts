// Loose things that roll, slide, tumble, fall and float. Rapier works out how; this tells it about
// the island: its ground, everything built on it, the sea, and the animals that push things around.
// Knows nothing about drawing, so that it can be tested without a browser.

import { MATERIALS, between, groundAt, type MaterialId } from "../rules/materials.ts";
import type { LooseThings, Solid, Solids } from "../rules/solids.ts";
import { STEP, heightGrid, tileAt, type Tile } from "../rules/terrain.ts";

export type Rapier = typeof import("@dimforge/rapier3d-compat");
type World = InstanceType<Rapier["World"]>;
type Body = ReturnType<World["createRigidBody"]>;
type Collider = ReturnType<World["createCollider"]>;

export type LooseShape =
  | { kind: "ball"; radius: number }
  | { kind: "box"; width: number; height: number; depth: number }
  /** Stands upright until something knocks it over. */
  | { kind: "tube"; radius: number; height: number };

export interface Loose {
  readonly body: Body;
  readonly shape: LooseShape;
  readonly material: MaterialId;
  readonly mass: number;
  collider: Collider;
  drag: number;
}

const GRAVITY = 13;
const WATER_DENSITY = 1000;
const LOOK_AROUND_S = 0.35;
const REACH = 4;
// Who meets whom: the ground, loose things, and animals
const GROUND = (0x0001 << 16) | 0x0002, LOOSE = (0x0002 << 16) | 0x0007, PAWS = (0x0004 << 16) | 0x0002;
const RAY = (0x0004 << 16) | 0x0002;

/** How steep the ground may be, for each drag of 1, before something round starts to roll. */
const HOLDS_SLOPE = 0.16;

/** Kilograms that an animal of size 1 pushes at half its speed. */
const STRENGTH = 26;

function turned(yaw: number, isLying: boolean) {
  const [sin, cos] = [Math.sin(yaw / 2), Math.cos(yaw / 2)];
  // Upright, or laid over sideways first
  return isLying ? { x: sin * Math.SQRT1_2, y: sin * Math.SQRT1_2, z: cos * Math.SQRT1_2, w: cos * Math.SQRT1_2 } : { x: 0, y: sin, z: 0, w: cos };
}

const halfHeight = (shape: LooseShape) => (shape.kind === "ball" ? shape.radius : shape.height / 2);
const volume = (shape: LooseShape) =>
  shape.kind === "ball" ? (4 / 3) * Math.PI * shape.radius ** 3 : shape.kind === "tube" ? Math.PI * shape.radius ** 2 * shape.height : shape.width * shape.height * shape.depth;

export class Physics implements LooseThings {
  readonly world: World;
  private readonly loose = new Set<Loose>();
  private readonly byCollider = new Map<number, Loose>();
  private readonly tiles = new Set<Tile["id"]>();
  private readonly built = new Map<Solid, { colliders: Collider[]; as: string }>();
  private readonly animals = new Map<string, { body: Body; size: number; to: { x: number; y: number; z: number }; heading: number }>();
  private untilLook = 0;
  private seconds = 0;
  /** How much snow lies, from 0 to 1. */
  snow = 0;

  private readonly R: Rapier;
  private readonly solids: Solids;

  constructor(R: Rapier, solids: Solids) {
    this.R = R;
    this.solids = solids;
    this.world = new R.World({ x: 0, y: -GRAVITY, z: 0 });
  }

  /** A tube that lies points along x when it isn't turned. */
  add(shape: LooseShape, material: MaterialId, x: number, y: number, z: number, yaw = 0, isLying = false): Loose {
    const { R, world } = this;
    const { density } = MATERIALS[material];
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(turned(yaw, isLying)).setCcdEnabled(true));
    const desc = shape.kind === "ball" ? R.ColliderDesc.ball(shape.radius)
      : shape.kind === "tube" ? R.ColliderDesc.roundCylinder(shape.height / 2 - 0.02, shape.radius - 0.02, 0.02)
      : R.ColliderDesc.roundCuboid(shape.width / 2 - 0.015, shape.height / 2 - 0.015, shape.depth / 2 - 0.015, 0.015);
    // The ground and the walls have no friction of their own: that of the pair is kept with the loose thing
    desc.setDensity(density).setCollisionGroups(LOOSE).setFrictionCombineRule(R.CoefficientCombineRule.Max).setRestitutionCombineRule(R.CoefficientCombineRule.Max);
    const thing: Loose = { body, shape, material, mass: density * volume(shape), drag: 1, collider: world.createCollider(desc, body) };
    this.loose.add(thing);
    this.byCollider.set(thing.collider.handle, thing);
    this.lookAround();
    return thing;
  }

  remove(thing: Loose) {
    if (!this.loose.delete(thing)) return;
    this.byCollider.delete(thing.collider.handle);
    this.world.removeRigidBody(thing.body);
  }

  /** Moves an animal, which pushes whatever is in its way. */
  moveAnimal(key: string, x: number, y: number, z: number, heading: number, size: number) {
    const { R, world } = this;
    let animal = this.animals.get(key);
    if (animal && animal.size !== size) {
      this.removeAnimal(key);
      animal = undefined;
    }
    const at = { x, y: y + 0.36 * size, z };
    if (!animal) {
      const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y, at.z));
      const along = Math.SQRT1_2;
      // The body, and the legs below it for what lies low
      for (const [half, radius, height] of [[0.22, 0.17, 0], [0.24, 0.1, -0.2]]) {
        world.createCollider(R.ColliderDesc.capsule(half * size, radius * size).setTranslation(0, height * size, 0).setRotation({ x: along, y: 0, z: 0, w: along }).setCollisionGroups(PAWS).setFriction(0.3), body);
      }
      this.animals.set(key, (animal = { body, size, to: at, heading}));
    }
    const was = animal.body.translation();
    // Somebody who was carried off, or has just arrived, must not sweep everything along
    if (Math.hypot(at.x - was.x, at.y - was.y, at.z - was.z) > 1.5) animal.body.setTranslation(at, false);
    animal.to = at;
    animal.heading = heading;
  }

  removeAnimal(key: string) {
    const animal = this.animals.get(key);
    if (animal) this.world.removeRigidBody(animal.body);
    this.animals.delete(key);
  }

  /** What an animal touches right now. */
  touching(key: string): Loose[] {
    const found = new Set<Loose>();
    this.contacts(key, (thing) => found.add(thing));
    return [...found];
  }

  /** depth is how far the two are inside each other, and x z the way out for the animal. */
  private contacts(key: string, tell: (thing: Loose, depth: number, x: number, z: number) => void) {
    const animal = this.animals.get(key);
    if (!animal) return;
    for (let i = 0; i < animal.body.numColliders(); i++) {
      const mine = animal.body.collider(i);
      this.world.contactPairsWith(mine, (other) => {
        const thing = this.byCollider.get(other.handle);
        if (thing) this.world.contactPair(mine, other, (pair, isFlipped) => {
          let depth = 0;
          for (let k = 0; k < pair.numContacts(); k++) depth = Math.max(depth, -pair.contactDist(k));
          const { x, z } = pair.normal();
          if (pair.numContacts() > 0) tell(thing, depth, isFlipped ? x : -x, isFlipped ? z : -z);
        });
      });
    }
  }

  meet(key: string, heading: number) {
    const animal = this.animals.get(key);
    const met = { ease: 1, x: 0, z: 0 };
    if (!animal) return met;
    const at = animal.body.translation();
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const pushed = new Set<Loose>();
    let load = 0, deepest = 0.015;
    this.contacts(key, (thing, depth, x, z) => {
      const p = thing.body.translation();
      const gap = Math.hypot(p.x - at.x, p.z - at.z) || 1;
      if (!pushed.has(thing) && ((p.x - at.x) * sin + (p.z - at.z) * cos) / gap > 0.3) load += thing.mass;
      pushed.add(thing);
      // What can't give way, because there is a wall behind it, holds the animal up
      if (depth > deepest && thing.mass > 4) {
        met.x = x * Math.min(0.08, depth - 0.015);
        met.z = z * Math.min(0.08, depth - 0.015);
        deepest = depth;
      }
    });
    met.ease = 1 / (1 + load / (STRENGTH * animal.size ** 3));
    return met;
  }

  /** The loose things that this one touches. */
  neighbours(thing: Loose): Loose[] {
    const found: Loose[] = [];
    this.world.contactPairsWith(thing.collider, (other) => {
      const next = this.byCollider.get(other.handle);
      if (next) found.push(next);
    });
    return found;
  }

  /** The top of the highest loose thing that something at height y can stand on, or -Infinity. */
  floorAt(x: number, z: number, y: number): number {
    if (!this.loose.size) return -Infinity;
    const top = y + 0.14;
    const hit = this.world.castRay(new this.R.Ray({ x, y: top, z }, { x: 0, y: -1, z: 0 }), 1.2, true, undefined, RAY);
    return hit && hit.timeOfImpact > 0 ? top - hit.timeOfImpact : -Infinity;
  }

  step(dt: number) {
    if (dt <= 0) return;
    this.seconds += dt;
    this.untilLook -= dt;
    if (this.untilLook < 0) this.lookAround();
    // Re-evaluate buoyancy and rolling resistance at each contact step.
    const steps = Math.ceil(dt * 60);
    const h = dt / steps;
    this.world.timestep = h;
    for (let i = 1; i <= steps; i++) {
      for (const thing of this.loose) if (!thing.body.isSleeping()) {
        this.float(thing, h);
        if (thing.shape.kind !== "box") this.resist(thing, h);
      }
      for (const { body, to, heading } of this.animals.values()) {
        const at = body.translation(), share = 1 / (steps - i + 1);
        body.setNextKinematicTranslation({ x: at.x + (to.x - at.x) * share, y: at.y + (to.y - at.y) * share, z: at.z + (to.z - at.z) * share });
        body.setNextKinematicRotation(turned(heading, false));
      }
      this.world.step();
    }
  }

  /** What rolls sinks in a little, and so comes to rest: a perfect ball would go on forever. */
  private resist({ body, collider, shape, drag }: Loose, dt: number) {
    let isOnGround = false;
    this.world.contactPairsWith(collider, () => (isOnGround = true));
    if (!isOnGround || shape.kind === "box") return;
    const w = body.angvel();
    const speed = Math.hypot(w.x, w.y, w.z);
    if (speed < 1e-4) return;
    const left = Math.max(0, 1 - (2.5 * GRAVITY * HOLDS_SLOPE * drag * dt) / shape.radius / speed);
    body.setAngvel({ x: w.x * left, y: w.y * left, z: w.z * left }, false);
  }

  /** The sea carries what is lighter than water. */
  private float({ body, shape, mass }: Loose, dt: number) {
    const { x, y, z } = body.translation();
    const half = halfHeight(shape);
    const surface = 0.05 * Math.sin(this.seconds * 1.3 + x * 0.4 + z * 0.3);
    const under = Math.max(0, Math.min(1, (surface - (y - half)) / (2 * half)));
    if (under <= 0) return;
    const push = Math.min(volume(shape) * WATER_DENSITY * under, mass * 6) * GRAVITY;
    body.applyImpulse({ x: 0, y: push * dt, z: 0 }, true);
    const v = body.linvel(), w = body.angvel();
    const slow = Math.exp(-2.4 * under * dt), slowUp = Math.exp(-5 * under * dt), turn = Math.exp(-2.2 * under * dt);
    body.setLinvel({ x: v.x * slow, y: v.y * slowUp, z: v.z * slow }, true);
    body.setAngvel({ x: w.x * turn, y: w.y * turn, z: w.z * turn }, true);
  }

  /** Tells Rapier what is near everything that moves: all of the island at once would be too much. */
  private lookAround() {
    this.untilLook = LOOK_AROUND_S;
    for (const thing of this.loose) {
      const { body, collider, material } = thing;
      if (body.isSleeping()) continue;
      const { x, y, z } = body.translation();
      this.addTile(tileAt(z));
      for (const solid of this.solids.around(x, z, REACH)) this.addSolid(solid);
      const own = MATERIALS[material], ground = MATERIALS[groundAt(x, z, this.snow)];
      collider.setFriction(between(own.friction, ground.friction));
      collider.setRestitution(between(own.bounce, ground.bounce));
      thing.drag = between(own.drag, ground.drag);
      body.setAngularDamping(0.4);
      body.setLinearDamping(0.05);
    }
    // What was taken away, or moved
    for (const [solid, { as }] of this.built) if (as !== describe(solid) || !this.solids.around(solid.x, solid.z, 0).includes(solid)) this.removeSolid(solid);
  }

  private addTile(tile: Tile) {
    if (this.tiles.has(tile.id)) return;
    this.tiles.add(tile.id);
    const { R, world } = this;
    const cells = tile.size / STEP, side = cells + 1;
    const grid = heightGrid(tile);
    const heights = new Float32Array(side * side); // column by column
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) heights[i * side + j] = grid[j * side + i];
    world.createCollider(R.ColliderDesc.heightfield(cells, cells, heights, { x: tile.size, y: 1, z: tile.size }, R.HeightFieldFlags.FIX_INTERNAL_EDGES)
      .setTranslation(tile.x, 0, tile.z).setFriction(0).setRestitution(0).setCollisionGroups(GROUND));
  }

  private addSolid(solid: Solid) {
    if (this.built.has(solid)) return;
    const { R, world } = this;
    const { x, z, halfWidth, halfDepth, yaw, rise, radius } = solid;
    const bottom = Math.max(solid.bottom, solid.top - 60);
    const half = Math.max(0.01, (solid.top - bottom) / 2);
    const turn = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    const descs = [radius ? R.ColliderDesc.cylinder(half, radius) : R.ColliderDesc.cuboid(halfWidth, half, halfDepth)];
    descs[0].setTranslation(x, bottom + half, z);
    if (rise) {
      const [w, d] = [halfWidth, halfDepth];
      const roof = R.ColliderDesc.convexHull(new Float32Array([-w, 0, d, w, 0, d, w, 0, -d, -w, 0, -d, -w, rise, 0, w, rise, 0]));
      if (roof) descs.push(roof.setTranslation(x, solid.top, z));
    }
    this.built.set(solid, { as: describe(solid), colliders: descs.map((desc) => world.createCollider(desc.setRotation(turn).setFriction(0).setRestitution(0).setCollisionGroups(GROUND))) });
  }

  private removeSolid(solid: Solid) {
    this.built.get(solid)?.colliders.forEach((collider) => this.world.removeCollider(collider, true));
    this.built.delete(solid);
  }

  dispose() {
    this.world.free();
    this.loose.clear();
    this.byCollider.clear();
    this.built.clear();
    this.animals.clear();
  }
}

const describe = ({ x, z, top, bottom, yaw }: Solid) => `${x} ${z} ${top} ${bottom} ${yaw}`;

/** Fetches the engine, which is big, only when it is needed. Null when this device can't run it. */
export async function startPhysics(solids: Solids): Promise<Physics | null> {
  try {
    const R = await import("@dimforge/rapier3d-compat");
    await R.init();
    return new Physics(R, solids);
  } catch (trouble) {
    console.warn("The physics engine could not start", trouble);
    return null;
  }
}
