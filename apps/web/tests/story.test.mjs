import test from "node:test";
import assert from "node:assert/strict";
import { countHearts, friendshipOf, heartsToReach, joinMarks, readMarks } from "../src/game/rules/progress.ts";
import { BOOKS, BOTH_MARK, CHAPTERS, awakeOf, glassesFound, isStepDone, marksOf, storyPlace } from "../src/game/rules/story.ts";
import { VILLAGERS, favourMarks, favourState } from "../src/game/rules/villagers.ts";
import { ADVENTURES } from "../src/game/rules/adventures.ts";
import { WISHES_A_DAY, dayOf, presentOf, treatOf, wishesOf } from "../src/game/rules/daily.ts";
import { LEVEL_OUTFITS, OUTFITS, howToGet, ownedOutfits } from "../src/game/rules/outfits.ts";
import { FISH, HIDDEN_PLACES, YARN } from "../src/game/rules/treasures.ts";
import { groundHeight, landAt } from "../src/game/rules/terrain.ts";

/** Plays the story to the end, and returns every mark on the way. */
function playStory() {
  const marks = new Set();
  for (let i = 0; i < 200; i++) {
    const place = storyPlace(marks);
    if (!place) return marks;
    if (!place.step) marks.add(`chapter-${place.chapter.id}`);
    else marks.add(place.step.spots ? place.open[0].mark : `${place.step.id}-1`);
  }
  assert.fail("the story never ends");
}

test("the story can be played to its end, and wakes the whole island", () => {
  const marks = playStory();
  const home = (awake) => ({ ...awake, shore: undefined });
  assert.deepEqual(home(awakeOf(new Set())), { mill: false, fountain: false, fire: false, light: false, lanterns: Array(4).fill(false), stones: Array(5).fill(false), shore: undefined });
  assert.deepEqual(home(awakeOf(marks)), { mill: true, fountain: true, fire: true, light: true, lanterns: Array(4).fill(true), stones: Array(5).fill(true), shore: undefined });
  assert.ok(glassesFound(marks).every(Boolean));
  assert.equal(readMarks([...marks]).size, marks.size, "every mark survives saving");
});

test("no two things share a mark", () => {
  const all = [
    ...CHAPTERS.flatMap((chapter) => [`chapter-${chapter.id}`, ...chapter.steps.flatMap(marksOf)]),
    ...VILLAGERS.flatMap((v) => [...favourMarks(v), `favour-asked-${v.id}`, `favour-done-${v.id}`, `met-${v.id}`, ...v.keepsakes.map((k) => `keep-${k.id}`)]),
    ...HIDDEN_PLACES.map((place) => place.id),
  ];
  assert.equal(new Set(all).size, all.length);
});

test("the stones light up one after the other", () => {
  const marks = new Set();
  const stones = CHAPTERS.find((c) => c.id === "stones");
  for (const chapter of CHAPTERS) {
    if (chapter === stones) break;
    chapter.steps.flatMap(marksOf).forEach((mark) => marks.add(mark));
    marks.add(`chapter-${chapter.id}`);
  }
  marks.add("climb-1");
  for (let i = 1; i <= 5; i++) {
    assert.deepEqual(storyPlace(marks).open.map((o) => o.mark), [`stone-${i}`]);
    marks.add(`stone-${i}`);
  }
  assert.ok(isStepDone(stones.steps[1], marks));
});

test("two devices that were apart add up, and nothing counts twice", () => {
  const mine = new Set(["yarn-1", "yarn-2", "wish-20270101-swim"]);
  const yours = new Set(["yarn-2", "fish-1"]);
  const both = joinMarks(mine, yours);
  assert.deepEqual([...both].sort(), [...joinMarks(yours, mine)].sort());
  assert.deepEqual([...joinMarks(both, mine)].sort(), [...both].sort());
  assert.equal(countHearts(both), 2 + 2 + 2 + 4);
});

test("odd things from storage or another device are left out", () => {
  assert.deepEqual([...readMarks(["yarn-1", 5, null, "<img src=x>", "a".repeat(80), "Yarn 1", "fish-2"])], ["yarn-1", "fish-2"]);
  assert.equal(readMarks("yarn-1").size, 0);
  assert.equal(readMarks(null).size, 0);
});

