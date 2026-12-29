// The world of the physics engine (Jolt): fixed ground and walls, things that can be pushed, and time.
// Time goes on in equal steps, however fast the screen is, so that a car drives the same everywhere.

import type Jolt from "jolt-physics/wasm";
import { SURFACES, type Surface } from "../rules/surfaces.ts";

export type JoltKit = Awaited<ReturnType<typeof Jolt>>;

export const STEP = 1 / 120;
const MOST_STEPS = 14; // on a device that can't keep up, time goes slower instead of the page standing still
// A ghost touches the ground and the walls, but nothing that moves
const FIXED = 0, MOVING = 1, GHOST = 2, LAYERS = 3;
export const LAYER = { FIXED, MOVING, GHOST };

export interface Vec { x: number; y: number; z: number }
export interface Turn extends Vec { w: number }

/** Something that takes part in every step. */
export interface Stepping {
  before(dt: number): void;
  after(dt: number): void;
}

/** Of the engine's numbers: a shape's corners and triangles. */
/** Trunks, walls, lamps and pieces of ground that there may be at once. The world has about 13,000. */
const MOST_THINGS = 24000;

export interface MeshData { positions: ArrayLike<number>; index: ArrayLike<number> }

export class PhysicsWorld {
  readonly kit: JoltKit;
  readonly system: Jolt.PhysicsSystem;
  readonly bodies: Jolt.BodyInterface;
  /** Tells what is on the ground at a place. The track sets this. */
  surfaceAt: (x: number, y: number, z: number) => Surface = () => SURFACES.asphalt;
  /** 0 is dry, 1 is heavy rain. */
  wetness = 0;
  private readonly jolt: Jolt.JoltInterface;
  private readonly parts = new Set<Stepping>();
  /** Time that has gone by, but not yet in a step. While stepping: what is left to do. */
  left = 0;
  /** How far the picture is between the last two steps, from 0 to 1. */
  share = 0;

  constructor(kit: JoltKit) {
    this.kit = kit;
    const settings = new kit.JoltSettings();
    settings.mMaxWorkerThreads = 1;
    settings.mMaxBodies = MOST_THINGS;
    const pairs = new kit.ObjectLayerPairFilterTable(LAYERS);
    pairs.EnableCollision(FIXED, MOVING);
    pairs.EnableCollision(MOVING, MOVING);
    pairs.EnableCollision(FIXED, GHOST);
    const fixed = new kit.BroadPhaseLayer(0), moving = new kit.BroadPhaseLayer(1);
    const phases = new kit.BroadPhaseLayerInterfaceTable(LAYERS, 2);
    phases.MapObjectToBroadPhaseLayer(FIXED, fixed);
    phases.MapObjectToBroadPhaseLayer(MOVING, moving);
    phases.MapObjectToBroadPhaseLayer(GHOST, moving);
    settings.mObjectLayerPairFilter = pairs;
    settings.mBroadPhaseLayerInterface = phases;
    settings.mObjectVsBroadPhaseLayerFilter = new kit.ObjectVsBroadPhaseLayerFilterTable(phases, 2, pairs, LAYERS);
    this.jolt = new kit.JoltInterface(settings);
    [settings, fixed, moving].forEach((thing) => kit.destroy(thing));
    this.system = this.jolt.GetPhysicsSystem();
    this.bodies = this.system.GetBodyInterface();
  }

  join(part: Stepping) { this.parts.add(part); }
  part(part: Stepping) { this.parts.delete(part); }

  /** One step of time. */
  step() {
    for (const part of this.parts) part.before(STEP);
    this.jolt.Step(STEP, 1);
    for (const part of this.parts) part.after(STEP);
  }

  /** As many steps as fit into this time. */
  advance(seconds: number) {
    this.left += seconds;
    let steps = Math.floor(this.left / STEP);
    if (steps > MOST_STEPS) {
      steps = MOST_STEPS;
      this.left = steps * STEP;
    }
    for (let i = 0; i < steps; i++) {
      this.step();
      this.left -= STEP;
    }
    this.share = Math.min(1, this.left / STEP);
  }

  /** A box. Without a mass it stays where it is. One that sleeps takes no work until something hits it. */
  addBox(size: Vec, at: Vec, turn: Turn = { x: 0, y: 0, z: 0, w: 1 }, mass = 0, friction = 0.6, isAsleep = false): Jolt.BodyID {
    const { kit } = this;
    const half = new kit.Vec3(size.x / 2, size.y / 2, size.z / 2);
    const shape = new kit.BoxShape(half, Math.min(0.05, size.x / 4, size.y / 4, size.z / 4));
    const id = this.add(shape, at, turn, mass, friction, isAsleep);
    kit.destroy(half);
    return id;
  }

  /** Ground, walls and everything else made of triangles. */
  addMesh({ positions, index }: MeshData, friction = 0.6): Jolt.BodyID {
    const { kit } = this;
    const corners = new kit.VertexList(), triangles = new kit.IndexedTriangleList(), materials = new kit.PhysicsMaterialList();
    corners.reserve(positions.length / 3);
    triangles.reserve(index.length / 3);
    const corner = new kit.Float3(0, 0, 0), triangle = new kit.IndexedTriangle(0, 0, 0, 0);
    for (let i = 0; i < positions.length; i += 3) {
      corner.x = positions[i];
      corner.y = positions[i + 1];
      corner.z = positions[i + 2];
      corners.push_back(corner);
    }
    for (let i = 0; i < index.length; i += 3) {
      for (let k = 0; k < 3; k++) triangle.set_mIdx(k, index[i + k]);
      triangles.push_back(triangle);
    }
    const settings = new kit.MeshShapeSettings(corners, triangles, materials);
    const result = settings.Create();
    if (result.HasError()) throw new Error("The ground could not be made");
    const id = this.add(result.Get(), { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, 0, friction);
    [corners, triangles, materials, corner, triangle, settings].forEach((thing) => kit.destroy(thing));
    return id;
  }

  private add(shape: Jolt.Shape, at: Vec, turn: Turn, mass: number, friction: number, isAsleep = false): Jolt.BodyID {
    const { kit } = this;
    const place = new kit.RVec3(at.x, at.y, at.z), rotation = new kit.Quat(turn.x, turn.y, turn.z, turn.w);
    const settings = new kit.BodyCreationSettings(shape, place, rotation, mass ? kit.EMotionType_Dynamic : kit.EMotionType_Static, mass ? MOVING : FIXED);
    settings.mFriction = friction;
    if (mass) {
      settings.mOverrideMassProperties = kit.EOverrideMassProperties_CalculateInertia;
      settings.mMassPropertiesOverride.mMass = mass;
    }
    const id = this.bodies.CreateAndAddBody(settings, mass && !isAsleep ? kit.EActivation_Activate : kit.EActivation_DontActivate);
    if (id.GetIndexAndSequenceNumber() >>> 0 === 0xffffffff) throw new Error("There are too many solid things in the world");
    // The ID belongs to a place that the next call uses again
    const own = new kit.BodyID(id.GetIndexAndSequenceNumber());
    [place, rotation, settings].forEach((thing) => kit.destroy(thing));
    return own;
  }

  remove(id: Jolt.BodyID) {
    this.bodies.RemoveBody(id);
    this.bodies.DestroyBody(id);
    this.kit.destroy(id);
  }

  dispose() {
    this.parts.clear();
    this.kit.destroy(this.jolt);
  }
}
