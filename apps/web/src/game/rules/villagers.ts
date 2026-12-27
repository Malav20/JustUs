// The animals who live on the two islands: who they are, what they say, and what they like to give.
// Those of Bramble's island are in shore-villagers.ts.

import type { Marks } from "./progress.ts";
import { SHORE_VILLAGERS } from "./shore-villagers.ts";
import type { Spot } from "./story.ts";
import { landAt, type LandId } from "./terrain.ts";

export type VillagerId = "captain" | "miller" | "professor" | "nana" | "sunny" | "baker" | "pepper"
  | "moss" | "barnaby" | "thistle" | "juniper" | "miso" | "twig";

export interface Keepsake {
  id: string;
  name: string;
  icon: string;
}

export interface Favour {
  ask: string[];
  /** While you are at it. */
  goal: string;
  hint: string;
  thanks: string[];
  item: "compass" | "chick" | "mushroom" | "lily" | "shell" | "apple" | "tag"
    | "float" | "hammer" | "leaf" | "jar" | "towel";
  /** For tag: how often to catch them. */
  times?: number;
  spots: Spot[];
  outfit: string;
}

export interface Villager {
  id: VillagerId;
  name: string;
  coat: string;
  hat: string;
  collar: string | null;
  pose: "sit" | "lie" | "stand";
  at: Spot & { heading: number };
  /** How high it speaks; 1 if left out. */
  voice?: number;
  /** Said one at a time, in turn. */
  chat: string[];
  chatAtNight: string[];
  chatAfterStory: string;
  keepsakes: Keepsake[];
  favour: Favour;
}

