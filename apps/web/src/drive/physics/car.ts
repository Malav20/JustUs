// One car in the physics engine. Jolt has the body, springs, engine and differentials. Here is what
// makes it this car: what the tyres hold, the air, the gearbox, and the systems that help the driver.
//
// The car's own directions: x to the left, y up, z to the front. Its origin is on the road, in the
// middle between the axles. Wheels: front left, front right, rear left, rear right.

import type Jolt from "jolt-physics/wasm";
import { Quaternion, Vector3 } from "three";
import { onCurve, type Axle, type CarSpec } from "../rules/cars.ts";
import { SHIFTS, judgeShift, type ShiftKind } from "../rules/shift.ts";
import { SURFACES, type Surface } from "../rules/surfaces.ts";
import { carShape } from "./car-shape.ts";
import { Gearbox, clutchGrip } from "./gearbox.ts";
import { Handling, type Help } from "./handling.ts";
import { tyreLimits, type TyreInput, type TyreLimits } from "./tyres.ts";
import { LAYER, STEP, type PhysicsWorld, type Stepping, type Vec } from "./world.ts";

export type { Help };

export interface Controls {
  /** From 0 to 1. */
  gas: number;
  brake: number;
  handbrake: number;
  /** From -1 (left) to 1 (right). */
  steer: number;
  isManual: boolean;
  help: Help;
}

export interface WheelState {
  /** Turned since the start, in radians. */
  spin: number;
  /** Radians a second. */
  turning: number;
  /** To the left, in radians. */
  steer: number;
  /** How far the axle is above the car's origin. */
  height: number;
  /** Newton on the road. */
  load: number;
  /** 0 is rolling, 1 is the limit, and above that it slides. */
  sliding: number;
  hasContact: boolean;
  surface: Surface;
  /** Where it touches the road. */
  contact: Vector3;
}

const GRAVITY = 9.81;
const AIR = 1.2;
const SPRING_DAMPING = 0.62;
const AXLE_REST = 0.22; // from the spring's upper end to the axle, when the car stands
const BUMP = 0.075;
const DEGREE = Math.PI / 180;
// Jolt 1.1.2 multiplies an anti-roll bar by this share of the spring's stiffness (measured). The test of
// how far the car leans notices when a newer version no longer does
const BAR_ERROR = 8.6e-4;
const RPM = 60 / (2 * Math.PI);
const TURN_IN = 0.1; // seconds until most of a turn is there
/** From this speed on (m/s) the car holds more in bends than its tyres alone would, and at so many m/s more by
 * the whole share: like the wings and fins of a racing car, but without squeezing the springs. Real road cars
 * don't have it. Without it, fast bends feel as if the car hardly turned. */
const FAST = { from: 14, over: 42, share: 1.3 };
/** Slowly it holds a little more too, so that it can turn round on the road. */
const SLOW_SHARE = 0.3;
const moreAt = (speed: number) => Math.max(SLOW_SHARE * Math.min(1, speed / 6), FAST.share * Math.min(1, (speed - FAST.from) / FAST.over));
/** Turning on the spot with full gas goes at this speed (m/s): faster, the bend would get wider and wider. */
const ROUND = 9.2;
/** What the car loses (m/s²) while it drifts with the handbrake on, and with the gas down. Less than locked
 * tyres would take, so that a drift carries its speed. */
const DRIFT_LOSS = { pulled: 5, gas: 0.6 };
/** From how much lean on (radians) the car is held upright, and how: 1/s², 1/s, and at most radians/s². */
const LEANS = { from: 9 * DEGREE, back: 80, calm: 12, most: 45 };
const TURN_HELP = 0.45; // radians of steering for each radian a second that is missing

/** What the systems do. slip: how far the car may drift before they step in, in radians. front: how much of
 * its share the front axle may get; with little, the rear can be steered with the gas. turning: how much of
 * the tyres' grip is kept for turning while the driver steers and brakes or accelerates at once. */
const HELPS: Record<Help, { abs: boolean; traction: number; slip: number; firmness: number; counter: number; steerRoom: number; front: number; turning: number }> = {
  easy: { abs: true, traction: 0.96, slip: 5.5 * DEGREE, firmness: 1, counter: 0.75, steerRoom: 0.7, front: 1, turning: 0.92 },
  sport: { abs: true, traction: 0.98, slip: 7 * DEGREE, firmness: 0.85, counter: 0.7, steerRoom: 0.82, front: 0.9, turning: 0.86 },
  off: { abs: false, traction: Infinity, slip: Infinity, firmness: 0, counter: 0.4, steerRoom: 1.25, front: 0.2, turning: 0 },
};

const stiffnessOf = (axle: Axle, load: number) => (2 * Math.PI * axle.rideFrequency) ** 2 * (load / GRAVITY);
const clamp = (x: number, from: number, to: number) => Math.max(from, Math.min(to, x));

