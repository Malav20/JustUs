// Races for two: what the devices tell each other about them, where the cars start, and who is ahead.

export type RaceKind = "circuit" | "drag";
export const LAPS = [1, 3, 5];
/** How good the computer drivers are. */
export type Strength = "easy" | "medium" | "hard";
export const STRENGTHS: Strength[] = ["easy", "medium", "hard"];
/** How many of them can race with you. */
export const BOTS = [0, 1, 3, 5];
export const MOST_BOTS = 5;
export interface RaceSetup { kind: RaceKind; laps: number; bots: number; strength: Strength }
export const DRAG_M = 402.34; // a quarter of a mile
/** From the yes to the start: time to put the cars there and to look around. */
export const READY_MS = 6500;

/** id: which race it is about, so that late news of an old one change nothing. */
export type RaceNews =
  | { type: "race"; id: string; step: "invite" } & RaceSetup
  /** isStrong: it is a computer, which can drive others best. */
  | { type: "race"; id: string; step: "yes"; isStrong: boolean }
  | { type: "race"; id: string; step: "no" | "quit" }
  /** at: when it starts, by the sender's clock. isFirst: whether the sender starts in front. isDriving: whether it
   * looks after the computer drivers. */
  | { type: "race"; id: string; step: "go"; at: number; isFirst: boolean; isDriving: boolean }
  /** From now on the sender looks after the computer drivers. */
  | { type: "race"; id: string; step: "drive" }
  /** One of them has finished. */
  | { type: "race"; id: string; step: "bot"; bot: number; seconds: number; best: number }
  | { type: "race"; id: string; step: "done"; seconds: number; best: number; speed: number };

const isNumber = (value: unknown, most: number): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most;

export function readRace(m: Record<string, unknown>): RaceNews | null {
  const { id, step } = m;
  if (typeof id !== "string" || !/^[a-z0-9]{4,16}$/.test(id)) return null;
  const about = { type: "race", id } as const;
  switch (step) {
    case "invite": return (m.kind === "circuit" || m.kind === "drag") && LAPS.includes(m.laps as number) && BOTS.includes(m.bots as number) && STRENGTHS.includes(m.strength as Strength) ? { ...about, step, kind: m.kind, laps: m.laps as number, bots: m.bots as number, strength: m.strength as Strength } : null;
    case "yes": return { ...about, step, isStrong: m.isStrong === true };
    case "no": case "quit": case "drive": return { ...about, step };
    case "bot": return isNumber(m.bot, MOST_BOTS) && Number.isInteger(m.bot) && m.bot && isNumber(m.seconds, 36000) && isNumber(m.best, 36000) ? { ...about, step, bot: m.bot, seconds: m.seconds, best: m.best } : null;
    case "go": return isNumber(m.at, 1e15) ? { ...about, step, at: m.at, isFirst: m.isFirst === true, isDriving: m.isDriving === true } : null;
    case "done": return isNumber(m.seconds, 36000) && isNumber(m.best, 36000) && isNumber(m.speed, 1000) ? { ...about, step, seconds: m.seconds, best: m.best, speed: m.speed } : null;
    default: return null;
  }
}

/** 1 as 1st, and so on. */
export const placeName = (place: number): string => `${place}${["th", "st", "nd", "rd"][place] ?? "th"}`;

/** Where the middle of a car stands: metres before the line, and to the side. nose: from there to its front. */
export function gridPlace(place: number, nose: number): { before: number; across: number } {
  return { before: 4 + place * 8 + 0.35 + nose, across: place % 2 ? 2.7 : -2.7 };
}
export const dragLane = (place: number): number => (place % 2 ? 3.4 : -3.4);

/** Remembers when somebody came past each place, for the time between two cars. */
export class Passing {
  private times: number[] = [];
  private static readonly EVERY = 10; // metres

  add(distance: number, now: number) {
    const upTo = Math.floor(distance / Passing.EVERY);
    while (upTo >= 0 && this.times.length <= upTo) this.times.push(now);
  }

  clear() { this.times = []; }

  when(distance: number): number | null {
    return distance < 0 ? null : this.times[Math.floor(distance / Passing.EVERY)] ?? null;
  }
}

/** Seconds between the two: positive when I am behind. Null while nobody has passed there. */
export function gapBetween(me: { distance: number; passing: Passing }, rival: { distance: number; passing: Passing }, now: number): number | null {
  const isBehind = me.distance < rival.distance, last = isBehind ? me : rival, first = isBehind ? rival : me;
  const passed = first.passing.when(last.distance);
  return passed === null ? null : (now - passed) * (isBehind ? 1 : -1);
}

/** Both invited each other at the same moment: one invitation stands, the same on both devices. */
export const isTheirsFirst = (myId: string, theirId: string): boolean => theirId < myId;