const HOME_VILLAGERS: Villager[] = [
  {
    id: "captain", name: "Captain Biscuit", coat: "tabby", hat: "cap", collar: "#2f4f7a", pose: "sit", at: { x: 7.1, z: 130.5, heading: -2.6 }, voice: 0.75,
    chat: [
      "Fish are like good friends. You can't hurry them.",
      "I sailed round the world once. The best part was seeing this pier again.",
      "See those lily-livered gulls? One of them owes me a sandwich.",
      "Jump off the end if you like! The water's lovely, and there's a step to climb out.",
    ],
    chatAtNight: ["When it's dark I count the stars. I always get stuck at nine.", "Sleep? A captain never sleeps. He rests his eyes. Loudly."],
    chatAfterStory: "I see that light from my bed now. Haven't slept so well in years. Thank you, you two.",
    keepsakes: [{ id: "knot", name: "A sailor's knot", icon: "🪢" }, { id: "anchor", name: "Tiny anchor", icon: "⚓" }],
    favour: {
      ask: ["Psst. Between us: I've lost my compass. A captain without a compass is just a cat in a hat.", "I had it under this pier, down where the sand is. Would you look?"],
      goal: "Find the captain's compass under the pier", hint: "Down on the sand, under the planks.",
      thanks: ["My compass! It always points to home. That's the only direction I need.", "Here, take my spare cap. You've earned it."],
      item: "compass", spots: [{ x: 6.4, z: 131.2, onGround: true }], outfit: "cap",
    },
  },
  {
    id: "baker", name: "Mabel", coat: "cream", hat: "beret", collar: "#e58aa5", pose: "sit", at: { x: -1.2, z: 79.4, heading: 1.2 },
    chat: [
      "Fresh fruit! Fresh gossip! The fruit costs extra.",
      "I bake best when somebody is waiting for it.",
      "The secret of a good bun? You make two, and you eat them with someone.",
      "If you climb the crates beside the houses, you can walk over all the roofs. I didn't tell you that.",
    ],
    chatAtNight: ["The dough is sleeping. We should be, too!", "I like the square at night. All the windows look like little ovens."],
    chatAfterStory: "I'm baking a cake shaped like a lighthouse. It keeps falling over. It tastes wonderful.",
    keepsakes: [{ id: "bun", name: "Warm cinnamon bun", icon: "🥐" }, { id: "jam", name: "Jar of strawberry jam", icon: "🍓" }],
    favour: {
      ask: ["Oh crumbs! My basket tipped over, and three apples rolled off in all directions.", "They can't be far from the square. Would you fetch them for me?"],
      goal: "Fetch Mabel's apples from around the square", hint: "Look between and behind the houses.",
      thanks: ["All three, and hardly a bite out of them!", "Take my second-best beret. It makes everything taste better."],
      item: "apple", spots: [{ x: 21.5, z: 80 }, { x: -9.6, z: 84 }, { x: 8.4, z: 101.5 }], outfit: "beret",
    },
  },
  {
    id: "miller", name: "Miller Oats", coat: "calico", hat: "straw", collar: "#7fa36a", pose: "sit", at: { x: 33.2, z: 17.2, heading: -2 },
    chat: [
      "The wind here smells of clover. Take a deep sniff.",
      "There's an old oak in the meadow, just right for a nap.",
      "I talk to my chicks all day. They're very good listeners. Terrible at secrets.",
    ],
    chatAtNight: ["The fireflies come out over the meadow about now. Go and see!", "Night wind turns the sails best. Whoosh. Like the sea."],
    chatAfterStory: "I'm grinding the flour for the lighthouse party. There's a party. I've decided.",
    keepsakes: [{ id: "feather", name: "Fluffy feather", icon: "🪶" }, { id: "clover", name: "Four-leaf clover", icon: "🍀" }],
    favour: {
      ask: ["Have you seen three chicks? Small, yellow, no sense of direction?", "I opened the gate for one minute. One! Just touch them, and they'll run home."],
      goal: "Send the miller's chicks home", hint: "They are hopping around the meadow and near the mill.",
      thanks: ["Home, all three! They're telling me about their adventure. It's mostly 'cheep'.", "This one likes you. She wants to ride on your head. Go on!"],
      item: "chick", spots: [{ x: 46, z: 10 }, { x: 21, z: 31 }, { x: 5.5, z: 21 }], outfit: "chick",
    },
  },
  {
    id: "professor", name: "Professor Whisk", coat: "tuxedo", hat: "glasses", collar: "#5a4a7a", pose: "sit", at: { x: -56.1, z: -71.6, heading: -2.4 },
    chat: [
      "Did you know? A hollow log is simply a tunnel with ambitions.",
      "I am writing a book about silence. It has no words so far. It's going very well.",
      "The big red mushrooms are quite safe to jump on. I've done the research. Bounced for hours.",
    ],
    chatAtNight: ["Observe the fireflies! Each one blinks for one other firefly. I find that very sensible.", "At night the forest is not dark. It is only shy."],
    chatAfterStory: "I've written a chapter about you two. It's the only one with words in it.",
    keepsakes: [{ id: "acorn", name: "Polished acorn", icon: "🌰" }, { id: "book", name: "Very small book", icon: "📗" }],
    favour: {
      ask: ["Ah, an assistant! Two, even! I need three blue mushrooms for my studies.", "They grow in this forest, where nobody looks. So: look where nobody looks."],
      goal: "Find three blue mushrooms in the forest", hint: "Off the path, between the trees.",
      thanks: ["Magnificent! And they smell of… blue. Extraordinary.", "A bow tie, for your services to science."],
      item: "mushroom", spots: [{ x: -77, z: -34 }, { x: -46, z: -52 }, { x: -72, z: -70 }], outfit: "bow",
    },
  },
  {
    id: "nana", name: "Nana Willow", coat: "white", hat: "flowers", collar: null, pose: "lie", at: { x: -3.2, z: -55.4, heading: 2.9 },
    chat: [
      "Slow down, dears. The pond isn't going anywhere.",
      "I met my Theodore on that bench. He sat on my knitting.",
      "Being near someone is lovely. Being far and still near, that's the clever part.",
    ],
    chatAtNight: ["Look, the moon came for a swim.", "Hush now. The lilies have closed their eyes."],
    chatAfterStory: "Pip was my great-grandmother, you know. She had your ears.",
    keepsakes: [{ id: "yarnball", name: "Nana's softest wool", icon: "🧶" }, { id: "tea", name: "Bag of moon tea", icon: "🍵" }],
    favour: {
      ask: ["I'd like some flowers for my Theodore. The pale yellow ones, by the water.", "Four would be perfect. He always said four was a proper bunch."],
      goal: "Pick four yellow lilies round the pond", hint: "They grow on the sandy shore of the pond.",
      thanks: ["Oh, how pretty. He'd have pretended not to cry.", "Wear this one behind your ear. Someone will like it."],
      item: "lily", spots: [{ x: -7.5, z: -68 }, { x: 2, z: -78 }, { x: 15.5, z: -70 }, { x: 13.5, z: -59 }], outfit: "lily",
    },
  },
  {
    id: "sunny", name: "Sunny", coat: "red", hat: "shades", collar: "#ffd25a", pose: "stand", at: { x: -71.5, z: 81.5, heading: 0.6 },
    chat: [
      "Swim! Dig! Nap! Swim! That's my whole day. It's a GOOD day!",
      "I buried a bone here. Or there. Or it was a dream. Still counts!",
      "Is that a stick? No? Okay! I love you anyway!",
    ],
    chatAtNight: ["The fire pit is the best spot at night. Bring somebody to lean on!", "I'm not tired. I'm not tired. I'm n… zzz."],
    chatAfterStory: "The light comes right over the beach! I bark at it every night. It never barks back. I think it's shy!",
    keepsakes: [{ id: "stick", name: "The best stick", icon: "🪵" }, { id: "ball", name: "Slightly chewed ball", icon: "🎾" }],
    favour: {
      ask: ["I'm making a necklace! For… reasons! I need three pink shells!", "They're on the sand! I'd go, but I'm guarding this hole!"],
      goal: "Find three pink shells for Sunny", hint: "All over the beach, near the water too.",
      thanks: ["SHELLS! You found shells! This is the best thing since this morning!", "The necklace was for YOU! Surprise!"],
      item: "shell", spots: [{ x: -90, z: 82 }, { x: -66, z: 97.5 }, { x: -49, z: 74.5 }], outfit: "shells",
    },
  },
  {
    id: "pepper", name: "Pepper", coat: "black", hat: "party", collar: "#8fd3ff", pose: "sit", at: { x: 1.5, z: 70, heading: 0.3 }, voice: 1.35,
    chat: [
      "I'm the fastest kitten in the village! I'm also the only one!",
      "I climbed to the very top of the lighthouse once. Then I had to be carried down.",
      "Do you two always go everywhere together? That's nice.",
    ],
    chatAtNight: ["I'm allowed to stay up until the lamps go out! They never go out! Hee hee!", "Were you ever scared of the dark? Me neither. Can you stay a bit, though?"],
    chatAfterStory: "I told everyone I helped you light the lighthouse. I held the thought!",
    keepsakes: [{ id: "marble", name: "Pepper's lucky marble", icon: "🔮" }, { id: "drawing", name: "A drawing of you two", icon: "🖍️" }],
    favour: {
      ask: ["Tag! You're it! Bet you can't catch me three times!", "Ready, steady… GO!"],
      goal: "Catch Pepper three times", hint: "Pepper is quick. Run, or come from two sides!",
      thanks: ["Okay, okay! You win! You're really fast. Nobody ever plays that long with me.", "You can have my party hat. I've got another one. I've got nine."],
      item: "tag", times: 3, spots: [], outfit: "party",
    },
  },
];

export const VILLAGERS: Villager[] = [...HOME_VILLAGERS, ...SHORE_VILLAGERS];

export const landOf = (villager: Villager): LandId => landAt(villager.at.z);

export const findVillager = (id: VillagerId): Villager => VILLAGERS.find((v) => v.id === id)!;

/** Whether you have talked before, by yourself or in the story, where the step has their name. */
export const hasMet = (id: VillagerId, marks: Marks) => marks.has(`met-${id}`) || marks.has(`${id}-1`);

export type FavourState = "none" | "busy" | "ready" | "done";

export const favourMarks = ({ id, favour }: Villager): string[] =>
  Array.from({ length: favour.times ?? favour.spots.length }, (_, i) => `favour-${id}-${i + 1}`);

export function favourState(villager: Villager, marks: Marks): FavourState {
  if (marks.has(`favour-done-${villager.id}`)) return "done";
  if (!marks.has(`favour-asked-${villager.id}`)) return "none";
  return favourMarks(villager).every((mark) => marks.has(mark)) ? "ready" : "busy";
}
