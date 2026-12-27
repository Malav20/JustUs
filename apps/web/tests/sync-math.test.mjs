import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./load.mjs";

const m = load(["sync-math.js"], "{ SYNC, clampLatencySeconds, expectedRemoteTime, playTargetTime, shouldSeek, computeHeartbeatCorrection, computeHeartbeatPositionCorrection }");
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.001, `${actual} is not ${expected}`);
const playing = { payloadTime: 100, isPlaying: true, sentAt: 1000, now: 1000 };
const paused = { ...playing, isPlaying: false };

test("counts network delay, within limits", () => {
  near(m.clampLatencySeconds(1000, 1300, 0.4), 0.3);
  assert.equal(m.clampLatencySeconds(0, 5000, 0.4), 0.4);
  assert.equal(m.clampLatencySeconds(2000, 1000, 0.4), 0); // clocks differ
  near(m.expectedRemoteTime(100, true, 0.3), 100.3);
  assert.equal(m.expectedRemoteTime(100, false, 0.3), 100);
  near(m.playTargetTime(100, 1000, 1300), 100.3);
  assert.equal(m.playTargetTime(100, 0, 10_000), 100); // too old to correct for
});

test("jumps when far off, and otherwise catches up by speed", () => {
  near(m.computeHeartbeatCorrection({ ...playing, currentTime: 50 }).seekTo, 100);
  for (const [time, rate] of [[99.5, m.SYNC.RATE_FAST], [100.5, m.SYNC.RATE_SLOW], [100.05, 1]]) {
    const c = m.computeHeartbeatCorrection({ ...playing, currentTime: time });
    assert.equal(c.playbackRate, rate);
    assert.equal(c.seekTo, undefined);
  }
});

test("while paused, only corrects a visible difference", () => {
  assert.equal(m.computeHeartbeatCorrection({ ...paused, currentTime: 105 }).seekTo, 100);
  assert.equal(m.computeHeartbeatCorrection({ ...paused, currentTime: 100.1 }).seekTo, undefined);
});

test("leaves the position alone while one plays and the other is paused", () => {
  near(m.computeHeartbeatPositionCorrection({ ...playing, currentTime: 50 }, true).seekTo, 100);
  assert.deepEqual({ ...m.computeHeartbeatPositionCorrection({ ...playing, currentTime: 50 }, false) }, {});
});

test("doesn't jump for tiny differences or to the very start", () => {
  assert.equal(m.shouldSeek(100, 105), true);
  assert.equal(m.shouldSeek(100, 100.2), false);
  assert.equal(m.shouldSeek(0, 0.9), false);
});