export class CarBody implements Stepping {
  readonly spec: CarSpec;
  readonly controls: Controls = { gas: 0, brake: 0, handbrake: 0, steer: 0, isManual: false, help: "sport" };
  readonly gearbox: Gearbox;
  readonly wheels: WheelState[];
  readonly position = new Vector3();
  readonly rotation = new Quaternion();
  readonly velocity = new Vector3();
  readonly spin = new Vector3();
  /** To the front, in metres a second. Negative backwards. */
  speed = 0;
  /** Between where it points and where it goes: positive when it goes further right. */
  drift = 0;
  rpm: number;
  /** What the engine gives now, from 0 to 1, for sound and lights. */
  gas = 0;
  brake = 0;
  isHelping = { abs: false, traction: false, stability: false };
  /** The change of speed in the last step, for the camera and what the driver feels. */
  readonly push = new Vector3();
  /** The hardest push since somebody set this back to 0, for the sound of a crash. */
  hardest = 0;
  readonly id: Jolt.BodyID;

  private readonly world: PhysicsWorld;
  private readonly body: Jolt.Body;
  private readonly constraint: Jolt.VehicleConstraint;
  private readonly controller: Jolt.WheeledVehicleController;
  private readonly listener: Jolt.VehicleConstraintStepListener;
  private readonly callbacks: Jolt.VehicleConstraintCallbacksJS;
  private readonly tyreCallbacks: Jolt.WheeledVehicleControllerCallbacksJS;
  private readonly joltWheels: Jolt.WheelWV[];
  private readonly wheelSettings: Jolt.WheelSettingsWV[];
  private readonly limits: TyreLimits[] = [0, 1, 2, 3].map(() => ({ along: 1, across: 1, free: 0, whole: 0 }));
  private readonly standing: number[];
  private readonly force: Jolt.Vec3;
  private readonly point: Jolt.RVec3;
  private readonly tyre: TyreInput = { load: 0, standingLoad: 1, gripAlong: 1, gripAcross: 1, bestAngle: 0.1, surface: 1, slip: 0, angle: 0, along: 0, across: 0, speed: 0 };
  private readonly before1 = { position: new Vector3(), rotation: new Quaternion(), velocity: new Vector3() };
  private readonly seenWheels = [0, 1, 2, 3].map(() => ({ spin: 0, height: 0, steer: 0 }));
  private driftRate = 0;
  /** How fast it should be turning to the right by now, in radians a second. */
  private turnGoal = 0;
  /** The fastest that its way can bend at this speed. */
  private mostTurn = 0;
  private readonly handling = new Handling();
  /** How fast its way bends to the right, in radians a second. */
  private bending = 0;
  private wayBefore = 0;
  private boost = 0;
  private reverseFor = 0;
  /** After a bad shift the engine gives only a share of its power, for some seconds. */
  private weak = { share: 1, for: 0 };
  /** What all tyres together push to the side of the car, and to the right of its way and along it, in newton. */
  private sidePush = 0;
  private readonly tyresPush = { right: 0, along: 0 };
  /** What the ground under the wheels leaves of the grip, from 0 to 1. */
  private ground = 1;

