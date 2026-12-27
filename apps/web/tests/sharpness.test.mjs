import test from "node:test";
import assert from "node:assert/strict";
import { Sharpness } from "../src/game/rules/sharpness.ts";

/** A device: drawing costs a fixed part and a part for the pixels, and the screen shows a frame only at its own beat. */
function play(sharpness, { fixed, perPixel, beat = 1 / 60, seconds = 60, extra = () => 0 }) {
  const seen = [];
  let changes = 0;
  for (let t = 0; t < seconds;) {
    const work = (fixed + perPixel * sharpness.current ** 2 + extra(t)) / 1000;
    const frame = Math.max(1, Math.ceil(work / beat - 0.001)) * beat;
    t += frame;
    if (sharpness.measure(frame)) changes++;
    seen.push({ t, frame, at: sharpness.current });
  }
  const late = seen.filter(({ t }) => t > seconds / 2);
  return { end: sharpness.current, fps: late.length / (seconds / 2), changes, seen, share: (test) => late.filter(test).length / late.length };
}

test("a strong computer draws finer than its screen within seconds", () => {
  const { seen, end } = play(new Sharpness(() => 1), { fixed: 1.5, perPixel: 2 });
  assert.equal(end, 1.5);
  assert.ok(seen.find(({ at }) => at === 1.5).t < 8);
});

test("a tablet that can do it uses every pixel of its screen", () => {
  assert.equal(play(new Sharpness(() => 2), { fixed: 4, perPixel: 2.5 }).end, 2);
});

test("a weak device gives up sharpness for smooth frames, but not too much", () => {
  const { end, fps } = play(new Sharpness(() => 2), { fixed: 5, perPixel: 6 });
  assert.ok(end >= 1.2 && end < 1.5, `${end}`);
  assert.ok(fps > 55, `${fps}`);
  assert.ok(play(new Sharpness(() => 1), { fixed: 5, perPixel: 90 }).end >= 0.8);
});

test("saving power at 30 frames does not blur the picture", () => {
  const { end, share } = play(new Sharpness(() => 2), { fixed: 4, perPixel: 2.5, beat: 1 / 30 });
  assert.equal(end, 2);
  assert.equal(share(({ at }) => at < 1.5), 0);
});

test("a slow start and a busy moment are forgotten", () => {
  const { end } = play(new Sharpness(() => 1), { fixed: 2, perPixel: 2, extra: (t) => (t < 5 || (t > 20 && t < 24) ? 30 : 0) });
  assert.equal(end, 1.5);
});

test("a device that gets hot is followed down, without flickering back and forth", () => {
  const { changes, share } = play(new Sharpness(() => 2), { fixed: 4, perPixel: 2.5, seconds: 300, extra: (t) => (t > 60 ? 5 : 0) });
  assert.ok(share(({ frame }) => frame < 1 / 50) > 0.95);
  assert.ok(changes < 22, `${changes} changes in five minutes`);
});

test("moving to another monitor changes what is best", () => {
  let screen = 1;
  const sharpness = new Sharpness(() => screen);
  play(sharpness, { fixed: 1, perPixel: 1 });
  screen = 2;
  assert.equal(play(sharpness, { fixed: 1, perPixel: 1 }).end, 2);
});
