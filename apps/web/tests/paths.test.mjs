import test from "node:test";
import assert from "node:assert/strict";
import { ADVENTURES, PATH_KEEP_CLEAR, dayPaths } from "../src/game/rules/adventures.ts";
import { adventureNow, areBothDone, isPathDone, pathPlace, roleOf } from "../src/game/rules/paths.ts";
import { heartsFor, readMarks } from "../src/game/rules/progress.ts";
import { BITES, DIGS, SONG, bellsOf, isMyTurn, nextNote, seatOf, shareDone } from "../src/game/rules/reunions.ts";
import { ALL_CHAPTERS, marksOf } from "../src/game/rules/story.ts";
import { ownedOutfits, findOutfit } from "../src/game/rules/outfits.ts";
import { groundHeight, landAt } from "../src/game/rules/terrain.ts";
import { VILLAGERS } from "../src/game/rules/villagers.ts";

const DAYS = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10).replaceAll("-", ""));
const ALL = [...ADVENTURES, ...DAYS.map(dayPaths)];
const lion = { name: "🦁 Lion", person: "abd" }, berry = { name: "strawberry ", person: "xyy" };

/** Does everything on one path, and returns how many things there were to do. */
function walk(adventure, role, marks) {
  let count = 0;
  for (let place = pathPlace(adventure, role, marks); place.step; place = pathPlace(adventure, role, marks)) {
    assert.ok(++count < 20, "the path never ends");
    marks.add(place.step.kind === "talk" ? `${place.step.id}-1` : place.open[0].mark);
  }
  return count;
}

test("Lion and Strawberry each get their own path, and any other two as well", () => {
  assert.equal(roleOf(lion, berry, false), "lion");
  assert.equal(roleOf(berry, lion, false), "berry");
  assert.equal(roleOf(lion, null, false), "lion", "also while you are alone");
  // By the name alone, whatever the device
  for (let i = 0; i < 9; i++) {
    for (const [name, role] of [["🦁 Lion", "lion"], ["Lion", "lion"], ["🐆 Cheetah", "lion"], ["🍓 Strawberry", "berry"], ["🥭 Mango", "berry"]]) assert.equal(roleOf({ name, person: `p${i}` }, null, false), role);
  }
  const people = [lion, berry, { name: "Cheetah", person: "q1" }, { name: "Mango", person: "q2" }, { name: "Lion", person: "q3" }, { name: "Sam", person: "q4" }, { name: "Ana", person: "q5" }];
  for (const a of people) {
    for (const b of people) {
      if (a.person === b.person) continue;
      for (const isSwapped of [false, true]) assert.notEqual(roleOf(a, b, isSwapped), roleOf(b, a, isSwapped), `${a.name} and ${b.name}`);
    }
  }
  assert.notEqual(roleOf(lion, berry, true), roleOf(lion, berry, false));
});

test("each path can be walked alone, and only both together open the meeting", () => {
  for (const adventure of ALL) {
    const marks = new Set();
    assert.ok(walk(adventure, "lion", marks) >= 4, adventure.id);
    assert.ok(isPathDone(adventure, "lion", marks) && !areBothDone(adventure, marks));
    assert.equal(pathPlace(adventure, "berry", marks).done, 0, "the other path is untouched");
    walk(adventure, "berry", marks);
    assert.ok(areBothDone(adventure, marks));
    assert.equal(readMarks([...marks], Date.UTC(2027, 0, 1)).size, marks.size, "every mark survives saving");
  }
});

test("the four adventures come one after the other, and then something new every day", () => {
  const marks = new Set();
  for (const adventure of ADVENTURES) {
    assert.equal(adventureNow(marks, "20270105"), adventure);
    marks.add(adventure.mark);
    for (const id of Object.values(adventure.outfits)) assert.ok(findOutfit(id) && ownedOutfits(marks).has(id), id);
    assert.equal(heartsFor(adventure.mark), adventure.hearts);
  }
  const today = adventureNow(marks, "20270105");
  assert.deepEqual(today, dayPaths("20270105"), "the same on both devices");
  assert.equal(heartsFor(today.mark), today.hearts);
  marks.add(today.mark);
  assert.equal(adventureNow(marks, "20270105"), null);
  assert.ok(adventureNow(marks, "20270106"));
});

