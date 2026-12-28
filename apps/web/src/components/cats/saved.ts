// What this device remembers of the game. Only the notes go to a server as well, see game/net/mailbox.ts.

import type { AnimalLook } from "@/game/animal/animal";
import { findCoat } from "@/game/animal/coats";
import { findOutfit } from "@/game/rules/outfits";
import { readMarks, type Marks } from "@/game/rules/progress";
import { packRecords, readRecords, type Records } from "@/game/rules/records";
import { findOurName, makePartyId } from "@/lib/party";

export interface MyLook extends AnimalLook {
  outfits: string[];
}

const LOOK = "justus_island_look";
const VOLUME = "justus_island_volume";
const CALL_VOLUME = "justus_island_call_volume";
const PERSON = "justus_island_me";
const MOUSE_LOOK = "justus_island_mouse_look";
// Each party has an island of its own
const progressKey = (partyId: string | null) => `justus_island_${partyId ?? "alone"}`;
const recordsKey = (partyId: string | null) => `${progressKey(partyId)}_records`;

// For development: two players in one browser, who must not share their memory
let player = "";
export const playAs = (name: string) => { player = name ? `${name}:` : ""; };

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(player + key) || "null");
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(player + key, JSON.stringify(value));
  } catch {} // private browsing or a full disk: the game still works
}

export const loadMarks = (partyId: string | null): Marks => readMarks(read(progressKey(partyId)));
export const saveMarks = (partyId: string | null, marks: Marks) => write(progressKey(partyId), [...marks]);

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

export const loadRecords = (partyId: string | null): Records => readRecords(read(recordsKey(partyId)), Date.now());
export const saveRecords = (partyId: string | null, records: Records) => write(recordsKey(partyId), packRecords(records));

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
