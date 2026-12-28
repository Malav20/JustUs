// Which note to show you the way to, and in which words.

import { COTTAGE } from "./pastimes.ts";
import { whereIs } from "./places.ts";
import type { NoteValue } from "./records.ts";
import { DOCKS } from "./sailing.ts";
import { landAt } from "./terrain.ts";

interface Spot {
  x: number;
  z: number;
}

export interface WayToNote {
  id: string;
  note: NoteValue;
  icon: string;
  title: string;
  text: string;
  /** How many more are waiting. */
  more: number;
  /** Where the arrow points: to the note, or to the boat if it is on the other island. */
  to: Spot;
}

export const NOTE_ICONS: Record<NoteValue["kind"], string> = { letter: "💌", rose: "🌹", tulip: "🌷", heart: "❤️" };

/** Notes from somebody else that you haven't opened. */
export const unreadFor = (name: string, notes: [string, NoteValue][]) => notes.filter(([, note]) => note.from !== name && !note.isRead);

/** The nearest note you haven't opened yet, those on this island first. */
export function wayToNote(name: string, notes: [string, NoteValue][], me: Spot & { y: number }): WayToNote | null {
  const land = landAt(me.z);
  const farness = ({ x, z }: Spot) => Math.hypot(x - me.x, z - me.z) + (landAt(z) === land ? 0 : 1e6);
  const waiting = unreadFor(name, notes).sort(([, a], [, b]) => farness(a) - farness(b));
  if (!waiting.length) return null;
  const [id, note] = waiting[0];
  const isHere = landAt(note.z) === land;
  const dock = DOCKS.find((d) => d.land === land)!.deck;
  const place = `${note.from || "A friend"} left it ${whereIs(note.x, note.y, note.z)}`;
  return {
    id, note, icon: NOTE_ICONS[note.kind], more: waiting.length - 1,
    title: `A ${note.kind} for you`,
    text: isHere ? place : `${place}. Take the boat to ${landAt(note.z) === "shore" ? "Bramble's island" : "your island"}`,
    // The room of the cottage is high up in the sky: show the way to the house
    to: !isHere ? { x: dock.x, z: dock.z } : note.y > 200 && me.y < 200 ? { x: COTTAGE.x, z: COTTAGE.z } : { x: note.x, z: note.z },
  };
}

/** What to say about notes that have just turned up. */
export function tellOfNotes(found: NoteValue[]): string {
  const names = [...new Set(found.map(({ from }) => from || "A friend"))].join(" and ");
  return found.length === 1 ? `${names} left you a ${found[0].kind}! Follow the blue arrow` : `${names} left you ${found.length} notes! Follow the blue arrow`;
}
