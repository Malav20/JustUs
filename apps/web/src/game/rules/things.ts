// Loose things on the island that you can push, roll, stand on and throw into the sea.

import type { MaterialId } from "./materials.ts";
import type { LooseShape } from "../physics/physics.ts";

export type ThingLook = "crate" | "barrel" | "beachball" | "hay" | "pumpkin" | "coconut" | "bucket" | "log" | "stone";

export const THING_KINDS: Record<ThingLook, { shape: LooseShape; material: MaterialId; isLying?: boolean }> = {
  crate: { shape: { kind: "box", width: 0.62, height: 0.62, depth: 0.62 }, material: "wood" },
  barrel: { shape: { kind: "tube", radius: 0.3, height: 0.82 }, material: "wood" },
  beachball: { shape: { kind: "ball", radius: 0.36 }, material: "rubber" },
  hay: { shape: { kind: "box", width: 1.1, height: 0.55, depth: 0.6 }, material: "straw" },
  pumpkin: { shape: { kind: "ball", radius: 0.21 }, material: "fruit" },
  coconut: { shape: { kind: "ball", radius: 0.1 }, material: "fruit" },
  bucket: { shape: { kind: "tube", radius: 0.16, height: 0.32 }, material: "metal" },
  log: { shape: { kind: "tube", radius: 0.14, height: 1.3 }, material: "wood", isLying: true },
  stone: { shape: { kind: "box", width: 0.32, height: 0.26, depth: 0.3 }, material: "rock" },
};

export interface Thing { id: string; look: ThingLook; x: number; z: number; yaw: number; /** How far above the ground it starts, for a stack. */ up?: number }

const put = (id: string, look: ThingLook, x: number, z: number, yaw = 0, up = 0): Thing => ({ id, look, x, z, yaw, up });

export const THINGS: Thing[] = [
  // At the harbour side of the square
  put("crate-1", "crate", 14.6, 90.4, 0.3), put("crate-2", "crate", 15.4, 90.9, 0.7), put("crate-3", "crate", 15, 90.6, 0.5, 0.64),
  put("barrel-1", "barrel", 16.6, 88.6), put("barrel-2", "barrel", 17.2, 89.5), put("bucket-1", "bucket", 13.4, 91.4),
  // Along the path to the lighthouse
  put("log-1", "log", 47, 66.5, 1.1), put("pumpkin-1", "pumpkin", 30.6, 79.6), put("pumpkin-2", "pumpkin", 31.3, 80, 1), put("pumpkin-3", "pumpkin", 30.9, 80.5, 2), put("stone-1", "stone", 61, 56.4), put("stone-2", "stone", 61.7, 56.9, 1),
  // On the beach
  put("beachball-1", "beachball", -58, 82), put("coconut-1", "coconut", -61, 74.6), put("coconut-2", "coconut", -60.4, 75.2, 1), put("coconut-3", "coconut", -62, 75.6, 2), put("bucket-2", "bucket", -56.4, 84.6), put("log-2", "log", -67, 71, 2.2),
  // In the meadow
  put("hay-1", "hay", 12.4, 12.2, 0.2), put("hay-2", "hay", 13.7, 12.6, 0.5), put("hay-3", "hay", 13, 12.4, 0.3, 0.56), put("beachball-2", "beachball", 5.5, 9),
];
