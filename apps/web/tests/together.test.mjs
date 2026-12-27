import test from "node:test";
import assert from "node:assert/strict";
import { joinRecords, listRecords, packRecords, readRecord, readRecords } from "../src/game/rules/records.ts";
import { SHOWN_LATE_MS, Smoother } from "../src/game/rules/smoothing.ts";
import { MessageJoiner, POSES, packState, readMessage, splitMessage } from "../src/game/rules/messages.ts";
import { celebrationsOf, nextOwnDay, seasonOf } from "../src/game/rules/seasons.ts";
import { CARRY_JOBS, COTTAGE, FISH_KINDS, FURNITURE, RACE_RINGS, ROOM, carryJobNow, catchFish, insideRoom } from "../src/game/rules/pastimes.ts";
import { PAIR_WISHES, dayOf, pairWishOf } from "../src/game/rules/daily.ts";
import { groundHeight, steepness } from "../src/game/rules/terrain.ts";
import { heartsFor } from "../src/game/rules/progress.ts";
import { ALL_CHAPTERS } from "../src/game/rules/story.ts";
import { VILLAGERS } from "../src/game/rules/villagers.ts";

const NOW = 1_800_000_000_000;
const note = (text, at, by, more = {}) => [`note-abc`, { kind: "letter", text, x: 1, y: 2, z: 3, from: "Lion", written: 5, isRead: false, ...more }, at, by];

test("the latest change wins, whichever way round devices meet", () => {
  const a = readRecords([note("old", 100, "a"), ["home-bed", { x: 1, z: 1, turn: 0 }, 50, "a"]], NOW);
  const b = readRecords([note("new", 200, "b"), ["home-bed", null, 60, "b"]], NOW);
  for (const all of [joinRecords(a, b), joinRecords(b, a), joinRecords(joinRecords(a, b), a)]) {
    assert.equal(readRecord(all, "note", "abc").text, "new");
    assert.equal(readRecord(all, "home", "bed"), null, "what was taken away stays away");
    assert.deepEqual(listRecords(all, "home"), []);
  }
  const [x, y] = [readRecords([note("x", 7, "a")], NOW), readRecords([note("y", 7, "b")], NOW)];
  assert.deepEqual(packRecords(joinRecords(x, y)), packRecords(joinRecords(y, x)), "the same at the same moment");
});

test("odd records are left out, and long ones cut", () => {
  const bad = [["note-abc", { kind: "bomb" }, 1, "a"], ["evil", {}, 1, "a"], ["home-x", { x: Infinity, z: 0, turn: 0 }, 1, "a"], ["day-x", { name: "x", icon: "x", month: 13, date: 1 }, 1, "a"], "no", null];
  assert.equal(readRecords(bad, NOW).size, 0);
  const kept = readRecords([note("a".repeat(999), 1, "a", { secret: 1 })], NOW).get("note-abc").value;
  assert.equal(kept.text.length, 240);
  assert.equal("secret" in kept, false);
  assert.ok(readRecords([note("a", 9e14, "a")], NOW).get("note-abc").at <= NOW + 60000, "a clock that is years ahead doesn't win for ever");
});

test("movement stays even with late, lost and swapped news", () => {
  let seed = 1;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const smoother = new Smoother();
  const arriving = [];
  for (let i = 0; i < 150; i++) {
    if (random() < 0.2) continue; // lost
    const t = 5000 + i * 66;
    arriving.push({ when: 90000 + i * 66 + 40 + random() * 70, s: { t, x: (i * 66 * 5) / 1000, y: 0, z: 0, heading: Math.PI / 2, speed: 5 } });
  }
  arriving.sort((a, b) => a.when - b.when);
  let last = null;
  let worst = 0;
  for (let now = 90000; now < 99000; now += 16) {
    while (arriving.length && arriving[0].when <= now) smoother.add(arriving.shift().s, now);
    const shown = smoother.at(now);
    if (now < 91500 || !shown) continue;
    if (last !== null) {
      const step = shown.x - last;
      assert.ok(step > -0.12, "never runs backwards");
      worst = Math.max(worst, Math.abs(step - 0.08));
    }
    last = shown.x;
  }
  assert.ok(worst < 0.16, `biggest jerk ${worst.toFixed(3)} m`);
});

