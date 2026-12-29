// Which computer drivers take part. Both devices work it out from the name of the race, so they agree
// on names, cars and colours without telling each other.

import { CAR_IDS, PAINTS, type CarId } from "./cars.ts";

export interface Entrant {
  /** From 1 on, as in the messages. */
  number: number;
  name: string;
  car: CarId;
  paint: string;
  /** From 0 to 1, so that no two drive alike. */
  character: number;
}

const NAMES = ["Nova", "Blaze", "Comet", "Echo", "Rocket", "Turbo", "Dash", "Pepper"];

/** The same numbers from 0 to 1 for the same word. */
function diceFrom(word: string): () => number {
  let a = 2166136261;
  for (const letter of word) a = Math.imul(a ^ letter.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** taken: the cars of the players, as no two should look the same. */
export function lineUp(raceId: string, count: number, taken: { car: CarId; paint: string }[] = []): Entrant[] {
  const roll = diceFrom(raceId), names = [...NAMES], used = taken.map(({ car, paint }) => car + paint), first = Math.floor(roll() * CAR_IDS.length);
  return Array.from({ length: count }, (_, i) => {
    const [name] = names.splice(Math.floor(roll() * names.length), 1), car = CAR_IDS[(first + i) % CAR_IDS.length], free = PAINTS[car].filter(({ id }) => !used.includes(car + id));
    const paint = free[Math.floor(roll() * free.length)].id;
    used.push(car + paint);
    return { number: i + 1, name, car, paint, character: roll() };
  });
}
