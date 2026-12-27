// What there is to do besides the story: fishing, racing, carrying big things together, and
// what your cottage can be furnished with.

import { countMarks, type Marks } from "./progress.ts";
import { BOOKS, BOTH_MARK, type Spot } from "./story.ts";
import type { LandId } from "./terrain.ts";
import { VILLAGERS, landOf } from "./villagers.ts";

// ── fishing ─────────────────────────────────────────────────────────────────
export interface FishKind {
  id: string;
  name: string;
  icon: string;
  water: "sea" | "pond";
  /** How many of a hundred. */
  share: number;
  /** Shortest and longest, in centimetres. */
  size: [number, number];
}

export const FISH_KINDS: FishKind[] = [
  { id: "sardine", name: "Silver sardine", icon: "🐟", water: "sea", share: 34, size: [9, 18] },
  { id: "clownfish", name: "Cheeky clownfish", icon: "🐠", water: "sea", share: 26, size: [7, 14] },
  { id: "puffer", name: "Grumpy pufferfish", icon: "🐡", water: "sea", share: 18, size: [15, 34] },
  { id: "squid", name: "Shy squid", icon: "🦑", water: "sea", share: 12, size: [20, 55] },
  { id: "lobster", name: "Sir Lobster", icon: "🦞", water: "sea", share: 7, size: [25, 60] },
  { id: "whale", name: "Very small whale", icon: "🐳", water: "sea", share: 3, size: [40, 70] },
  { id: "carp", name: "Sleepy carp", icon: "🐟", water: "pond", share: 45, size: [20, 48] },
  { id: "koi", name: "Royal koi", icon: "🎏", water: "pond", share: 30, size: [25, 60] },
  { id: "frog", name: "A frog, surprised", icon: "🐸", water: "pond", share: 18, size: [6, 11] },
  { id: "turtle", name: "Wise old turtle", icon: "🐢", water: "pond", share: 7, size: [18, 40] },
];

/** Where to sit, and which way to look. */
export const FISHING_SPOTS: { x: number; z: number; heading: number; water: FishKind["water"] }[] = [
  { x: 6, z: 154.9, heading: 0, water: "sea" },
  { x: 2.9, z: 153.6, heading: -Math.PI / 2, water: "sea" },
  { x: 9.1, z: 154.9, heading: Math.PI / 2, water: "sea" },
  { x: 4, z: -60.2, heading: Math.PI, water: "pond" },
  // The end of the pier on Bramble's island
  { x: -1.6, z: 371.2, heading: Math.PI, water: "sea" },
  { x: 1.6, z: 371.2, heading: Math.PI, water: "sea" },
];

export function catchFish(water: FishKind["water"], luck: number, sizeLuck: number): { kind: FishKind; size: number } {
  const kinds = FISH_KINDS.filter((kind) => kind.water === water);
  let left = luck * kinds.reduce((sum, kind) => sum + kind.share, 0);
  const kind = kinds.find((k) => (left -= k.share) < 0) ?? kinds[0];
  return { kind, size: Math.round(kind.size[0] + (kind.size[1] - kind.size[0]) * sizeLuck ** 1.6) };
}

// ── racing ──────────────────────────────────────────────────────────────────
export const RACE_START = { x: 3.6, z: 46.5 };
/** Run through these one after the other. */
export const RACE_RINGS: { x: number; z: number }[] = [
  { x: -1, z: 32 }, { x: -13, z: 16 }, { x: -26, z: 3 }, { x: -12, z: -8 }, { x: 6, z: 0 }, { x: 22, z: 10 }, { x: 28, z: 28 }, { x: 14, z: 38 }, { x: 3.6, z: 46.5 },
];
export const RING_REACH = 2.7;

// ── carrying ────────────────────────────────────────────────────────────────
export interface CarryJob {
  id: string;
  name: string;
  icon: string;
  from: Spot;
  to: Spot & { name: string };
  done: string;
}

export const CARRY_JOBS: CarryJob[] = [
  { id: "cake", name: "Mabel's giant cake", icon: "🎂", from: { x: 9.6, z: 70.6 }, to: { x: 34, z: 26.4, name: "the windmill" }, done: "Not one cherry fell off! The miller is crying a little." },
  { id: "log", name: "a mighty log", icon: "🪵", from: { x: -46, z: -10 }, to: { x: -86, z: 82.6, name: "the fire on the beach" }, done: "That will burn all winter. Sunny wants to keep it as a stick." },
  { id: "star", name: "the fallen star", icon: "🌟", from: { x: 95, z: -30 }, to: { x: -30.5, z: 57.5, name: "your cottage" }, done: "It still glows. Now it glows for the two of you." },
];

export const carryJobNow = (marks: Marks): CarryJob | null => CARRY_JOBS.find((job) => !marks.has(`carried-${job.id}`)) ?? null;

// ── the cottage ─────────────────────────────────────────────────────────────
export interface Furniture {
  id: string;
  name: string;
  icon: string;
  /** Width and depth, for walking round it; none for a rug. */
  size: [number, number] | null;
  /** Height to stand on, or null for things that can't be stood on. */
  top: number | null;
  how: string;
  isOwned(marks: Marks): boolean;
}

/** Each island counts for itself: Bramble's story doesn't finish yours. */
const chapters = (marks: Marks, land: LandId = "home") => BOOKS[land].chapters.filter((chapter) => marks.has(`chapter-${chapter.id}`)).length;
const favours = (marks: Marks) => VILLAGERS.filter((v) => landOf(v) === "home" && marks.has(`favour-done-${v.id}`)).length;
const has = (mark: string) => (marks: Marks) => marks.has(mark);

