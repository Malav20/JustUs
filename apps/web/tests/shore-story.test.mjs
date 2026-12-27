import test from "node:test";
import assert from "node:assert/strict";
import { ALL_CHAPTERS, BOOKS, BOTH_LIGHTS, BOTH_MARK, awakeOf, findChapter, isBothOver, isStepDone, marksOf, storyPlace } from "../src/game/rules/story.ts";
import { shoreAwakeOf } from "../src/game/rules/shore-story.ts";
import { VILLAGERS, favourMarks, hasMet, landOf } from "../src/game/rules/villagers.ts";
import { SHORE_WISHES, SHORE_WISHES_A_DAY, WISHES, dayOf, wishMark, wishesOf } from "../src/game/rules/daily.ts";
import { OUTFITS, howToGet, ownedOutfits } from "../src/game/rules/outfits.ts";
import { BELLS, HIDDEN_PLACES } from "../src/game/rules/treasures.ts";
import { countHearts, heartsFor, readMarks } from "../src/game/rules/progress.ts";
import { SHORE_PLACES } from "../src/game/rules/shore.ts";
import { groundHeight, landAt } from "../src/game/rules/terrain.ts";

const shore = BOOKS.shore.chapters;

/** Plays the story of one island on top of what is done already. */
function play(land, marks = new Set(), onStep = () => {}) {
  for (let i = 0; i < 200; i++) {
    const place = storyPlace(marks, land);
    if (!place) return marks;
    onStep(marks, place);
    if (!place.step) marks.add(`chapter-${place.chapter.id}`);
    else marks.add(place.step.spots ? place.open[0].mark : `${place.step.id}-1`);
  }
  assert.fail("the story never ends");
}

test("Bramble's story can be played to its end, without the first one", () => {
  const seen = new Set();
  const marks = play("shore", new Set(), (now) => seen.add(shoreAwakeOf(now).boat));
  assert.deepEqual([...seen], [0, 1, 2, 3, 4], "the boat grows piece by piece");
  assert.deepEqual(awakeOf(marks).shore, { boat: 4, tree: true, bees: true, crystals: Array(5).fill(true), beacon: true });
  assert.deepEqual(awakeOf(new Set()).shore, { boat: 0, tree: false, bees: false, crystals: Array(5).fill(false), beacon: false });
  assert.equal(storyPlace(marks).number, 0, "the first story still waits at its beginning");
  assert.equal(readMarks([...marks]).size, marks.size, "every mark survives saving");
});

test("the two stories don't touch each other", () => {
  const home = play("home");
  assert.equal(storyPlace(home, "shore").number, 0);
  assert.equal(awakeOf(home).shore.boat, 0);
  assert.equal(isBothOver(home), false);
  const both = play("shore", home);
  assert.ok(isBothOver(both));
  assert.ok(!ownedOutfits(both).has(BOTH_LIGHTS.outfit));
  assert.ok(ownedOutfits(new Set([...both, BOTH_MARK])).has(BOTH_LIGHTS.outfit));
  assert.equal(heartsFor(BOTH_MARK), 20);
});

test("a story that goes back and forth between two devices still ends", () => {
  // One plays the odd steps, the other the even ones, and they meet after each
  const [a, b] = [new Set(), new Set()];
  play("shore", new Set(), (marks) => { for (const m of marks) { a.add(m); b.add(m); } });
  assert.deepEqual([...a].sort(), [...b].sort());
});

test("bee and crystals go one after the other", () => {
  for (const id of ["blossom", "crystal"]) {
    const orders = [];
    play("shore", new Set(), (_, place) => { if (place.step?.id === id) orders.push(place.open.map((o) => o.mark)); });
    const { spots } = shore.flatMap((c) => c.steps).find((s) => s.id === id);
    assert.deepEqual(orders, spots.map((_, i) => [`${id}-${i + 1}`]));
  }
});