  constructor(world: PhysicsWorld, spec: CarSpec, place: Vec, heading = 0) {
    this.world = world;
    this.spec = spec;
    this.rpm = spec.engine.idle;
    this.gearbox = new Gearbox(spec);
    const { kit } = world;
    const { front, rear } = spec;
    const axles = [front, front, rear, rear];
    const weight = spec.mass * GRAVITY;
    this.standing = axles.map((_, i) => (weight * (i < 2 ? spec.frontWeight : 1 - spec.frontWeight)) / 2);
    this.wheels = axles.map((axle) => ({ spin: 0, turning: 0, steer: 0, height: axle.tyreRadius, load: 0, sliding: 0, hasContact: false, surface: SURFACES.asphalt, contact: new Vector3() }));
    this.force = new kit.Vec3(0, 0, 0);
    this.point = new kit.RVec3(0, 0, 0);

    // ── the body ──────────────────────────────────────────────────────────
    const shape = carShape(world, spec);
    const at = new kit.RVec3(place.x, place.y, place.z);
    const turn = new kit.Quat(0, Math.sin(heading / 2), 0, Math.cos(heading / 2));
    const settings = new kit.BodyCreationSettings(shape, at, turn, kit.EMotionType_Dynamic, LAYER.MOVING);
    settings.mOverrideMassProperties = kit.EOverrideMassProperties_CalculateInertia;
    settings.mMassPropertiesOverride.mMass = spec.mass;
    settings.mInertiaMultiplier = 0.85; // a car has more of its weight in the middle than a block
    settings.mLinearDamping = 0;
    settings.mAngularDamping = 0.02;
    settings.mFriction = 0.35;
    settings.mRestitution = 0.12;
    settings.mMotionQuality = kit.EMotionQuality_LinearCast;
    settings.mAllowSleeping = false;
    this.body = world.bodies.CreateBody(settings);
    this.id = this.body.GetID();
    world.bodies.AddBody(this.id, kit.EActivation_Activate);
    [at, turn, settings].forEach((thing) => kit.destroy(thing));

    // ── springs and wheels ────────────────────────────────────────────────
    const vehicle = new kit.VehicleConstraintSettings();
    vehicle.mWheels.clear();
    const middle = spec.wheelbase / 2;
    axles.forEach((axle, i) => {
      const wheel = new kit.WheelSettingsWV();
      const mass = this.standing[i] / GRAVITY, stiffness = stiffnessOf(axle, this.standing[i]);
      const pressed = this.standing[i] / stiffness; // by the car's own weight
      wheel.mPosition = this.vec((i % 2 ? -1 : 1) * (axle.track / 2), axle.tyreRadius + AXLE_REST, i < 2 ? middle : -middle);
      wheel.mSuspensionMinLength = AXLE_REST - BUMP;
      wheel.mSuspensionMaxLength = AXLE_REST + pressed;
      wheel.mSuspensionSpring.mMode = kit.ESpringMode_StiffnessAndDamping;
      wheel.mSuspensionSpring.mStiffness = stiffness;
      wheel.mSuspensionSpring.mDamping = 2 * SPRING_DAMPING * Math.sqrt(stiffness * mass);
      wheel.mRadius = axle.tyreRadius;
      wheel.mWidth = axle.tyreWidth;
      wheel.mInertia = 1.1 + (i < 2 ? 0 : 0.3);
      wheel.mAngularDamping = 0;
      wheel.mMaxSteerAngle = i < 2 ? spec.maxSteer * DEGREE : 0;
      wheel.mMaxHandBrakeTorque = 0;
      vehicle.mWheels.push_back(wheel);
    });
    vehicle.mAntiRollBars.clear();
    [front, rear].forEach((axle, i) => {
      const bar = new kit.VehicleAntiRollBar();
      bar.mLeftWheel = i * 2;
      bar.mRightWheel = i * 2 + 1;
      bar.mStiffness = axle.antiRoll / (BAR_ERROR * stiffnessOf(axle, this.standing[i * 2]));
      vehicle.mAntiRollBars.push_back(bar);
      kit.destroy(bar);
    });

    // ── engine ────────────────────────────────────────────────────────────
    const drive = new kit.WheeledVehicleControllerSettings();
    const { engine } = spec;
    drive.mEngine.mMinRPM = engine.idle;
    drive.mEngine.mMaxRPM = engine.redline + 250;
    drive.mEngine.mInertia = engine.inertia;
    drive.mEngine.mAngularDamping = (engine.drag * RPM) / (engine.inertia * engine.redline);
    const most = Math.max(...engine.torque.map(([rpm, torque]) => this.torqueOf(rpm, torque)));
    drive.mEngine.mMaxTorque = most;
    drive.mEngine.mNormalizedTorque.Clear();
    for (const [rpm, torque] of engine.torque) drive.mEngine.mNormalizedTorque.AddPoint(rpm / (engine.redline + 250), this.torqueOf(rpm, torque) / most);
    const { mTransmission } = drive;
    mTransmission.mMode = kit.ETransmissionMode_Manual;
    mTransmission.mGearRatios.clear();
    spec.gears.forEach((ratio) => mTransmission.mGearRatios.push_back(ratio));
    mTransmission.mReverseGearRatios.clear();
    mTransmission.mReverseGearRatios.push_back(-spec.reverse);
    mTransmission.mClutchStrength = 1; // Gearbox gives the whole number
    drive.mDifferentials.clear();
    for (const [left, share, limitedSlip] of [[0, spec.frontDrive.usual, 2], [2, 1 - spec.frontDrive.usual, 1.25]]) {
      const differential = new kit.VehicleDifferentialSettings();
      differential.mLeftWheel = left;
      differential.mRightWheel = left + 1;
      differential.mDifferentialRatio = spec.finalDrive;
      differential.mLimitedSlipRatio = limitedSlip;
      differential.mEngineTorqueRatio = share;
      drive.mDifferentials.push_back(differential);
      kit.destroy(differential);
    }
    drive.mDifferentialLimitedSlipRatio = 3.4e38; // the clutch between the axles is in drive()
    vehicle.mController = drive;

    this.constraint = new kit.VehicleConstraint(this.body, vehicle);
    this.constraint.SetVehicleCollisionTester(new kit.VehicleCollisionTesterCastCylinder(LAYER.MOVING, 0.1));
    this.controller = kit.castObject(this.constraint.GetController(), kit.WheeledVehicleController);
    this.joltWheels = axles.map((_, i) => kit.castObject(this.constraint.GetWheel(i), kit.WheelWV));
    this.wheelSettings = this.joltWheels.map((wheel) => wheel.GetSettings());
    this.callbacks = new kit.VehicleConstraintCallbacksJS();
    this.callbacks.GetCombinedFriction = () => 1;
    this.callbacks.OnPreStepCallback = this.callbacks.OnPostCollideCallback = () => {};
    this.callbacks.OnPostStepCallback = () => this.readTyres();
    this.callbacks.SetVehicleConstraint(this.constraint);
    this.tyreCallbacks = new kit.WheeledVehicleControllerCallbacksJS();
    this.tyreCallbacks.OnTireMaxImpulseCallback = (i, out, load) => {
      const result = kit.wrapPointer(out, kit.TireMaxImpulseCallbackResult);
      result.mLongitudinalImpulse = this.limits[i].along * load;
      result.mLateralImpulse = this.limits[i].across * load;
    };
    this.tyreCallbacks.SetWheeledVehicleController(this.controller);
    world.system.AddConstraint(this.constraint);
    this.listener = new kit.VehicleConstraintStepListener(this.constraint);
    world.system.AddStepListener(this.listener);
    world.join(this);
    this.read();
    this.remember();
  }

