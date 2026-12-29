// The steering wheel on the screen: how far it is turned, and how much the car steers for that.

/** How far the picture of the wheel turns to each side, in degrees. */
export const MOST_TURN = 270;
/** Degrees for all of the steering: slowly, and from "fast" (m/s) on. */
const FULL = { slow: 130, quick: 85, from: 6, fast: 22 };

export interface WheelTurn {
  /** Degrees that the wheel is turned, to the right. */
  turn: number;
  /** From -1 to 1. */
  steer: number;
}

/** Fast, a small turn is enough. Slowly, there is more room to be exact. */
export function fullTurn(speed: number): number {
  const share = Math.max(0, Math.min(1, (Math.abs(speed) - FULL.from) / (FULL.fast - FULL.from)));
  return FULL.slow + (FULL.quick - FULL.slow) * share;
}

/** The thumb went on by some degrees. The wheel may turn further than the steering needs, and turning back still
 * works at once: both come back to the middle together. */
export function turnWheel({ turn, steer }: WheelTurn, by: number, speed: number): WheelTurn {
  const next = Math.max(-1, Math.min(1, steer + by / fullTurn(speed)));
  if (steer && by * steer < 0) {
    // On the way back. Past the middle, the wheel starts at zero on the other side
    return next * steer > 0 ? { turn: turn * (next / steer), steer: next } : { turn: next * fullTurn(speed), steer: next };
  }
  return { turn: Math.max(-MOST_TURN, Math.min(MOST_TURN, turn + by)), steer: next };
}