test("no two days in a row bring the same thing to do, and nobody gets the same task twice", () => {
  const days = DAYS.map(dayPaths);
  days.forEach((day, i) => {
    if (i) assert.notEqual(day.activity, days[i - 1].activity);
    assert.notEqual(day.paths.lion[0].goal, day.paths.berry[0].goal);
    assert.notEqual(day.paths.lion[1].villager, day.paths.berry[1].villager);
  });
  assert.equal(new Set(days.map(({ activity }) => activity)).size, 4);
  assert.ok(new Set(days.map(({ paths }) => paths.lion[0].goal)).size >= 6);
});

test("all marks are different, and old daily tasks are forgotten", () => {
  const marks = [...ALL.flatMap(({ mark, paths }) => [mark, ...Object.values(paths).flat().flatMap(marksOf)]), ...ALL_CHAPTERS.flatMap(({ steps }) => steps.flatMap(marksOf))];
  assert.equal(new Set(marks).size, marks.length);
  const old = readMarks(["way-20270101-lion-find-1", "way-20270109-lion-find-1", "way-done-20270101", "path-done-picnic", "yarn-1"], Date.UTC(2027, 0, 10));
  assert.deepEqual([...old], ["way-20270109-lion-find-1", "way-done-20270101", "path-done-picnic", "yarn-1"]);
});

test("everything lies on dry, walkable ground of the right island", () => {
  for (const { id, land, meet, paths } of ALL) {
    for (const { x, z } of [meet, ...Object.values(paths).flat().flatMap(({ spots }) => spots ?? [])]) {
      const h = groundHeight(x, z);
      assert.ok(h > 0.6, `${id}: ${x}, ${z} is ${h}`);
      assert.equal(landAt(z), land, `${id}: ${x}, ${z}`);
      const steepest = Math.max(...[0, 1, 2, 3].map((k) => Math.abs(groundHeight(x + Math.cos(k * 1.57) * 1.5, z + Math.sin(k * 1.57) * 1.5) - h)));
      assert.ok(steepest < 1, `${id}: ${x}, ${z} is steep: ${steepest}`);
    }
    for (const { villager } of Object.values(paths).flat()) if (villager) assert.equal(landAt(VILLAGERS.find((v) => v.id === villager).at.z), land);
    const around = Array.from({ length: 8 }, (_, k) => groundHeight(meet.x + Math.cos(k * 0.785) * 1.6, meet.z + Math.sin(k * 0.785) * 1.6));
    assert.ok(Math.max(...around) - Math.min(...around) < 0.8, `${id}: the meeting point leans by ${Math.max(...around) - Math.min(...around)}`);
  }
  assert.ok(PATH_KEEP_CLEAR.every(({ x, z }) => Number.isFinite(x + z)));
});

test("the picnic and the treasure need both of you", () => {
  assert.ok(shareDone("picnic", 50, 0) <= 0.5 && shareDone("treasure", 50, 0) <= 0.5);
  assert.equal(shareDone("picnic", BITES, BITES), 1);
  assert.equal(shareDone("treasure", DIGS, DIGS), 1);
  assert.ok(!isMyTurn("treasure", "lion", DIGS, 0));
});

test("the song goes back and forth, and always one of you has the next note", () => {
  const counts = { lion: 0, berry: 0 };
  for (let i = 0; i < SONG.length; i++) {
    const turns = [isMyTurn("song", "lion", counts.lion, counts.berry), isMyTurn("song", "berry", counts.berry, counts.lion)];
    assert.equal(turns.filter(Boolean).length, 1);
    const { who, pitch } = nextNote(counts.lion, counts.berry);
    assert.ok(bellsOf(who).includes(pitch));
    counts[who]++;
  }
  assert.equal(nextNote(counts.lion, counts.berry), null);
  assert.equal(shareDone("song", counts.lion, counts.berry), 1);
  assert.ok(counts.lion >= 6 && counts.berry >= 6);
});

test("you never stand in the same place", () => {
  for (const activity of ["picnic", "treasure", "song", "lanterns"]) {
    const [a, b] = [seatOf(activity, "lion"), seatOf(activity, "berry")];
    assert.ok(Math.hypot(a.dx - b.dx, a.dz - b.dz) > 1.4);
  }
});
