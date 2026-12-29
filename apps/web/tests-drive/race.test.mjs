import assert from "node:assert/strict";
import test from "node:test";
import { CARS } from "../src/drive/rules/cars.ts";
import { CIRCUIT } from "../src/drive/rules/circuit.ts";
import { Ground } from "../src/drive/rules/ground.ts";
import { LapTimer, SprintTimer, lapTime } from "../src/drive/rules/laps.ts";
import { readMessage } from "../src/drive/rules/messages.ts";
import { DRAG_M, Passing, gapBetween, isTheirsFirst } from "../src/drive/rules/race.ts";
import { addBest, bestOf, readBest, readBests } from "../src/drive/rules/records.ts";
import { judgeShift, shiftZone } from "../src/drive/rules/shift.ts";
import { Trace, TraceRecorder } from "../src/drive/rules/trace.ts";
import { STEP } from "../src/drive/physics/world.ts";
import { track } from "./drive.mjs";

const [road] = new Ground(CIRCUIT).roads, LINE = 492, FRAME = 1 / 60;

/** Drives from one distance to another at a steady speed, across metres to the side. */
function drive(timer, { from, to, speed = 50, across = () => 0, start = 0 }) {
  const events = [];
  let t = start;
  const way = Math.sign(to - from);
  for (let a = from; way * (to - a) > 0; a += way * speed * FRAME, t += FRAME) {
    const { x, z } = road.at(a, across(a));
    events.push(...timer.update(x, z, t));
  }
  return { events, t };
}

test("a lap counts from line to line, to the thousandth", () => {
  const timer = new LapTimer(road, LINE);
  const { events } = drive(timer, { from: LINE - 100, to: LINE + road.length * 2 + 30 });
  const lines = events.filter(({ type }) => type === "line");
  assert.deepEqual(lines.map(({ lap, isClean }) => [lap, isClean]), [[0, false], [1, true], [2, true]]);
  for (const { seconds } of lines.slice(1)) assert.ok(Math.abs(seconds - road.length / 50) < 0.002, `${seconds}`);
  assert.equal(events.length, 3, "nothing else happened");
  assert.ok(Math.abs(timer.distance - road.length * 2 - 30) < 2);
});

test("turning round at the line gives no lap", () => {
  const timer = new LapTimer(road, LINE);
  const one = drive(timer, { from: LINE - 50, to: LINE + 60 });
  const two = drive(timer, { from: LINE + 60, to: LINE - 60, start: one.t });
  const three = drive(timer, { from: LINE - 60, to: LINE + 60, start: two.t });
  assert.equal([one, two, three].flatMap(({ events }) => events).filter(({ type }) => type === "line").length, 1);
  assert.equal(timer.lap, 1);
});

test("with all wheels off the track, the lap doesn't count, and the next one does", () => {
  const timer = new LapTimer(road, LINE);
  const { events } = drive(timer, { from: LINE - 20, to: LINE + road.length * 2 + 5, across: (a) => (a > 1200 && a < 1230 ? 11.5 : 0) });
  assert.deepEqual(events.map(({ type, isClean }) => (type === "line" ? isClean : type)), [false, "wide", false, true]);
});

test("two wheels on the kerb are fine", () => {
  const timer = new LapTimer(road, LINE);
  const { events } = drive(timer, { from: LINE - 20, to: LINE + road.length + 5, across: () => 8 });
  assert.deepEqual(events.map(({ type }) => type), ["line", "line"]);
  assert.ok(events[1].isClean);
});

test("a way through the middle is a shortcut", () => {
  const timer = new LapTimer(road, LINE), { events, t } = drive(timer, { from: LINE - 20, to: 1000 });
  const from = road.at(1000), to = road.at(2300), long = Math.hypot(to.x - from.x, to.z - from.z);
  let now = t;
  for (let far = 0; far < long; far += 0.8, now += FRAME) events.push(...timer.update(from.x + ((to.x - from.x) * far) / long, from.z + ((to.z - from.z) * far) / long, now));
  events.push(...drive(timer, { from: 2300, to: LINE + road.length + 5, start: now }).events);
  assert.ok(events.some(({ type }) => type === "cut"));
  assert.equal(events.at(-1).isClean, false);
});

