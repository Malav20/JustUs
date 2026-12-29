// What two devices tell each other in the car game. Everything that arrives is checked here, so the
// rest of the game can trust it.

import { CARS, type CarId } from "./cars.ts";
import { MOST_BOTS, readRace, type RaceNews } from "./race.ts";
import { readBest, type Best } from "./records.ts";

/** Changes when devices with different versions could no longer understand each other. */
export const LANGUAGE = 3;

export interface Choice { car: CarId; paint: string }

/** Where a car is and how it moves, by the sender's clock in milliseconds. */
export interface CarState {
  t: number;
  x: number; y: number; z: number;
  /** Which way it points: a quaternion. */
  qx: number; qy: number; qz: number; qw: number;
  /** Speed in m/s and turning in radians a second, in the directions of the world. */
  vx: number; vy: number; vz: number;
  wx: number; wy: number; wz: number;
  steer: number;
  rpm: number;
  gas: number;
  isBraking: boolean;
  hasHorn: boolean;
  /** Drives against a ghost, or has finished: others go through it. */
  isGhost: boolean;
  /** The number of a computer driver. Not there for the player's own car. */
  bot?: number;
}

export type Message =
  | { type: "hello"; language: number; name: string; person: string; choice: Choice; wantsReply: boolean }
  | { type: "choice"; choice: Choice }
  | { type: "away"; isAway: boolean }
  | { type: "best"; best: Best }
  | RaceNews
  /** For comparing clocks: "when is it at your place?" and the answer. */
  | { type: "ping"; t: number }
  | { type: "pong"; t: number; mine: number };

const KEYS = ["t", "x", "y", "z", "qx", "qy", "qz", "qw", "vx", "vy", "vz", "wx", "wy", "wz", "steer", "rpm", "gas"] as const;
const LIMITS = [1e15, 1e4, 2e3, 1e4, 1.01, 1.01, 1.01, 1.01, 150, 150, 150, 40, 40, 40, 1.2, 12000, 1];
const DIGITS = [0, 3, 3, 3, 4, 4, 4, 4, 2, 2, 2, 3, 3, 3, 2, 0, 2];

/** States come many times a second, so they are a bare list of numbers. */
export function packCar(state: CarState): string {
  const numbers = KEYS.map((key, i) => { const share = 10 ** DIGITS[i]; return Math.round(state[key] * share) / share; });
  return JSON.stringify([...numbers, (state.isBraking ? 1 : 0) + (state.hasHorn ? 2 : 0) + (state.isGhost ? 4 : 0), ...(state.bot ? [state.bot] : [])]);
}

const isNumber = (v: unknown, limit: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limit;

function readCar(raw: unknown[]): CarState | null {
  const isBot = raw.length === KEYS.length + 2, bot = raw[KEYS.length + 1] as number;
  if ((!isBot && raw.length !== KEYS.length + 1) || !raw.every((v, i) => isNumber(v, LIMITS[i] ?? 7))) return null;
  if (isBot && !(Number.isInteger(bot) && bot >= 1 && bot <= MOST_BOTS)) return null;
  const numbers = raw as number[];
  const state = Object.fromEntries(KEYS.map((key, i) => [key, numbers[i]])) as unknown as CarState;
  const long = Math.hypot(state.qx, state.qy, state.qz, state.qw);
  if (Math.abs(long - 1) > 0.02) return null;
  for (const key of ["qx", "qy", "qz", "qw"] as const) state[key] /= long;
  const flags = numbers[KEYS.length];
  return { ...state, isBraking: (flags & 1) > 0, hasHorn: (flags & 2) > 0, isGhost: (flags & 4) > 0, ...(isBot && { bot }) };
}

function readChoice(raw: unknown): Choice | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { car, paint } = raw as Record<string, unknown>;
  if (typeof car !== "string" || !Object.hasOwn(CARS, car) || typeof paint !== "string" || !/^[a-z-]{1,30}$/.test(paint)) return null;
  return { car: car as CarId, paint };
}

export function readMessage(text: string): Message | CarState | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (Array.isArray(raw)) return readCar(raw);
  if (typeof raw !== "object" || raw === null) return null;
  const m = raw as Record<string, unknown>;
  switch (m.type) {
    case "hello": {
      const choice = readChoice(m.choice);
      if (!isNumber(m.language, 1e6)) return null;
      // Another version may have cars that this one doesn't know. It is still told apart by its language
      if (!choice && m.language === LANGUAGE) return null;
      const text = (value: unknown, most: number) => (typeof value === "string" ? value.slice(0, most) : "");
      return { type: "hello", language: m.language, name: text(m.name, 30), person: text(m.person, 20), choice: choice ?? { car: "porsche", paint: "" }, wantsReply: m.wantsReply === true };
    }
    case "choice": {
      const choice = readChoice(m.choice);
      return choice && { type: "choice", choice };
    }
    case "best": {
      const best = readBest(m.best);
      return best && { type: "best", best };
    }
    case "race": return readRace(m);
    case "away": return { type: "away", isAway: m.isAway === true };
    case "ping": return isNumber(m.t, 1e15) ? { type: "ping", t: m.t } : null;
    case "pong": return isNumber(m.t, 1e15) && isNumber(m.mine, 1e15) ? { type: "pong", t: m.t, mine: m.mine } : null;
    default: return null;
  }
}

export const isCar = (message: Message | CarState): message is CarState => !("type" in message);
