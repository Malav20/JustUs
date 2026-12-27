// Short messages about what has just been found, here or by your partner.

import { BELLS } from "../rules/treasures";
import { FISH_COUNT, YARN_COUNT, countMarks, type Marks } from "../rules/progress";
import type { Step } from "../rules/story";

type News = [icon: string, text: string];

/** What to say when you take something, or null. marks are those from before. */
export function tellFind(mark: string, step: Step | null | undefined, marks: Marks): News | null {
  if (mark.startsWith("yarn-")) return ["🧶", `Yarn ball ${countMarks(marks, "yarn-") + 1} of ${YARN_COUNT}  +2 ❤`];
  if (mark.startsWith("fish-")) return ["🐟", `Golden fish ${countMarks(marks, "fish-") + 1} of ${FISH_COUNT}  +2 ❤`];
  if (mark.startsWith("bell-")) return ["🔔", `Ding! Little bell ${countMarks(marks, "bell-") + 1} of ${BELLS.length}  +2 ❤`];
  if (mark.startsWith("present-")) return ["🎁", "Today's present is full of hearts!  +6 ❤"];
  if (mark.startsWith("favour-")) return ["🐾", "Got it!"];
  if (step?.id === "dig") return ([["🥾", "An old boot. Keep digging!"], ["🧅", "Another onion. Sunny will be proud."], ["🎶", "Something is singing down there!"]] as News[])[countMarks(marks, "dig-")];
  if (step?.id === "blossom") return ([["🐝", "Bzz? Off she goes, to the next one!"], ["🐝", "She likes this one. On she flies!"], ["🐝", "She looks back, to see if you're coming."]] as News[])[countMarks(marks, "blossom-")] ?? null;
  return null;
}

/** What the other one has just done, or null when it isn't worth telling. */
export function tellNews(mark: string, who: string): News | null {
  const [start] = mark.split("-");
  const news: Record<string, News> = {
    yarn: ["🧶", `${who} found a yarn ball!  +2 ❤`],
    fish: ["🐟", `${who} found a golden fish!  +2 ❤`],
    bell: ["🔔", `${who} found a little bell!  +2 ❤`],
    place: ["📍", `${who} found a secret place!  +5 ❤`],
    present: ["🎁", `${who} opened today's present!  +6 ❤`],
    wish: ["💫", `${who} made a wish come true!  +4 ❤`],
    treat: ["🐾", `${who} got a treat from a villager!  +3 ❤`],
    catch: ["🎣", `${who} caught something new!  +3 ❤`],
  };
  if (mark.startsWith("favour-done-")) return ["💛", `${who} did a favour!  +8 ❤`];
  return news[start] ?? null;
}
