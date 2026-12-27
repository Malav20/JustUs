// The animals who live on Bramble's island. See villagers.ts for what everything means.

import { SHORE_SPOTS } from "./shore.ts";
import type { Villager } from "./villagers.ts";

const { moss, barnaby, thistle, juniper, miso, twig } = SHORE_SPOTS.villagers;

export const SHORE_VILLAGERS: Villager[] = [
  {
    id: "moss", name: "Skipper Moss", coat: "red", hat: "bell", collar: null, pose: "sit", at: { ...moss }, voice: 0.72,
    chat: [
      "No running on the pier. …Fine. A little running.",
      "I count the waves every morning. All present, so far.",
      "People say I'm grumpy. I'm not. My face is just resting.",
      "On a clear day you can see the other side from here. I look. For safety reasons.",
    ],
    chatAtNight: ["The harbour's closed. …You can stay. But quietly.", "Night watch. Somebody has to tell the moon when it's time."],
    chatAfterStory: "Light's on again, up there. Now I have to look at it every evening. Terrible. Don't you dare turn it off.",
    keepsakes: [{ id: "whistle", name: "Harbour whistle", icon: "📯" }, { id: "rope", name: "Neatly coiled rope", icon: "🧵" }],
    favour: {
      ask: ["Three of my floats have come loose. Red and white, round, very disobedient.", "They're bobbing about along the shore, either side of the harbour. I'd get them myself, but then who'd be in charge?"],
      goal: "Fetch Moss's three floats along the shore", hint: "Red and white, at the edge of the water. East and west of the harbour.",
      thanks: ["All three. Hm. Good work. I'll only say that once.", "Here. The old harbour bell. If you ever get lost, ring it. I'll pretend I don't care, and come and find you."],
      item: "float", spots: [{ x: -26, z: 406.6 }, { x: 39, z: 411 }, { x: -41, z: 417.6 }], outfit: "bell",
    },
  },
  {
    id: "barnaby", name: "Barnaby", coat: "golden", hat: "pencil", collar: "#b9743b", pose: "sit", at: { ...barnaby }, voice: 0.9,
    chat: [
      "Good morning! Not you. The beech plank. …Good morning to you, too.",
      "Pine tells you everything at once. Oak makes you wait. I like oak.",
      "Measure twice, cut once, have a sandwich. That's the whole trade.",
      "She likes it when you stand there. The boat. She creaks differently.",
    ],
    chatAtNight: ["Hush, the planks are asleep. They've had a long day of lying there.", "I always leave one lamp on for her. Nobody likes to wake up in the dark."],
    chatAfterStory: "She hums now, when the lamp is lit. Same note as the wind. Bramble would have wagged himself right off the pier.",
    keepsakes: [{ id: "shaving", name: "Curly wood shaving", icon: "🌀" }, { id: "nail", name: "Barnaby's lucky nail", icon: "📌" }],
    favour: {
      ask: ["My hammer's gone. We've been together eleven years. I shouted at it on Tuesday, and I think it left.", "The last time I had it, I was fixing the railing near the old tower. Would you tell it I'm sorry?"],
      goal: "Find Barnaby's hammer near the tower", hint: "On the way up to the headland, where the railing was broken.",
      thanks: ["There you are, old friend! …It says you were very polite to it.", "Take my second pencil. It goes behind the ear. Then everybody thinks you're about to do something."],
      item: "hammer", spots: [{ x: 60, z: 443 }], outfit: "pencil",
    },
  },
  {
    id: "thistle", name: "Thistle", coat: "tabby", hat: "monocle", collar: "#6f5a8c", pose: "sit", at: { ...thistle }, voice: 0.95,
    chat: [
      "A leaf fell down. / It wore a frown. / I told it: dear, / you're needed here.",
      "The tree is older than the pier, the harbour and Moss's jokes. Barely older than the jokes.",
      "I write one line a day. Yesterday's was 'and'. I'm still rather proud of it.",
      "Climb as high as you like. The tree only drops things. Never anyone.",
    ],
    chatAtNight: ["The owls want a poem about owls. It is always owls, with owls.", "Listen. That's the tree, breathing out."],
    chatAfterStory: "Two lamps, one sea, and you and me. …Not me. You two. It scans better my way.",
    keepsakes: [{ id: "poem", name: "A very short poem", icon: "📜" }, { id: "seed", name: "Seed of the great tree", icon: "🌱" }],
    favour: {
      ask: ["Disaster. The wind has read my poem. And taken it along.", "Three big red leaves, with the words on them. They'll be lying somewhere in the wood round the tree. Don't read the second verse. It isn't ready."],
      goal: "Find Thistle's poem, on three red leaves", hint: "In the wood round the great tree. Look for bright red.",
      thanks: ["All three verses! And you read the second one. I can see it in your ears.", "This was my reading glass. Through it, everything looks a little more important. You'll suit it."],
      item: "leaf", spots: [{ x: -57, z: 460 }, { x: -33, z: 487 }, { x: -63, z: 481 }], outfit: "monocle",
    },
  },
  {
    id: "juniper", name: "Juniper", coat: "calico", hat: "lavender", collar: null, pose: "sit", at: { ...juniper }, voice: 1.08,
    chat: [
      "Breathe in. That's lavender. Breathe out. That's you, being less in a hurry.",
      "Bees dance to tell each other where the good things are. I think that's what all dancing is for.",
      "Four hundred and twelve bees, and I know them all by name. That one's Susan. They're mostly Susan.",
    ],
    chatAtNight: ["They hum in their sleep. Put your ear on the hive. Gently.", "Lavender smells strongest at night, when nobody's asking it to."],
    chatAfterStory: "The bees fly all the way out to your lamp now, turn round and come home. No reason. They just like to know it's there.",
    keepsakes: [{ id: "sachet", name: "Lavender sachet", icon: "🪻" }, { id: "honey", name: "Pot of lavender honey", icon: "🍯" }],
    favour: {
      ask: ["I put down three jars of honey, to look at a butterfly. That was on Monday.", "They're still out there in the field. Somewhere purple. I know that doesn't narrow it down."],
      goal: "Find Juniper's three honey jars in the lavender", hint: "In and around the purple field. The lids shine in the sun.",
      thanks: ["Three jars, and only one with a paw print in it. We'll say it was a bear.", "I've made you a wreath. If a bee lands on it, stay calm and feel flattered."],
      item: "jar", spots: [{ x: 31, z: 471 }, { x: 60, z: 477 }, { x: 50, z: 495 }], outfit: "lavender",
    },
  },
  {
    id: "miso", name: "Miso", coat: "white", hat: "towel", collar: null, pose: "lie", at: { ...miso }, voice: 0.86,
    chat: [
      "I had a plan for today. It floated off. Good for it.",
      "First the toes. Then the tail. Then the worries. In that order.",
      "Somebody asked me what I do here. I said yes.",
      "You two look like you've been far away from each other. Get in. It helps.",
    ],
    chatAtNight: ["The stars are in the water. Careful, don't sit on one.", "At night the steam looks like people you miss. I always say hello."],
    chatAfterStory: "Your lamp shines right into the spring. Now I've got a warm bath AND a night light. I may never move again.",
    keepsakes: [{ id: "pebble", name: "Pebble that stays warm", icon: "🪨" }, { id: "duck", name: "Tiny wooden duck", icon: "🦆" }],
    favour: {
      ask: ["There were towels. Three. Folded. I folded them, and then I needed a rest.", "Now they've gone for a walk. If you happen to see them… no hurry. Really. None."],
      goal: "Bring back Miso's three towels", hint: "Not far from the warm water. Towels don't walk very fast.",
      thanks: ["Oh. Soft. You're good people. You're towel people.", "Keep this one. Fold it, put it on your head, close your eyes. Now you're a master."],
      item: "towel", spots: [{ x: 27, z: 533 }, { x: 55, z: 541 }, { x: 36, z: 559 }], outfit: "towel",
    },
  },
  {
    id: "twig", name: "Twig", coat: "ginger", hat: "goggles", collar: "#8fd3a0", pose: "sit", at: { ...twig }, voice: 1.42,
    chat: [
      "I'm an explorer! I've explored the whole camp! Twice! There's a beetle!",
      "Is it true there's a kitten on the other side who's the fastest in the village? I'M the fastest in the village!",
      "When I'm big I'm going to sail over there. When's big?",
    ],
    chatAtNight: ["I'm on night expedition! …Can you hold my paw for the dark bit?", "Moss says if I stay up I'll grow into a gull. I'm checking."],
    chatAfterStory: "I waved at the other side and the light went blink! It waved BACK! Everybody says it does that anyway. They don't know anything!",
    keepsakes: [{ id: "map", name: "Twig's secret map", icon: "🗺️" }, { id: "beetle", name: "Beetle (retired)", icon: "🪲" }],
    favour: {
      ask: ["You look slow! Are you slow? I bet you're slow!", "Catch me three times and you're explorers, too! Ready, steady, bye!"],
      goal: "Catch Twig three times", hint: "Twig turns fast corners. Come from two sides!",
      thanks: ["Puff… puff… okay. You're not slow. You're the least slow people I know!", "You get my second goggles! Now you're official. Explorers have to look like this."],
      item: "tag", times: 3, spots: [], outfit: "goggles",
    },
  },
];