  /** What Jolt's engine has to give, so that the published torque is left at the wheels after its own losses. */
  private torqueOf(rpm: number, torque: number): number {
    const { engine, efficiency } = this.spec;
    return torque <= 0 ? 0 : torque * efficiency + (engine.drag * rpm) / engine.redline;
  }

  private vec(x: number, y: number, z: number): Jolt.Vec3 {
    this.force.Set(x, y, z);
    return this.force;
  }

  // ── before each step: what driver, engine and systems do ──────────────────
  before(dt: number) {
    const { spec, controls, gearbox, controller, wheels } = this;
    const { bodies, kit, wetness } = this.world;
    const help = HELPS[controls.help];
    const speed = Math.abs(this.speed);
    let gas = clamp(controls.gas, 0, 1), brake = clamp(controls.brake, 0, 1);

    // Standing still with the foot on the brake changes to reverse, and gas back to forward
    const isStanding = speed < 0.7;
    this.reverseFor = isStanding && brake > 0.3 && gas < 0.1 ? this.reverseFor + dt : 0;
    if (gearbox.gear > 0 && this.reverseFor > 0.22) gearbox.shiftTo(-1);
    if (gearbox.gear < 0 && gas > 0.1 && speed < 1.5) gearbox.shiftTo(1);
    if (gearbox.gear < 0) [gas, brake] = [brake, gas];
    if (gearbox.gear < 0 && speed > 14) gas = 0;
    this.brake = brake;

    this.readWay(dt);
    const { handling } = this, tail = -this.drift, goes = Math.hypot(this.velocity.x, this.velocity.z);
    const isOnRoad = wheels.filter((wheel) => wheel.hasContact).length > 2;
    handling.update(dt, { steer: clamp(controls.steer, -1, 1), gas, brake, handbrake: controls.handbrake }, { speed: this.speed, goes, tail, bending: this.bending, isOnRoad }, controls.help);
    const { slide } = handling;

    // ── steering ────────────────────────────────────────────────────────────
    // The faster, the less: at most what the front tyres can still use
    const most = spec.maxSteer * DEGREE;
    const pressed = GRAVITY - (AIR * speed * speed * (spec.liftFront + spec.liftRear)) / spec.mass; // the wings add to the weight
    const more = moreAt(speed);
    const useful = Math.atan((spec.wheelbase * pressed * spec.front.gripAcross * (1 + more)) / Math.max(1, speed * speed)) + spec.front.bestAngle * DEGREE * help.steerRoom;
    let steer = clamp(controls.steer, -1, 1) * Math.min(most, useful);
    this.mostTurn = Math.min((speed * Math.tan(most)) / spec.wheelbase, (pressed * spec.front.gripAcross * (1 + more) * 0.93) / Math.max(1, speed));
    // Sliding, the front wheels follow the road by themselves, as they do in a real car
    if (this.speed > 4) steer += this.drift * help.counter * clamp((this.speed - 4) / 6, 0, 1) * (1 - slide);
    // The car should build up its turn once, smoothly, and then hold it. The front wheels correct what differs,
    // as rear steering and torque vectoring do in the real cars
    if (help.turning) {
      this.turnGoal += (clamp(controls.steer, -1, 1) * this.mostTurn - this.turnGoal) * Math.min(1, dt / TURN_IN);
      const isRolling = clamp((this.speed - 6) / 8, 0, 1);
      steer += clamp((this.turnGoal + this.spin.y) * TURN_HELP, -4 * DEGREE, 4 * DEGREE) * isRolling * (1 - slide);
    }
    // In a slide the front wheels point where the car goes, and a little into the bend
    if (slide > 0) steer += (this.drift + (handling.to * 0.55 + controls.steer * 0.35) * spec.front.bestAngle * DEGREE - steer) * slide;
    steer = clamp(steer, -most, most);
    // What is left for braking and accelerating, so that the car still turns
    const turning = Math.abs(clamp(controls.steer, -1, 1)) * clamp((speed - 3) / 5, 0, 1);
    const spare = Math.sqrt(1 - (help.turning * turning) ** 2);

    // ── engine and gearbox ──────────────────────────────────────────────────
    // In a slide the rear wheels spin faster than the car goes, and the engine with them
    const atRear = ((this.wheels[2].turning + this.wheels[3].turning) / 2) * spec.rear.tyreRadius;
    gearbox.update(dt, { gas, brake: controls.handbrake > 0.3 ? Math.max(brake, 0.2) : brake, speed: slide > 0.5 ? Math.max(speed, atRear * 1.03) : speed, isManual: controls.isManual, isSporty: controls.help !== "easy" });
    if (spec.speedLimit) gas *= clamp((spec.speedLimit / 3.6 - speed) / 1.5, 0, 1);
    const engine = controller.GetEngine();
    const rpm = engine.GetCurrentRPM();
    const target = gas * (rpm < 2000 ? Math.max(0.6, this.boost) : 1);
    this.boost += (target - this.boost) * Math.min(1, dt / (target > this.boost ? spec.engine.lag : 0.05));
    let throttle = Math.min(gas, this.boost);
    const ratio = gearbox.ratio();
    const torque = onCurve(spec.engine.torque, rpm) * spec.efficiency * throttle;

    // The rear gets what it can hold, and the front the rest
    const free = (i: number) => Math.min(this.limits[i].free, this.limits[i].whole * spare) * (i < 2 ? spec.front : spec.rear).tyreRadius;
    const axleFree = (i: number) => 2 * Math.min(free(i), free(i + 1)) + 0.7 * Math.abs(free(i) - free(i + 1));
    const atWheels = Math.max(1, torque * ratio), frontFree = axleFree(0), rearFree = axleFree(2);
    const { usual } = spec.frontDrive;
    const mostFront = usual + (spec.frontDrive.most - usual) * (1 - 0.7 * turning * help.turning); // pulling front wheels steer badly
    // In a slide the rear gets nearly all, so that its wheels keep spinning
    const front = clamp((atWheels - rearFree) / atWheels, usual * help.front, Math.max(usual * help.front, Math.min(mostFront * help.front, frontFree / Math.max(1, frontFree + rearFree)))) * (1 - 0.8 * slide);
    const [frontDrive, rearDrive] = [controller.GetDifferentials().at(0), controller.GetDifferentials().at(1)];
    frontDrive.mEngineTorqueRatio = front;
    rearDrive.mEngineTorqueRatio = 1 - front;
    let passes = torque;
    this.isHelping.traction = false;
    if (Number.isFinite(help.traction) && gas > 0) {
      const holds = Math.min(rearFree / (1 - front), frontFree / front) * help.traction;
      const spinning = Math.max(...this.joltWheels.map((wheel, i) => (wheels[i].hasContact && speed > 2 ? wheel.mLongitudinalSlip : 0)));
      const wild = clamp(1.05 - (spinning - 0.45) * 2, 0.15, 1); // the wheels may spin, but not without end
      const share = clamp(holds / atWheels, 0.05, 1) * clamp(1 - (spinning - 0.14) * 3, 0.1, 1) * (1 - slide) + wild * slide;
      this.isHelping.traction = share < 0.93;
      throttle *= share;
      passes *= share;
    }

    // ── keeping it from spinning round ──────────────────────────────────────
    // Looks a moment ahead: a slide that is only beginning is easy to stop
    const coming = this.drift + this.driftRate * 0.14;
    const over = speed > 8 && slide < 0.05 ? (Math.max(Math.abs(this.drift), Math.abs(coming)) - help.slip) / (4 * DEGREE) : 0;
    this.isHelping.stability = over > 0;
    if (over > 0) throttle *= 1 - clamp(over, 0, 1) * help.firmness;

    // Gas and brake together while standing: the engine turns up, and the start is quicker
    const isWaiting = speed < 1.5 && gas > 0.1 && Math.max(brake, controls.handbrake) > 0.5;
    if (isWaiting) {
      throttle = gas * clamp((spec.launchRpm - rpm) / 500 + 0.1, 0, 1);
      controller.GetTransmission().Set(gearbox.gear, 0);
    } else if (gearbox.isShifting) {
      controller.GetTransmission().Set(gearbox.gear, 0);
      const wanted = Math.max(spec.engine.idle, gearbox.rpmAt(this.speed));
      engine.SetCurrentRPM(rpm + (wanted - rpm) * Math.min(1, dt / (gearbox.shiftSeconds * 0.35)));
      throttle = 0;
    } else {
      const start = spec.engine.idle + (spec.launchRpm - spec.engine.idle) * gas;
      const turning = Math.abs(controller.GetWheelSpeedAtClutch()) / RPM;
      const isRolling = Math.abs(gearbox.gear) > 1;
      const grip = isRolling ? 60 : gas < 0.02 && turning * RPM < spec.engine.idle ? 0 : clutchGrip(rpm / RPM, turning, start / RPM, passes, spec.engine.inertia);
      controller.GetTransmission().Set(gearbox.gear, grip);
    }
    this.weak.for -= dt;
    if (this.weak.for > 0) throttle *= this.weak.share;
    this.gas = throttle;
    controller.SetDriverInput(throttle, steer / most, 1, 0); // the brakes get their strength one by one

    // ── brakes ──────────────────────────────────────────────────────────────
    const holds = isStanding && gas < 0.02 ? 0.35 : 0; // no foot anywhere: it stays where it is
    this.isHelping.abs = false;
    for (let i = 0; i < 4; i++) {
      const axle = i < 2 ? spec.front : spec.rear;
      let strength = axle.brakeTorque * Math.max(brake, holds);
      if (help.abs && !isStanding && strength > free(i) * 0.985) {
        strength = free(i) * 0.985;
        this.isHelping.abs = true;
      }
      if (over > 0 && i === (coming < 0 ? 0 : 1)) strength = Math.max(strength, Math.min(clamp(over, 0, 1) * help.firmness * 3600, free(i) * 0.9));
      if (i > 1) strength = Math.max(strength, clamp(controls.handbrake, 0, 1) * (speed > 6 ? Math.min(4200, this.limits[i].whole * axle.tyreRadius * 1.25) : 4200));
      this.wheelSettings[i].mMaxBrakeTorque = strength;
    }

    this.follow(more, goes, isOnRoad);
    this.stayUpright();

    // ── air, and whatever the wheels plough through ─────────────────────────
    const press = 0.5 * AIR * this.speed * speed;
    const ahead = this.ahead, up = this.up;
    const slowing = -0.5 * AIR * spec.dragArea * this.velocity.length();
    let rolling = 0;
    for (const { load, surface, hasContact } of wheels) if (hasContact) rolling += load * (0.011 + 0.00011 * speed + surface.drag * (0.6 + 0.4 * wetness));
    const along = speed > 0.3 ? -Math.sign(this.speed) * rolling : 0;
    bodies.AddForce(this.id, this.vec(this.velocity.x * slowing + ahead.x * along, this.velocity.y * slowing, this.velocity.z * slowing + ahead.z * along), kit.EActivation_Activate);
    for (const [lift, z] of [[spec.liftFront, spec.wheelbase / 2], [spec.liftRear, -spec.wheelbase / 2]]) {
      const newton = lift * Math.abs(press) * 2;
      this.point.Set(this.position.x + ahead.x * z, this.position.y + ahead.y * z, this.position.z + ahead.z * z);
      bodies.AddForce(this.id, this.vec(up.x * newton, up.y * newton, up.z * newton), this.point, kit.EActivation_Activate);
    }
    this.remember();
  }

