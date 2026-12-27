// Says in words where something is.

import { COTTAGE } from "./pastimes.ts";
import { REEF, REEF_PLACES } from "./reef.ts";
import { SHORE_PLACES } from "./shore.ts";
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
  { ...SHORE_PLACES.harbour, words: "in Bramble's harbour" },
  { x: SHORE_PLACES.pier.x, z: 380, words: "on Bramble's pier" },
  { ...SHORE_PLACES.boathouse, words: "at the boathouse" },
  { ...SHORE_PLACES.beacon, words: "at the beacon" },
  { ...SHORE_PLACES.tree, words: "by the great tree" },
  { ...SHORE_PLACES.lavender, words: "in the lavender" },
  { ...SHORE_PLACES.camp, words: "at the camp" },
  { ...SHORE_PLACES.falls, words: "at the waterfall" },
  { ...SHORE_PLACES.spring, words: "at the hot spring" },
  { ...SHORE_PLACES.gorge, words: "in the crystal gorge" },
];

export function whereIs(x: number, y: number, z: number): string {
  if (y > 200) return "in your cottage";
  if (y < -1.2 && z > REEF.z - REEF.size / 2) return Math.hypot(x - REEF_PLACES.wreck.x, z - REEF_PLACES.wreck.z) < 18 ? "at the old wreck" : "under the sea";
  if (z > REEF.z - REEF.size / 2 && z < REEF.z + REEF.size / 2 + 34) return "out at sea";
  if (y > 15 && Math.hypot(x - SHORE_PLACES.tree.x, z - SHORE_PLACES.tree.z) < 6) return "at the top of the great tree";
  if (y > 17 && Math.hypot(x - SHORE_PLACES.beacon.x, z - SHORE_PLACES.beacon.z) < 6) return "at the top of the beacon";
  if (y > 20 && Math.hypot(x - PLACES.lighthouse.x, z - PLACES.lighthouse.z) < 6) return "at the top of the lighthouse";
  return NAMES.reduce((best, place) => (Math.hypot(place.x - x, place.z - z) < Math.hypot(best.x - x, best.z - z) ? place : best)).words;
}
