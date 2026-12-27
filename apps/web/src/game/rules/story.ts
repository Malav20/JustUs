// The stories. This one is "The light between us": a cat and a dog who lived apart lit a lamp every
// night, so each knew the other was there. You two put their light back together.
// The one of Bramble's island is in shore-story.ts.

import type { Marks } from "./progress.ts";
import { SHORE_BOOK, shoreAwakeOf } from "./shore-story.ts";
import type { LandId } from "./terrain.ts";
import type { VillagerId } from "./villagers.ts";

export interface Spot {
  x: number;
  z: number;
  /** Set for things that are under something else; otherwise they lie on top. */
  onGround?: boolean;
  /** For a height of its own. */
  y?: number;
  /** From how far it can be used, if not from close by. */
  reach?: number;
}

/** What has to be done. Each spot leaves its own mark: the step's name and a number. */
export interface Step {
  id: string;
  goal: string;
  kind: "talk" | "pick" | "touch" | "visit";
  /** For a talk. */
  villager?: VillagerId;
  lines?: string[];
  spots?: Spot[];
  /** Which spots may be touched: any of them, or only the next one. */
  inOrder?: boolean;
  /** What to call the button, for example "Light the lantern". */
  action?: string;
  look?: "bottle" | "glass" | "cog" | "lantern" | "pearl" | "cross" | "stone" | "none"
    | "plank" | "cloth" | "honeycomb" | "crystal" | "page" | "bee"
    | "apple" | "jar" | "lily" | "shell" | "mushroom" | "leaf" | "note" | "firefly";
  color?: string;
  /** Said when the step is done. */
  after?: string;
}

/** Parts of the island that wake up as the story goes on. */
export type Wonder = "mill" | "lanterns" | "fountain" | "fire" | "stones" | "light" | "tree" | "bees" | "beacon";

export interface Chapter {
  id: string;
  title: string;
  steps: Step[];
  wakes?: Wonder;
  /** The step after which it wakes; the last one if left out. */
  wakesAfter?: string;
  letter: { from: "Pip" | "Bramble" | "Pip and Bramble"; text: string };
  outfit: string;
}

/** The story of one island. */
export interface Book {
  land: LandId;
  title: string;
  intro: string;
  chapters: Chapter[];
}

export const GLASS_COLORS = ["#ff5a52", "#ff9f3d", "#5fd068", "#4fb4f0", "#b07cf0", "#ffd84a"];