test("a leap is a leap, and silence means standing still", () => {
  const smoother = new Smoother();
  const at = (t, x, speed = 2) => ({ t, x, y: 0, z: 0, heading: Math.PI / 2, speed });
  assert.equal(smoother.at(0), null);
  smoother.add(at(0, 0), 50);
  smoother.add(at(100, 60), 150);
  const middle = smoother.at(100 + SHOWN_LATE_MS).x;
  assert.ok(middle === 0 || middle === 60, "not somewhere in between");
  const later = smoother.at(5000);
  assert.equal(later.speed, 0);
  assert.ok(later.x < 60.5);
});

test("the shortest way round for a turn", () => {
  const smoother = new Smoother();
  smoother.add({ t: 0, x: 0, y: 0, z: 0, heading: 3.1, speed: 0 }, 0);
  smoother.add({ t: 100, x: 0, y: 0, z: 0, heading: -3.1, speed: 0 }, 100);
  assert.ok(Math.abs(Math.cos(smoother.at(50 + SHOWN_LATE_MS).heading) + 1) < 0.01);
});

test("a position survives the trip, and stays small", () => {
  const state = { t: NOW, x: 1.23456, y: -2, z: 150, heading: 3, speed: 5.6, turning: -1, isInAir: true, isSwimming: false, isDiving: false, verticalSpeed: 6, pose: "nuzzle", lookYaw: 0.4, slopeX: 0.1, slopeY: 0 };
  const packed = packState(state);
  assert.ok(packed.length < 200, `${packed.length} bytes`);
  assert.deepEqual(readMessage(packed, NOW), { type: "state", ...state, x: 1.235 });
  for (const pose of POSES) assert.equal(readMessage(packState({ ...state, pose }), NOW).pose, pose);
});

test("messages that make no sense are ignored", () => {
  for (const text of ["", "{", "null", "[1,2]", "5", '{"type":"nope"}', '{"type":"ask","kind":"hack"}', '{"type":"ball","x":"1"}', '{"type":"hello","look":{"coat":"<b>"},"language":1}', JSON.stringify(Array(13).fill(1e99)), '{"type":"photo","id":"abcdefg","at":1,"data":"data:text/html;base64,AAAA"}']) {
    assert.equal(readMessage(text, NOW), null, text);
  }
  const hello = readMessage(JSON.stringify({ type: "hello", language: 1, name: "x".repeat(99), look: { coat: "lion", collar: "red", outfits: ["crown", 5] }, marks: ["yarn-1", "<x>"], records: [] }), NOW);
  assert.equal(hello.name.length, 30);
  assert.deepEqual(hello.look, { coat: "lion", collar: null, outfits: ["crown"] });
  assert.deepEqual([...hello.marks], ["yarn-1"]);
});

test("long messages arrive whole, even in the wrong order", () => {
  const long = JSON.stringify({ text: "🦁 Lion & 🍓 ".repeat(3000) });
  const parts = splitMessage(long, "abc1");
  assert.ok(parts.length > 5 && parts.every((part) => new TextEncoder().encode(part).length < 15000));
  const joiner = new MessageJoiner();
  let whole = null;
  for (const part of [...parts].reverse()) whole = joiner.add(part) ?? whole;
  assert.equal(whole, long);
  assert.equal(joiner.add("short"), "short");
  assert.equal(joiner.add("~x~9~2~oops"), null);
});

