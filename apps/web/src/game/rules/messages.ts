// What two devices tell each other during the game. Everything that arrives is checked here, so
// the rest of the game can trust it.

import { readMarks } from "./progress.ts";
import { readRecords, type Entry, type PackedRecord } from "./records.ts";

/** Changes when devices with different versions could no longer understand each other. */
export const LANGUAGE = 3;

export const POSES = ["stand", "sit", "lie", "nap", "paw", "stretch", "shake", "crouch", "nuzzle", "wash", "eat"] as const;
export const PAIR_KINDS = ["nuzzle", "wash", "tails", "hide", "dance"] as const;
export type PairKind = (typeof PAIR_KINDS)[number];

export interface SharedLook {
  coat: string;
  collar: string | null;
  outfits: string[];
}

export interface State {
  type: "state";
  t: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  turning: number;
  isInAir: boolean;
  isSwimming: boolean;
  isDiving: boolean;
  verticalSpeed: number;
  pose: (typeof POSES)[number];
  lookYaw: number;
  /** How the ground tilts the body. */
  slopeX: number;
  slopeY: number;
}

export type Message =
  | State
  | { type: "hello"; language: number; name: string; person: string; look: SharedLook; marks: Set<string>; records: Map<string, Entry>; wantsReply: boolean }
  | { type: "look"; look: SharedLook }
  | { type: "marks"; marks: Set<string> }
  | { type: "records"; records: Map<string, Entry> }
  | { type: "away"; isAway: boolean }
  | { type: "speak" }
  | { type: "ask"; kind: PairKind }
  | { type: "answer"; kind: PairKind; isYes: boolean }
  | { type: "stop"; kind: PairKind }
  | { type: "carry"; job: string; isHolding: boolean }
  | { type: "ball"; x: number; y: number; z: number; vx: number; vy: number; vz: number; hits: number; turn: number }
  | { type: "race"; what: "start" | "done"; seconds: number }
  | { type: "found" }
  /** For any part of the game that has something of its own to tell: its name, what, and numbers. */
  | { type: "play"; part: string; what: string; n: number[] }
  | { type: "smile" }
  | { type: "lantern"; x: number; y: number; z: number; hue: number }
  | { type: "photo"; id: string; at: number; data: string };

type Raw = Record<string, unknown>;
const isNumber = (v: unknown, limit: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limit;
const FAR = 1000;

function readLook(raw: unknown): SharedLook | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { coat, collar, outfits } = raw as Raw;
  if (typeof coat !== "string" || !/^[a-z]{1,20}$/.test(coat)) return null;
  return {
    coat,
    collar: typeof collar === "string" && /^#[0-9a-f]{6}$/i.test(collar) ? collar : null,
    outfits: Array.isArray(outfits) ? outfits.filter((id): id is string => typeof id === "string" && /^[a-z]{1,20}$/.test(id)).slice(0, 3) : [],
  };
}

/** Positions come many times a second, so they are a bare list of numbers. */
export function packState(s: Omit<State, "type">): string {
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return JSON.stringify([
    Math.round(s.t), r(s.x), r(s.y), r(s.z), r(s.heading), r(s.speed), r(s.turning), (s.isInAir ? 1 : 0) + (s.isSwimming ? 2 : 0) + (s.isDiving ? 4 : 0),
    r(s.verticalSpeed), POSES.indexOf(s.pose), r(s.lookYaw), r(s.slopeX), r(s.slopeY),
  ]);
}

function readState(raw: unknown[]): State | null {
  const limits = [1e15, FAR, FAR, FAR, 1e4, 30, 60, 7, 60, POSES.length - 1, 7, 3, 3];
  if (raw.length !== limits.length || !raw.every((v, i) => isNumber(v, limits[i]))) return null;
  const [t, x, y, z, heading, speed, turning, flags, verticalSpeed, pose, lookYaw, slopeX, slopeY] = raw as number[];
  return { type: "state", t, x, y, z, heading, speed, turning, isInAir: (flags & 1) > 0, isSwimming: (flags & 2) > 0, isDiving: (flags & 4) > 0, verticalSpeed, pose: POSES[pose] ?? "stand", lookYaw, slopeX, slopeY };
}

export type Outgoing =
  | { type: "hello"; language: number; name: string; person: string; look: SharedLook; marks: string[]; records: PackedRecord[]; wantsReply: boolean }
  | { type: "marks"; marks: string[] }
  | { type: "records"; records: PackedRecord[] }
  | Exclude<Message, State | { type: "hello" } | { type: "marks" } | { type: "records" }>;

