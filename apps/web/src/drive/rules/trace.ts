// A drive as a list of places, ten a second: what a ghost car follows. It is kept and sent as a text.

const EVERY = 0.1; // seconds
const NUMBERS = 8; // for each place: x, y, z, four of the direction, and the steering
/** So that everything fits into whole numbers up to 32767. */
const SHARES = [30, 100, 30, 32767, 32767, 32767, 32767, 10000];
export const LONGEST_TRACE = 400; // seconds

export interface Pose { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number; steer: number }
const KEYS = ["x", "y", "z", "qx", "qy", "qz", "qw", "steer"] as const;

/** Between two poses, the shorter way round. */
function mixPose(a: Pose, b: Pose, t: number): Pose {
  const side = a.qx * b.qx + a.qy * b.qy + a.qz * b.qz + a.qw * b.qw < 0 ? -1 : 1;
  const mixed = Object.fromEntries(KEYS.map((key) => [key, a[key] + (b[key] * (key[0] === "q" ? side : 1) - a[key]) * t])) as unknown as Pose;
  const long = Math.hypot(mixed.qx, mixed.qy, mixed.qz, mixed.qw) || 1;
  for (const key of ["qx", "qy", "qz", "qw"] as const) mixed[key] /= long;
  return mixed;
}

/** Writes down where the car is. */
export class TraceRecorder {
  private numbers: number[] = [];
  private last: { at: number; pose: Pose } | null = null;

  /** at: seconds since the start. */
  add(at: number, pose: Pose) {
    const { last } = this;
    for (let due = (this.numbers.length / NUMBERS) * EVERY; due <= at && due <= LONGEST_TRACE; due += EVERY) {
      const share = last && at > last.at ? Math.max(0, (due - last.at) / (at - last.at)) : 1;
      const here = last ? mixPose(last.pose, pose, share) : pose;
      KEYS.forEach((key, i) => this.numbers.push(Math.max(-32767, Math.min(32767, Math.round(here[key] * SHARES[i])))));
    }
    this.last = { at, pose: { ...pose } };
  }

  /** Starts again from here. */
  clear() {
    this.numbers = [];
    this.last = null;
  }

  pack(): string {
    const bytes = new Uint8Array(new Int16Array(this.numbers).buffer);
    let text = "";
    for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
    return btoa(text);
  }
}

export class Trace {
  private readonly numbers: Int16Array;

  private constructor(numbers: Int16Array) {
    this.numbers = numbers;
  }

  /** Null when it isn't one, or doesn't last as long as it says. */
  static read(text: unknown, seconds: number): Trace | null {
    if (typeof text !== "string" || text.length > (LONGEST_TRACE / EVERY) * NUMBERS * 3) return null;
    let raw: string;
    try {
      raw = atob(text);
    } catch {
      return null;
    }
    const count = raw.length / 2 / NUMBERS;
    if (!Number.isInteger(count) || count < 2 || Math.abs((count - 1) * EVERY - seconds) > 0.5) return null;
    const bytes = Uint8Array.from(raw, (letter) => letter.charCodeAt(0));
    const trace = new Trace(new Int16Array(bytes.buffer));
    for (let i = 0; i < count; i++) {
      const { qx, qy, qz, qw } = trace.pose(i);
      if (Math.abs(Math.hypot(qx, qy, qz, qw) - 1) > 0.02) return null;
    }
    return trace;
  }

  get count(): number {
    return this.numbers.length / NUMBERS;
  }

  private pose(i: number): Pose {
    return Object.fromEntries(KEYS.map((key, k) => [key, this.numbers[i * NUMBERS + k] / SHARES[k]])) as unknown as Pose;
  }

  /** Where it was after these seconds, or null before its start and after its end. */
  at(seconds: number): Pose | null {
    const place = seconds / EVERY, i = Math.floor(place);
    if (place < 0 || i >= this.count - 1) return null;
    return mixPose(this.pose(i), this.pose(i + 1), place - i);
  }

  /** The time at which it had come this far, as a function. metresAt tells how far a place is from the start. */
  timeAt(metresAt: (x: number, z: number) => number | null): (metres: number) => number | null {
    const metres: number[] = [];
    for (let i = 0; i < this.count; i++) {
      const { x, z } = this.pose(i), before = metres[i - 1] ?? 0, far = metresAt(x, z);
      // Around the line, the last place may count as the first of the next lap, and the other way round
      const isSensible = far !== null && far >= before && far < before + 40;
      metres.push(i === 0 ? 0 : isSensible ? far : before);
    }
    let i = 0;
    return (wanted) => {
      if (wanted < 0 || wanted > metres[metres.length - 1]) return null;
      while (i > 0 && metres[i] > wanted) i--;
      while (i < metres.length - 2 && metres[i + 1] < wanted) i++;
      return (i + (wanted - metres[i]) / Math.max(1e-6, metres[i + 1] - metres[i])) * EVERY;
    };
  }
}
