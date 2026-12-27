// The adventures with two paths, and how a new pair of paths is made up for every day.

import type { Activity, Adventure, Role } from "./paths.ts";
import { randomFrom } from "./random.ts";
import type { Spot, Step } from "./story.ts";
import type { VillagerId } from "./villagers.ts";

const at = (...spots: [x: number, z: number][]): Spot[] => spots.map(([x, z]) => ({ x, z }));

export const ADVENTURES: Adventure[] = [
  {
    id: "picnic", icon: "🧺", title: "The surprise picnic", land: "home", activity: "picnic",
    intro: "Mabel and Nana Willow have planned something for the two of you. One brings the food, the other the blanket.",
    meet: { x: -14, z: 46, place: "in the tall grass by the meadow path" },
    paths: {
      lion: [
        {
          id: "path-picnic-lion-ask", kind: "talk", villager: "baker", goal: "Mabel at the bakery is waving at you",
          lines: [
            "Psst! Over here. I have packed a basket for two. Pie, rolls, the good plates.",
            "But three apples jumped out of my cart, the rascals. They rolled away along the road to the lighthouse.",
            "Fetch them, will you? And not a word to your sweetheart about the pie!",
          ],
        },
        { id: "path-picnic-lion-apple", kind: "pick", goal: "Find the apples along the lighthouse road", spots: at([30.5, 82.5], [51.5, 67.5], [70, 62]), look: "apple", action: "Pick up the apple", after: "All three! Hardly a bruise." },
        { id: "path-picnic-lion-honey", kind: "pick", goal: "The miller left you a jar of honey behind the windmill", spots: at([46.5, 30.5]), look: "jar", action: "Take the honey", after: "Food for two is ready. Now to the meadow!" },
      ],
      berry: [
        {
          id: "path-picnic-berry-ask", kind: "talk", villager: "nana", goal: "Nana Willow at the pond wants to whisper something",
          lines: [
            "Come closer, dear. I have a plan. A picnic! For you two, under the open sky.",
            "A proper picnic has flowers on the blanket. Three will do. The yellow ones grow where the grass is short.",
            "My best blanket hangs behind your cottage. Fetch it last, so that nobody sees you with it.",
          ],
        },
        { id: "path-picnic-berry-flower", kind: "pick", goal: "Pick three yellow flowers", spots: at([-6, -20], [14, -14], [-22, 28]), look: "lily", action: "Pick the flower", after: "They smell of honey and Sundays." },
        { id: "path-picnic-berry-cloth", kind: "pick", goal: "Fetch Nana's blanket from behind the cottage", spots: at([-22.5, 61.5]), look: "cloth", action: "Take the blanket", after: "Soft, and big enough for two. Now to the meadow!" },
      ],
    },
    end: "The best place on the island is wherever you two sit down.", outfits: { lion: "gingham", berry: "gingham" }, hearts: 15, mark: "path-done-picnic",
  },
  {
    id: "map", icon: "🗺️", title: "Two halves of a map", land: "home", activity: "treasure",
    intro: "A treasure map was torn in two. Each of you looks for one half, and only together can you read it.",
    meet: { x: -66, z: 62, place: "where the two halves cross", isSecret: true },
    paths: {
      lion: [
        {
          id: "path-map-lion-ask", kind: "talk", villager: "captain", goal: "The captain is muttering about an old map",
          lines: [
            "I had a map once. With a cross on it, and everything! Then came the great storm.",
            "RRRIP. One half blew along the coast, the other into the woods. In little pieces, both.",
            "You take the coast. You have the legs for it. And let somebody you trust take the woods.",
          ],
        },
        { id: "path-map-lion-scrap", kind: "pick", goal: "Find the pieces that blew along the coast", spots: at([29.5, 117.5], [70.5, 86.5], [109.5, 30]), look: "page", action: "Take the piece", after: "They fit! It shows a beach, but not where." },
        { id: "path-map-lion-look", kind: "visit", goal: "Hold it up against the sea, north of the lighthouse", spots: at([104.5, -9.5]), look: "none", after: "Your half says: “…thirty paws from the water, in the sand.” Which water?" },
      ],
      berry: [
        {
          id: "path-map-berry-ask", kind: "talk", villager: "professor", goal: "The professor has found something odd in the woods",
          lines: [
            "A curious leaf fell on my book this morning. Paper! With ink! And a tiny drawing of a palm tree.",
            "It is one piece of a map, I'd wager my glasses. There must be more of it between the trees.",
            "You take the woods. And whoever has the other half: do be nice to them. You'll need each other.",
          ],
        },
        { id: "path-map-berry-scrap", kind: "pick", goal: "Find the pieces that blew into the woods", spots: at([-43.5, -3.5], [-76, -30], [-44, -60]), look: "page", action: "Take the piece", after: "They fit! It shows a cross, but not where." },
        { id: "path-map-berry-look", kind: "visit", goal: "Hold it up against the light, at the foot of the hill", spots: at([40, -40]), look: "none", after: "Your half says: “…in the west, not far from the parasols.” In what?" },
      ],
    },
    end: "Half a map is only paper. With you it's a treasure.", outfits: { lion: "treasure", berry: "treasure" }, hearts: 15, mark: "path-done-map",
  },
  {
    id: "song", icon: "🎶", title: "The song in two voices", land: "shore", activity: "song",
    intro: "On Bramble's island there is an old lullaby that nobody can play alone. One of you finds the low notes, the other the high ones.",
    meet: { x: -6, z: 466, place: "in the clearing near the great tree" },
    paths: {
      lion: [
        {
          id: "path-song-lion-ask", kind: "talk", villager: "moss", goal: "Ask Skipper Moss about the old song",
          lines: [
            "The lullaby? Aye. Bramble hummed the low part, deep as a foghorn. Pip sang the high one, from the other shore.",
            "When the wind was right, it was one song. I heard it once. Got something in my eye that night.",
            "The low notes sank down near the harbour. Listen for them. They hum.",
          ],
        },
        { id: "path-song-lion-note", kind: "pick", goal: "Gather the three low notes", spots: at([-18, 424], [20, 430], [-20, 484]), look: "note", color: "#e8953a", action: "Take the note", after: "Hmmm, they go. Hmmm, hmmm." },
        { id: "path-song-lion-hum", kind: "visit", goal: "Hum them to the great tree, so that you don't forget", spots: at([-38.5, 465.5]), look: "none", after: "The tree hums back. Now you need the high part." },
      ],
      berry: [
        {
          id: "path-song-berry-ask", kind: "talk", villager: "juniper", goal: "Ask Juniper about the old song",
          lines: [
            "Oh, the lullaby! My bees know it. They only do the high part, though. They're bees.",
            "The notes flew off, light as pollen. I saw them drift past the camp, towards the south.",
            "Catch them! But high notes alone are just a tickle. You'll want somebody for the low ones.",
          ],
        },
        { id: "path-song-berry-note", kind: "pick", goal: "Catch the three high notes", spots: at([17.5, 508.5], [30, 528], [-24.5, 538]), look: "note", color: "#e8649a", action: "Catch the note", after: "Ting, they go. Ting, ting!" },
        { id: "path-song-berry-hum", kind: "visit", goal: "Sing them to the warm spring, so that you don't forget", spots: at([33.5, 549]), look: "none", after: "The spring bubbles along. Now you need the low part." },
      ],
    },
    end: "Two halves of a song, two sides of the sea, and now it is whole.", outfits: { lion: "headphones", berry: "headphones" }, hearts: 15, mark: "path-done-song",
  },
  {
    id: "lights", icon: "🏮", title: "A thousand little lights", land: "home", activity: "lanterns",
    intro: "Tonight the whole village wants to let lanterns fly. One of you fetches the paper, the other the light.",
    meet: { x: 100, z: -16, place: "on the cliff beside the lighthouse" },
    paths: {
      lion: [
        {
          id: "path-lights-lion-ask", kind: "talk", villager: "miller", goal: "Miller Oats makes the paper for the lanterns",
          lines: [
            "Lanterns! A thousand of them! I've been making paper since breakfast.",
            "And then a gust came, and off it went, all over my meadow. The best sheets, too.",
            "Bring me… no, you know what? Bring them straight to the cliff. That's where they'll fly from.",
          ],
        },
        { id: "path-lights-lion-paper", kind: "pick", goal: "Catch the paper that blew over the meadow", spots: at([-3.5, 2.5], [20.5, 24.5], [42.5, 8], [12.5, 33]), look: "cloth", action: "Take the paper", after: "Thin as a breath, and not one is torn." },
        { id: "path-lights-lion-wood", kind: "pick", goal: "A frame of light wood waits on the road to the lighthouse", spots: at([74, 68]), look: "plank", action: "Take the wood", after: "Paper and wood. All that's missing is the light." },
      ],
      berry: [
        {
          id: "path-lights-berry-ask", kind: "talk", villager: "sunny", goal: "Sunny on the beach is bursting with news",
          lines: [
            "GUESS WHAT! We're letting lanterns fly! From the cliff! And YOU get to bring the light!",
            "Not fire. Something better! The fireflies in the wood said they'd come along. I asked them. Nicely!",
            "You just have to go there, and look friendly. You can do that! You do it all the time!",
          ],
        },
        { id: "path-lights-berry-firefly", kind: "pick", goal: "Invite the fireflies in the wood", spots: at([-33.5, -29.5], [-49.5, -45.5], [-70, -20]), look: "firefly", action: "Come along!", after: "They dance round your ears, and it tickles." },
        { id: "path-lights-berry-wish", kind: "touch", goal: "Ask the fountain in the village for a good wind", spots: [{ x: 6, z: 82, onGround: true, reach: 4.2 }], look: "none", action: "Wish for a good wind", after: "A soft breeze comes up. It smells of the sea." },
      ],
    },
    end: "Wherever one of you is, the other only has to look up.", outfits: { lion: "leftheart", berry: "rightheart" }, hearts: 20, mark: "path-done-lights",
  },
];

