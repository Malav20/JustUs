// The best times of everybody who drives here, for each car. Both devices keep all of them.

import { CARS, type CarId } from "./cars.ts";
import { LONGEST_TRACE, Trace } from "./trace.ts";

export type RunKind = "lap" | "drag";

export interface Best {
  kind: RunKind;
  /** Who drove: the same on all their visits. */
  person: string;
  name: string;
  car: CarId;
  paint: string;
  seconds: number;
  /** The way they drove, for the ghost. */
  trace: string;
}

const MOST = 16; // two people have at most eight
const LEAST: Record<RunKind, number> = { lap: 50, drag: 6 }; // nobody is that quick

export function readBest(raw: unknown): Best | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { kind, person, name, car, paint, seconds, trace } = raw as Record<string, unknown>;
  if (kind !== "lap" && kind !== "drag") return null;
  if (typeof person !== "string" || !/^[a-z0-9]{1,20}$/.test(person) || typeof name !== "string") return null;
  if (typeof car !== "string" || !Object.hasOwn(CARS, car) || typeof paint !== "string" || !/^[a-z-]{1,30}$/.test(paint)) return null;
  if (typeof seconds !== "number" || !(seconds > LEAST[kind] && seconds < LONGEST_TRACE)) return null;
  if (!Trace.read(trace, seconds)) return null;
  return { kind, person, name: name.slice(0, 30), car: car as CarId, paint, seconds, trace: trace as string };
}

export const readBests = (raw: unknown): Best[] => (Array.isArray(raw) ? raw.slice(0, MOST).flatMap((one) => readBest(one) ?? []) : []);

const isSame = (a: Best, b: Best) => a.kind === b.kind && a.person === b.person && a.car === b.car;

/** The list with this one, or the same list when it already has a better one. */
export function addBest(list: Best[], best: Best): Best[] {
  const old = list.find((one) => isSame(one, best));
  if (old && old.seconds <= best.seconds) return list;
  return [best, ...list.filter((one) => one !== old)].slice(0, MOST);
}

/** The quickest of one person, in one car or in any. */
export function bestOf(list: Best[], kind: RunKind, isTheirs: (one: Best) => boolean, car?: CarId): Best | null {
  const fitting = list.filter((one) => one.kind === kind && isTheirs(one) && (!car || one.car === car));
  return fitting.reduce<Best | null>((best, one) => (!best || one.seconds < best.seconds ? one : best), null);
}
