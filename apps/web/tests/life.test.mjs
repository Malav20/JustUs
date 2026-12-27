import test from "node:test";
import assert from "node:assert/strict";
import { timeOfDay } from "../src/game/rules/clock.ts";
import { BEDS, DAY_MS, FIRES, bedSlot, isBedtime, plateSpot, seatsOf, untilMorning, withinDay } from "../src/game/rules/camps.ts";
import { DISHES, EFFECTS, FOODS, FROM_CATCH, GOLDEN, PATCHES, SET_FREE, donenessAt, effectMinutes, findFood, missingFor, needsOf, resultOf } from "../src/game/rules/food.ts";
import { DREAMS, QUESTIONS, dreamAt, questionAt } from "../src/game/rules/fireside.ts";
import { COTTAGE, FISH_KINDS, FURNITURE } from "../src/game/rules/pastimes.ts";
import { BOOKS } from "../src/game/rules/story.ts";
import { VILLAGERS, landOf } from "../src/game/rules/villagers.ts";
import { readMarks } from "../src/game/rules/progress.ts";
import { groundHeight, landAt, pathDistance, steepness } from "../src/game/rules/terrain.ts";

const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test("every dish can be cooked from things that can be found", () => {
  const found = new Set([...PATCHES.map((patch) => patch.food), ...Object.values(FROM_CATCH)]);
  for (const dish of DISHES) {
    assert.ok(needsOf(dish).length > 0, dish.id);
    for (const [food, n] of needsOf(dish)) assert.ok(found.has(food) && findFood(food) && n > 0, `${dish.id} needs ${food}`);
    assert.ok(EFFECTS[dish.effect], dish.id);
    assert.equal(readMarks([`dish-${dish.id}`]).size, 1);
  }
  assert.equal(new Set(DISHES.map((dish) => dish.id)).size, DISHES.length);
  assert.ok(DISHES.length >= 14);
  const used = new Set(DISHES.flatMap((dish) => needsOf(dish).map(([food]) => food)));
  for (const food of FOODS) if (food.id !== "wood") assert.ok(used.has(food.id), `nothing is made of ${food.id}`);
  assert.deepEqual(missingFor(DISHES[0], () => 0), ["fish"]);
  assert.deepEqual(missingFor(DISHES[0], () => 1), []);
});

test("each island earns its own furniture", () => {
  const owned = (marks) => new Set(FURNITURE.filter((item) => item.isOwned(new Set(marks))).map((item) => item.id));
  const chapters = (land) => BOOKS[land].chapters.map((chapter) => `chapter-${chapter.id}`);
  const favours = (land) => VILLAGERS.filter((v) => landOf(v) === land).map((v) => `favour-done-${v.id}`);
  const home = owned([...chapters("home"), ...favours("home")]);
  for (const id of ["lamp", "table", "shelf", "sofa", "musicbox", "window", "plant", "tree"]) assert.ok(home.has(id), id);
  assert.ok(!home.has("beelamp") && !home.has("ship"));
  assert.deepEqual([...owned([...chapters("shore"), ...favours("shore")])].sort(), ["bed", "beelamp", "rug", "ship"]);
  assert.ok(owned(["sea-chest"]).has("chest") && owned(["both-lights"]).has("twolights"));
  assert.ok(owned(chapters("shore").slice(0, 3)).has("beelamp") && !owned(chapters("shore").slice(0, 5)).has("ship"));
  assert.equal(new Set(FURNITURE.map((item) => item.id)).size, FURNITURE.length);
});

test("every catch is either food or a friend", () => {
  for (const { id } of FISH_KINDS) assert.ok(Boolean(FROM_CATCH[id]) !== Boolean(SET_FREE[id]), id);
});

