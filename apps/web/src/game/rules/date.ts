// A date night: a balloon ride, the stars and a dance. What takes place where, and what has been
// done on which day.

import { countMarks, type Marks } from "./progress.ts";

/** Where the balloon stands on each island. */
export const PADS = [
  { land: "home", x: 7, z: 33.5, name: "the meadow" },
  { land: "shore", x: 21, z: 500, name: "Bramble's camp" },
] as const;

/** Blankets for two under the open sky. Both look south, so you see the same stars from each. */
export const BLANKETS = [
  { land: "home", x: 64, z: -50.8, name: "on the hill" },
  { land: "shore", x: 60, z: 454, name: "on the headland" },
] as const;

export const DATE_PARTS = [
  { id: "balloon", icon: "🎈", text: "Fly over the islands in the balloon", hint: "It stands in the meadow, and at Bramble's camp" },
  { id: "stars", icon: "🌌", text: "Look at the stars, side by side", hint: "Blankets lie on the hill, and on Bramble's headland" },
  { id: "dance", icon: "💃", text: "Dance with each other", hint: "Open the moves and ask for a dance" },
] as const;

export type DatePart = (typeof DATE_PARTS)[number]["id"];

export const dateMark = (day: string, part: DatePart) => `date-${part}-${day}`;
/** All three on one day. */
export const wholeDateMark = (day: string) => `dates-${day}`;
export const isWholeDate = (day: string, marks: Marks) => DATE_PARTS.every(({ id }) => marks.has(dateMark(day, id)));
export const countDates = (marks: Marks) => countMarks(marks, "dates-");
