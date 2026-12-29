// Counts laps. A car has to go all the way round: what it gains by leaving the track doesn't count.

import type { Road } from "./roads.ts";

/** Metres from the middle of the car to the edge of the road, from which on all four wheels are off it. */
const ALL_OFF = 2.1;
/** Metres gained beside the track that make it a shortcut. */
const CUT = 15;

export type LapEvent =
  /** The line was crossed at this moment. lap: the one that ended, or 0 when the first one begins. */
  | { type: "line"; lap: number; at: number; seconds: number; isClean: boolean }
  /** All four wheels are off the track: this lap won't count. */
  | { type: "wide" }
  /** The way beside the track was much shorter. */
  | { type: "cut" };

export class LapTimer {
  /** Laps begun. 0 before the line is crossed for the first time. */
  lap = 0;
  /** When this lap began. */
  began = 0;
  isClean = true;
  /** Where the car was last on the track, in metres from the line. */
  lastGood = 0;
  private along: number | null = null;
  private round = -1;
  private x = 0;
  private z = 0;
  private at = 0;
  /** What it gained since it left the track. */
  private gain = 0;
  private readonly road: Road;
  readonly line: number;

  /** line: where the start line crosses the road, in metres along it. */
  constructor(road: Road, line: number) {
    this.road = road;
    this.line = line;
  }

  /** Metres since the line was crossed for the first time. Negative before. */
  get distance(): number {
    return this.round * this.road.length + (this.along ?? this.lastGood);
  }

  /** Metres since the line, in this lap. */
  get inLap(): number {
    return this.along ?? this.lastGood;
  }

  private place(x: number, z: number): { along: number; out: number } | null {
    const spot = this.road.find(x, z), { length } = this.road;
    return spot && { along: (((spot.along - this.line) % length) + length) % length, out: Math.abs(spot.across) - spot.half };
  }

  /** Someone put the car here. Its lap goes on, but doesn't count. */
  moveTo(x: number, z: number) {
    const place = this.place(x, z);
    if (place && this.along !== null) {
      // Back over the line, or put down in front of it
      const step = this.stepTo(place.along);
      if (this.along + step < 0) this.round--;
      else if (this.along + step >= this.road.length) this.round++;
    }
    if (place) this.along = this.lastGood = place.along;
    [this.x, this.z, this.gain] = [x, z, 0];
    this.isClean = false;
  }

  private stepTo(along: number): number {
    const { length } = this.road, step = along - (this.along ?? along);
    return step > length / 2 ? step - length : step < -length / 2 ? step + length : step;
  }

  /** Once a frame, with any clock that counts seconds. */
  update(x: number, z: number, now: number): LapEvent[] {
    const events: LapEvent[] = [], place = this.place(x, z), { length } = this.road;
    const moved = Math.hypot(x - this.x, z - this.z), before = this.at;
    [this.x, this.z, this.at] = [x, z, now];
    const spoil = () => { if (this.isClean && this.lap) events.push({ type: "wide" }); this.isClean = false; };
    if (!place) {
      spoil();
      return events;
    }
    if (this.along === null) {
      this.along = this.lastGood = place.along;
      return events;
    }
    const step = this.stepTo(place.along), isOut = place.out > ALL_OFF, more = step - moved;
    if (isOut) spoil();
    this.gain = isOut || more > CUT ? this.gain + more : 0;
    if (this.gain > CUT) {
      this.gain = 0;
      this.isClean = false;
      events.push({ type: "cut" });
    }
    if (!isOut) this.lastGood = place.along;
    const to = this.along + step;
    // Backwards over the line: it has to be crossed once more
    if (to < 0) this.round = Math.max(this.lap ? -Infinity : -1, this.round - 1);
    else if (to >= length) {
      this.round++;
      if (this.round >= this.lap) {
        const share = step > 0 ? (length - this.along) / step : 1, at = before + (now - before) * share;
        events.push({ type: "line", lap: this.lap, at, seconds: this.lap ? at - this.began : 0, isClean: this.lap > 0 && this.isClean });
        this.lap = this.round + 1;
        this.began = at;
        this.isClean = !isOut;
      }
    }
    this.along = place.along;
    return events;
  }
}

/** Times a run in a straight line, such as a drag race. */
export class SprintTimer {
  /** Seconds since the start, once the end is reached. */
  seconds: number | null = null;
  /** km/h at the end. */
  speed = 0;
  /** Seconds from the start to 100 km/h. */
  to100: number | null = null;
  /** Metres since the start. */
  distance = 0;
  private before = 0;
  private speedBefore = 0;
  private readonly long: number;

  constructor(long: number) {
    this.long = long;
  }

  /** distance: metres from the start. now: seconds since it. speed in m/s. True when it ends just now. */
  update(distance: number, now: number, speed: number): boolean {
    const step = distance - this.distance, from = this.before;
    if (this.to100 === null && speed >= 100 / 3.6) {
      const share = (100 / 3.6 - this.speedBefore) / Math.max(1e-6, speed - this.speedBefore);
      this.to100 = Math.max(0, from + (now - from) * Math.max(0, Math.min(1, share)));
    }
    const isDone = this.seconds === null && distance >= this.long;
    if (isDone) {
      this.seconds = from + ((now - from) * (this.long - this.distance)) / Math.max(1e-6, step);
      this.speed = speed * 3.6;
    }
    [this.distance, this.before, this.speedBefore] = [distance, now, speed];
    return isDone;
  }
}

/** 98.4567 as 1:38.457 */
export function lapTime(seconds: number): string {
  const all = Math.max(0, Math.round(seconds * 1000)), minutes = Math.floor(all / 60000), rest = (all % 60000) / 1000;
  return minutes ? `${minutes}:${rest.toFixed(3).padStart(6, "0")}` : rest.toFixed(3);
}

/** How much slower or faster, with its sign. */
export const gapTime = (seconds: number): string => `${seconds < 0 ? "−" : "+"}${Math.abs(seconds).toFixed(2)}`;
