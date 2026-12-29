// What a tyre can hold. Numbers only, so that it can be tested by itself.

const SPIN_SLIP = 0.12; // from here on, a wheel that turns too fast or too slowly loses grip
const SLIDING = 0.84; // what is left when it only slides
const LOAD_LOSS = 0.1; // a tyre with twice the load holds less than twice as much

export interface TyreInput {
  /** Newton on the road, now and when the car stands. */
  load: number;
  standingLoad: number;
  gripAlong: number;
  gripAcross: number;
  /** The angle of best grip, in radians. */
  bestAngle: number;
  /** The share the surface leaves. */
  surface: number;
  /** How much faster or slower the wheel turns than the road goes by, as a share. */
  slip: number;
  /** Between where the wheel points and where it goes, in radians. */
  angle: number;
  /** What it held in the last step, in newton. */
  along: number;
  across: number;
  speed: number;
}

export interface TyreLimits {
  /** For each newton of load. */
  along: number;
  across: number;
  /** Newton that the tyre could still give along its direction, for ABS and traction control. */
  free: number;
  /** The same if it held nothing across. */
  whole: number;
}

/** More with the angle up to the best one, and then slowly less. */
export function angleShare(x: number): number {
  if (x <= 1) return x * (1.5 - 0.5 * x * x);
  return 1 - (1 - SLIDING) * Math.min(1, (x - 1) / 3.5);
}

export function tyreLimits(t: TyreInput, out: TyreLimits): TyreLimits {
  const worn = Math.max(0.55, Math.min(1.12, 1 - LOAD_LOSS * (t.load / t.standingLoad - 1))) * t.surface;
  const along = t.gripAlong * worn, across = t.gripAcross * worn;
  const alongUsed = Math.min(1, Math.abs(t.along) / Math.max(1, along * t.load)), acrossUsed = Math.min(1, Math.abs(t.across) / Math.max(1, across * t.load));
  const spin = Math.abs(t.slip) / SPIN_SLIP, turn = Math.abs(t.angle) / t.bestAngle;
  // Rolling: what it holds in one direction is missing in the other
  const left = Math.sqrt(Math.max(0.12, 1 - 0.88 * acrossUsed * acrossUsed));
  // Slowly, the angle means nothing: a standing car must not slip down the hill
  const slow = Math.max(0, 1 - t.speed / 3);
  let x = along * left;
  let y = across * Math.max(slow, angleShare(turn)) * Math.sqrt(Math.max(0.05, 1 - 0.95 * alongUsed * alongUsed));
  if (spin > 1) {
    // Spinning or locked: it pushes against the way it slides, whichever that is
    const all = Math.hypot(spin, turn), isSliding = Math.min(1, spin - 1);
    const loss = 1 - (1 - SLIDING) * Math.min(1, (spin - 1) / 4);
    x += (along * loss * (spin / all) - x) * isSliding;
    y += (across * Math.max(slow, (SLIDING * turn) / all) - y) * isSliding;
  }
  out.along = x;
  out.across = y;
  out.free = along * left * t.load;
  out.whole = along * t.load;
  return out;
}