export const CHAPTERS: Chapter[] = [
  {
    id: "bottle",
    title: "A letter in a bottle",
    steps: [
      {
        id: "captain", kind: "talk", villager: "captain", goal: "Meet the old captain on the pier",
        lines: [
          "New paws on my pier! Welcome, welcome. I'm Captain Biscuit.",
          "You've noticed it too, eh? Our lighthouse. Dark as the bottom of a barrel, for more winters than I can count.",
          "Funny thing. A bottle washed up on the sand this morning, just east of here. My knees won't let me near it. Would you two have a look?",
        ],
      },
      { id: "bottle", kind: "pick", goal: "Find the bottle on the shore", spots: [{ x: 21, z: 129.5 }], look: "bottle", action: "Open the bottle" },
      {
        id: "red", kind: "pick", goal: "Something red glints on the purple roof. Climb up!", spots: [{ x: -4.3, z: 64.86 }], look: "glass", color: GLASS_COLORS[0], action: "Take the red glass",
        after: "A piece of red glass, warm as a paw. It belongs to the great lamp!",
      },
    ],
    letter: {
      from: "Pip",
      text: "Dear Bramble,\n\nYou say the far shore isn't really far. That is easy to say with long legs. From where I sit, there is a whole sea between us.\n\nSo here is my idea. Every night I'll light the big lamp. When you see it, light yours. Then we'll both know: you're there, and I'm here.\n\nYour Pip",
    },
    outfit: "scarf",
  },
  {
    id: "mill",
    title: "The mill that stopped",
    steps: [
      {
        id: "miller", kind: "talk", villager: "miller", goal: "Ask the miller about the letter",
        lines: [
          "Pip and Bramble? My grandmother told me about those two! Pip ground the corn right here, so there'd be bread to send across the sea.",
          "The sails haven't turned since the great storm. Three wooden cogs flew off into the meadow, and nobody ever found them all.",
          "Find them, and I'd bet my whiskers this old mill remembers a thing or two.",
        ],
      },
      { id: "cog", kind: "pick", goal: "Find the mill's lost cogs in the meadow", spots: [{ x: 17.4, z: 15.6 }, { x: -15.2, z: 28.4 }, { x: -9.5, z: -7 }], look: "cog", action: "Pick up the cog" },
      { id: "fix", kind: "touch", goal: "Put the cogs back in the mill", spots: [{ x: 34.6, z: 19.6, onGround: true, reach: 2.8 }], look: "none", action: "Fix the mill", after: "Creak… crack… whoosh! The sails are turning again." },
      { id: "orange", kind: "pick", goal: "Something fell from the sails. Take a look!", spots: [{ x: 32.4, z: 22.6 }], look: "glass", color: GLASS_COLORS[1], action: "Take the orange glass" },
    ],
    wakes: "mill", wakesAfter: "fix",
    letter: {
      from: "Bramble",
      text: "Dear Pip,\n\nThe bread arrived! A little soggy, and a seagull had been at the corner. It was the best bread I ever had.\n\nI saw your light last night. I ran up and down the beach barking at it until the neighbours came out. Then I lit mine. Did you see? I waved it about, to be sure.\n\nYour Bramble",
    },
    outfit: "straw",
  },
  {
    id: "woods",
    title: "Lanterns in the wood",
    steps: [
      {
        id: "professor", kind: "talk", villager: "professor", goal: "Find the professor, deep in the forest",
        lines: [
          "Shh! Oh, it's you. I was listening to the moss. I'm Professor Whisk.",
          "Pip came through this forest every evening, on the way to the lamp. Afraid of the dark, you see. So the villagers hung lanterns, one for each scary corner.",
          "They've been out for ages. Light all four, would you? Then look at the tallest mushroom. It has been glowing green, and that is not in any of my books.",
        ],
      },
      { id: "lantern", kind: "touch", goal: "Light the old lanterns along the forest path", spots: [{ x: -37.4, z: -16.2, onGround: true }, { x: -54.6, z: -25.4, onGround: true }, { x: -69.6, z: -43.6, onGround: true }, { x: -62.6, z: -66.4, onGround: true }], look: "lantern", action: "Light the lantern" },
      { id: "green", kind: "pick", goal: "Climb the mushrooms to the green glow", spots: [{ x: -45.1, z: -31.8 }], look: "glass", color: GLASS_COLORS[2], action: "Take the green glass" },
    ],
    wakes: "lanterns", wakesAfter: "lantern",
    letter: {
      from: "Pip",
      text: "Dear Bramble,\n\nI will tell you a secret. I am afraid of the forest at night. Tonight all the lamps were lit, one after the other, right up to the hill. Someone did that for me.\n\nIs that what it is like, to have you here? Not that the dark goes away. Just that there is always one more light.\n\nYour Pip",
    },
    outfit: "glasses",
  },
  {
    id: "pond",
    title: "What the pond kept",
    steps: [
      {
        id: "nana", kind: "talk", villager: "nana", goal: "Visit Nana Willow at the pond",
        lines: [
          "Come, sit with me, little ones. The pond is telling an old story today.",
          "Bramble once sent Pip a necklace of pearls. When the storm came, the string broke, and they rolled away over the lily pads.",
          "I'm too old for jumping. You're not! Bring them to the fountain in the village. It has been thirsty ever since.",
        ],
      },
      { id: "pearl", kind: "pick", goal: "Hop over the lily pads and gather the pearls", spots: [{ x: -2.4, z: -64.5 }, { x: 0.9, z: -64.9 }, { x: 4.4, z: -65 }, { x: 7.7, z: -65.4 }, { x: 4.8, z: -68.6 }], look: "pearl", action: "Take the pearl" },
      { id: "pour", kind: "touch", goal: "Bring the pearls to the village fountain", spots: [{ x: 6, z: 82, onGround: true, reach: 4.2 }], look: "none", action: "Drop in the pearls", after: "The water gurgles, hums… and leaps into the air!" },
      { id: "blue", kind: "pick", goal: "The water washed something up beside the fountain", spots: [{ x: 9.7, z: 80.4 }], look: "glass", color: GLASS_COLORS[3], action: "Take the blue glass" },
    ],
    wakes: "fountain", wakesAfter: "pour",
    letter: {
      from: "Bramble",
      text: "Dear Pip,\n\nI tried to swim to you. I want you to know I got quite far! Then a wave turned me round, and I walked up the beach thinking it was yours. It was mine.\n\nI shook myself dry and lit the lamp. You lit yours at the very same moment. I don't think the sea is as big as it pretends to be.\n\nYour Bramble",
    },
    outfit: "flowers",
  },
  {
    id: "sand",
    title: "Buried in the sand",
    steps: [
      {
        id: "sunny", kind: "talk", villager: "sunny", goal: "Ask Sunny what is buried on the beach",
        lines: [
          "Heyyy! Treasure hunters! I've been digging here all summer. Look: holes everywhere!",
          "There's an old map with three crosses. Pip buried something before the storm. Something that sings, it says!",
          "I found an onion. Your turn!",
        ],
      },
      { id: "dig", kind: "touch", goal: "Dig at the three crosses on the beach", spots: [{ x: -58.5, z: 89 }, { x: -84.5, z: 73 }, { x: -76.5, z: 93.5 }], look: "cross", action: "Dig" },
      { id: "purple", kind: "pick", goal: "A music box! Something purple is inside", spots: [{ x: -80.5, z: 84.5 }], look: "glass", color: GLASS_COLORS[4], action: "Take the purple glass" },
    ],
    wakes: "fire",
    letter: {
      from: "Pip",
      text: "Dear Bramble,\n\nThe captain says a storm is coming, the biggest anyone remembers. I have buried our music box where the sand is warm. If the lamp should ever go out, listen for the song instead.\n\nAnd if you can't hear it: I'm still here. Light or no light. That was never what the lamp was for.\n\nYour Pip",
    },
    outfit: "shades",
  },
  {
    id: "stones",
    title: "The singing stones",
    steps: [
      { id: "climb", kind: "visit", goal: "Follow the path to the top of the hill", spots: [{ x: 62, z: -60 }], after: "The old stones hum the tune of the music box." },
      { id: "stone", kind: "touch", goal: "Wake the stones in the order they light up", spots: [{ x: 68.5, z: -58.7, onGround: true }, { x: 55.5, z: -59, onGround: true }, { x: 67.8, z: -63.2, onGround: true }, { x: 61.8, z: -53.4, onGround: true }, { x: 59.9, z: -66.3, onGround: true }], inOrder: true, look: "stone", action: "Touch the stone" },
      { id: "gold", kind: "pick", goal: "Something golden lies under the cherry tree", spots: [{ x: 64.1, z: -60.9 }], look: "glass", color: GLASS_COLORS[5], action: "Take the golden glass" },
    ],
    wakes: "stones", wakesAfter: "stone",
    letter: {
      from: "Bramble",
      text: "Dear Pip,\n\nYour lamp went dark last night. I waited on the hill until morning.\n\nThen I thought: Pip can't light it, so somebody has to come over there and help. I have found a boat. It leaks. I am bringing a bucket.\n\nKeep a place by the fire for me.\n\nYour Bramble",
    },
    outfit: "stars",
  },
  {
    id: "light",
    title: "The light between us",
    steps: [
      { id: "relight", kind: "touch", goal: "Climb the lighthouse and put the six pieces of glass back", spots: [{ x: 116, z: 6, y: 23.75, reach: 4 }], look: "none", action: "Light the lamp", after: "Red, orange, green, blue, purple, gold. The lamp is burning!" },
    ],
    wakes: "light",
    letter: {
      from: "Pip",
      text: "To whoever lights this lamp again,\n\nBramble came. In a leaking boat, with a bucket, singing. We never needed the lamp after that, so it went out, and we forgot to tell anybody. Sorry about that!\n\nBut I am glad you lit it. I think a light like this isn't for finding the way. It is for saying: I'm here. Are you there?\n\nI hope there are two of you.\n\nPip and Bramble",
    },
    outfit: "crown",
  },
];

