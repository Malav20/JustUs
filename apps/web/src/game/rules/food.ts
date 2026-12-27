// What there is to eat: where it grows, what can be cooked from it, and what it does to you.
// Nobody ever has to eat. It is only nice.

export type FoodId = "fish" | "squid" | "berry" | "apple" | "honey" | "herb" | "mushroom" | "coconut" | "milk" | "flour";
/** Driftwood is carried like food, but only fires eat it. */
export type StoreId = FoodId | "wood";

export interface Food {
  id: StoreId;
  name: string;
  /** For more than one, or for some of it. */
  some: string;
  icon: string;
  /** What the button says where it grows, and where to look. */
  pick: string;
  where: string;
}

export const FOODS: Food[] = [
  { id: "fish", name: "Fish", some: "fish", icon: "🐟", pick: "", where: "Go fishing" },
  { id: "squid", name: "Squid", some: "squid", icon: "🦑", pick: "", where: "Fish in the sea, with some luck" },
  { id: "berry", name: "Berries", some: "berries", icon: "🫐", pick: "Pick the berries", where: "On bushes in the forest and the meadow" },
  { id: "apple", name: "Apple", some: "apples", icon: "🍎", pick: "Pick up the apples", where: "Under the big oak, and near the villages" },
  { id: "honey", name: "Honey", some: "honey", icon: "🍯", pick: "Ask the bees for honey", where: "Beehives stand where flowers grow" },
  { id: "herb", name: "Herbs", some: "herbs", icon: "🌿", pick: "Pick the herbs", where: "By the pond, and in the lavender" },
  { id: "mushroom", name: "Mushroom", some: "mushrooms", icon: "🍄", pick: "Pick the mushrooms", where: "Deep in the woods" },
  { id: "coconut", name: "Coconut", some: "coconuts", icon: "🥥", pick: "Take the coconut", where: "On the beach" },
  { id: "milk", name: "Milk", some: "milk", icon: "🥛", pick: "Fill a bottle with milk", where: "In the milk cans at the mill and the harbour" },
  { id: "flour", name: "Flour", some: "flour", icon: "🌾", pick: "Take some flour", where: "In the sacks at the mill and the harbour" },
  { id: "wood", name: "Driftwood", some: "driftwood", icon: "🪵", pick: "Pick up the driftwood", where: "Along the shores and near the camps" },
];
export const WOOD_NAME = "Driftwood";
export const findFood = (id: string): Food | undefined => FOODS.find((food) => food.id === id);
/** Nobody can carry a whole mountain. */
export const MOST_OF_ONE = 30;

/** Which catch goes into the pantry. The others are friends, and swim home. */
export const FROM_CATCH: Record<string, FoodId> = { sardine: "fish", clownfish: "fish", carp: "fish", koi: "fish", squid: "squid" };
export const SET_FREE: Record<string, string> = {
  puffer: "Much too prickly to eat. It grumbles, and swims home.",
  lobster: "Sir Lobster bows. You bow. He walks home sideways.",
  whale: "You give it a kiss on the nose, and it swims home to its mum.",
  frog: "It says thank you, and hops home.",
  turtle: "It winks at you, slowly, and paddles home.",
};

// ── where it grows ──────────────────────────────────────────────────────────
export interface Patch {
  food: StoreId;
  x: number;
  z: number;
  /** How much of it you get. */
  gives: number;
}

const patches = (food: StoreId, gives: number, spots: [number, number][]): Patch[] => spots.map(([x, z]) => ({ food, x, z, gives }));

export const PATCHES: Patch[] = [
  ...patches("berry", 2, [[-24, -8], [-68, -10], [30, -22], [-24, 30], [-22, 484], [24, 454]]),
  ...patches("apple", 2, [[18.2, 21.4], [50, 54], [-46, 44], [18, 487], [-30, 440]]),
  ...patches("honey", 1, [[-9, 4], [52, 8], [34, 492]]),
  ...patches("herb", 2, [[-10, -58], [20, -62], [60, 492], [58, 466]]),
  ...patches("mushroom", 2, [[-50, -46], [-78, -46], [-52, -12], [-56, 462], [-30, 458]]),
  ...patches("coconut", 1, [[-60, 84], [-93, 74], [-82, 494], [66, 548]]),
  ...patches("milk", 1, [[41, 26], [-8, 416]]),
  ...patches("flour", 1, [[42.6, 24.2], [-10, 419]]),
  ...patches("wood", 1, [[-54, 96], [-71, 95], [-96, 80], [-70, 72], [-44, 28], [-26, 40], [30, 118], [-22, 412], [44, 414], [-16, 494], [18, 512], [80, 480], [-26, 589]]),
];
export const GROWS_BACK_MS = 4 * 60 * 1000;

// ── cooking ─────────────────────────────────────────────────────────────────
export type EffectId = "swift" | "springy" | "feather" | "warm" | "glow" | "sparkle" | "hearts" | "rainbow";

