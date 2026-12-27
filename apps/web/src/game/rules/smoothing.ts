// Makes another player's animal move evenly, although news of it comes late, in bursts, out of
// order, or not at all. It is shown a moment in the past, between two things that are known.

export interface Snapshot {
  /** By the sender's clock, in milliseconds. */
  t: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
}

export const SHOWN_LATE_MS = 120;
const GUESS_MS = 220; // how long to go on in the same direction without news
const KEEP_MS = 1500;
const LEAP_METRES = 7;

const turnBetween = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Smoother<T extends Snapshot> {
  private readonly known: T[] = [];
  /** The two clocks' difference, plus the shortest delay so far. */
  private offset = Infinity;

  add(snapshot: T, now: number) {
    const late = now - snapshot.t;
    // A bit is added back each time, or one lucky fast packet would count for ever
    this.offset = Math.min(this.offset + 0.4, late);
    const { known } = this;
    let i = known.length;
    while (i > 0 && known[i - 1].t > snapshot.t) i--;
    if (known[i - 1]?.t === snapshot.t) return;
    known.splice(i, 0, snapshot);
    const newest = known[known.length - 1].t;
    while (known.length > 2 && known[0].t < newest - KEEP_MS) known.shift();
  }

  /** Where to draw it now, or null before anything is known. */
  at(now: number): T | null {
    const { known } = this;
    if (!known.length) return null;
    const t = now - this.offset - SHOWN_LATE_MS;
    const next = known.findIndex((snapshot) => snapshot.t > t);
    if (next === 0) return known[0];
    if (next > 0) {
      const [a, b] = [known[next - 1], known[next]];
      if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > LEAP_METRES) return b; // it was put somewhere else
      const share = (t - a.t) / (b.t - a.t);
      const mix = (from: number, to: number) => from + (to - from) * share;
      return {
        ...(share < 0.5 ? a : b),
        x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), speed: mix(a.speed, b.speed),
        heading: a.heading + turnBetween(a.heading, b.heading) * share,
      };
    }
    const last = known[known.length - 1];
    const ahead = Math.min(GUESS_MS, t - last.t) / 1000;
    return {
      ...last,
      x: last.x + Math.sin(last.heading) * last.speed * ahead,
      z: last.z + Math.cos(last.heading) * last.speed * ahead,
      // Without news for longer, it stands still
      speed: t - last.t > GUESS_MS * 2 ? 0 : last.speed,
    };
  }
}
