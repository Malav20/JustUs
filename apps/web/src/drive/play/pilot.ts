// A computer driver. It sits in a real car and only has what a player has: wheel, pedals and eyes. It follows
// the racing line, brakes before bends, keeps out of others and overtakes where there is room.

import type { CarBody } from "../physics/car.ts";
import { mostSide } from "../physics/handling.ts";
import type { CarSpec } from "../rules/cars.ts";
import type { Strength } from "../rules/race.ts";
import type { Road } from "../rules/roads.ts";
import { speedsFor, type RacingLine } from "../rules/racing-line.ts";
import type { Stepping } from "../physics/world.ts";

/** Something on the road that it has to look out for. */
export interface Neighbour { x: number; z: number; vx: number; vz: number }

/** bend: the share of what the car holds that it dares to use. brake: m/s². top: m/s. late: seconds until it reacts
 * to the start. */
const SKILLS: Record<Strength, { bend: number; brake: number; gas: number; top: number; late: number }> = {
  easy: { bend: 0.36, brake: 6, gas: 0.62, top: 52, late: 0.7 },
  medium: { bend: 0.52, brake: 9, gas: 0.85, top: 68, late: 0.4 },
  hard: { bend: 0.82, brake: 13, gas: 1, top: 95, late: 0.2 },
};
const THINK_EVERY = 4; // steps of the physics
const SIDE = 2.6; // metres between the middles of two cars that drive side by side
const STUCK_S = 2.5;

export class Pilot implements Stepping {
  body: CarBody | null = null;
  /** Null: it waits on the grid. Otherwise seconds since the start. */
  sinceStart: number | null = null;
  /** After the race it rolls on slowly. */
  hasFinished = false;
  neighbours: () => Iterable<Neighbour> = () => [];
  /** It is stuck, or lies on its roof: somebody puts it back on the road. */
  onStuck: (along: number) => void = () => {};
  private readonly road: Road;
  private readonly line: RacingLine;
  private readonly speeds: Float64Array;
  private readonly late: number;
  private readonly gas: number;
  private steps = 0;
  /** How far beside its line it drives now, to get past somebody. */
  private aside = 0;
  private asideGoal = 0;
  private stuckFor = 0;
  private lastAlong = 0;

  /** character: from 0 to 1, so that no two drive alike. */
  constructor(road: Road, line: RacingLine, spec: CarSpec, strength: Strength, character: number) {
    this.road = road;
    this.line = line;
    const skill = SKILLS[strength], own = 0.965 + character * 0.07;
    this.gas = Math.min(1, skill.gas * own);
    this.late = skill.late * (0.7 + character * 0.6);
    this.speeds = speedsFor(road, line, (speed) => mostSide(spec, speed) * skill.bend * own, (speed) => skill.brake * own * (0.8 + speed / 150), skill.top * own);
  }

  before(dt: number) {
    if (this.sinceStart !== null) this.sinceStart += dt;
    if (this.body && this.steps++ % THINK_EVERY === 0) this.think(this.body, dt * THINK_EVERY);
  }
  after() {}

  private think(body: CarBody, dt: number) {
    const { road, line } = this, { controls } = body;
    controls.isManual = false;
    controls.help = "sport";
    if (this.sinceStart === null || this.sinceStart < this.late) {
      Object.assign(controls, { gas: this.sinceStart === null ? 0 : 0.6, brake: 0, handbrake: 1, steer: 0 });
      return;
    }
    const { x, z } = body.position, spot = road.find(x, z);
    if (!spot) return this.onStuck(this.lastAlong);
    this.lastAlong = spot.along;
    const speed = Math.max(0, body.speed), at = (metres: number) => road.step(Math.round((spot.along + metres) / road.spacing), 0);
    const here = at(0), wayX = Math.sin(road.heading[here]), wayZ = Math.cos(road.heading[here]);
    const isAgainst = body.ahead.x * wayX + body.ahead.z * wayZ < -0.2;
    this.stuckFor = speed < 1.5 || body.up.y < 0.4 || isAgainst ? this.stuckFor + dt : 0;
    if (this.stuckFor > STUCK_S) {
      this.stuckFor = 0;
      return this.onStuck(spot.along);
    }

    // ── the others ──────────────────────────────────────────────────────────
    let limit = Infinity, goal = 0, nearest = Infinity;
    const room = spot.half - 1.5, own = spot.across;
    for (const other of this.neighbours()) {
      const dx = other.x - x, dz = other.z - z;
      if (dx * dx + dz * dz > 70 * 70) continue;
      const there = road.find(other.x, other.z);
      if (!there) continue;
      let gap = there.along - spot.along;
      if (gap > road.length / 2) gap -= road.length;
      if (gap < -road.length / 2) gap += road.length;
      const theirs = other.vx * wayX + other.vz * wayZ, closing = speed - theirs, beside = there.across - own;
      if (gap < -5.5 || gap > 8 + Math.max(0, closing) * 2.2 + speed * 0.35) continue;
      if (Math.abs(gap) < 5.5) {
        // Side by side: keep the distance
        if (Math.abs(beside) < SIDE + 0.6 && Math.abs(gap) < nearest) { nearest = Math.abs(gap); goal = there.across - Math.sign(beside || 1) * SIDE - line.across[here]; }
        continue;
      }
      if (gap > nearest || theirs > speed + 3) continue;
      nearest = gap;
      // Past it on the side with more room, and on the side where it is already if that works
      const left = there.across - SIDE, right = there.across + SIDE, fitsLeft = left > -room, fitsRight = right < room;
      const isLeft = fitsLeft && (!fitsRight || Math.abs(left - own) < Math.abs(right - own));
      if (fitsLeft || fitsRight) goal = (isLeft ? left : right) - line.across[at(gap)];
      if (Math.abs(beside) < 2.1) limit = Math.min(limit, Math.max(theirs - 0.5, Math.sqrt(Math.max(0, theirs * theirs + 2 * 9 * (gap - 6.5)))));
    }
    this.asideGoal = goal;
    this.aside += Math.max(-3.4 * dt, Math.min(3.4 * dt, this.asideGoal - this.aside));

    // ── wheel and pedals ────────────────────────────────────────────────────
    const far = 6 + speed * 0.42, i = at(far), wide = road.half[i] - 1.6;
    const to = road.at(spot.along + far, Math.max(-wide, Math.min(wide, line.across[i] + this.aside)));
    const off = Math.atan2(to.x - x, to.z - z) - Math.atan2(body.velocity.x * 0.6 + body.ahead.x * Math.max(4, speed) * 0.4, body.velocity.z * 0.6 + body.ahead.z * Math.max(4, speed) * 0.4);
    // The bend that leads there, as a share of the tightest one the car can drive at this speed
    const bend = (2 * Math.sin(Math.atan2(Math.sin(off), Math.cos(off)))) / far, tightest = Math.min(mostSide(body.spec, speed) / Math.max(9, speed * speed), 0.25);
    const wanted = this.hasFinished ? Math.min(24, this.speeds[at(2)]) : this.speeds[at(speed * 0.06)];
    // Off its line the bends are tighter
    const target = Math.min(limit, wanted * (1 - Math.min(0.1, Math.abs(this.aside) * 0.018))), over = speed - target;
    controls.steer = Math.max(-1, Math.min(1, -bend / tightest));
    controls.handbrake = 0;
    controls.gas = over > 0 ? 0 : Math.min(this.gas, 0.25 - over * 0.5);
    controls.brake = over > 0.7 ? Math.min(1, (over - 0.4) * 0.4) : 0;
  }
}
