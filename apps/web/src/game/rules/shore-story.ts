// The story of Bramble's island: "The other shore". Pip's letters told of a light in the dark. Here
// you find out how Bramble answered, and finish the boat that was meant to bring that answer.
// It is told next to the first story, so it never gives away how that one ends.

import type { Marks } from "./progress.ts";
import { SHORE_SPOTS } from "./shore.ts";
import type { Book, Chapter, ShoreAwake, Step } from "./story.ts";

/** At the boat, where every piece ends up. */
const BOAT = { x: SHORE_SPOTS.boat.x, z: SHORE_SPOTS.boat.z, onGround: true, reach: 4 };

const CHAPTERS: Chapter[] = [
  {
    id: "harbour",
    title: "The far shore",
    steps: [
      {
        id: "moss", kind: "talk", villager: "moss", goal: "Say hello to the harbour master",
        lines: [
          "Halt! Name, boat, and reason for… oh. Visitors. We don't get visitors. We get gulls.",
          "Moss. Harbour master. Harbour's small, so I'm also the rope, the broom and the complaints office.",
          "From over there, are you? Then you'll want Bramble's mailbox. The red one, with the bent flag. Nobody's opened it in years. I dust it. Don't tell anyone I dust it.",
        ],
      },
      { id: "mailbox", kind: "touch", goal: "Look into Bramble's old mailbox", spots: [{ ...SHORE_SPOTS.mailbox, onGround: true, reach: 2.6 }], look: "none", action: "Open the mailbox", after: "Loose pages! And there goes the wind with them…" },
      { id: "page", kind: "pick", goal: "Catch the pages that blew across the harbour", spots: [{ x: 1.4, z: 434 }, { x: 12, z: 414 }, { x: 0.7, z: 379 }], look: "page", action: "Catch the page" },
      {
        id: "barnaby", kind: "talk", villager: "barnaby", goal: "Show the pages to Barnaby at the boathouse",
        lines: [
          "Shh. Listen. Hear that? Oak. Oak only creaks like that when it's pleased to see somebody.",
          "Well, would you look at that. Bramble's own paw! These are from the diary.",
          "And this, behind me, is the boat. The Answer, she's called. Just the ribs, so far. Bramble started her, and nobody ever finished her.",
          "I've asked her what she needs. Planks, she says. The great tree has some to spare.",
        ],
      },
    ],
    letter: {
      from: "Bramble",
      text: "The first evening.\n\nThere is a light across the sea. It wasn't there yesterday. The gulls say it's a cat. The gulls say a lot of things.\n\nI sat on the pier until my tail went numb. It was only a small light. But it was a light on purpose, you can tell. Somebody lit it so that somebody would see.\n\nI think I'm somebody.\n\nBramble",
    },
    outfit: "bucket",
  },
  {
    id: "planks",
    title: "What the great tree gave",
    steps: [
      {
        id: "thistle", kind: "talk", villager: "thistle", goal: "Ask the keeper of the great tree for wood",
        lines: [
          "You come for wood. / The tree has understood. / …Forgive me. It rhymes by itself, some days.",
          "I'm Thistle. I look after the tree. Mostly it looks after me.",
          "It never lets you cut a branch. But it drops one, now and then, for those who climb up and say good day. Four should do. The last one lies at the very top.",
        ],
      },
      { id: "plank", kind: "pick", goal: "Climb the great tree and gather four planks", spots: [...SHORE_SPOTS.planks], look: "plank", action: "Take the plank" },
      { id: "lookout", kind: "visit", goal: "Look across the sea from the top of the tree", spots: [{ ...SHORE_SPOTS.lookout }], after: "You can see all the way across! Down in the branches, little lights come on." },
      { id: "nail", kind: "touch", goal: "Bring the planks to the boat", spots: [BOAT], look: "none", action: "Nail on the planks", after: "Knock, knock, knock. She has sides! She looks like a boat now." },
    ],
    wakes: "tree", wakesAfter: "lookout",
    letter: {
      from: "Bramble",
      text: "I climbed the great tree to see better. Dogs can't climb trees. I would like it written down that I did.\n\nFrom up there, the sea is a puddle with big ideas. I saw the whole other shore, and on it a small dot that was either Pip or a bush. I waved for an hour. If it was a bush, it is a very loved bush.\n\nFour planks came down with me. We came down quite fast. I'm going to build something.\n\nBramble",
    },
    outfit: "acorn",
  },
  {
    id: "wax",
    title: "Following the bee",
    steps: [
      {
        id: "juniper", kind: "talk", villager: "juniper", goal: "Ask in the lavender for something to keep water out",
        lines: [
          "Mind the bees, they're in a mood. They've been in a mood since spring. I'm Juniper.",
          "A boat, is it? Then you want wax. Warm wax in every seam, and the sea can knock as long as it likes.",
          "I can't just give it to you. It's theirs. But see that one, with the round behind? Follow her. Don't rush her. She goes home when she's done, and then you ask nicely.",
        ],
      },
      { id: "blossom", kind: "touch", goal: "Follow the bee from blossom to blossom", spots: SHORE_SPOTS.blossoms.map((spot) => ({ ...spot, onGround: true, reach: 2.6 })), inOrder: true, look: "bee", action: "Sniff the blossom", after: "Bzzz! She's off home. Quick, to the hive!" },
      { id: "comb", kind: "pick", goal: "Ask at the hive for a little wax", spots: [{ ...SHORE_SPOTS.hive, reach: 2.8 }], look: "honeycomb", action: "Say please", after: "They talk it over. Then they push out a whole comb." },
      { id: "seams", kind: "touch", goal: "Rub the wax into the seams of the boat", spots: [BOAT], look: "none", action: "Rub in the wax", after: "Not a drop gets through that. She smells of summer, too." },
    ],
    wakes: "bees", wakesAfter: "blossom",
    letter: {
      from: "Bramble",
      text: "Things I have learned about building a boat:\n\nOne. Water comes in where you didn't look.\nTwo. Wax keeps it out.\nThree. The wax belongs to the bees.\nFour. Bees are faster than I am, and they aren't even running.\n\nOn the fifth day I said please. That worked.\n\nI told Pip all about it in my letter. It took three pages. It's funny, a silly day turns into a good one, once you have somebody to tell it to.\n\nBramble",
    },
    outfit: "antennas",
  },
  {
    id: "sail",
    title: "A sail in three pieces",
    steps: [
      {
        id: "miso", kind: "talk", villager: "miso", goal: "Find somebody by the hot spring who has seen a sail",
        lines: [
          "Mmmmh. Hello. Don't get up. Oh, you're standing. How brave.",
          "A sail? Big white thing, flap flap? It came past in the last storm. Then it came past again. Then it was three things.",
          "One's here, somewhere in the steam. One went to the waterfall. And one… up. On the cliff. I'd show you, but my paws are finally warm.",
        ],
      },
      { id: "cloth", kind: "pick", goal: "Find the three pieces of the sail", spots: [...SHORE_SPOTS.cloths], look: "cloth", action: "Take the cloth" },
      { id: "sew", kind: "touch", goal: "Sew the sail at the workbench", spots: [{ ...SHORE_SPOTS.workbench, onGround: true, reach: 3 }], look: "none", action: "Sew the sail", after: "In, out, in, out. One stitch is a bit wonky. That one makes it yours." },
    ],
    letter: {
      from: "Bramble",
      text: "The sail blew away. All of it, in three directions, like a quarrel.\n\nI lay down in the warm water and was cross. I had planned to be cross all night. Then I looked up, and there was Pip's light. It's on every evening, whether I've had a good day or a silly one.\n\nYou can't stay cross in front of a light like that. I've tried. I got out, and I found the first piece right behind the towels.\n\nBramble",
    },
    outfit: "sailor",
  },
  {
    id: "gorge",
    title: "The stones that say it back",
    steps: [
      {
        id: "twig", kind: "talk", villager: "twig", goal: "Somebody small at the camp knows a secret. Ask!",
        lines: [
          "I know a secret, I know a secret! You have to guess. You can't guess? I'll tell you!",
          "The stones in the gorge can TALK! If you touch one, the next one answers. You have to do it in the right order, or they go all quiet and shy.",
          "Barnaby says that's where the light for the boat is. In the biggest one, at the very back. I'm not allowed to go alone. But you're two! Or you will be!",
        ],
      },
      { id: "crystal", kind: "touch", goal: "Touch the crystals in the order they answer", spots: SHORE_SPOTS.crystals.map((spot) => ({ ...spot, onGround: true, reach: 2.8 })), inOrder: true, look: "none", action: "Touch the crystal", after: "The last note hangs in the air. Something glows at the end of the gorge." },
      { id: "heart", kind: "pick", goal: "Follow the glow to the end of the gorge", spots: [{ ...SHORE_SPOTS.heart, reach: 2.8 }], look: "crystal", action: "Take the heart crystal", after: "It's warm, and it beats. Very softly. Like something asleep." },
    ],
    letter: {
      from: "Bramble",
      text: "Today I shouted 'Hello!' into the gorge, and the stones said it back, one after the other, each a little higher than the last. The very last one didn't say hello. It said something warmer. I don't know the word for it.\n\nI asked Pip in my letter: when I say goodnight over here, can you hear it over there?\n\nPip wrote back: 'No. But I always look up at the same time.'\n\nBramble",
    },
    outfit: "crystals",
  },
  {
    id: "answer",
    title: "The answer",
    steps: [
      {
        id: "ready", kind: "talk", villager: "barnaby", goal: "Ask Barnaby what is still missing",
        lines: [
          "I was just telling her about you. She's blushing. That's not varnish.",
          "Planks, wax, sail: she's got everything. One thing's left, and it isn't on the boat at all.",
          "See the tower on the headland? That was Bramble's lamp. It has been dark as long as I can remember. Put that crystal in it. Then she'll know where home is, and she'll be ready to go.",
        ],
      },
      { id: "answering", kind: "touch", goal: "Climb the tower on the headland and light Bramble's lamp", spots: [{ ...SHORE_SPOTS.beacon, reach: 4.5 }], look: "none", action: "Light the lamp", after: "It flickers. It thinks about it. And then it shines, right across the sea!" },
    ],
    wakes: "beacon",
    letter: {
      from: "Bramble",
      text: "To whoever finds this boat,\n\nHer name is The Answer. I didn't get to finish her. There's no time tonight, and I have to go. I'll explain it all one day, when I'm dry.\n\nPlease put on the last plank for me. And light the lamp on the headland. Not so that anybody can steer by it. Just so that when somebody over there looks across and thinks 'Is anyone there?', there's an answer.\n\nShe has two seats. I measured that first.\n\nBramble",
    },
    outfit: "headlamp",
  },
];

export const SHORE_BOOK: Book = {
  land: "shore",
  title: "The other shore",
  intro: "Across the sea lived Bramble, who saw a small light one evening and wanted to answer it. The boat for that was never finished. Finish it together.",
  chapters: CHAPTERS,
};

/** How far the island has woken up. */
export function shoreAwakeOf(marks: Marks): ShoreAwake {
  const stepOf = (id: string): Step => CHAPTERS.flatMap((chapter) => chapter.steps).find((step) => step.id === id)!;
  const spots = (id: string) => (stepOf(id).spots ?? [null]).map((_, i) => marks.has(`${id}-${i + 1}`));
  const isDone = (id: string) => spots(id).every(Boolean);
  // The boat grows in this order, whatever order the marks arrive in from another device
  const pieces = ["nail", "seams", "sew", "answering"].map(isDone);
  const missing = pieces.indexOf(false);
  return { boat: missing < 0 ? pieces.length : missing, tree: isDone("lookout"), bees: isDone("blossom"), crystals: spots("crystal"), beacon: isDone("answering") };
}