  /** How fast its way bends. */
  private readWay(dt: number) {
    const way = Math.atan2(this.velocity.x, this.velocity.z), bent = this.wayBefore - way;
    this.wayBefore = way;
    const now = this.speed > 3 ? clamp(Math.atan2(Math.sin(bent), Math.cos(bent)) / dt, -3, 3) : 0;
    this.bending += (now - this.bending) * Math.min(1, dt / 0.05);
  }

  /** Makes up what the tyres miss for the path and the angle that Handling wants. */
  private follow(more: number, goes: number, isOnRoad: boolean) {
    const { spec, handling, velocity, up, side, controls } = this, { bodies, kit } = this.world, { slide } = handling;
    const push = (x: number, z: number) => bodies.AddForce(this.id, this.vec(x, 0, z), kit.EActivation_Activate);
    const isHelped = controls.help !== "off" || slide > 0;
    if (!isOnRoad || goes < 2 || !isHelped || this.speed < 2) push(side.x * this.sidePush * more, side.z * this.sidePush * more);
    else if (!handling.isSwinging) {
      const holds = this.mostTurn * goes; // m/s² to the side
      const wanted = handling.path * holds * this.ground * spec.mass, missing = wanted - this.tyresPush.right;
      const most = spec.mass * GRAVITY * (0.45 + 0.6 * slide + more * 1.5) * this.ground;
      const right = clamp(missing, -most, most), x = velocity.x / goes, z = velocity.z / goes;
      // In a drift the tyres take less speed than they would, and at walking pace the car stays in its circle
      let along = 0;
      if (handling.to) {
        const least = controls.handbrake > 0.3 ? -DRIFT_LOSS.pulled : controls.gas > 0.3 ? -DRIFT_LOSS.gas : -Infinity;
        const over = handling.isPowered ? (goes - ROUND) * 2.5 : Infinity;
        along = Math.max(least * spec.mass, this.tyresPush.along) - this.tyresPush.along;
        if (Number.isFinite(over)) along = clamp(-over, -8, 3) * spec.mass - this.tyresPush.along;
        along = clamp(along, -spec.mass * 9, spec.mass * 9) * slide * this.ground;
      }
      push(-z * right + x * along, x * right + z * along);
    }
    // About its upright axis; to the right is negative there
    if (!isOnRoad || !isHelped || (goes < 3 && !handling.isSwinging)) return;
    const isRolling = slide > 0 ? 1 : clamp((this.speed - 5) / 8, 0, 1);
    const turning = -clamp((handling.turn + this.spin.y) * (8 + 5 * slide), -handling.firm, handling.firm) * isRolling * Math.min(1, this.ground * 1.2) * spec.mass * 1.75;
    bodies.AddTorque(this.id, this.vec(up.x * turning, up.y * turning, up.z * turning), kit.EActivation_Activate);
  }

