// Whether one of today's wishes has just come true.

import { SHORE_PLACES } from "../rules/shore";
import { PLACES, VILLAGE_HEIGHT, groundHeight } from "../rules/terrain";
import type { Walker } from "../walker";

export interface Doings {
  me: Walker;
  isSpeaking: boolean;
  /** How many villagers you have talked to today. */
  chats: number;
  /** And how many of them live on Bramble's island. */
  shoreChats: number;
}

const { tree, spring, falls, lavender, gorge, beacon, pier: farPier } = SHORE_PLACES;
const { beach, meadow, village, lighthouse, windmill, hill, pier } = PLACES;

const CHECKS: Record<string, (d: Doings, near: (x: number, z: number) => number, up: number) => boolean> = {
  "nap-fire": ({ me }, near) => me.motion.pose === "nap" && near(beach.x - 16, beach.z + 9) < 5.5,
  "nap-oak": ({ me }, near) => me.motion.pose === "nap" && near(meadow.x + 15, meadow.z + 4.5) < 5.5,
  roof: ({ me }, near) => isResting(me) && near(village.x, village.z) < 27 && me.position.y > VILLAGE_HEIGHT + 2.7,
  tower: ({ me }, near) => near(lighthouse.x, lighthouse.z) < 4.8 && me.position.y > 23,
  swim: ({ me }) => me.isSwimming && Math.hypot(me.position.x, me.position.z) > 90,
  log: (_, near) => near(-64, -27) < 1.2,
  boat: ({ me }, near) => isResting(me) && near(pier.x - 3.2, pier.z + 17) < 1.7 && me.position.y > 0.2,
  hill: ({ me }, near, up) => isResting(me) && near(hill.x - 1.4, hill.z + 2) < 1.5 && up > 0.4,
  pads: ({ me }, near) => near(PLACES.pond.x, PLACES.pond.z) < 9 && !me.isSwimming && me.position.y > 0.04 && me.position.y < 0.2,
  chat: ({ chats }) => chats >= 3,
  shroom: ({ me }, near) => near(-45.1, -31.8) < 1.7 && me.position.y > groundHeight(-45.1, -31.8) + 2.4,
  pier: ({ me }, near) => me.motion.pose === "stretch" && near(pier.x, pier.z + 29.5) < 4.5,
  mill: ({ isSpeaking }, near) => isSpeaking && near(windmill.x, windmill.z) < 9,
  castle: ({ me }, near, up) => isResting(me) && near(beach.x + 1, beach.z + 5) < 1.7 && up > 0.25,
  "shore-tree": ({ me }, near) => near(tree.x, tree.z) < 8 && me.position.y > 15,
  "shore-soak": ({ me }, near) => (isResting(me) || me.isSwimming) && near(spring.x, spring.z) < 7.5 && me.position.y < 0.6,
  "shore-falls": ({ me }, near) => me.isSwimming && near(falls.x, falls.z) < 8,
  "shore-lavender": ({ me }, near) => me.motion.pose === "nap" && near(lavender.x, lavender.z) < 24,
  "shore-tower": ({ me }, near, up) => near(beacon.x, beacon.z) < 5 && up > 4,
  "shore-echo": ({ me, isSpeaking }, near) => isSpeaking && Math.abs(me.position.x - gorge.x) < 7 && near(gorge.x, gorge.z) < 21,
  "shore-gaze": ({ me }, near) => isResting(me) && near(farPier.x, farPier.z - 18) < 16 && me.position.y > 0.5 && Math.abs(me.position.x) < 5,
  "shore-chat": ({ shoreChats }) => shoreChats >= 3,
};

const isResting = (me: Walker) => ["sit", "lie", "nap"].includes(me.motion.pose);

export function isWishTrue(id: string, doings: Doings): boolean {
  const { x, y, z } = doings.me.position;
  return CHECKS[id]?.(doings, (ax, az) => Math.hypot(x - ax, z - az), y - groundHeight(x, z)) ?? false;
}