test("both islands have all of it, on dry land and apart from each other", () => {
  PATCHES.forEach((patch, i) => {
    const { food, x, z } = patch;
    assert.ok(groundHeight(x, z) > 0.25, `${food} at ${x}, ${z} is at ${groundHeight(x, z).toFixed(2)}`);
    assert.ok(steepness(x, z) < 0.7, `${food} at ${x}, ${z} is on a slope`);
    for (const other of PATCHES.slice(0, i)) assert.ok(gap(patch, other) > 2.4, `${food} and ${other.food} at ${x}, ${z}`);
    for (const fire of FIRES) assert.ok(gap(patch, fire) > 5, `${food} at ${x}, ${z} is in the camp`);
  });
  for (const land of ["home", "shore"]) {
    const here = new Set(PATCHES.filter((patch) => landAt(patch.z) === land).map((patch) => patch.food));
    for (const food of FOODS) if (!["fish", "squid"].includes(food.id)) assert.ok(here.has(food.id), `no ${food.id} at ${land}`);
    assert.ok(PATCHES.filter((patch) => patch.food === "wood" && landAt(patch.z) === land).length >= 5);
  }
});

test("fires and beds stand on level ground, off the paths", () => {
  for (const fire of FIRES) {
    const y = groundHeight(fire.x, fire.z);
    assert.ok(y > 0.5);
    const seats = seatsOf(fire);
    assert.equal(seats.length, fire.logs.length * 2);
    for (const seat of seats) {
      assert.ok(Math.abs(groundHeight(seat.x, seat.z)- y) < 0.45, `${fire.id}: ${groundHeight(seat.x, seat.z) - y}`);
      assert.ok(Math.abs(gap(seat, fire) - fire.distance) < 0.1);
      const ahead = { x: seat.x + Math.sin(seat.heading), z: seat.z + Math.cos(seat.heading) };
      assert.ok(gap(ahead, fire) < gap(seat, fire), "looks into the fire");
    }
    assert.ok(seats.every((seat) => gap(plateSpot(fire, seat), seat) > 0.7), "no plate on a seat");
  }
  assert.ok(pathDistance(FIRES[0].x, FIRES[0].z) > 8 && gap(FIRES[0], COTTAGE) < 20);
  for (const bed of BEDS) {
    assert.ok(steepness(bed.x, bed.z) < 0.5, bed.id);
    assert.ok(Math.min(...FIRES.map((fire) => gap(fire, bed))) < 13, bed.id);
    const [a, b] = [bedSlot(bed, 0), bedSlot(bed, 1)];
    assert.ok(gap(a, b) > 0.6 && gap(a, b) < 1, "snuggled up, not inside each other");
  }
});

test("sleeping leads to the morning, from any time of the night", () => {
  for (let ms = 0; ms < DAY_MS; ms += 7000) {
    const wait = untilMorning(ms);
    assert.ok(wait >= 0 && wait < DAY_MS);
    const time = timeOfDay(ms + wait);
    assert.ok(time > 0.27 && time < 0.32, `${time}`);
    if (isBedtime(timeOfDay(ms))) assert.ok(wait < DAY_MS / 2, "a night is short");
    const ahead = withinDay(ms * 13 - 5e6);
    assert.ok(ahead >= 0 && ahead < DAY_MS);
  }
  assert.ok(isBedtime(0.95) && isBedtime(0.1) && isBedtime(0.75));
  assert.ok(!isBedtime(0.5) && !isBedtime(0.3));
  assert.equal(timeOfDay(123456), timeOfDay(123456 + DAY_MS));
});

test("food goes from raw to golden to burnt, and there is time to react", () => {
  const seen = [];
  let golden = 0;
  for (let t = 0; t < 8; t += 0.05) {
    const result = resultOf(donenessAt(t));
    if (result === "golden") golden += 0.05;
    if (seen.at(-1) !== result) seen.push(result);
  }
  assert.deepEqual(seen, ["raw", "golden", "burnt"]);
  assert.ok(golden > 0.8 && golden < 1.8, `${golden} s`);
  assert.ok(GOLDEN[0] < GOLDEN[1]);
  assert.ok(effectMinutes("golden", true) > effectMinutes("golden", false) && effectMinutes("burnt", false) > 0);
});

test("questions and dreams are all different", () => {
  assert.ok(QUESTIONS.length >= 40);
  assert.equal(new Set(QUESTIONS).size, QUESTIONS.length);
  assert.equal(new Set(DREAMS).size, DREAMS.length);
  assert.equal(questionAt(3), questionAt(3 + QUESTIONS.length));
  assert.equal(dreamAt(1e12, 30, true, true), dreamAt(1e12 + 5, 40, true, true));
  assert.ok([0, 9000, 18000, 27000].some((ms) => DREAMS.includes(dreamAt(1e12 + ms, 30, true, false))));
});