  /** No car here ends on its roof because of a bend. Leaning further than springs and hills make it, it is pushed
   * back on its wheels; after a crash that turned it over, it stays there. */
  private stayUpright() {
    const { up, ahead, spin } = this, tilt = Math.acos(clamp(up.y, -1, 1)) - LEANS.from;
    if (tilt <= 0 || up.y < 0.25) return;
    // The axis from its own up to the real one, and how fast it is falling over
    const size = Math.max(1e-3, Math.hypot(up.x, up.z)), x = -up.z / size, z = up.x / size;
    const falling = spin.x * x + spin.z * z, back = clamp(tilt * LEANS.back - falling * LEANS.calm, -LEANS.most, LEANS.most) * this.spec.mass * (Math.abs(x * ahead.x + z * ahead.z) > 0.7 ? 0.45 : 1.6);
    this.world.bodies.AddTorque(this.id, this.vec(x * back, 0, z * back), this.world.kit.EActivation_Activate);
  }

  /** Runs inside the step, when Jolt knows where the wheels touch: works out what each tyre can hold. */
  private readTyres() {
    const { spec, tyre, world } = this;
    let sidePush = 0, right = 0, along = 0, ground = 0, weight = 0;
    const goes = Math.max(0.1, Math.hypot(this.velocity.x, this.velocity.z)), wx = this.velocity.x / goes, wz = this.velocity.z / goes;
    for (let i = 0; i < 4; i++) {
      const wheel = this.joltWheels[i], state = this.wheels[i], axle: Axle = i < 2 ? spec.front : spec.rear;
      state.hasContact = wheel.HasContact();
      if (!state.hasContact) {
        state.load = state.sliding = 0;
        this.limits[i].free = this.limits[i].whole = 0;
        continue;
      }
      const at = wheel.GetContactPosition();
      state.contact.set(at.GetX(), at.GetY(), at.GetZ());
      state.surface = world.surfaceAt(state.contact.x, state.contact.y, state.contact.z);
      const load = wheel.GetSuspensionLambda() / STEP;
      state.load += (load - state.load) * 0.35;
      tyre.load = Math.max(50, state.load);
      tyre.standingLoad = this.standing[i];
      tyre.gripAlong = axle.gripAlong;
      tyre.gripAcross = axle.gripAcross;
      tyre.bestAngle = axle.bestAngle * DEGREE;
      tyre.surface = state.surface.dry + (state.surface.wet - state.surface.dry) * world.wetness;
      tyre.slip = Math.min(20, wheel.mLongitudinalSlip);
      tyre.angle = wheel.mLateralSlip;
      tyre.along = wheel.GetLongitudinalLambda() / STEP;
      tyre.across = wheel.GetLateralLambda() / STEP;
      sidePush += tyre.across;
      // The same in the directions of its way: a wheel's own front and right, turned by the steering
      const cos = Math.cos(state.steer), sin = Math.sin(state.steer), { ahead, side } = this;
      const fx = ahead.x * cos - side.x * sin, fz = ahead.z * cos - side.z * sin, rx = side.x * cos + ahead.x * sin, rz = side.z * cos + ahead.z * sin;
      const px = fx * tyre.along + rx * tyre.across, pz = fz * tyre.along + rz * tyre.across;
      right += -wz * px + wx * pz;
      along += wx * px + wz * pz;
      ground += tyre.surface * tyre.load;
      weight += tyre.load;
      tyre.speed = this.velocity.length();
      tyreLimits(tyre, this.limits[i]);
      const turn = tyre.speed > 3 ? tyre.angle / tyre.bestAngle : 0, spin = tyre.speed > 1 || Math.abs(wheel.GetAngularVelocity()) > 8 ? tyre.slip / 0.12 : 0;
      state.sliding = Math.hypot(turn, spin) * Math.min(1, tyre.load / (0.4 * tyre.standingLoad));
    }
    this.sidePush = sidePush;
    this.tyresPush.right = right;
    this.tyresPush.along = along;
    this.ground = weight ? Math.min(1, ground / weight) : 0;
  }

