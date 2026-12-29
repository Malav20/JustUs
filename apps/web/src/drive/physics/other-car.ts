// The other player's car in my physics. It follows what the news say, but it is a real body with a
// real weight: in a crash both cars share the push, on both devices alike, until the next news.

import type Jolt from "jolt-physics/wasm";
import { Quaternion, Vector3 } from "three";
import type { CarSpec } from "../rules/cars.ts";
import type { Motion } from "../rules/guess.ts";
import { carShape } from "./car-shape.ts";
import { LAYER, type PhysicsWorld, type Stepping } from "./world.ts";

const PULL = 9; // how fast it makes up for being off, in shares a second
const FIRM = 320, LOOSE = 14; // m/s², usually and just after a crash
const TURN_FIRM = 260, TURN_LOOSE = 10; // the same in radians/s²
const LOOSE_S = 0.4;
const LEAP_M = 7;

export class OtherCar implements Stepping {
  readonly position = new Vector3();
  readonly rotation = new Quaternion();
  readonly velocity = new Vector3();
  /** Seconds since the last crash with something. */
  sinceHit = Infinity;
  readonly id: Jolt.BodyID;
  /** Where it should be, some seconds from now. Null leaves it alone. */
  aim: (ahead: number) => Motion | null = () => null;
  private readonly world: PhysicsWorld;
  private readonly body: Jolt.Body;
  private readonly vec: Jolt.Vec3;
  private readonly old = { position: new Vector3(), rotation: new Quaternion() };
  private readonly given = new Vector3();
  private readonly turn = new Quaternion();
  private readonly want = new Vector3();
  private isIn = false;
  private isNew = true;

  constructor(world: PhysicsWorld, spec: CarSpec) {
    this.world = world;
    const { kit } = world;
    const at = new kit.RVec3(0, -100, 0), turn = new kit.Quat(0, 0, 0, 1);
    const settings = new kit.BodyCreationSettings(carShape(world, spec), at, turn, kit.EMotionType_Dynamic, LAYER.MOVING);
    settings.mOverrideMassProperties = kit.EOverrideMassProperties_CalculateInertia;
    settings.mMassPropertiesOverride.mMass = spec.mass;
    settings.mGravityFactor = 0;
    settings.mLinearDamping = settings.mAngularDamping = 0;
    settings.mFriction = 0.2;
    settings.mRestitution = 0.12;
    settings.mAllowSleeping = false;
    this.body = world.bodies.CreateBody(settings);
    this.id = this.body.GetID();
    this.vec = new kit.Vec3(0, 0, 0);
    [at, turn, settings].forEach((thing) => kit.destroy(thing));
    world.join(this);
  }

  /** A ghost can't be touched: somebody who is away, or not here yet. */
  setSolid(isSolid: boolean) {
    if (isSolid === this.isIn) return;
    const { bodies, kit } = this.world;
    if (isSolid) bodies.AddBody(this.id, kit.EActivation_Activate);
    else bodies.RemoveBody(this.id);
    this.isIn = isSolid;
    this.isNew = true;
  }

  before(dt: number) {
    this.old.position.copy(this.position);
    this.old.rotation.copy(this.rotation);
    const { left, bodies, kit } = this.world;
    // The step that comes now ends this long before the picture's moment
    const motion = this.aim(dt - left);
    if (!motion) return;
    if (!this.isIn || this.isNew || this.position.distanceTo(this.want.set(motion.x, motion.y, motion.z)) > LEAP_M) {
      this.position.set(motion.x, motion.y, motion.z);
      this.rotation.set(motion.qx, motion.qy, motion.qz, motion.qw).normalize();
      this.velocity.set(motion.vx, motion.vy, motion.vz);
      if (!this.isIn) return;
      this.old.position.copy(this.position);
      this.old.rotation.copy(this.rotation);
      const at = new kit.RVec3(motion.x, motion.y, motion.z), turn = new kit.Quat(this.rotation.x, this.rotation.y, this.rotation.z, this.rotation.w);
      bodies.SetPositionAndRotation(this.id, at, turn, kit.EActivation_Activate);
      [at, turn].forEach((thing) => kit.destroy(thing));
      this.isNew = false;
      this.given.copy(this.velocity);
      this.setVelocity(this.velocity);
      return;
    }
    // Something else than this changed its speed since the last step: a crash
    this.sinceHit = this.velocity.distanceTo(this.given) > 0.25 ? 0 : this.sinceHit + dt;
    const firm = Math.min(1, this.sinceHit / LOOSE_S) ** 2;
    const { want } = this;
    want.set(motion.vx + (motion.x - this.position.x) * PULL, motion.vy + (motion.y - this.position.y) * PULL * 2, motion.vz + (motion.z - this.position.z) * PULL);
    this.given.copy(this.velocity).add(want.sub(this.velocity).clampLength(0, (LOOSE + (FIRM - LOOSE) * firm) * dt));
    this.setVelocity(this.given);
    // The turn that is missing, as a direction and an angle
    const { turn } = this;
    turn.set(motion.qx, motion.qy, motion.qz, motion.qw).normalize().multiply(this.rotation.clone().invert());
    if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
    const spin = this.body.GetAngularVelocity();
    const now = new Vector3(spin.GetX(), spin.GetY(), spin.GetZ());
    want.set(motion.wx + turn.x * 2 * PULL * 1.4, motion.wy + turn.y * 2 * PULL * 1.4, motion.wz + turn.z * 2 * PULL * 1.4);
    now.add(want.sub(now).clampLength(0, (TURN_LOOSE + (TURN_FIRM - TURN_LOOSE) * firm) * dt));
    this.vec.Set(now.x, now.y, now.z);
    bodies.SetAngularVelocity(this.id, this.vec);
  }

  private setVelocity({ x, y, z }: Vector3) {
    this.vec.Set(x, y, z);
    this.world.bodies.SetLinearVelocity(this.id, this.vec);
  }

  after() {
    if (!this.isIn) return;
    const at = this.body.GetPosition();
    this.position.set(at.GetX(), at.GetY(), at.GetZ());
    const turn = this.body.GetRotation();
    this.rotation.set(turn.GetX(), turn.GetY(), turn.GetZ(), turn.GetW());
    const speed = this.body.GetLinearVelocity();
    this.velocity.set(speed.GetX(), speed.GetY(), speed.GetZ());
  }

  /** Where to draw it: between the last two steps. */
  show(position: Vector3, rotation: Quaternion) {
    position.lerpVectors(this.old.position, this.position, this.world.share);
    rotation.slerpQuaternions(this.old.rotation, this.rotation, this.world.share);
  }

  dispose() {
    this.world.part(this);
    if (this.isIn) this.world.bodies.RemoveBody(this.id);
    this.world.bodies.DestroyBody(this.id);
    this.world.kit.destroy(this.vec);
  }
}