// ── a new pair of paths every day ───────────────────────────────────────────
interface Errand {
  goal: string;
  spots: Spot[];
  look: Step["look"];
  action: string;
}

const ERRANDS: Errand[] = [
  { goal: "Gather three shells on the beach", spots: at([-64, 78], [-76, 72], [-54, 88]), look: "shell", action: "Take the shell" },
  { goal: "Pick three blue mushrooms in the wood", spots: at([-43.5, -3.5], [-70, -20], [-49.5, -45.5]), look: "mushroom", action: "Pick the mushroom" },
  { goal: "Find three pretty leaves behind the wood", spots: at([-76, -30], [-44, -60], [-33.5, -29.5]), look: "leaf", action: "Take the leaf" },
  { goal: "Collect three apples from the lighthouse road", spots: at([30.5, 82.5], [51.5, 67.5], [74, 68]), look: "apple", action: "Pick up the apple" },
  { goal: "Pick three yellow flowers in the meadow", spots: at([-22, 28], [-6, -20], [14, -14]), look: "lily", action: "Pick the flower" },
  { goal: "Bring in three sheets of washing that the wind took", spots: at([-22.5, 61.5], [-3.5, 2.5], [20.5, 24.5]), look: "cloth", action: "Take the sheet" },
  { goal: "Three letters blew along the coast. Fetch them", spots: at([29.5, 117.5], [70.5, 86.5], [109.5, 30]), look: "page", action: "Take the letter" },
];