test("put back on the road, the lap goes on but doesn't count", () => {
  const timer = new LapTimer(road, LINE), first = drive(timer, { from: LINE - 20, to: 1500 }), spot = road.at(1490);
  timer.moveTo(spot.x, spot.z);
  const { events } = drive(timer, { from: 1490, to: LINE + road.length + 5, start: first.t });
  assert.deepEqual(events.map(({ type, isClean }) => [type, isClean]), [["line", false]]);
});

test("times as people read them", () => {
  assert.deepEqual([98.4567, 61.0004, 59.9996, 9.5].map(lapTime), ["1:38.457", "1:01.000", "1:00.000", "9.500"]);
});

test("a ghost follows the way that was driven", () => {
  const recorder = new TraceRecorder(), seconds = 72.6;
  const at = (t) => { const spot = road.at(LINE + t * 50, Math.sin(t) * 3); return { x: spot.x, y: spot.y, z: spot.z, qx: 0, qy: Math.sin(spot.heading / 2), qz: 0, qw: Math.cos(spot.heading / 2), steer: Math.sin(t) * 0.3 }; };
  for (let t = 0; t < seconds; t += 0.013) recorder.add(t, at(t));
  const text = recorder.pack(), trace = Trace.read(text, seconds);
  console.log(`  ${seconds} s take ${(text.length / 1024).toFixed(1)} KB`);
  for (let t = 0; t < seconds - 0.2; t += 0.37) {
    const [is, was] = [trace.at(t), at(t)];
    assert.ok(Math.hypot(is.x - was.x, is.y - was.y, is.z - was.z) < 0.15, `${t}`);
  }
  assert.equal(trace.at(seconds + 1), null);
  const when = trace.timeAt((x, z) => { const spot = road.find(x, z); return spot && (spot.along - LINE + road.length) % road.length; });
  for (const metres of [0, 400, 2500, 1300]) assert.ok(Math.abs(when(metres) - metres / 50) < 0.12, `${metres}: ${when(metres)}`);
});

const run = (seconds) => { const recorder = new TraceRecorder(); for (let t = 0; t <= seconds; t += 0.05) recorder.add(t, { x: t, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, steer: 0 }); return recorder.pack(); };
const best = (changes) => ({ kind: "lap", person: "abc", name: "Lion", car: "bmw", paint: "alpine", seconds: 100, trace: run(100), ...changes });

test("best times are checked, and only better ones replace them", () => {
  const good = best();
  assert.deepEqual(readBest(JSON.parse(JSON.stringify(good))), good);
  for (const bad of [{ seconds: 12 }, { seconds: NaN }, { seconds: 90 }, { car: "tank" }, { person: "../x" }, { trace: "AAAA" }, { trace: "?" }, { kind: "x" }]) assert.equal(readBest(best(bad)), null, JSON.stringify(bad).slice(0, 40));
  assert.equal(readBests({}).length, 0);
  let list = addBest([], good);
  assert.equal(addBest(list, best({ seconds: 100.2 })), list);
  list = addBest(list, best({ seconds: 99.8 }));
  list = addBest(list, best({ person: "other", seconds: 98 }));
  assert.equal(list.length, 2);
  assert.equal(bestOf(list, "lap", ({ person }) => person === "abc").seconds, 99.8);
  assert.equal(bestOf(list, "lap", () => true).person, "other");
  assert.equal(bestOf(list, "drag", () => true), null);
});

test("news of a race are checked", () => {
  const read = (m) => readMessage(JSON.stringify({ type: "race", id: "abcd12", ...m }));
  assert.equal(read({ step: "invite", kind: "drag", laps: 1, bots: 0, strength: "easy" }).kind, "drag");
  assert.equal(read({ step: "go", at: 123.5, isFirst: true }).at, 123.5);
  assert.equal(read({ step: "done", seconds: 301.2, best: 99, speed: 0 }).seconds, 301.2);
  for (const bad of [{ step: "invite", kind: "drag", laps: 1e9, bots: 0, strength: "easy" }, { step: "invite", kind: "boat", laps: 1, bots: 0, strength: "easy" }, { step: "go", at: "now" }, { step: "done", seconds: -1, best: 1, speed: 1 }, { step: "x" }, { step: "yes", id: "" }]) assert.equal(read(bad), null, JSON.stringify(bad));
  assert.notEqual(isTheirsFirst("a", "b"), isTheirsFirst("b", "a"));
});

