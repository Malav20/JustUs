// How the car answers the driver: which way its path bends, and how far its tail hangs out. The tyres do
// what tyres do; this says what they should add up to, and CarBody makes up what is missing. The rules are
// those of arcade racing games with real cars in them:
//   - steering bends the path at once, and holds it there
//   - the handbrake tightens a bend. It never makes the car slide straight on
//   - in a drift the steering sets the angle and the gas keeps it going; let go, and the car straightens up
//   - slowly, the handbrake or full gas with the wheel all the way round turns the car on the spot
//
// Only numbers, no physics engine. Everything is positive to the right, in radians and seconds.

import type { CarSpec } from "../rules/cars.ts";

export type Help = "easy" | "sport" | "off";

const DEGREE = Math.PI / 180;
const clamp = (x: number, from: number, to: number) => Math.max(from, Math.min(to, x));
const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

/** idle: how far the tail hangs out on the gas with straight wheels. full: with the wheel all the way into the
 * bend. pulled: the same with the handbrake on. firm: how hard the car is turned there, in radians/s². */
const DRIFTS: Record<Help, { idle: number; full: number; pulled: number; power: number; firm: number }> = {
  easy: { idle: 4 * DEGREE, full: 24 * DEGREE, pulled: 28 * DEGREE, power: 14 * DEGREE, firm: 9 },
  sport: { idle: 6 * DEGREE, full: 34 * DEGREE, pulled: 40 * DEGREE, power: 26 * DEGREE, firm: 9 },
  off: { idle: 12 * DEGREE, full: 42 * DEGREE, pulled: 50 * DEGREE, power: 34 * DEGREE, firm: 6 },
};

/** From this speed on (m/s) the car holds more in bends than its tyres alone would, and at so many m/s more by
 * the whole share: like the wings and fins of a racing car, but without squeezing the springs. Real road cars
 * don't have it. Without it, fast bends feel as if the car hardly turned. */
const FAST = { from: 14, over: 42, share: 1.3 };
/** Slowly it holds a little more too, so that it can turn round on the road. */
const SLOW_SHARE = 0.3;
/** How much more than its tyres it holds. */
export const moreAt = (speed: number) => Math.max(SLOW_SHARE * Math.min(1, speed / 6), FAST.share * Math.min(1, (speed - FAST.from) / FAST.over));
/** What presses the car on the road, in m/s²: its weight and, at speed, the wings. */
export const pressAt = (spec: CarSpec, speed: number) => 9.81 - (1.2 * speed * speed * (spec.liftFront + spec.liftRear)) / spec.mass;
/** The most that its way can bend, in m/s² to the side. */
export const mostSide = (spec: CarSpec, speed: number) => pressAt(spec, speed) * spec.front.gripAcross * (1 + moreAt(speed)) * 0.93;

const GRIPPED = 3 * DEGREE; // the tail in an ordinary fast bend: just enough to see that the car turns in
/** Below this speed (m/s), handbrake and full wheel swing the car right round, at so many radians a second.
 * It goes on turning for a moment after the handbrake is let go, until it points where it should. */
const SWING = { below: 17, turning: 2.9, catching: 0.6 };
/** Full gas and full wheel, slowly: the rear wheels spin and the car turns round its nose. */
const POWER = { from: 2.5, below: 17, after: 0.15, firm: 13 };

export interface Wishes { steer: number; gas: number; brake: number; handbrake: number }
export interface Moving {
  /** Metres a second: to the front, and whichever way it goes. */
  speed: number;
  goes: number;
  /** How far the car points into the bend from where it goes: positive when it points further right. */
  tail: number;
  /** How fast its way bends. */
  bending: number;
  isOnRoad: boolean;
}

export class Handling {
  /** 0 when the tyres roll, 1 when the rear slides because the driver wants it. */
  slide = 0;
  /** The way of a wanted slide: 1 right, -1 left, 0 none. */
  to = 0;
  isSwinging = false;
  /** The wheels spin at walking pace, with the wheel all the way round. */
  isPowered = false;
  /** How fast the car should turn now, and how hard it may be turned for that. */
  turn = 0;
  firm = 0;
  /** How much its way should bend, as a share of the most it can hold. */
  path = 0;
  private slideFor = 0;
  private lockedFor = 0;
  private caught = Infinity;
  private leaning = 0;