test("levels need more hearts each time, and never go down", () => {
  assert.equal(friendshipOf(0).level, 1);
  let last = 0;
  for (let hearts = 0; hearts < 900; hearts++) {
    const { level, into, span } = friendshipOf(hearts);
    assert.ok(level >= last && into >= 0 && into < span);
    last = level;
  }
  for (let level = 2; level < 20; level++) assert.ok(heartsToReach(level + 1) - heartsToReach(level) > heartsToReach(level) - heartsToReach(level - 1) - 1);
});

test("everything to wear can be earned, and says how", () => {
  const marks = playStory();
  BOOKS.shore.chapters.forEach((chapter) => marks.add(`chapter-${chapter.id}`));
  marks.add(BOTH_MARK);
  ADVENTURES.forEach(({ mark }) => marks.add(mark));
  ["date-dance-20270101", "date-stars-20270101", "date-balloon-20270101", "dates-20270101"].forEach((mark) => marks.add(mark));
  VILLAGERS.forEach((v) => marks.add(`favour-done-${v.id}`));
  YARN.forEach((_, i) => marks.add(`yarn-${i + 1}`));
  FISH.forEach((_, i) => marks.add(`fish-${i + 1}`));
  HIDDEN_PLACES.forEach((place) => marks.add(place.id));
  const levelNeeded = Math.max(...Object.keys(LEVEL_OUTFITS).map(Number));
  for (let day = 1; friendshipOf(countHearts(marks)).level < levelNeeded; day++) {
    assert.ok(day < 40, "the last level takes too long");
    marks.add(`present-202701${String(day).padStart(2, "0")}`);
  }
  const owned = ownedOutfits(marks);
  for (const outfit of OUTFITS) {
    assert.ok(owned.has(outfit.id), outfit.id);
    assert.doesNotMatch(howToGet(outfit.id), /undefined/);
  }
  assert.equal(ownedOutfits(new Set()).size, 0);
});

test("every favour goes from asked to done", () => {
  for (const villager of VILLAGERS) {
    const marks = new Set();
    assert.equal(favourState(villager, marks), "none");
    marks.add(`favour-asked-${villager.id}`);
    assert.equal(favourState(villager, marks), "busy");
    favourMarks(villager).forEach((mark) => marks.add(mark));
    assert.equal(favourState(villager, marks), "ready");
    marks.add(`favour-done-${villager.id}`);
    assert.equal(favourState(villager, marks), "done");
  }
});

test("a day is the same for both, and days differ", () => {
  assert.equal(dayOf(new Date(2027, 0, 5, 23, 59)), "20270105");
  assert.deepEqual(wishesOf("20270105"), wishesOf("20270105"));
  const [seenWishes, seenPresents] = [new Set(), new Set()];
  let treats = 0;
  for (let d = 0; d < 200; d++) {
    const day = dayOf(new Date(2027, 0, 1 + d));
    const wishes = wishesOf(day);
    assert.equal(new Set(wishes.map((w) => w.id)).size, WISHES_A_DAY);
    wishes.forEach((w) => seenWishes.add(w.id));
    seenPresents.add(presentOf(day).near);
    if (treatOf(day, "baker", new Set())) treats++;
  }
  assert.equal(seenWishes.size, 14);
  assert.equal(seenPresents.size, 15);
  assert.ok(treats > 70 && treats < 130, `a treat on ${treats} of 200 days`);
});

test("a villager gives each keepsake once, and one treat a day", () => {
  const day = Array.from({ length: 60 }, (_, d) => dayOf(new Date(2027, 0, 1 + d))).find((d) => treatOf(d, "nana", new Set()));
  const first = treatOf(day, "nana", new Set());
  assert.equal(first.keepsake, "yarnball");
  assert.equal(treatOf(day, "nana", new Set([first.mark])), null);
  assert.equal(treatOf(day, "nana", new Set(["keep-yarnball"])).keepsake, "tea");
  assert.equal(treatOf(day, "nana", new Set(["keep-yarnball", "keep-tea"])).keepsake, null);
});

test("nothing is hidden far out at sea", () => {
  const spots = [...YARN, ...FISH, ...VILLAGERS.filter((v) => landAt(v.at.z) === "home").flatMap((v) => [v.at, ...v.favour.spots]), ...CHAPTERS.flatMap((c) => c.steps.flatMap((s) => s.spots || []))];
  for (const { x, z } of spots) {
    assert.ok(Math.hypot(x, z) < 158, `${x}, ${z}`);
    assert.ok(groundHeight(x, z) > -2 || Math.hypot(x - 5, z - 154) < 5, `${x}, ${z} is in deep water`);
  }
});
