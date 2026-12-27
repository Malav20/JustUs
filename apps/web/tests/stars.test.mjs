import test from "node:test";
import assert from "node:assert/strict";
import { APART, DECK, FALL_MS, FEWEST_LINES, MOST_LINES, MOST_SKIES, NAME_LENGTH, SKY, STARS, STAR_COUNT, WISH_MS, WORDS, addLine, colorOf, deckHeight, degreesBetween, directionOf, dropLine, finish, keyOf, namePlace, packLines, readLines, shootingStarAt, wordsAt } from "../src/game/rules/stars.ts";
import { packRecords, readRecords } from "../src/game/rules/records.ts";
import { BLANKETS } from "../src/game/rules/date.ts";
import { groundHeight, landAt, steepness } from "../src/game/rules/terrain.ts";
import { STEP_UP } from "../src/game/rules/solids.ts";

test("the stars are apart, in the southern sky, and always the same", () => {
  assert.equal(STARS.length, STAR_COUNT);
  STARS.forEach((star, i) => {
    assert.ok(Math.abs(star.side) <= SKY.side && star.up >= SKY.low && star.up <= SKY.high);
    const [x, y, z] = directionOf(star);
    assert.ok(z > 0 && y > 0 && Math.abs(Math.hypot(x, y, z) - 1) < 1e-9);
    for (const other of STARS.slice(i + 1)) assert.ok(degreesBetween(star, other) >= APART);
  });
  // Saved constellations count on the order of the stars: this may never change
  assert.equal(STARS.reduce((sum, { side, up }, i) => sum + Math.round((side + up * 2) * 10) * (i + 1), 0), STAR_SUM);
});
const STAR_SUM = 1042022;

test("a drawing takes each line once, and only real stars", () => {
  let lines = addLine([], [0, 1]);
  assert.deepEqual(lines, [[0, 1]]);
  for (const odd of [[1, 0], [0, 1], [2, 2], [-1, 3], [0, STAR_COUNT], [0.5, 2]]) assert.equal(addLine(lines, odd), lines);
  lines = addLine(lines, [1, 2]);
  assert.deepEqual(dropLine(lines, [1, 0]), [[1, 2]]);
  assert.equal(dropLine(lines, [5, 6]), lines);
  let many = [];
  for (let i = 0; i < STAR_COUNT; i++) many = addLine(many, [i, (i + 1) % STAR_COUNT]);
  assert.equal(many.length, MOST_LINES);
});

test("two who draw the same end up with one constellation", () => {
  const mine = [[0, 1], [1, 2], [2, 3]], yours = [[3, 2], [1, 0], [2, 1]];
  assert.equal(keyOf(mine), keyOf(yours));
  assert.notEqual(keyOf(mine), keyOf(mine.slice(1)));
  assert.match(keyOf(mine), /^s[a-z0-9]{1,8}$/);
});

test("a constellation needs a name and two lines, and survives saving", () => {
  const lines = [[4, 9], [9, 30]];
  assert.equal(finish(lines, "  "), null);
  assert.equal(finish(lines.slice(0, FEWEST_LINES - 1), "Too short"), null);
  const value = finish(lines, "x".repeat(60));
  assert.equal(value.name.length, NAME_LENGTH);
  const saved = JSON.parse(JSON.stringify(packRecords(new Map([[`sky-${keyOf(lines)}`, { value, at: 5, by: "me" }]]))));
  const [entry] = readRecords(saved, 10).values();
  assert.deepEqual(readLines(entry.value.lines), lines);
  let longest = [];
  for (let i = 0; longest.length < MOST_LINES; i++) longest = addLine(longest, [i, i + 1]);
  assert.equal(readRecords([["sky-a", finish(longest, "Long"), 5, "me"]], 10).size, 1, "the longest drawing fits in a record");
  assert.deepEqual(readLines([1, 2, 2, 1, 199, 3, 7]), [[1, 2]], "odd things are left out");
  assert.ok(MOST_SKIES * JSON.stringify(finish(longest, "x".repeat(30))).length < 4000);
});

test("names stand below their stars, and colours stay", () => {
  const { side, up } = namePlace([[0, 1], [1, 2]]);
  assert.ok(up < Math.min(STARS[0].up, STARS[1].up, STARS[2].up) && Math.abs(side) <= SKY.side);
  assert.equal(colorOf("s1abc"), colorOf("s1abc"));
  assert.deepEqual(packLines([[1, 2], [3, 4]]), [1, 2, 3, 4]);
});

test("shooting stars come every now and then, the same for both", () => {
  let before = 0;
  for (let now = 1_800_000_000_000; now < 1_800_004_000_000; now += 22_000) {
    const star = shootingStarAt(now);
    assert.deepEqual(star, shootingStarAt(now + 700));
    if (before) assert.ok(star.at - before >= 13_000 && star.at - before <= 31_000, `${star.at - before}`);
    before = star.at;
    assert.equal(shootingStarAt(star.at + WISH_MS).id, star.id, "the wish is over before the next one can fall");
    for (const end of [star.from, star.to]) assert.ok(end.up > 20 && end.up < 62 && Math.abs(end.side) < 54);
    const length = degreesBetween(star.from, star.to);
    assert.ok(length > 12 && length < 32, `${length}`);
  }
  assert.ok(FALL_MS < WISH_MS);
});

test("there is something to read now and then, and it varies", () => {
  assert.equal(new Set(WORDS).size, WORDS.length);
  const seen = new Set();
  let quiet = 0;
  for (let now = 0; now < 26_000 * 16; now += 1000) {
    const words = wordsAt(now);
    if (words) seen.add(words);
    else quiet++;
  }
  assert.equal(seen.size, WORDS.length);
  assert.ok(quiet > 200);
});

test("the blankets lie on decks that can be walked onto, one on each island", () => {
  assert.deepEqual(BLANKETS.map(({ z }) => landAt(z)), ["home", "shore"]);
  for (const { x, z } of BLANKETS) {
    const top = deckHeight({ x, z }), north = z - DECK.depth / 2;
    assert.ok(top > 5 && steepness(x, north) < 0.9, `${x}, ${z}`);
    assert.ok([-1, 0, 1].some((dx) => top - groundHeight(x + dx, north) <= STEP_UP), "one step up from the north");
    for (const [dx, dz] of [[-2, 1.4], [2, 1.4], [0, 1.4]]) assert.ok(top - groundHeight(x + dx, z + dz) < 3, "the posts reach the ground");
  }
});