  // ── after each step ───────────────────────────────────────────────────────
  after(dt: number) {
    const { x, y, z } = this.velocity, { drift } = this;
    this.read();
    this.driftRate += ((this.drift - drift) / dt - this.driftRate) * 0.2;
    this.push.set(this.velocity.x - x, this.velocity.y - y, this.velocity.z - z).divideScalar(dt);
    this.hardest = Math.max(this.hardest, this.push.length());
  }

  private read() {
    const { body } = this;
    const at = body.GetPosition();
    this.position.set(at.GetX(), at.GetY(), at.GetZ());
    const turn = body.GetRotation();
    this.rotation.set(turn.GetX(), turn.GetY(), turn.GetZ(), turn.GetW());
    const velocity = body.GetLinearVelocity();
    this.velocity.set(velocity.GetX(), velocity.GetY(), velocity.GetZ());
    const spin = body.GetAngularVelocity();
    this.spin.set(spin.GetX(), spin.GetY(), spin.GetZ());
    this.ahead.set(0, 0, 1).applyQuaternion(this.rotation);
    this.up.set(0, 1, 0).applyQuaternion(this.rotation);
    this.side.set(-1, 0, 0).applyQuaternion(this.rotation);
    this.speed = this.velocity.dot(this.ahead);
    this.drift = this.velocity.lengthSq() > 9 ? Math.atan2(this.velocity.dot(this.side), Math.abs(this.speed)) : 0;
    this.rpm = this.controller.GetEngine().GetCurrentRPM();
    this.joltWheels.forEach((wheel, i) => {
      const state = this.wheels[i], axle = i < 2 ? this.spec.front : this.spec.rear;
      state.turning = wheel.GetAngularVelocity();
      state.spin += state.turning * STEP;
      state.steer = wheel.GetSteerAngle();
      state.height = axle.tyreRadius + AXLE_REST - wheel.GetSuspensionLength();
    });
  }

