// Seasons and special days, by the real calendar.

import type { DayValue } from "./records.ts";

export type Season = "winter" | "spring" | "summer" | "autumn";

export function seasonOf(day: Date): Season {
  const month = day.getMonth();
  if (month === 11 || month < 2) return "winter";
  if (month < 5) return "spring";
  return month < 8 ? "summer" : "autumn";
}

export interface Celebration {
  id: string;
  title: string;
  text: string;
  icon: string;
  /** Balloons and a cake in the square, for days of your own. */
  isOurs: boolean;
  hasFireworks: boolean;
  hasLanterns: boolean;
}

/** Everything there is to celebrate today. Your own days come first. */
export function celebrationsOf(day: Date, ours: [id: string, day: DayValue][]): Celebration[] {
  const [month, date] = [day.getMonth() + 1, day.getDate()];
  const isLeap = new Date(day.getFullYear(), 1, 29).getMonth() === 1;
  const found: Celebration[] = ours
    // A 29 February is celebrated on the 28th in the years between
    .filter(([, own]) => own.month === month && (own.date === date || (own.month === 2 && own.date === 29 && date === 28 && !isLeap)))
    .map(([id, own]) => ({ id: `own-${id}`, title: own.name, text: "There's cake in the village square!", icon: own.icon, isOurs: true, hasFireworks: true, hasLanterns: true }));
  if ((month === 12 && date === 31) || (month === 1 && date === 1)) {
    found.push({ id: "newyear", title: month === 1 ? "Happy New Year!" : "New Year's Eve", text: "Watch the sky above the lighthouse tonight.", icon: "🎆", isOurs: false, hasFireworks: true, hasLanterns: true });
  }
  if (month === 2 && date === 14) found.push({ id: "valentine", title: "Valentine's Day", text: "The whole island is in love today.", icon: "💘", isOurs: false, hasFireworks: false, hasLanterns: true });
  if (day.getDay() === 6) found.push({ id: "lanterns", title: "Lantern Night", text: "Every Saturday after dark. Let a lantern fly from the pier or the square!", icon: "🏮", isOurs: false, hasFireworks: false, hasLanterns: true });
  return found;
}

/** The next one of your own days, and in how many days it is. */
export function nextOwnDay(today: Date, ours: [id: string, day: DayValue][]): { day: DayValue; inDays: number } | null {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let next: { day: DayValue; inDays: number } | null = null;
  for (const [, day] of ours) {
    let at = new Date(start.getFullYear(), day.month - 1, day.date);
    if (at < start) at = new Date(start.getFullYear() + 1, day.month - 1, day.date);
    const inDays = Math.round((at.getTime() - start.getTime()) / 86400000);
    if (!next || inDays < next.inDays) next = { day, inDays };
  }
  return next;
}
