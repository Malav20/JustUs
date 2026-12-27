// What time it is on the island. Read from the real clock, so everyone sees the same sunset.

const DAY_MS = 20 * 60 * 1000;
const NIGHT_SHARE = 0.3; // of those 20 minutes
const DAWN = 0.25;
const DUSK = 0.79;

/** 0 is midnight, 0.5 noon. Nights pass faster than days. */
export function timeOfDay(now: number): number {
  const round = (((now % DAY_MS) + DAY_MS) % DAY_MS) / DAY_MS;
  const day = 1 - NIGHT_SHARE;
  if (round < day) return DAWN + (round / day) * (DUSK - DAWN);
  return (DUSK + ((round - day) / NIGHT_SHARE) * (1 - DUSK + DAWN)) % 1;
}