  readonly ahead = new Vector3();
  readonly up = new Vector3();
  /** To the right. */
  readonly side = new Vector3();

  private remember() {
    this.before1.position.copy(this.position);
    this.before1.rotation.copy(this.rotation);
    this.wheels.forEach(({ spin, height, steer }, i) => Object.assign(this.seenWheels[i], { spin, height, steer }));
  }

  /** Where to draw it: between the last two steps. */
  show(position: Vector3, rotation: Quaternion, wheels: { spin: number; height: number; steer: number }[]) {
    const { share } = this.world;
    position.lerpVectors(this.before1.position, this.position, share);
    rotation.slerpQuaternions(this.before1.rotation, this.rotation, share);
    this.wheels.forEach((wheel, i) => {
      const old = this.seenWheels[i];
      wheels[i].spin = old.spin + (wheel.spin - old.spin) * share;
      wheels[i].height = old.height + (wheel.height - old.height) * share;
      wheels[i].steer = old.steer + (wheel.steer - old.steer) * share;
    });
  }

  /** Shifts up in a drag race, where the moment counts. Null when there is no higher gear, or it is shifting still. */
  shiftUp(): ShiftKind | null {
    const { spec, gearbox } = this, kind = gearbox.isShifting ? null : judgeShift(spec, gearbox.gear, this.rpm);
    if (!kind) return null;
    const { seconds, share, lasts } = SHIFTS[kind];
    if (!gearbox.shiftBy(1, this.speed, seconds)) return null;
    this.weak = { share, for: seconds + lasts };
    return kind;
  }

  /** Puts it somewhere, standing or already going at a speed. */
  placeAt(place: Vec, heading: number, speed = 0) {
    const { kit, bodies } = this.world;
    const turn = new kit.Quat(0, Math.sin(heading / 2), 0, Math.cos(heading / 2));
    this.point.Set(place.x, place.y + 0.05, place.z);
    bodies.SetPositionAndRotation(this.id, this.point, turn, kit.EActivation_Activate);
    const none = new kit.Vec3(0, 0, 0);
    bodies.SetLinearAndAngularVelocity(this.id, this.vec(Math.sin(heading) * speed, 0, Math.cos(heading) * speed), none);
    this.joltWheels.forEach((wheel, i) => wheel.SetAngularVelocity(speed / (i < 2 ? this.spec.front : this.spec.rear).tyreRadius));
    this.gearbox.gear = 1;
    this.weak.for = 0;
    this.handling.reset();
    this.wayBefore = heading;
    this.bending = this.turnGoal = 0;
    while (this.gearbox.gear < this.spec.gears.length && this.gearbox.rpmAt(speed) > this.spec.engine.redline * 0.8) this.gearbox.gear++;
    this.controller.GetEngine().SetCurrentRPM(Math.max(this.spec.engine.idle, this.gearbox.rpmAt(speed)));
    [turn, none].forEach((thing) => kit.destroy(thing));
    this.read();
    this.remember();
  }

  dispose() {
    const { system, bodies, kit } = this.world;
    this.world.part(this);
    system.RemoveStepListener(this.listener);
    system.RemoveConstraint(this.constraint);
    bodies.RemoveBody(this.id);
    bodies.DestroyBody(this.id);
    [this.listener, this.callbacks, this.tyreCallbacks, this.force, this.point].forEach((thing) => kit.destroy(thing));
  }
}
