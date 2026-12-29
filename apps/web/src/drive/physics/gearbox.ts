// Gears and clutch. The engine itself is Jolt's; this decides which gear is in and how firmly the clutch holds.

import type { CarSpec } from "../rules/cars.ts";

const RPM = 60 / (2 * Math.PI);

export interface GearWish {
  /** The gas and brake that the driver wants, from 0 to 1. */
  gas: number;
  brake: number;
  speed: number;
  isManual: boolean;
  isSporty: boolean;
}

export class Gearbox {
  readonly spec: CarSpec;
  /** -1 is reverse. */
  gear = 1;
  private shiftingFor = 0;
  /** How long this shift takes. */
  shiftSeconds = 0.1;
  private sinceShift = 1;

  constructor(spec: CarSpec) {
    this.spec = spec;
  }

  get isShifting(): boolean {
    return this.shiftingFor > 0;
  }

  /** From the clutch to the wheels. */
  ratio(gear = this.gear): number {
    return (gear < 0 ? this.spec.reverse : this.spec.gears[gear - 1]) * this.spec.finalDrive;
  }

  /** Where the engine would be in this gear at this speed. */
  rpmAt(speed: number, gear = this.gear): number {
    return (Math.abs(speed) / this.spec.rear.tyreRadius) * this.ratio(gear) * RPM;
  }

  shiftTo(gear: number, seconds = this.spec.shiftTime) {
    if (gear === this.gear) return;
    this.gear = gear;
    this.shiftingFor = this.shiftSeconds = seconds;
    this.sinceShift = 0;
  }

  /** A driver who shifts by hand. False if the engine would break. */
  shiftBy(step: number, speed: number, seconds = this.spec.shiftTime): boolean {
    const next = this.gear + step;
    if (this.gear < 0 || next < 1 || next > this.spec.gears.length || this.rpmAt(speed, next) > this.spec.engine.redline + 150) return false;
    this.shiftTo(next, seconds);
    return true;
  }

  update(dt: number, { gas, brake, speed, isManual, isSporty }: GearWish) {
    this.shiftingFor = Math.max(0, this.shiftingFor - dt);
    this.sinceShift += dt;
    if (this.gear < 0 || isManual || this.isShifting) return;
    const { redline } = this.spec.engine;
    const { gears } = this.spec;
    const now = this.rpmAt(speed);
    const up = gas > 0.85 ? redline - 120 : (isSporty ? 3200 : 2100) + (redline - 700 - (isSporty ? 3200 : 2100)) * gas ** 1.3;
    const wait = gas < 0.1 ? 0.9 : 0.25;
    if (this.gear < gears.length && now > up && brake < 0.1 && this.sinceShift > wait) return this.shiftTo(this.gear + 1);
    if (this.gear === 1 || this.sinceShift < 0.18) return;
    const down = Math.max(1250 + (redline * 0.8 - 1250) * gas ** 1.6, brake > 0.35 ? redline * (0.45 + 0.35 * brake) : 0);
    if (this.rpmAt(speed, this.gear - 1) < Math.min(down, up * 0.92)) this.shiftTo(this.gear - 1);
  }
}

/**
 * How firmly the clutch holds, in newton metres for each radian a second that both sides differ.
 * While the car starts, it lets the engine turn faster than the wheels and passes on what it gives.
 */
export function clutchGrip(engine: number, wheels: number, wanted: number, torque: number, inertia: number): number {
  const FIRM = 60;
  const gap = engine - wheels;
  if (wheels > wanted * 0.97 || gap < 1) return FIRM;
  const passes = torque + (inertia * (engine - wanted)) / 0.12;
  return Math.max(0, Math.min(FIRM, passes / gap));
}
