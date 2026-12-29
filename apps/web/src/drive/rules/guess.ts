// Where the other car is now. Its news are up to a fifth of a second old, and at 200 km/h that is ten
// metres. So its movement is carried on up to now, and every correction is blended in.

import type { CarState } from "./messages.ts";

const KEEP_PINGS = 10;
const LONGEST_S = 0.45; // carried on for this long without news
const BLEND_S = 0.11;
const LEAP_M = 9; // further than this it was put somewhere else

/** How far the other device's clock is ahead of mine, from questions and answers. */
export class ClockGap {
  private readonly tries: { trip: number; ahead: number }[] = [];
  /** Before the first answer: from the news themselves, which came at least this late. */
  private rough = -Infinity;

  /** askedAt and now by my clock, theirs by the other. */
  answer(askedAt: number, theirs: number, now: number) {
    const trip = now - askedAt;
    if (trip < 0 || trip > 5000) return;
    this.tries.push({ trip, ahead: theirs - (askedAt + now) / 2 });
    if (this.tries.length > KEEP_PINGS) this.tries.shift();
  }

  hear(theirs: number, now: number) {
    this.rough = Math.max(this.rough - 0.2, theirs - now);
  }

  get ahead(): number {
    if (!this.tries.length) return this.rough + 50; // half a usual trip
    // The quickest trip tells it best
    return this.tries.reduce((best, one) => (one.trip < best.trip ? one : best)).ahead;
  }

  get trip(): number {
    return this.tries.length ? Math.min(...this.tries.map(({ trip }) => trip)) : 100;
  }
}

export interface Motion {
  x: number; y: number; z: number;
  qx: number; qy: number; qz: number; qw: number;
  vx: number; vy: number; vz: number;
  wx: number; wy: number; wz: number;
}

/** The state some seconds later, if it goes on turning and speeding up as it does. */
function carryOn(s: CarState, ax: number, az: number, seconds: number): Motion {
  const t = Math.max(0, seconds);
  // Turning: the way it goes turns along, so it drives a bend rather than straight on
  const half = (s.wy * t) / 2, cos = Math.cos(half), sin = Math.sin(half);
  const mx = s.vx + (ax * t) / 2, mz = s.vz + (az * t) / 2;
  const x = s.x + (mx * cos + mz * sin) * t, z = s.z + (mz * cos - mx * sin) * t;
  const ex = s.vx + ax * t, ez = s.vz + az * t, c2 = Math.cos(half * 2), s2 = Math.sin(half * 2);
  const spin = Math.hypot(s.wx, s.wy, s.wz), angle = (spin * t) / 2, share = spin > 1e-6 ? Math.sin(angle) / spin : t / 2;
  const [rx, ry, rz, rw] = [s.wx * share, s.wy * share, s.wz * share, Math.cos(angle)];
  return {
    x, y: s.y + s.vy * t, z,
    qx: rw * s.qx + rx * s.qw + ry * s.qz - rz * s.qy,
    qy: rw * s.qy - rx * s.qz + ry * s.qw + rz * s.qx,
    qz: rw * s.qz + rx * s.qy - ry * s.qx + rz * s.qw,
    qw: rw * s.qw - rx * s.qx - ry * s.qy - rz * s.qz,
    vx: ex * c2 + ez * s2, vy: s.vy, vz: ez * c2 - ex * s2,
    wx: s.wx, wy: s.wy, wz: s.wz,
  };
}

export class Guess {
  readonly clock: ClockGap;
  /** The newest news. */
  last: CarState | null = null;
  private ax = 0;
  private az = 0;
  /** What was shown minus what is right, at the time of the last news. It fades. */
  private readonly off = { x: 0, y: 0, z: 0 };
  private offAt = 0;

  /** clock: of the device that sends the news, if it is known already. */
  constructor(clock = new ClockGap()) {
    this.clock = clock;
  }

  /** now by my clock, in milliseconds. False when it is older than what is known. */
  add(state: CarState, now: number): boolean {
    this.clock.hear(state.t, now);
    const { last } = this;
    if (last && state.t <= last.t) return false;
    const shown = this.at(now);
    if (last) {
      const dt = (state.t - last.t) / 1000;
      if (dt < 0.4) {
        // Speeding up, without the turn, which is counted already
        const turn = last.wy * dt, cos = Math.cos(turn), sin = Math.sin(turn);
        const ax = (state.vx - (last.vx * cos + last.vz * sin)) / dt, az = (state.vz - (last.vz * cos - last.vx * sin)) / dt;
        const size = Math.hypot(ax, az), limit = size > 14 ? 0 : 1; // more than that is a crash, and doesn't go on
        this.ax += (ax * limit - this.ax) * 0.5;
        this.az += (az * limit - this.az) * 0.5;
      } else this.ax = this.az = 0;
    }
    this.last = state;
    Object.assign(this.off, { x: 0, y: 0, z: 0 });
    const right = this.at(now);
    if (shown && right) {
      const off = { x: shown.x - right.x, y: shown.y - right.y, z: shown.z - right.z };
      if (Math.hypot(off.x, off.y, off.z) < LEAP_M) Object.assign(this.off, off);
    }
    this.offAt = now;
    return true;
  }

  /** Seconds since the newest news were sent. */
  age(now: number): number {
    return this.last ? (now + this.clock.ahead - this.last.t) / 1000 : Infinity;
  }

  /** Where it is, how it points and how it moves at this moment of my clock. */
  at(now: number): Motion | null {
    const { last, off } = this;
    if (!last) return null;
    const age = this.age(now);
    const motion = carryOn(last, this.ax, this.az, Math.min(age, LONGEST_S));
    if (age > LONGEST_S) motion.vx = motion.vy = motion.vz = motion.wx = motion.wy = motion.wz = 0;
    const share = Math.exp(-Math.max(0, now - this.offAt) / 1000 / BLEND_S);
    motion.x += off.x * share;
    motion.y += off.y * share;
    motion.z += off.z * share;
    return motion;
  }
}
