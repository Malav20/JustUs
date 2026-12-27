import test from "node:test";
import assert from "node:assert/strict";
import { Sharpness } from "../src/game/rules/sharpness.ts";

/** A device: drawing costs a fixed part and a part for the pixels, and the screen shows a frame only at its own beat. */
function play(sharpness, { fixed, perPixel, beat = 1 / 60, seconds = 60, extra = () => 0, extras = 0 }) {
  const seen = [];
  let changes = 0;
  for (let t = 0; t < seconds;) {
    const work = (fixed + (perPixel + (sharpness.extras ? extras : 0)) * sharpness.current ** 2 + extra(t)) / 1000;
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

test("extra effects go before the picture gets coarser than the screen, and come back", () => {
  const make = () => new Sharpness(() => 1, () => Infinity, true);
  const strong = make();
  assert.equal(play(strong, { fixed: 3, perPixel: 2, extras: 1 }).end, 1.5);
  assert.ok(strong.extras);
  const middling = make();
  const { end, fps } = play(middling, { fixed: 5, perPixel: 9, extras: 6 });
  assert.equal(middling.extras, false);
  assert.equal(end, 1);
  assert.ok(fps > 55, `${fps}`);
  const weak = make();
  play(weak, { fixed: 5, perPixel: 40, extras: 6 });
  assert.equal(weak.extras, false);
  assert.ok(weak.current >= 0.8 && weak.current < 1);
  const tablet = new Sharpness(() => 2);
  play(tablet, { fixed: 4, perPixel: 2.5 });
  assert.equal(tablet.extras, false, "a tablet has none");
});

test("next to a video call the game leaves room for the faces, and stays as sharp as the screen", () => {
  const inCall = (screen, device, hasExtras = false) => {
    const sharpness = new Sharpness(() => screen, undefined, hasExtras);
    sharpness.startCall();
    return play(sharpness, { seconds: 100, ...device });
  };
  const strong = inCall(1, { fixed: 1.5, perPixel: 2 });
  assert.equal(strong.end, 1.25);
  for (let perPixel = 2; perPixel < 9; perPixel += 0.5) {
    const { end, fps } = inCall(2, { fixed: 4, perPixel });
    const busy = (4 + perPixel * end ** 2) / (1000 / 60);
    assert.ok(busy < 0.86 || (end < 1.22 && busy < 1),  `${perPixel}: the chip is busy for ${busy.toFixed(2)} of the time at ${end.toFixed(2)}`);
    assert.ok(fps > 55, `${perPixel}: ${fps}`);
  }
  // On a plain monitor the effects go before the picture blurs
  for (let extras = 1; extras < 9; extras += 1) {
    const { end, seen } = inCall(1, { fixed: 3, perPixel: 6, extras }, true);
    assert.ok(end >= 1, `${end}`);
    const late = seen.filter(({ t }) => t > 50);
    assert.ok(late.filter(({ frame }) => frame < 0.018).length / late.length > 0.95, `extras ${extras}`);
  }
});
