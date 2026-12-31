import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./load.mjs";

const m = load(["sync-math.js"], "{ SYNC, clampLatencySeconds, expectedRemoteTime, playTargetTime, shouldSeek, pausedCorrection, makeDriftWatch }");
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.001, `${actual} is not ${expected}`);
/** A report every 15 seconds, from a leader who is so many seconds ahead. */
const reports = (watch, gaps, from = 0) => gaps.map((gap, i) => {
  const now = from + i * 15000, target = watch.check({ currentTime: 1000, payloadTime: 1000 + gap, sentAt: now, now });
  return target === null ? null : Math.round((target - 1000) * 10) / 10;
});

test("counts network delay, within limits", () => {
  near(m.clampLatencySeconds(1000, 1300, 0.4), 0.3);
  assert.equal(m.clampLatencySeconds(0, 5000, 0.4), 0.4);
  assert.equal(m.clampLatencySeconds(2000, 1000, 0.4), 0); // clocks differ
  near(m.expectedRemoteTime(100, true, 0.3), 100.3);
  assert.equal(m.expectedRemoteTime(100, false, 0.3), 100);
  near(m.playTargetTime(100, 1000, 1300), 100.3);
  assert.equal(m.playTargetTime(100, 0, 10_000), 100); // too old to correct for
});

test("a playing movie is left alone up to a second and a half", () => {
  assert.deepEqual(reports(m.makeDriftWatch(), [0.3, -0.6, 1, -1.4, 1.4]), [null, null, null, null, null]);
});

test("further apart, it jumps once it is seen twice, and far apart at once", () => {
  assert.deepEqual(reports(m.makeDriftWatch(), [2, 0.2, 2, 2]), [null, null, null, 2]);
  assert.deepEqual(reports(m.makeDriftWatch(), [40]), [40]);
});

test("doesn't jump again within a minute", () => {
  const all = reports(m.makeDriftWatch(), [3, 3, 3, 3, 3, 3]);
  assert.equal(all.filter((target) => target !== null).length, 2);
  assert.notEqual(all[1], null);
  assert.notEqual(all[5], null);
});

test("learns how long loading takes after a jump, and jumps that much further", () => {
  const watch = m.makeDriftWatch();
  watch.jumped(0); // joined, and came in 2 s late
  assert.deepEqual(reports(watch, [2, 2], 5000), [null, 4]);
  watch.reset(); // a jump of everybody together says nothing about it
  assert.deepEqual(reports(watch, [0.5, 6], 100000), [null, 8]);
});

test("while paused, only corrects a visible difference", () => {
  assert.equal(m.pausedCorrection(105, 100), 100);
  assert.equal(m.pausedCorrection(100.1, 100), null);
});

test("two hours on two devices: hardly a jump, and never far apart for long", () => {
  // One joins late, loads for 1.8 s after each jump, and stalls for 2.5 s every half hour
  const watch = m.makeDriftWatch();
  let mine = 98.2, party = 100, jumps = 0, loadsFor = 0, apartFor = 0, longest = 0;
  watch.jumped(0);
  for (let s = 1; s < 7200; s++) {
    party++;
    if (s % 1800 === 0) loadsFor += 2.5;
    const lost = Math.min(1, loadsFor);
    loadsFor -= lost;
    mine += 1 - lost;
    if (s % 15 === 0 && !loadsFor) {
      const target = watch.check({ currentTime: mine, payloadTime: party, sentAt: s * 1000, now: s * 1000 });
      if (target !== null) { mine = target; loadsFor = 1.8; jumps++; }
    }
    apartFor = Math.abs(party - mine) > 1.5 ? apartFor + 1 : 0;
    longest = Math.max(longest, apartFor);
  }
  assert.ok(jumps <= 5, `${jumps} jumps`);
  assert.ok(longest <= 35, `${longest} s apart`);
  assert.ok(Math.abs(party - mine) < 0.5);
});

test("doesn't jump for tiny differences or to the very start", () => {
  assert.equal(m.shouldSeek(100, 105), true);
  assert.equal(m.shouldSeek(100, 100.2), false);
  assert.equal(m.shouldSeek(0, 0.9), false);
});
