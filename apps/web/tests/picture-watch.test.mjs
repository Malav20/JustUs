import test from "node:test";
import assert from "node:assert/strict";
import { PictureWatch } from "../src/game/rules/picture-watch.ts";

/** Runs a watch for some seconds. at says what grows at a time, and gets the cures so far. */
function run(at, seconds = 90, watch = new PictureWatch()) {
  const look = { now: 0, shown: 0, decoded: 0, bytes: 0 };
  const cures = [];
  for (let now = 0; now < seconds; now++) {
    const { shown = true, decoded = true, bytes = true } = at(now, cures);
    look.now = now;
    if (shown) look.shown += 24;
    if (decoded) look.decoded += 24;
    if (bytes) look.bytes += 40_000;
    const cure = watch.check({ ...look });
    if (cure) cures.push([now, cure]);
  }
  return { cures, watch };
}

test("a picture that moves is left alone, and so is a short hitch", () => {
  assert.deepEqual(run(() => ({})).cures, []);
  assert.deepEqual(run((t) => ({ shown: t % 20 > 1, decoded: t % 20 > 1, bytes: t % 20 > 1 })).cures, []);
});

test("an iPad that has paused the video just starts it again, within three seconds", () => {
  const { cures, watch } = run((t, done) => ({ shown: t < 10 || done.length > 0 }));
  assert.deepEqual(cures, [[12, "play"]]);
  assert.equal(watch.isFrozen, false, "it is forgotten once all is well");
});

test("if that doesn't help, it tries more and more, but ever more rarely", () => {
  const { cures } = run((t) => ({ shown: t < 10 }), 120);
  assert.deepEqual(cures.slice(0, 6).map(([, cure]) => cure), ["play", "renew", "again", "renew", "ask", "rejoin"]);
  const waits = cures.slice(1).map(([at], i) => at - cures[i][0]);
  for (let i = 1; i < waits.length; i++) assert.ok(waits[i] >= waits[i - 1], waits.join(" "));
});

test("pictures that arrive but can't be unpacked are asked for anew", () => {
  assert.equal(run((t) => ({ shown: t < 10, decoded: t < 10 })).cures[0][1], "again");
});

test("when nothing arrives, the other device is asked first", () => {
  const { cures } = run((t) => ({ shown: t < 10, decoded: t < 10, bytes: t < 10 }), 40);
  assert.equal(cures[0][1], "ask");
  assert.equal(cures.at(-1)[1], "rejoin");
});

test("a new connection that counts from zero is no freeze, and a break is forgotten", () => {
  const watch = new PictureWatch();
  watch.check({ now: 0, shown: 500, decoded: 500, bytes: 9000 });
  assert.equal(watch.check({ now: 1, shown: 3, decoded: 3, bytes: 90 }), null);
  watch.reset();
  assert.equal(watch.check({ now: 100, shown: 3, decoded: 3, bytes: 90 }), null, "hidden for a long time");
});
