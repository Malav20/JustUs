// What lies around on both islands right now, for quests.ts to put there.

import { presentOf } from "../rules/daily";
import type { Marks } from "../rules/progress";
import type { Spot, StoryPlace } from "../rules/story";
import { BELLS, FISH, YARN } from "../rules/treasures";
import { VILLAGERS, favourState } from "../rules/villagers";
import type { ItemLook } from "./item-shapes";

export interface Lying {
  mark: string;
  spot: Spot;
  look: ItemLook | null;
  /** What the paw button says. Null for things that you pick up by walking over them. */
  action: string | null;
  isStory: boolean;
  isStill: boolean;
}

/** Looks of story steps that aren't things to put down: the island has them already. */
const PART_OF_ISLAND = ["none", "lantern", "stone"];
const STILL: ItemLook[] = ["cross", "mushroom", "lily", "plank", "leaf", "towel", "jar"];

/** Everything that hasn't been found yet. The story is the one of the island you are on. */
export function thingsToFind(marks: Marks, story: StoryPlace | null, day: string): Lying[] {
  const things: Lying[] = [];
  const add = (mark: string, spot: Spot, look: ItemLook | null, action: string | null = null, isStory = false) => {
    if (!marks.has(mark)) things.push({ mark, spot, look, action, isStory, isStill: look !== null && STILL.includes(look) });
  };
  const step = story?.step;
  if (story && step && step.kind !== "talk") {
    const look = step.look && !PART_OF_ISLAND.includes(step.look) ? (step.look as ItemLook) : null;
    for (const { mark, spot } of story.open) add(mark, spot, look, step.kind === "visit" ? null : step.action ?? null, true);
  }
  for (const villager of VILLAGERS) {
    const { item, spots } = villager.favour;
    if (item === "tag" || favourState(villager, marks) !== "busy") continue;
    spots.forEach((spot, i) => add(`favour-${villager.id}-${i + 1}`, spot, item));
  }
  YARN.forEach((spot, i) => add(`yarn-${i + 1}`, spot, "yarn"));
  FISH.forEach((spot, i) => add(`fish-${i + 1}`, spot, "fish"));
  BELLS.forEach((spot, i) => add(`bell-${i + 1}`, spot, "bell"));
  const present = presentOf(day);
  add(present.mark, present, "present", "Open the present");
  return things;
}