/** Each island tells its own story, and you can go back and forth between them. */
export const BOOKS: Record<LandId, Book> = {
  home: {
    land: "home", title: "The light between us", chapters: CHAPTERS,
    intro: "A cat and a dog lived apart, with the sea between them. Every night each lit a lamp, so the other would know: I'm here. Put their light back together.",
  },
  shore: SHORE_BOOK,
};
export const ALL_CHAPTERS: Chapter[] = [...CHAPTERS, ...SHORE_BOOK.chapters];

/** Comes once both stories are over, whichever was first. */
export const BOTH_LIGHTS: Chapter = {
  id: "both",
  title: "Two lights",
  steps: [],
  letter: {
    from: "Pip and Bramble",
    text: "Tonight two lamps are burning, one on each side.\n\nWe never did find out whose was first. Pip says Bramble's. Bramble says Pip's. We've talked it over for years, and it's one of our favourite talks.\n\nHere is what we do know. It takes one light to say 'I'm here.' It takes two for a conversation.\n\nIt was only ever sea in between.\n\nPip and Bramble",
  },
  outfit: "locket",
};
export const BOTH_MARK = "both-lights";
export const isBothOver = (marks: Marks) => ALL_CHAPTERS.every((chapter) => marks.has(`chapter-${chapter.id}`));