export function readMessage(text: string, now: number): Message | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (Array.isArray(raw)) return readState(raw);
  if (typeof raw !== "object" || raw === null) return null;
  const m = raw as Raw;
  const isKind = (PAIR_KINDS as readonly unknown[]).includes(m.kind);
  const kind = m.kind as PairKind;
  switch (m.type) {
    case "hello": {
      const look = readLook(m.look);
      if (!look || !isNumber(m.language, 1e6)) return null;
      const name = typeof m.name === "string" ? m.name.slice(0, 30) : "";
      const person = typeof m.person === "string" ? m.person.slice(0, 20) : "";
      return { type: "hello", language: m.language, name, person, look, marks: readMarks(m.marks), records: readRecords(m.records, now), wantsReply: m.wantsReply === true };
    }
    case "look": {
      const look = readLook(m.look);
      return look && { type: "look", look };
    }
    case "marks": return { type: "marks", marks: readMarks(m.marks) };
    case "records": return { type: "records", records: readRecords(m.records, now) };
    case "away": return { type: "away", isAway: m.isAway === true };
    case "speak": return { type: "speak" };
    case "found": return { type: "found" };
    case "play": {
      const isName = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{1,30}$/.test(v);
      const isList = Array.isArray(m.n) && m.n.length <= 10 && m.n.every((v) => isNumber(v, 1e15));
      return isName(m.part) && isName(m.what) && isList ? { type: "play", part: m.part, what: m.what, n: m.n as number[] } : null;
    }
    case "smile": return { type: "smile" };
    case "ask": return isKind ? { type: "ask", kind } : null;
    case "answer": return isKind ? { type: "answer", kind, isYes: m.isYes === true } : null;
    case "stop": return isKind ? { type: "stop", kind } : null;
    case "carry": return typeof m.job === "string" ? { type: "carry", job: m.job.slice(0, 20), isHolding: m.isHolding === true } : null;
    case "race": return (m.what === "start" || m.what === "done") && isNumber(m.seconds, 3600) ? { type: "race", what: m.what, seconds: m.seconds } : null;
    case "ball": {
      const { x, y, z, vx, vy, vz, hits, turn } = m;
      if (![x, y, z].every((v) => isNumber(v, FAR)) || ![vx, vy, vz].every((v) => isNumber(v, 40)) || !isNumber(hits, 1e5) || !isNumber(turn, 1e9)) return null;
      return { type: "ball", x, y, z, vx, vy, vz, hits, turn } as Message;
    }
    case "lantern": return [m.x, m.y, m.z, m.hue].every((v) => isNumber(v, FAR)) ? ({ type: "lantern", x: m.x, y: m.y, z: m.z, hue: m.hue } as Message) : null;
    case "photo": {
      const isPicture = typeof m.data === "string" && m.data.length < 900_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(m.data);
      return isPicture && typeof m.id === "string" && /^[a-z0-9]{6,20}$/.test(m.id) && isNumber(m.at, 1e15) ? { type: "photo", id: m.id, at: m.at, data: m.data as string } : null;
    }
    default: return null;
  }
}

// ── long messages ───────────────────────────────────────────────────────────
const PART_LENGTH = 3500; // at most four bytes a character, which stays below LiveKit's 15 KB
const MOST_PARTS = 400;

/** Cuts a long message into parts that fit; a short one stays as it is. */
export function splitMessage(text: string, id: string): string[] {
  if (text.length <= PART_LENGTH) return [text];
  const total = Math.ceil(text.length / PART_LENGTH);
  return Array.from({ length: total }, (_, i) => `~${id}~${i}~${total}~${text.slice(i * PART_LENGTH, (i + 1) * PART_LENGTH)}`);
}

/** Puts the parts of one sender's messages back together. */
export class MessageJoiner {
  private readonly waiting = new Map<string, string[]>();

  /** The whole message once its last part is there, else null. */
  add(text: string): string | null {
    if (!text.startsWith("~")) return text;
    const found = /^~([a-z0-9]{1,20})~(\d{1,3})~(\d{1,3})~/.exec(text);
    if (!found) return null;
    const [, id, part, total] = [found[0], found[1], Number(found[2]), Number(found[3])];
    if (total < 1 || total > MOST_PARTS || part >= total) return null;
    let parts = this.waiting.get(id);
    if (!parts) {
      if (this.waiting.size > 8) this.waiting.delete(this.waiting.keys().next().value!); // never finished
      this.waiting.set(id, (parts = new Array(total)));
    }
    if (parts.length !== total) return null;
    parts[part] = text.slice(found[0].length);
    for (let i = 0; i < total; i++) if (parts[i] === undefined) return null;
    this.waiting.delete(id);
    return parts.join("");
  }
}
