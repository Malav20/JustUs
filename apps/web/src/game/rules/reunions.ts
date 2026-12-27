// What the two of you do at the meeting point. Both devices count what each of you has done, and
// tell each other. So both always know how far you are, whatever got lost on the way.

import type { Activity, Role } from "./paths.ts";

export const BITES = 3;
export const DIGS = 9;
/** Both lanterns have to fly within this time. */
export const LANTERN_S = 1.6;

export interface Note {
  who: Role;
  /** Half tones above the lowest bell. */
  pitch: number;
}

const note = (who: Role, pitch: number): Note => ({ who, pitch });
/** An old tune that everybody knows, for two voices that take turns. */
export const SONG: Note[] = [
  note("lion", 0), note("lion", 0), note("berry", 7), note("berry", 7), note("lion", 9), note("lion", 9), note("berry", 7),
  note("lion", 5), note("lion", 5), note("berry", 4), note("berry", 4), note("lion", 2), note("lion", 2), note("berry", 0),
];
/** The bells that hang on each side, from the lowest. */
export const bellsOf = (role: Role): number[] => [...new Set(SONG.filter(({ who }) => who === role).map(({ pitch }) => pitch))].sort((a, b) => a - b);

/** The next note, or null when the song is over. */
export const nextNote = (mine: number, theirs: number): Note | null => SONG[mine + theirs] ?? null;

/** Whether there is something for you to do now. */
export function isMyTurn(activity: Activity, role: Role, mine: number, theirs: number): boolean {
  if (activity === "picnic") return mine < BITES;
  if (activity === "treasure") return mine < DIGS;
  if (activity === "song") return nextNote(mine, theirs)?.who === role;
  return true;
}

/** From 0 to 1. The lanterns fly at one moment, so there is nothing in between. */
export function shareDone(activity: Activity, mine: number, theirs: number): number {
  if (activity === "picnic") return (Math.min(BITES, mine) + Math.min(BITES, theirs)) / (2 * BITES);
  if (activity === "treasure") return (Math.min(DIGS, mine) + Math.min(DIGS, theirs)) / (2 * DIGS);
  if (activity === "song") return Math.min(1, (mine + theirs) / SONG.length);
  return 0;
}

/** From the cliff beside the lighthouse this is out over the open sea. */
export const LANTERNS_FLY = 1.75;

/** Where each of you stands, from the middle, and which way you look. */
export function seatOf(activity: Activity, role: Role): { dx: number; dz: number; heading: number } {
  const side = role === "lion" ? -1 : 1;
  if (activity === "lanterns") return { dx: -side * Math.cos(LANTERNS_FLY) * 0.85, dz: side * Math.sin(LANTERNS_FLY) * 0.85, heading: LANTERNS_FLY };
  const far = { picnic: 1.22, treasure: 1.35, song: 1.15 }[activity];
  return { dx: side * far, dz: activity === "song" ? 0.75 : 0, heading: activity === "song" ? Math.PI : -side * (Math.PI / 2) };
}
