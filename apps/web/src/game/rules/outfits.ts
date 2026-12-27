// What your animal can wear, and how you get it.

import { ADVENTURES } from "./adventures.ts";
import { countDates } from "./date.ts";
import { countHearts, countMarks, friendshipOf, type Marks } from "./progress.ts";
import { ALL_CHAPTERS, BOOKS, BOTH_LIGHTS, BOTH_MARK } from "./story.ts";
import { VILLAGERS } from "./villagers.ts";

export type Slot = "head" | "face" | "neck";

export interface Outfit {
  id: string;
  name: string;
  icon: string;
  slot: Slot;
}

export const OUTFITS: Outfit[] = [
  { id: "scarf", name: "Sailor's scarf", icon: "🧣", slot: "neck" },
  { id: "straw", name: "Straw hat", icon: "👒", slot: "head" },
  { id: "glasses", name: "Round glasses", icon: "👓", slot: "face" },
  { id: "flowers", name: "Flower crown", icon: "🌼", slot: "head" },
  { id: "shades", name: "Sunglasses", icon: "🕶️", slot: "face" },
  { id: "stars", name: "Starry scarf", icon: "✨", slot: "neck" },
  { id: "crown", name: "Lightkeeper's crown", icon: "👑", slot: "head" },
  { id: "cap", name: "Captain's cap", icon: "🧢", slot: "head" },
  { id: "beret", name: "Baker's beret", icon: "🎨", slot: "head" },
  { id: "chick", name: "Chick on your head", icon: "🐥", slot: "head" },
  { id: "bow", name: "Bow tie", icon: "🎀", slot: "neck" },
  { id: "lily", name: "Lily behind the ear", icon: "🌷", slot: "head" },
  { id: "shells", name: "Shell necklace", icon: "🐚", slot: "neck" },
  { id: "party", name: "Party hat", icon: "🥳", slot: "head" },
  { id: "berry", name: "Strawberry hat", icon: "🍓", slot: "head" },
  { id: "mango", name: "Mango hat", icon: "🥭", slot: "head" },
  { id: "hearts", name: "Heart glasses", icon: "💕", slot: "face" },
  { id: "wizard", name: "Wizard's hat", icon: "🧙", slot: "head" },
  { id: "halo", name: "Ring of fireflies", icon: "💫", slot: "head" },
  { id: "bucket", name: "Bramble's rain hat", icon: "🪣", slot: "head" },
  { id: "acorn", name: "Acorn cap", icon: "🌰", slot: "head" },
  { id: "antennas", name: "Bee antennas", icon: "🐝", slot: "head" },
  { id: "sailor", name: "Sailor's collar", icon: "⚓", slot: "neck" },
  { id: "crystals", name: "Crystal crown", icon: "💎", slot: "head" },
  { id: "headlamp", name: "Lantern on a headband", icon: "🔦", slot: "head" },
  { id: "bell", name: "Old harbour bell", icon: "🔔", slot: "neck" },
  { id: "pencil", name: "Carpenter's pencil", icon: "✏️", slot: "head" },
  { id: "monocle", name: "Poet's monocle", icon: "🧐", slot: "face" },
  { id: "lavender", name: "Lavender wreath", icon: "🪻", slot: "head" },
  { id: "towel", name: "Perfectly folded towel", icon: "🧖", slot: "head" },
  { id: "goggles", name: "Explorer's goggles", icon: "🥽", slot: "face" },
  { id: "locket", name: "Two-light locket", icon: "💛", slot: "neck" },
  { id: "rose", name: "Rose behind the ear", icon: "🌹", slot: "head" },
  { id: "moonpin", name: "Moon and star hairpin", icon: "🌙", slot: "head" },
  { id: "pilot", name: "Pilot's scarf", icon: "🎈", slot: "neck" },
  { id: "tophat", name: "Top hat", icon: "🎩", slot: "head" },
  { id: "gingham", name: "Picnic scarf", icon: "🧺", slot: "neck" },
  { id: "treasure", name: "Treasure hunter's hat", icon: "🏴‍☠️", slot: "head" },
  { id: "headphones", name: "Headphones", icon: "🎧", slot: "head" },
  { id: "leftheart", name: "Left half of a heart", icon: "💞", slot: "neck" },
  { id: "rightheart", name: "Right half of a heart", icon: "💞", slot: "neck" },
];

export const findOutfit = (id: string | null): Outfit | undefined => OUTFITS.find((outfit) => outfit.id === id);

/** Friendship levels that bring something to wear. */
export const LEVEL_OUTFITS: Record<number, string> = { 3: "berry", 5: "mango", 7: "hearts", 9: "wizard", 12: "halo" };

/** From evenings for two: how to get them, and whether you have. */
const DATES: Record<string, { how: string; isOwned: (marks: Marks) => boolean }> = {
  rose: { how: "Dance a whole song together", isOwned: (marks) => countMarks(marks, "date-dance-") > 0 },
  moonpin: { how: "Look at the stars together", isOwned: (marks) => countMarks(marks, "date-stars-") > 0 },
  pilot: { how: "Fly in the balloon", isOwned: (marks) => countMarks(marks, "date-balloon-") > 0 || marks.has("date-flown") },
  tophat: { how: "Balloon, stars and a dance on one day", isOwned: (marks) => countDates(marks) > 0 },
};
export const DATE_OUTFITS = Object.keys(DATES);

/** How to get each one, in words. */
export function howToGet(id: string): string {
  if (id === BOTH_LIGHTS.outfit) return "Finish both stories";
  if (DATES[id]) return DATES[id].how;
  for (const { land, chapters } of Object.values(BOOKS)) {
    const chapter = chapters.findIndex((c) => c.outfit === id);
    if (chapter >= 0) return `Finish chapter ${chapter + 1}${land === "shore" ? " on Bramble's island" : ""}`;
  }
  const adventure = ADVENTURES.find(({ outfits }) => outfits && Object.values(outfits).includes(id));
  if (adventure) return `Two paths: ${adventure.title}`;
  const villager = VILLAGERS.find((v) => v.favour.outfit === id);
  if (villager) return `Do ${villager.name} a favour`;
  const level = Object.keys(LEVEL_OUTFITS).find((l) => LEVEL_OUTFITS[Number(l)] === id);
  return `Friendship level ${level}`;
}

export function ownedOutfits(marks: Marks): Set<string> {
  const owned = new Set<string>();
  for (const chapter of ALL_CHAPTERS) if (marks.has(`chapter-${chapter.id}`)) owned.add(chapter.outfit);
  if (marks.has(BOTH_MARK)) owned.add(BOTH_LIGHTS.outfit);
  for (const villager of VILLAGERS) if (marks.has(`favour-done-${villager.id}`)) owned.add(villager.favour.outfit);
  for (const { mark, outfits } of ADVENTURES) if (outfits && marks.has(mark)) Object.values(outfits).forEach((id) => owned.add(id));
  for (const [id, { isOwned }] of Object.entries(DATES)) if (isOwned(marks)) owned.add(id);
  const { level } = friendshipOf(countHearts(marks));
  for (const [needed, id] of Object.entries(LEVEL_OUTFITS)) if (level >= Number(needed)) owned.add(id);
  return owned;
}