test("seasons and celebrations follow the calendar", () => {
  assert.equal(seasonOf(new Date(2026, 11, 27)), "winter");
  assert.equal(seasonOf(new Date(2027, 3, 1)), "spring");
  assert.equal(seasonOf(new Date(2027, 9, 1)), "autumn");
  const ours = [["b", { name: "Birthday", month: 2, date: 29, icon: "🎂" }], ["c", { name: "Anniversary", month: 6, date: 1, icon: "💍" }]];
  assert.deepEqual(celebrationsOf(new Date(2027, 1, 28), ours).map((c) => c.id), ["own-b"]);
  assert.deepEqual(celebrationsOf(new Date(2028, 1, 28), ours).map((c) => c.id), []);
  assert.deepEqual(celebrationsOf(new Date(2028, 1, 29), ours).map((c) => c.id), ["own-b"]);
  assert.ok(celebrationsOf(new Date(2026, 11, 31), []).some((c) => c.hasFireworks));
  assert.ok(celebrationsOf(new Date(2027, 0, 2), []).some((c) => c.id === "lanterns"), "Saturday");
  assert.equal(nextOwnDay(new Date(2027, 4, 31, 22), ours).inDays, 1);
  assert.equal(nextOwnDay(new Date(2027, 5, 1, 9), ours).inDays, 0);
  assert.equal(nextOwnDay(new Date(2027, 5, 1), []), null);
});

test("every kind of fish bites in its own water", () => {
  const seen = new Set();
  for (let i = 0; i < 1000; i++) for (const water of ["sea", "pond"]) {
    const { kind, size } = catchFish(water, i / 1000, (i % 100) / 100);
    assert.equal(kind.water, water);
    assert.ok(size >= kind.size[0] && size <= kind.size[1]);
    seen.add(kind.id);
  }
  assert.equal(seen.size, FISH_KINDS.length);
});

test("furniture can be earned, and fits into the room", () => {
  const all = new Set();
  for (let i = 1; i <= 12; i++) all.add(`yarn-${i}`).add(`fish-${i}`).add(`catch-${i}`);
  ALL_CHAPTERS.forEach((chapter) => all.add(`chapter-${chapter.id}`));
  VILLAGERS.forEach((v) => all.add(`favour-done-${v.id}`));
  all.add("sea-chest").add("both-lights");
  CARRY_JOBS.forEach((job) => all.add(`carried-${job.id}`));
  all.add("raced-once").add("photo-once");
  assert.ok(FURNITURE.every((f) => f.isOwned(all)));
  assert.equal(FURNITURE.filter((f) => f.isOwned(new Set())).length, 2);
  for (const { size } of FURNITURE) {
    const spot = insideRoom(99, -99, size, 0.7);
    assert.ok(Math.abs(spot.x) < ROOM.width / 2 && Math.abs(spot.z) < ROOM.depth / 2);
  }
});

test("carrying jobs come one after the other, on dry land", () => {
  const marks = new Set();
  for (const job of CARRY_JOBS) {
    assert.equal(carryJobNow(marks), job);
    marks.add(`carried-${job.id}`);
    assert.ok(heartsFor(`carried-${job.id}`) > 0);
    for (const spot of [job.from, job.to]) assert.ok(groundHeight(spot.x, spot.z) > 0.4 && steepness(spot.x, spot.z) < 0.6, `${job.id} ${spot.x}`);
  }
  assert.equal(carryJobNow(marks), null);
});

test("the race and the cottage are on dry, walkable ground", () => {
  for (const { x, z } of [...RACE_RINGS, COTTAGE]) assert.ok(groundHeight(x, z) > 0.6 && steepness(x, z) < 0.7, `${x}, ${z}: ${groundHeight(x, z)}`);
});

test("the wish for two changes from day to day", () => {
  const seen = new Set();
  for (let d = 0; d < 120; d++) seen.add(pairWishOf(dayOf(new Date(2027, 0, 1 + d))).id);
  assert.equal(seen.size, PAIR_WISHES.length);
});
