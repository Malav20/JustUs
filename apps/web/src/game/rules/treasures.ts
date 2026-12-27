// Yarn balls and golden fish hidden on the island, and places worth finding.

import type { Spot } from "./story.ts";

export const YARN: Spot[] = [
  { x: 24, z: 91 }, { x: -11.4, z: 91.2 }, { x: 40, z: 81 }, { x: -27, z: 96 }, { x: 62, z: 40 }, { x: 98, z: 40 },
  { x: -12.6, z: 11 }, { x: 34, z: -34 }, { x: -30, z: -60 }, { x: -88, z: -24 }, { x: -64, z: 30 }, { x: 88, z: -28 },
];

export const FISH: Spot[] = [
  { x: 6.75, z: 82 }, { x: 3.4, z: 154.6 }, { x: -46, z: 101 }, { x: -100, z: 60 }, { x: -5.4, z: -72.4 }, { x: 128, z: 4 },
  { x: 30, z: -112 }, { x: -60, z: -104 }, { x: 104, z: -52 }, { x: -116, z: 6 }, { x: 70, z: 100 }, { x: 14, z: -72 },
];

export interface Place {
  id: string;
  name: string;
  x: number;
  z: number;
  reach: number;
  /** How high up you have to be, above the sea. */
  above?: number;
}

export const HIDDEN_PLACES: Place[] = [
  { id: "place-tower", name: "The top of the lighthouse", x: 116, z: 6, reach: 4.8, above: 22 },
  { id: "place-log", name: "Inside the hollow log", x: -64, z: -27, reach: 1.1 },
  { id: "place-boat", name: "The boat with the sail", x: 2.8, z: 141, reach: 1.4, above: 0.2 },
  { id: "place-stones", name: "The ring of old stones", x: 62, z: -60, reach: 4 },
  { id: "place-pads", name: "The middle of the pond", x: 4.4, z: -65, reach: 1.2, above: 0 },
  { id: "place-shroom", name: "The tallest mushroom", x: -45.1, z: -31.8, reach: 1.6, above: 5 },
];