const HELPERS: { villager: VillagerId; goal: string; lines: string[] }[] = [
  { villager: "baker", goal: "Show Mabel what you have found", lines: ["For the two of you? Then wait, I'll put a little something in as well.", "Off you go! Somebody is waiting, or will be soon."] },
  { villager: "captain", goal: "Show the captain what you have found", lines: ["Ha! Fine work, sailor. I'd have taken twice as long, and complained all the way.", "Go on, then. Never keep good company waiting."] },
  { villager: "nana", goal: "Show Nana Willow what you have found", lines: ["Lovely, dear. You picked them with somebody in mind, I can tell.", "Go now. The best part of a walk is who stands at the end of it."] },
  { villager: "miller", goal: "Show Miller Oats what you have found", lines: ["Well, look at that! Good as gold.", "Your other half has been busy, too. Go and meet!"] },
  { villager: "sunny", goal: "Show Sunny what you have found", lines: ["WOW! You found ALL of them? You're the best finder I know!", "Go, go, go! There's a surprise! I can't say! It's a surprise!"] },
  { villager: "pepper", goal: "Show Pepper what you have found", lines: ["Not bad. I'd have found four.", "Run! I bet you're there first!"] },
];

const MEETINGS: Adventure["meet"][] = [
  { x: -14, z: 46, place: "in the tall grass by the meadow path" },
  { x: -66, z: 62, place: "behind the beach" },
  { x: 100, z: -16, place: "on the cliff beside the lighthouse" },
  { x: 74, z: 62, place: "in the clearing on the lighthouse road" },
  { x: 7, z: -30, place: "on the way to the pond" },
];