/** Any letter or page of the diary, by its chapter. */
export const findChapter = (id: string): Chapter => [...ALL_CHAPTERS, BOTH_LIGHTS].find((chapter) => chapter.id === id)!;
export const bookOf = (chapter: Chapter): Book | null => Object.values(BOOKS).find((book) => book.chapters.includes(chapter)) ?? null;

const spotMark = (step: Step, i: number) => `${step.id}-${i + 1}`;

/** The marks that a step leaves when it is done. */
export function marksOf(step: Step): string[] {
  return step.spots ? step.spots.map((_, i) => spotMark(step, i)) : [`${step.id}-1`];
}

export const isStepDone = (step: Step, marks: Marks) => marksOf(step).every((mark) => marks.has(mark));

export interface StoryPlace {
  chapter: Chapter;
  /** Counted from 0. */
  number: number;
  /** Null when only the letter is left to read. */
  step: Step | null;
  /** Spots of this step that can be used now. */
  open: { mark: string; spot: Spot }[];
}

/** Where the story of an island is now, or null when it is over. */
export function storyPlace(marks: Marks, land: LandId = "home"): StoryPlace | null {
  const { chapters } = BOOKS[land];
  const number = chapters.findIndex((chapter) => !marks.has(`chapter-${chapter.id}`));
  if (number < 0) return null;
  const chapter = chapters[number];
  const step = chapter.steps.find((s) => !isStepDone(s, marks)) || null;
  let open: StoryPlace["open"] = [];
  if (step?.spots) {
    open = step.spots.map((spot, i) => ({ mark: spotMark(step, i), spot })).filter(({ mark }) => !marks.has(mark));
    if (step.inOrder) open = open.slice(0, 1);
  }
  return { chapter, number, step, open };
}

export function isAwake(wonder: Wonder, marks: Marks): boolean {
  return ALL_CHAPTERS.some((chapter) => {
    if (chapter.wakes !== wonder) return false;
    const after = chapter.steps.find((step) => step.id === chapter.wakesAfter) || chapter.steps[chapter.steps.length - 1];
    return isStepDone(after, marks);
  });
}

/** Everything that shows how far the island has woken up. */
export interface Awake {
  mill: boolean;
  fountain: boolean;
  fire: boolean;
  light: boolean;
  /** One for each lantern in the forest, and each singing stone. */
  lanterns: boolean[];
  stones: boolean[];
  /** The same for Bramble's island, see shore-story.ts. */
  shore: ShoreAwake;
}

export interface ShoreAwake {
  /** How far Bramble's boat is built: 0 is the bare ribs, then planks, tar, sail, and 4 is ready to sail. */
  boat: number;
  /** The lights in the great tree. */
  tree: boolean;
  /** Bees over the lavender. */
  bees: boolean;
  /** One for each crystal in the gorge. */
  crystals: boolean[];
  /** The answering light on the headland. */
  beacon: boolean;
}

export function awakeOf(marks: Marks): Awake {
  const spots = (id: string) => marksOf(ALL_CHAPTERS.flatMap((chapter) => chapter.steps).find((step) => step.id === id)!).map((mark) => marks.has(mark));
  return {
    mill: isAwake("mill", marks), fountain: isAwake("fountain", marks), fire: isAwake("fire", marks), light: isAwake("light", marks),
    lanterns: spots("lantern"), stones: spots("stone"), shore: shoreAwakeOf(marks),
  };
}

/** Where something is to be found or used in the story. */
export const spotsOf = (id: string): Spot[] => ALL_CHAPTERS.flatMap((chapter) => chapter.steps).find((step) => step.id === id)?.spots || [];

export const glassesFound = (marks: Marks) => ["red", "orange", "green", "blue", "purple", "gold"].map((id) => marks.has(`${id}-1`));
