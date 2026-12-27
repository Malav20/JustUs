// Something new every day, the same for both of you. A day you miss costs nothing.

import { randomFrom } from "./random.ts";
import type { Marks } from "./progress.ts";
import type { Spot } from "./story.ts";
import type { LandId } from "./terrain.ts";
import { VILLAGERS, type VillagerId } from "./villagers.ts";

/** Such as "20270114", by the clock of this device. */
export function dayOf(now: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`;
}

function luckOf(day: string, salt: string): () => number {
  let seed = 2166136261;
  for (const c of `${day} ${salt}`) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  const random = randomFrom(seed);
  random(); // the first number is still close to the seed
  return random;
}

export interface Wish {
  id: string;
  text: string;
  icon: string;
}

export const WISHES: Wish[] = [
  { id: "nap-fire", text: "Nap by the fire pit on the beach", icon: "🔥" },
  { id: "nap-oak", text: "Nap under the big oak in the meadow", icon: "🌳" },
  { id: "roof", text: "Sit on top of a roof in the village", icon: "🏠" },
  { id: "tower", text: "Climb to the top of the lighthouse", icon: "🗼" },
  { id: "swim", text: "Go for a swim in the sea", icon: "🌊" },
  { id: "log", text: "Run through the hollow log", icon: "🪵" },
  { id: "boat", text: "Sit in the boat with the sail", icon: "⛵" },
  { id: "hill", text: "Sit on the bench on the hill", icon: "🌸" },
  { id: "pads", text: "Stand on a lily pad", icon: "🪷" },
  { id: "chat", text: "Chat with three villagers", icon: "💬" },
  { id: "shroom", text: "Stand on the tallest mushroom", icon: "🍄" },
  { id: "pier", text: "Stretch at the end of the pier", icon: "🎣" },
  { id: "mill", text: "Sing a song at the windmill", icon: "🎶" },
  { id: "castle", text: "Sit on the sandcastle", icon: "🏰" },
];

/** For Bramble's island. Their marks are "wish-<day>-shore-…". */
export const SHORE_WISHES: Wish[] = [
  { id: "shore-tree", text: "Climb to the top of the great tree", icon: "🌳" },
  { id: "shore-soak", text: "Sit in the hot spring", icon: "♨️" },
  { id: "shore-falls", text: "Swim under the waterfall", icon: "💦" },
  { id: "shore-lavender", text: "Nap in the lavender", icon: "🪻" },
  { id: "shore-tower", text: "Climb the tower on the headland", icon: "🏮" },
  { id: "shore-echo", text: "Sing a song in the gorge", icon: "🎶" },
  { id: "shore-gaze", text: "Sit on the harbour pier and look across the sea", icon: "🌅" },
  { id: "shore-chat", text: "Chat with three of the islanders", icon: "💬" },
];

export const WISHES_A_DAY = 3;
export const SHORE_WISHES_A_DAY = 2;

export function wishesOf(day: string, land: LandId = "home"): Wish[] {
  const isHome = land === "home";
  const random = luckOf(day, isHome ? "wishes" : "shore wishes");
  const pool = isHome ? [...WISHES] : [...SHORE_WISHES];
  return Array.from({ length: isHome ? WISHES_A_DAY : SHORE_WISHES_A_DAY }, () => pool.splice(Math.floor(random() * pool.length), 1)[0]);
}

/** One wish a day that takes both of you. */
export const PAIR_WISHES: Wish[] = [
  { id: "nuzzle", text: "Nuzzle each other", icon: "💞" },
  { id: "tails", text: "Walk 60 metres holding tails", icon: "🐾" },
  { id: "nap", text: "Nap right next to each other", icon: "😴" },
  { id: "race", text: "Race each other through the meadow", icon: "🏁" },
  { id: "rally", text: "Bat the yarn ball back and forth 6 times", icon: "🧶" },
  { id: "hide", text: "Play hide and seek", icon: "🙈" },
  { id: "photo", text: "Take a photo with both of you in it", icon: "📸" },
  { id: "hill", text: "Sit together on the hill", icon: "🌅" },
  { id: "home", text: "Be at home together", icon: "🏡" },
];

export const pairWishOf = (day: string): Wish => PAIR_WISHES[Math.floor(luckOf(day, "pair")() * PAIR_WISHES.length)];
export const pairWishMark = (day: string) => `pair-${day}`;

export const wishMark = (day: string, wish: Wish) => `wish-${day}-${wish.id}`;

const PRESENTS: (Spot & { near: string })[] = [
  { x: -12, z: 60, near: "in the grass north of the village" },
  { x: 30, z: 92, near: "east of the village, towards the sea" },
  { x: -36, z: 70, near: "beside the path to the beach" },
  { x: -92, z: 78, near: "at the far end of the beach" },
  { x: 58, z: 68, near: "along the path to the lighthouse" },
  { x: 107, z: -4, near: "beside the lighthouse" },
  { x: 48, z: 34, near: "behind the windmill" },
  { x: -20, z: 20, near: "at the edge of the meadow" },
  { x: 22, z: -4, near: "in the flowers north of the meadow" },
  { x: 14, z: -84, near: "on the far side of the pond" },
  { x: -48, z: -20, near: "where the forest begins" },
  { x: -80, z: -48, near: "deep in the forest" },
  { x: 74, z: -44, near: "halfway up the hill" },
  { x: 40, z: -74, near: "between the pond and the hill" },
  { x: 92, z: 48, near: "above the eastern shore" },
];

export function presentOf(day: string): Spot & { near: string; mark: string } {
  const spot = PRESENTS[Math.floor(luckOf(day, "present")() * PRESENTS.length)];
  return { ...spot, mark: `present-${day}` };
}

const GENEROUS = 0.5;

/** What a villager gives today when you chat, or null. The keepsake is null once you have both. */
export function treatOf(day: string, id: VillagerId, marks: Marks): { mark: string; keepsake: string | null } | null {
  const mark = `treat-${day}-${id}`;
  if (marks.has(mark) || luckOf(day, id)() > GENEROUS) return null;
  const { keepsakes } = VILLAGERS.find((v) => v.id === id)!;
  return { mark, keepsake: keepsakes.find((k) => !marks.has(`keep-${k.id}`))?.id ?? null };
}