export const FURNITURE: Furniture[] = [
  { id: "rug", name: "Round rug", icon: "🟠", size: null, top: null, how: "Yours from the start", isOwned: () => true },
  { id: "bed", name: "Basket for two", icon: "🛏️", size: [2.2, 1.7], top: 0.26, how: "Yours from the start", isOwned: () => true },
  { id: "lamp", name: "Reading lamp", icon: "💡", size: [0.5, 0.5], top: null, how: "Finish chapter 1", isOwned: (m) => chapters(m) >= 1 },
  { id: "table", name: "Tea table", icon: "🫖", size: [1.5, 1.1], top: 0.62, how: "Finish chapter 2", isOwned: (m) => chapters(m) >= 2 },
  { id: "shelf", name: "Bookshelf", icon: "📚", size: [1.9, 0.55], top: 2.1, how: "Finish chapter 3", isOwned: (m) => chapters(m) >= 3 },
  { id: "sofa", name: "Soft sofa", icon: "🛋️", size: [2.6, 1.1], top: 0.55, how: "Finish chapter 4", isOwned: (m) => chapters(m) >= 4 },
  { id: "musicbox", name: "Pip's music box", icon: "🎶", size: [0.8, 0.6], top: 0.5, how: "Finish chapter 5", isOwned: (m) => chapters(m) >= 5 },
  { id: "window", name: "Six-coloured glass", icon: "🪟", size: [1.5, 0.3], top: null, how: "Finish the story", isOwned: (m) => chapters(m) >= 7 },
  { id: "yarn", name: "Basket of yarn", icon: "🧶", size: [0.9, 0.9], top: null, how: "Find 6 yarn balls", isOwned: (m) => countMarks(m, "yarn-") >= 6 },
  { id: "tower", name: "Scratching tower", icon: "🗼", size: [1.2, 1.2], top: 1.5, how: "Find all 12 yarn balls", isOwned: (m) => countMarks(m, "yarn-") >= 12 },
  { id: "bowl", name: "Golden fish bowl", icon: "🐠", size: [0.8, 0.8], top: null, how: "Find 6 golden fish", isOwned: (m) => countMarks(m, "fish-") >= 6 },
  { id: "tank", name: "Aquarium", icon: "🐡", size: [1.8, 0.7], top: 1.25, how: "Catch 5 kinds of fish", isOwned: (m) => countMarks(m, "catch-") >= 5 },
  { id: "plant", name: "Leafy friend", icon: "🪴", size: [0.7, 0.7], top: null, how: "Do 2 favours", isOwned: (m) => favours(m) >= 2 },
  { id: "tree", name: "Little cherry tree", icon: "🌸", size: [0.8, 0.8], top: null, how: "Do all 7 favours in your village", isOwned: (m) => favours(m) >= 7 },
  { id: "cakestand", name: "Cake for later", icon: "🎂", size: [0.8, 0.8], top: null, how: "Carry the giant cake together", isOwned: has("carried-cake") },
  { id: "fireplace", name: "Fireplace", icon: "🔥", size: [2.1, 0.9], top: 1.7, how: "Carry the mighty log together", isOwned: has("carried-log") },
  { id: "star", name: "Fallen star", icon: "🌟", size: [0.7, 0.7], top: null, how: "Carry the fallen star together", isOwned: has("carried-star") },
  { id: "trophy", name: "Racing cup", icon: "🏆", size: [0.6, 0.6], top: null, how: "Finish a race", isOwned: has("raced-once") },
  { id: "picture", name: "Your newest photo", icon: "🖼️", size: [1.3, 0.35], top: null, how: "Take a photo", isOwned: has("photo-once") },
  { id: "beelamp", name: "Beehive lamp", icon: "🐝", size: [0.6, 0.6], top: null, how: "Finish chapter 3 on Bramble's island", isOwned: (m) => chapters(m, "shore") >= 3 },
  { id: "ship", name: "Bramble's boat, very small", icon: "⛵", size: [1.3, 0.6], top: null, how: "Finish the story of Bramble's island", isOwned: (m) => chapters(m, "shore") >= BOOKS.shore.chapters.length },
  { id: "chest", name: "Treasure chest", icon: "🪙", size: [1.2, 0.8], top: 0.72, how: "Open the chest in the sunken ship", isOwned: has("sea-chest") },
  { id: "twolights", name: "Two little lights", icon: "💡", size: [1.3, 0.55], top: null, how: "Finish the stories of both islands", isOwned: has(BOTH_MARK) },
];

// The cottage stands between the village and the beach. Its room is high up in the sky, right
// above it, where nobody sees that it is bigger inside.
export const COTTAGE = { x: -34, z: 52, yaw: 0.55 };
export const ROOM = { y: 300, width: 13, depth: 10, height: 4.4 };

/** Keeps furniture inside the walls. */
export function insideRoom(x: number, z: number, size: [number, number] | null, turn: number): { x: number; z: number } {
  const [w, d] = size ?? [2.6, 2.6];
  const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  const reachX = ROOM.width / 2 - (w * cos + d * sin) / 2 - 0.05, reachZ = ROOM.depth / 2 - (w * sin + d * cos) / 2 - 0.05;
  return { x: Math.max(-reachX, Math.min(reachX, x)), z: Math.max(-reachZ, Math.min(reachZ, z)) };
}
