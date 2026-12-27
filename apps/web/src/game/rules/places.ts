// Says in words where something is.

import { COTTAGE } from "./pastimes.ts";
import { PLACES } from "./terrain.ts";

const NAMES: { x: number; z: number; words: string }[] = [
  { ...PLACES.village, words: "in the village" },
  { x: 6, z: 146, words: "on the pier" },
  { ...PLACES.beach, words: "on the beach" },
  { ...PLACES.meadow, words: "in the meadow" },
  { ...PLACES.windmill, words: "by the windmill" },
  { ...PLACES.hill, words: "on the hill" },
  { ...PLACES.lighthouse, words: "by the lighthouse" },
  { ...PLACES.forest, words: "in the forest" },
  { x: -58, z: -74, words: "in the forest clearing" },
  { ...PLACES.pond, words: "by the pond" },
  { x: COTTAGE.x, z: COTTAGE.z, words: "by your cottage" },
];

export function whereIs(x: number, y: number, z: number): string {
  if (y > 200) return "in your cottage";
  if (y > 20 && Math.hypot(x - PLACES.lighthouse.x, z - PLACES.lighthouse.z) < 6) return "at the top of the lighthouse";
  return NAMES.reduce((best, place) => (Math.hypot(place.x - x, place.z - z) < Math.hypot(best.x - x, best.z - z) ? place : best)).words;
}