  reset() {
    this.slide = this.to = this.turn = this.path = this.slideFor = this.lockedFor = this.leaning = 0;
    this.isSwinging = this.isPowered = false;
    this.caught = Infinity;
  }

  update(dt: number, { steer, gas, brake, handbrake }: Wishes, { speed, goes, tail, bending, isOnRoad }: Moving, help: Help) {
    const drift = DRIFTS[help], isPulled = handbrake > 0.3;
    this.firm = drift.firm;

    // ── right round ─────────────────────────────────────────────────────────
    const isHeld = isPulled && Math.abs(steer) > 0.75 && isOnRoad;
    this.isSwinging = isHeld && goes > 1.5 && (this.isSwinging || (goes < SWING.below && speed > 3));
    this.caught = this.isSwinging ? 0 : this.caught + dt;
    if (this.caught < SWING.catching && isOnRoad) {
      this.slide = 1;
      this.to = this.slideFor = this.path = 0;
      this.isPowered = false;
      this.turn = this.isSwinging ? Math.sign(steer) * SWING.turning : steer * 0.8;
      return;
    }

    // ── where a slide begins, changes sides and ends ────────────────────────
    const isLocked = Math.abs(steer) > 0.85 && gas > 0.6 && speed > POWER.from && speed < POWER.below;
    this.lockedFor = isLocked ? this.lockedFor + dt : 0;
    if (isPulled && speed > 7 && !this.to && Math.abs(steer) > 0.12) this.to = Math.sign(steer);
    if (!this.to && this.lockedFor > POWER.after) { this.to = Math.sign(steer); this.isPowered = true; }
    const into = steer * this.to, out = tail * this.to;
    if (this.to) {
      this.slideFor += dt;
      const hasEnded = !isPulled && this.slideFor > 0.35 && out < 7 * DEGREE && into < 0.25;
      if (into < -0.5 && out < 10 * DEGREE && this.slideFor > 0.3 && gas > 0.4 && speed > 9) { this.to = -this.to; this.slideFor = 0; }
      else if (!isOnRoad || speed < 2 || hasEnded || (!isPulled && (brake > 0.3 || (gas < 0.1 && out < 12 * DEGREE)))) this.to = 0;
    } else this.slideFor = 0;
    if (!this.to || isPulled || speed > POWER.below + 3) this.isPowered = false;
    const isLoose = this.to !== 0 || (isPulled && speed > 7);
    this.slide += clamp((isLoose ? 1 : 0) - this.slide, -dt / 0.3, dt / 0.07);

    // ── the angle and the path that it should have now ──────────────────────
    const side = this.to, on = steer * side;
    if (this.isPowered) this.firm = POWER.firm;
    let angle = 0, path = steer;
    if (side) {
      const keeps = isPulled ? 1 : clamp(gas * 1.6, 0, 1), most = isPulled ? drift.pulled : this.isPowered ? drift.power : drift.full;
      const least = isPulled ? most * 0.45 : drift.idle;
      angle = side * Math.max(0, on > 0 ? least + (most - least) * on ** 0.8 : least * (1 + on * 2.5)) * keeps * clamp(1.25 - speed / 95, 0.6, 1);
      // Gas alone keeps the bend going a little; steering against it opens it up
      path = side * (on > 0 ? 0.3 * keeps + (1 - 0.3 * keeps) * on : 0.3 * keeps + 0.9 * on);
    }
    this.leaning += ((side ? angle : steer * GRIPPED * smooth((speed - 8) / 14)) - this.leaning) * Math.min(1, dt / (side ? 0.12 : 0.1));
    this.path = path;
    this.turn = bending + clamp((this.leaning - tail) * (side ? 4.2 : 5), -2.2, 2.2);
  }
}