export const EFFECTS: Record<EffectId, { icon: string; text: string }> = {
  swift: { icon: "💨", text: "You run faster" },
  springy: { icon: "🦘", text: "You jump higher" },
  feather: { icon: "🪶", text: "You fall as softly as a feather" },
  warm: { icon: "☀️", text: "Warm and dry, even after a swim" },
  glow: { icon: "💡", text: "You glow in the dark" },
  sparkle: { icon: "✨", text: "Your steps sparkle" },
  hearts: { icon: "💗", text: "Little hearts follow you" },
  rainbow: { icon: "🌈", text: "You leave a rainbow behind you" },
};

export interface Dish {
  id: string;
  name: string;
  icon: string;
  needs: Partial<Record<FoodId, number>>;
  effect: EffectId;
  /** Said with the first bite. */
  taste: string;
}

export const DISHES: Dish[] = [
  { id: "stickfish", name: "Fish on a stick", icon: "🍢", needs: { fish: 1 }, effect: "swift", taste: "Crispy outside, and gone in two bites." },
  { id: "bakedapple", name: "Baked apple", icon: "🍎", needs: { apple: 1, honey: 1 }, effect: "glow", taste: "It tastes the way a warm window looks." },
  { id: "tea", name: "Berry tea", icon: "🍵", needs: { berry: 1, herb: 1 }, effect: "warm", taste: "Warm down to the tip of your tail." },
  { id: "skewers", name: "Mushroom skewers", icon: "🍡", needs: { mushroom: 2, herb: 1 }, effect: "springy", taste: "The mushrooms still remember how to bounce." },
  { id: "candy", name: "Candied berries", icon: "🍭", needs: { berry: 2, honey: 1 }, effect: "rainbow", taste: "Now your tongue is purple. Show each other!" },
  { id: "hotmilk", name: "Milk with honey", icon: "🥛", needs: { milk: 1, honey: 1 }, effect: "hearts", taste: "For the end of a long day, or the start of a good night." },
  { id: "bread", name: "Honey bread", icon: "🍞", needs: { flour: 1, honey: 1 }, effect: "sparkle", taste: "Pip would have sent this across the sea." },
  { id: "pudding", name: "Coconut pudding", icon: "🍮", needs: { coconut: 1, milk: 1 }, effect: "feather", taste: "It wobbles. You wobble. Everybody wobbles." },
  { id: "chowder", name: "Captain's chowder", icon: "🥣", needs: { fish: 1, milk: 1, herb: 1 }, effect: "warm", taste: "Aye. That puts hair on a whisker." },
  { id: "pancakes", name: "Pancakes for two", icon: "🥞", needs: { flour: 1, milk: 1, berry: 1 }, effect: "hearts", taste: "One for you, one for you, and the last one for you, too." },
  { id: "pie", name: "Apple pie", icon: "🥧", needs: { apple: 2, flour: 1 }, effect: "swift", taste: "You could smell it from the lighthouse." },
  { id: "curry", name: "Squid curry", icon: "🍛", needs: { squid: 1, coconut: 1, herb: 1 }, effect: "springy", taste: "Hot! Hot! Oh, but good." },
  { id: "shake", name: "Beach shake", icon: "🥤", needs: { coconut: 1, berry: 1, apple: 1 }, effect: "feather", taste: "Summer, with a straw in it." },
  { id: "waffles", name: "Feast-day waffles", icon: "🧇", needs: { flour: 1, milk: 1, honey: 1, apple: 1 }, effect: "rainbow", taste: "Is it somebody's birthday? It is now." },
];
export const findDish = (id: string): Dish | undefined => DISHES.find((dish) => dish.id === id);
export const needsOf = (dish: Dish) => Object.entries(dish.needs) as [FoodId, number][];

/** What is still missing for a dish. */
export const missingFor = (dish: Dish, count: (id: FoodId) => number) => needsOf(dish).filter(([id, n]) => count(id) < n).map(([id]) => id);

/** Seconds from raw to burnt, and when it is golden. */
export const COOK_S = 6;
export const GOLDEN = [0.6, 0.8] as const;
export type Done = "raw" | "golden" | "burnt";

/** From 0, just put on, to 1, black. It goes a little faster towards the end. */
export const donenessAt = (seconds: number) => Math.min(1, (Math.max(0, seconds) / COOK_S) ** 1.25);
export const resultOf = (doneness: number): Done => (doneness < GOLDEN[0] ? "raw" : doneness <= GOLDEN[1] ? "golden" : "burnt");

export const RESULT_WORDS: Record<Done, string[]> = {
  golden: ["Golden and perfect!", "Just right! The whole camp smells of it.", "A masterpiece. Quick, before it gets cold!"],
  raw: ["A bit early… Let's call it fresh.", "Still pale. Very healthy, surely.", "Rare. Very rare. You could say unique."],
  burnt: ["A little crispy. That's where the taste is!", "Smoky! On purpose! Of course!", "The dark bits are the best bits, says nobody. But it's lovely."],
};

/** How long it does you good: longer when it is golden, and longest when you share it. */
export const effectMinutes = (done: Done, isShared: boolean) => (done === "golden" ? 5 : 3) + (isShared ? 3 : 0);
