import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./load.mjs";

const m = load(["sync-math.js"], "{ SYNC, compareClocks, bestSample, addClockSample, sentAtHere, placeNow, blendPlace, chooseCorrection, nextJumpLead, shouldSeek, chosenSpeed }");
const near = (actual, expected, by = 0.001) => assert.ok(Math.abs(actual - expected) < by, `${actual} is not ${expected}`);
const place = (time, at, more = {}) => ({ time, at, isPlaying: true, rate: 1, ...more });

test("finds out how far another clock is ahead, best from the quickest answer", () => {
  // Their clock is 700 ms ahead; 40 ms there and 60 ms back
  near(m.compareClocks(1000, 1740, 1100).offset, 690);
  let samples = [];
  for (const [there, back] of [[40, 300], [50, 52], [200, 90]]) {
    samples = m.addClockSample(samples, m.compareClocks(1000, 1000 + there + 700, 1000 + there + back));
  }
  near(m.bestSample(samples).offset, 699);
  assert.equal(m.bestSample([]), null);
});

test("forgets what it knew when a clock was set", () => {
  const before = [{ offset: 700, trip: 80 }, { offset: 690, trip: 120 }];
  assert.equal(m.addClockSample(before, { offset: 720, trip: 200 }).length, 3);
  assert.equal(m.addClockSample(before, { offset: 100, trip: 200 }).length, 1);
});

test("knows when a message was sent, whatever the other clock says", () => {
  assert.equal(m.sentAtHere(5700, 700, 5100), 5000);
  assert.equal(m.sentAtHere(9000, 700, 5100), 5100); // not from the future
  assert.equal(m.sentAtHere(5000, null, 5100), 5000); // unknown clock, plausible
  assert.equal(m.sentAtHere(9000, null, 5100), 5000); // unknown clock, implausible: the usual trip
});

test("works out where the movie is by now", () => {
  near(m.placeNow(place(100, 1000), 3000), 102);
  near(m.placeNow(place(100, 1000, { rate: 1.5 }), 3000), 103);
  near(m.placeNow(place(100, 1000, { isPlaying: false }), 3000), 100);
});

test("averages out small unevenness, and believes a real change", () => {
  near(m.blendPlace(place(100, 1000), place(102.1, 3000)).time, 102.035);
  near(m.blendPlace(place(100, 1000), place(110, 3000)).time, 110);
  near(m.blendPlace(place(100, 1000), place(102.1, 3000, { rate: 1.5 })).time, 102.1);
  near(m.blendPlace(null, place(5, 1)).time, 5);
});

test("evens out a gap until it is nearly gone, and then rests", () => {
  assert.equal(m.chooseCorrection(0.05, 0), 0); // too small to start with
  assert.equal(m.chooseCorrection(0.05, 0.05), 0.025); // but it finishes what it started
  assert.equal(m.chooseCorrection(0.01, 0.025), 0);
  assert.equal(m.chooseCorrection(-0.05, 0.025), 0); // went a little too far: fine
  assert.equal(m.chooseCorrection(-0.5, 0), -0.08);
  let gap = 0.8, speed = 0, seconds = 0;
  while ((speed = m.chooseCorrection(gap, speed))) { gap -= speed * 0.5; seconds += 0.5; }
  assert.ok(Math.abs(gap) <= m.SYNC.STOP_CORRECTING_S && seconds < 16, `${gap} after ${seconds} s`);
});

test("learns how long a player needs after a jump", () => {
  let lead = 0;
  for (let i = 0; i < 6; i++) lead = m.nextJumpLead(lead, 0.7 - lead); // loads for 0.7 s
  near(lead, 0.7, 0.01);
  assert.equal(m.nextJumpLead(0.2, -1), 0);
  assert.equal(m.nextJumpLead(2, 9), m.SYNC.MAX_JUMP_LEAD_S);
});

test("tells a speed someone picked from a correction", () => {
  assert.deepEqual([0.5, 0.75, 1, 1.25, 2].map(m.chosenSpeed), [0.5, 0.75, 1, 1.25, 2]);
  assert.deepEqual([1.025, 0.92, 1.3125, 0, 16].map(m.chosenSpeed), [null, null, null, null, null]);
});

test("doesn't jump for tiny differences or to the very start", () => {
  assert.equal(m.shouldSeek(100, 105), true);
  assert.equal(m.shouldSeek(100, 100.2), false);
  assert.equal(m.shouldSeek(0, 0.9), false);
});