test("every step says what to do, and every chapter has a page and something to wear", () => {
  for (const chapter of ALL_CHAPTERS) {
    assert.equal(findChapter(chapter.id), chapter);
    assert.ok(chapter.letter.text.length > 100, chapter.id);
    assert.ok(OUTFITS.some((outfit) => outfit.id === chapter.outfit), chapter.outfit);
    for (const step of chapter.steps) {
      assert.ok(step.goal.length < 72, `${step.id}: the goal has to fit`);
      if (step.kind === "talk") assert.ok(step.villager && step.lines.length, step.id);
      else assert.ok(step.spots.length && (step.action || step.kind === "visit"), step.id);
    }
  }
  assert.equal(shore.length, 6);
  assert.equal(findChapter("both"), BOTH_LIGHTS);
});

test("the story leads to every islander, and having talked in it counts as having met", () => {
  const marks = play("shore");
  for (const villager of VILLAGERS.filter((v) => landOf(v) === "shore")) assert.ok(hasMet(villager.id, marks), villager.id);
  assert.equal(VILLAGERS.filter((v) => landOf(v) === "shore").length, 6);
});

test("no mark is used twice on the two islands", () => {
  const all = [
    BOTH_MARK,
    ...ALL_CHAPTERS.flatMap((chapter) => [`chapter-${chapter.id}`, ...chapter.steps.flatMap(marksOf)]),
    ...VILLAGERS.flatMap((v) => [...favourMarks(v), `favour-asked-${v.id}`, `favour-done-${v.id}`, `met-${v.id}`, ...v.keepsakes.map((k) => `keep-${k.id}`)]),
    ...BELLS.map((_, i) => `bell-${i + 1}`),
    ...HIDDEN_PLACES.map((place) => place.id),
  ];
  const twice = all.filter((mark, i) => all.indexOf(mark) !== i);
  assert.deepEqual(twice, []);
  // Steps of a story bring no hearts by themselves, so their names must not look like something that does
  for (const step of ALL_CHAPTERS.flatMap((c) => c.steps)) assert.equal(countHearts(new Set(marksOf(step))), 0, step.id);
});

test("everything of Bramble's island is on Bramble's island, and on dry land or at its shore", () => {
  const spots = [
    ...BELLS, ...HIDDEN_PLACES.filter((p) => landAt(p.z) === "shore"),
    ...VILLAGERS.filter((v) => landOf(v) === "shore").flatMap((v) => [v.at, ...v.favour.spots]),
    ...shore.flatMap((c) => c.steps.flatMap((s) => s.spots || [])),
  ];
  const { pier, falls, spring } = SHORE_PLACES;
  for (const { x, z } of spots) {
    assert.equal(landAt(z), "shore");
    const isOnPier = Math.abs(x - pier.x) < 5 && z < 406 && z > 370;
    const isInPool = Math.hypot(x - falls.x, z - falls.z) < 9 || Math.hypot(x - spring.x, z - spring.z) < 9;
    assert.ok(groundHeight(x, z) > -0.7 || isOnPier || isInPool, `${x}, ${z} is at ${groundHeight(x, z).toFixed(2)} m`);
  }
  assert.equal(BELLS.length, 10);
  assert.equal(HIDDEN_PLACES.filter((p) => landAt(p.z) === "shore").length, 4);
});

test("the shore has wishes of its own, and those at home stay as they were", () => {
  assert.deepEqual(wishesOf("20270105").map((w) => w.id), ["hill", "castle", "shroom"]);
  assert.deepEqual(wishesOf("20270214", "home").map((w) => w.id), ["tower", "shroom", "nap-fire"]);
  const seen = new Set();
  for (let d = 0; d < 200; d++) {
    const day = dayOf(new Date(2027, 0, 1 + d));
    const wishes = wishesOf(day, "shore");
    assert.equal(new Set(wishes.map((w) => w.id)).size, SHORE_WISHES_A_DAY);
    wishes.forEach((w) => seen.add(w.id));
    for (const w of wishes) assert.match(wishMark(day, w), /^wish-\d{8}-shore-[a-z]+$/);
  }
  assert.equal(seen.size, SHORE_WISHES.length);
  assert.ok(WISHES.every((w) => !w.id.startsWith("shore-")));
});

test("the wardrobe says how to earn what the islanders give", () => {
  for (const { outfit } of [...shore, BOTH_LIGHTS]) assert.match(howToGet(outfit), /island|both/);
  assert.equal(howToGet("scarf"), "Finish chapter 1");
  assert.equal(howToGet("goggles"), "Do Twig a favour");
});
