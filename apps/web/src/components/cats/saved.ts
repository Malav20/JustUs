// What this device remembers of the game. A locked copy is kept online, see game/net/mailbox.ts.

import type { AnimalLook } from "@/game/animal/animal";
import { findCoat } from "@/game/animal/coats";
import { findOutfit } from "@/game/rules/outfits";
import { joinMarks, readMarks, type Marks } from "@/game/rules/progress";
import { joinRecords, packRecords, readRecords, type Records } from "@/game/rules/records";
import { findOurName, makePartyId, readPartyId, type PartySettings } from "@/lib/party";

export interface MyLook extends AnimalLook {
  outfits: string[];
}

const LOOK = "justus_island_look";
const VOLUME = "justus_island_volume";
const CALL_VOLUME = "justus_island_call_volume";
const PERSON = "justus_island_me";
const MOUSE_LOOK = "justus_island_mouse_look";
const LAST_PARTY = "justus_island_party";
// Each party has an island of its own
const progressKey = (partyId: string | null) => `justus_island_${partyId ?? "alone"}`;
const recordsKey = (partyId: string | null) => `${progressKey(partyId)}_records`;

// For development: two players in one browser, who must not share their memory
let player = "";
export const playAs = (name: string) => { player = name ? `${name}:` : ""; };

export function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(player + key) || "null");
  } catch {
    return null;
  }
}

export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(player + key, JSON.stringify(value));
  } catch {} // private browsing or a full disk: the game still works
}

const marksOf = (partyId: string | null): Marks => readMarks(read(progressKey(partyId)));
const recordsOf = (partyId: string | null): Records => readRecords(read(recordsKey(partyId)), Date.now());

/** The other islands that were played on this device. Null is the one without a party. */
function otherIslands(partyId: string): (string | null)[] {
  try {
    const start = `${player}justus_island_`;
    const names = Object.keys(localStorage).filter((key) => key.startsWith(start)).map((key) => key.slice(start.length));
    return names.filter((name) => name !== partyId && /^([a-z0-9]{20}|alone)$/.test(name)).map((name) => (name === "alone" ? null : name));
  } catch {
    return [];
  }
}

/**
 * What was done here. You never start again from nothing: what you did alone, before the devices were
 * connected, belongs to the party as well, and a new party goes on where the last one stopped. Only
 * notes stay with the party they were written for.
 */
export function loadProgress(partyId: string | null): { marks: Marks; records: Records } {
  let marks = marksOf(partyId), records = recordsOf(partyId);
  if (!partyId) return { marks, records };
  const isNew = !marks.size || lastParty().partyId !== partyId;
  for (const other of otherIslands(partyId)) {
    if (other && !isNew) continue;
    marks = joinMarks(marksOf(other), marks);
    records = joinRecords(new Map([...recordsOf(other)].filter(([key]) => !other || !key.startsWith("note-"))), records);
  }
  saveMarks(partyId, marks);
  saveRecords(partyId, records);
  return { marks, records };
}

// The game may be open twice. So what is there already is kept, and never replaced by less
export const saveMarks = (partyId: string | null, marks: Marks) => write(progressKey(partyId), [...joinMarks(marksOf(partyId), marks)]);
export const saveRecords = (partyId: string | null, records: Records) => write(recordsKey(partyId), packRecords(joinRecords(recordsOf(partyId), records)));

/** The party that played here last. On a computer only the extension knows it, and that may not answer. */
export function lastParty(): PartySettings {
  const saved = read(LAST_PARTY) as Partial<PartySettings> | null;
  return { partyId: readPartyId(saved?.partyId), name: typeof saved?.name === "string" ? saved.name : "" };
}
export const rememberParty = (settings: PartySettings) => { if (settings.partyId) write(LAST_PARTY, settings); };

/** What suits each of our names, until someone chooses for themselves. */
const FIRST_LOOKS: Record<string, { coat: string; collar: string | null }> = {
  Lion: { coat: "lion", collar: null },
  Cheetah: { coat: "cheetah", collar: "#3a7bd5" },
  Strawberry: { coat: "calico", collar: "#c8323c" },
  Mango: { coat: "ginger", collar: "#e0a03c" },
};

export function loadLook(name: string): MyLook {
  const saved = read(LOOK) as Partial<MyLook> | null;
  const first = FIRST_LOOKS[findOurName(name)?.name ?? ""] ?? { coat: "ginger", collar: "#c8323c" };
  if (!saved || typeof saved.coat !== "string") return { ...first, eyes: null, outfits: [] };
  const isColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
  return {
    coat: findCoat(saved.coat).id,
    eyes: null,
    collar: isColor(saved.collar) ? saved.collar : null,
    outfits: Array.isArray(saved.outfits) ? saved.outfits.filter((id) => typeof id === "string" && findOutfit(id)) : [],
  };
}

export const saveLook = (look: MyLook) => write(LOOK, look);

const loadLevel = (key: string, usual: number): number => {
  const saved = read(key);
  return typeof saved === "number" && saved >= 0 && saved <= 1 ? saved : usual;
};
export const loadVolume = () => loadLevel(VOLUME, 0.7);
export const saveVolume = (volume: number) => write(VOLUME, volume);
export const loadCallVolume = () => loadLevel(CALL_VOLUME, 1);
export const saveCallVolume = (volume: number) => write(CALL_VOLUME, volume);

/** Whether the mouse turns the camera by itself. Usually yes. */
export const loadMouseLook = () => read(MOUSE_LOOK) !== false;
export const saveMouseLook = (isOn: boolean) => write(MOUSE_LOOK, isOn);

/** Tells this device apart from the other, for as long as the browser remembers. */
export function whoAmI(): string {
  const saved = read(PERSON);
  if (typeof saved === "string" && /^[a-z0-9]{10}$/.test(saved)) return saved;
  const id = makePartyId().slice(0, 10);
  write(PERSON, id);
  return id;
}

/** One for each tab, because two tabs are two players. */
export function tabId(): string {
  try {
    const saved = sessionStorage.getItem("justus_tab");
    if (saved) return saved;
    const id = makePartyId().slice(0, 10);
    sessionStorage.setItem("justus_tab", id);
    return id;
  } catch {
    return makePartyId().slice(0, 10);
  }
}
