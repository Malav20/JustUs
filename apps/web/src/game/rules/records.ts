// Things that can change: where furniture stands, notes for each other, your own days and best
// times. Each has a key, and the latest change wins, so two devices always end up the same.

export interface NoteValue {
  kind: "letter" | "rose" | "tulip" | "heart";
  text: string;
  x: number;
  y: number;
  z: number;
  /** The name that signs it. */
  from: string;
  written: number;
  isRead: boolean;
}

export interface DayValue {
  name: string;
  month: number;
  date: number;
  icon: string;
}

export interface PlaceValue {
  x: number;
  z: number;
  turn: number;
}

export interface BestValue {
  score: number;
  who: string;
}

/** Anything else that both of you can change, such as a fire that burns or what is in the pantry. */
export interface StateValue {
  n: number;
  text: string;
}

/** A constellation of your own: pairs of stars that a line joins, one after the other. */
export interface SkyValue {
  name: string;
  lines: number[];
}

interface Kinds {
  note: NoteValue;
  day: DayValue;
  home: PlaceValue;
  carry: PlaceValue;
  best: BestValue;
  state: StateValue;
  sky: SkyValue;
}

export type Kind = keyof Kinds;
export type Value = Kinds[Kind];

export interface Entry {
  /** Null once it has been taken away. */
  value: Value | null;
  /** When it changed, in milliseconds, and on which device. */
  at: number;
  by: string;
}

export type Records = ReadonlyMap<string, Entry>;
export type PackedRecord = [key: string, value: Value | null, at: number, by: string];

export const NOTE_LENGTH = 240;
const KEY = /^(note|day|home|carry|best|state|sky)-[a-z0-9-]{1,40}$/;
const MOST = 600;
const LEAD_MS = 60 * 1000; // how far ahead another device's clock may be

const isNumber = (v: unknown, limit = 1000): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limit;
const text = (v: unknown, length: number): string | null => (typeof v === "string" ? v.slice(0, length) : null);

/** The value if it is what this kind of record should hold, and nothing else that came with it. */
function clean(kind: Kind, raw: unknown): Value | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const v = raw as Record<string, unknown>;
  if (kind === "note") {
    const [body, from] = [text(v.text, NOTE_LENGTH), text(v.from, 30)];
    const isKnown = ["letter", "rose", "tulip", "heart"].includes(v.kind as string);
    if (!isKnown || body === null || from === null || !isNumber(v.x) || !isNumber(v.y) || !isNumber(v.z) || !isNumber(v.written, 1e15)) return undefined;
    return { kind: v.kind as NoteValue["kind"], text: body, x: v.x, y: v.y, z: v.z, from, written: v.written, isRead: v.isRead === true };
  }
  if (kind === "day") {
    const [name, icon] = [text(v.name, 40), text(v.icon, 8)];
    if (!name || !icon || !Number.isInteger(v.month) || !Number.isInteger(v.date)) return undefined;
    const [month, date] = [v.month as number, v.date as number];
    return month >= 1 && month <= 12 && date >= 1 && date <= 31 ? { name, icon, month, date } : undefined;
  }
  if (kind === "best") {
    const who = text(v.who, 30);
    return who !== null && isNumber(v.score, 1e6) ? { score: v.score, who } : undefined;
  }
  if (kind === "sky") {
    const name = text(v.name, 30);
    const isDrawn = Array.isArray(v.lines) && v.lines.length >= 2 && v.lines.length <= 48 && v.lines.length % 2 === 0 && v.lines.every((n) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 200);
    return name && isDrawn ? { name, lines: v.lines as number[] } : undefined;
  }
  if (kind === "state") {
    const words = text(v.text, 60);
    return words !== null && isNumber(v.n, 1e15) ? { n: v.n, text: words } : undefined;
  }
  return isNumber(v.x) && isNumber(v.z) && isNumber(v.turn, 7) ? { x: v.x, z: v.z, turn: v.turn } : undefined;
}

/** Reads what was saved or came from another device. Anything odd is left out. */
export function readRecords(saved: unknown, now: number): Map<string, Entry> {
  const records = new Map<string, Entry>();
  for (const item of Array.isArray(saved) ? saved.slice(0, MOST) : []) {
    if (!Array.isArray(item)) continue;
    const [key, raw, at, by] = item as unknown[];
    if (typeof key !== "string" || !KEY.test(key) || !isNumber(at, 1e15) || typeof by !== "string") continue;
    const value = raw === null ? null : clean(key.split("-")[0] as Kind, raw);
    if (value === undefined) continue;
    records.set(key, { value, at: Math.min(at, now + LEAD_MS), by: by.slice(0, 20) });
  }
  return records;
}

export const packRecords = (records: Records): PackedRecord[] => [...records].map(([key, { value, at, by }]) => [key, value, at, by]);

const isNewer = (a: Entry, b: Entry) => a.at > b.at || (a.at === b.at && a.by > b.by);

export function joinRecords(a: Records, b: Records): Map<string, Entry> {
  const all = new Map(a);
  for (const [key, entry] of b) {
    const mine = all.get(key);
    if (!mine || isNewer(entry, mine)) all.set(key, entry);
  }
  return all;
}

/** Everything of one kind that is still there, by the part of its key after the kind. */
export function listRecords<K extends Kind>(records: Records, kind: K): [id: string, value: Kinds[K]][] {
  const found: [string, Kinds[K]][] = [];
  for (const [key, { value }] of records) if (value && key.startsWith(`${kind}-`)) found.push([key.slice(kind.length + 1), value as Kinds[K]]);
  return found;
}

export function readRecord<K extends Kind>(records: Records, kind: K, id: string): Kinds[K] | null {
  return (records.get(`${kind}-${id}`)?.value as Kinds[K] | undefined) ?? null;
}
