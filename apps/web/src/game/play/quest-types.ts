// What the quests tell the screens, and what other parts of the game can ask of them.

import type { Marks } from "../rules/progress";
import type { NoteValue } from "../rules/records";
import type { Chapter } from "../rules/story";
import type { LandId } from "../rules/terrain";
import type { Villager, VillagerId } from "../rules/villagers";

export type Popup =
  | { kind: "talk"; villager: Villager; lines: string[]; onEnd?: () => void }
  | { kind: "letter"; chapter: Chapter; onEnd?: () => void }
  | { kind: "reward"; title: string; text: string; outfit: string; onEnd?: () => void }
  | { kind: "note"; id: string; note: NoteValue; isMine: boolean; onEnd?: () => void };

export interface Toast {
  id: number;
  icon: string;
  text: string;
}

export interface PlayState {
  marks: Marks;
  day: string;
  /** The island you are on. Its story is the one that goes on. */
  land: LandId;
  goal: { title: string; text: string; count: string | null };
  favours: { text: string; count: string | null }[];
  /** What the paw button does here, or null. */
  action: string | null;
  popup: Popup | null;
  toasts: Toast[];
}

/** Which way the goal is. Changes all the time, so it is read and not announced. */
export interface Compass {
  /** From straight ahead, positive to the right. */
  turn: number;
  metres: number;
}

/** What a villager says to whoever comes for it. */
export interface Errand {
  id: string;
  villager: VillagerId;
  lines: string[];
  onHeard: () => void;
}

/** Something that the paw button could do right here. */
export interface Offer {
  distance: number;
  action: string;
  use: () => void;
}