test("the time between two cars, from both seats", () => {
  const cars = [50, 48].map((speed) => ({ speed, distance: 0, passing: new Passing() }));
  let now = 0;
  for (; now < 60; now += FRAME) for (const car of cars) { car.distance = car.speed * now; car.passing.add(car.distance, now); }
  const [first, second] = cars, gap = gapBetween(second, first, now);
  assert.ok(Math.abs(gap - (60 - (48 * 60) / 50)) < 0.25, `${gap}`);
  assert.equal(gapBetween(first, second, now), -gap);
});

/** A drag race with a driver who shifts at this engine speed. shiftAt: null for the automatic. */
function dragRace(id, shiftAt) {
  const { car, run: go } = track(id), sprint = new SprintTimer(DRAG_M), kinds = [];
  go(1.5, (c) => { Object.assign(c, { gas: 1, handbrake: 1, isManual: !!shiftAt }); });
  const from = car.position.z;
  assert.ok(Math.abs(from) < 0.3, "it waits for the start");
  assert.equal(car.gearbox.gear, 1);
  go(20, (c) => {
    c.handbrake = 0;
    if (shiftAt && car.gearbox.gear < CARS[id].gears.length && car.rpm > shiftAt(shiftZone(CARS[id], car.gearbox.gear))) { const kind = car.shiftUp(); if (kind) kinds.push(kind); }
  }, (_, t) => sprint.update(car.position.z - from, t + STEP, car.speed));
  return { ...sprint, kinds };
}

for (const id of ["porsche", "bmw"]) test(`${id}: in a drag race, perfect shifts win, and early and late ones lose`, () => {
  const auto = dragRace(id, null), perfect = dragRace(id, ({ from, to }) => (from + to) / 2), early = dragRace(id, ({ from }) => from - 900);
  const late = dragRace(id, ({ to }) => to + 15);
  const tell = (name, { seconds, speed, to100, kinds }) => console.log(`  ${id} ${name}: ${seconds.toFixed(2)} s, ${speed.toFixed(0)} km/h, 0 to 100 in ${to100.toFixed(2)}, ${kinds.join(" ")}`);
  Object.entries({ auto, perfect, early, late }).forEach(([name, result]) => tell(name, result));
  for (const [name, result] of Object.entries({ perfect, early, late })) assert.ok(result.kinds.length >= 3 && result.kinds.every((kind) => kind === name), `${name}: ${result.kinds}`);
  assert.ok(perfect.seconds < auto.seconds + 0.15, "as quick as the automatic");
  assert.ok(early.seconds > perfect.seconds + 0.35 && late.seconds > perfect.seconds + 0.35);
  assert.ok(early.speed < perfect.speed - 3 && late.speed < perfect.speed - 3);
});

test("there is time to shift perfectly in every gear", () => {
  for (const id of ["porsche", "bmw"]) {
    const { car, run: go } = track(id), rooms = {};
    go(1.5, (c) => { Object.assign(c, { gas: 1, handbrake: 1, isManual: true }); });
    go(11, (c) => {
      c.handbrake = 0;
      const { gear } = car.gearbox, zone = shiftZone(CARS[id], gear);
      if (judgeShift(CARS[id], gear, car.rpm) === "perfect" && !car.gearbox.isShifting) rooms[gear] = (rooms[gear] ?? 0) + STEP;
      if (zone && car.rpm > zone.to) car.shiftUp();
    });
    console.log(`  ${id}: ${Object.entries(rooms).map(([gear, s]) => `${gear}: ${s.toFixed(2)} s`).join(", ")}`);
    for (const [gear, seconds] of Object.entries(rooms)) if (gear < 6) assert.ok(seconds > 0.2, `gear ${gear}: ${seconds.toFixed(2)} s`);
  }
});