const TODAY: Record<Activity, { icon: string; title: string; end: string }> = {
  picnic: { icon: "🧺", title: "Today: a picnic", end: "Everything tastes better from a shared plate." },
  treasure: { icon: "⛏️", title: "Today: dig for treasure", end: "Four paws dig twice as deep." },
  song: { icon: "🎶", title: "Today: a song for two", end: "Not one wrong note. Well, hardly." },
  lanterns: { icon: "🏮", title: "Today: let the lights fly", end: "Look up. That one is yours." },
};

/** The same for both of you, all day long. */
export function dayPaths(day: string): Adventure {
  const random = randomFrom(Number(day) % 1e6);
  const draw = <T>(list: T[]): T => list.splice(Math.floor(random() * list.length), 1)[0];
  const errands = [...ERRANDS], helpers = [...HELPERS];
  // The next one each day, so that no activity comes twice in a row
  const activity = (Object.keys(TODAY) as Activity[])[Math.floor(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(4, 6)) - 1, Number(day.slice(6, 8))) / 864e5) % 4];
  const path = (role: Role): Step[] => {
    const { goal, spots, look, action } = draw(errands), helper = draw(helpers);
    const id = `way-${day}-${role}`;
    return [
      { id: `${id}-find`, kind: "pick", goal, spots, look, action },
      { id: `${id}-show`, kind: "talk", villager: helper.villager, goal: helper.goal, lines: helper.lines },
    ];
  };
  const paths = { lion: path("lion"), berry: path("berry") };
  return {
    id: `day-${day}`, ...TODAY[activity], land: "home", activity, paths,
    intro: "Each of you has something to do today. At the end you meet.",
    meet: MEETINGS[Math.floor(random() * MEETINGS.length)], outfits: null, hearts: 8, mark: `way-done-${day}`,
  };
}

/** Where nothing may grow: whatever lies on a path, and a clearing at each meeting point. */
export const PATH_KEEP_CLEAR = [
  ...ADVENTURES.flatMap(({ paths }) => Object.values(paths).flatMap((steps) => steps.flatMap((step) => step.spots ?? []))),
  ...ERRANDS.flatMap(({ spots }) => spots),
  ...[...ADVENTURES.map(({ meet }) => meet), ...MEETINGS].flatMap(({ x, z }) => [-2.6, 0, 2.6].flatMap((dx) => [-2.6, 0, 2.6].map((dz) => ({ x: x + dx, z: z + dz })))),
];
