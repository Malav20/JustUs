import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { EchoWatch } from "../src/call/echo-watch.ts";

const { a, b } = JSON.parse(fs.readFileSync(new URL("./speech.json", import.meta.url)));
const STEP_MS = 20, SECONDS = 60, NOISE = 1.5;

/** A minute of somebody talking, in steps of 20 ms. isOn: when they talk. */
const talk = (speech, from = 0, isOn = () => true) => Array.from({ length: (SECONDS * 1000) / STEP_MS }, (_, i) => (isOn((i * STEP_MS) / 1000) ? speech[(i + from) % speech.length] : 0));
const later = (sound, ms, part) => sound.map((_, i) => (sound[i - ms / STEP_MS] ?? 0) * part);
const mix = (...sounds) => sounds[0].map((_, i) => Math.hypot(NOISE, ...sounds.map((sound) => sound[i])));

/** Seconds until an echo is noticed, or null. */
function noticed(mine, theirs) {
  const watch = new EchoWatch();
  const level = (sound, i) => Math.hypot(...sound.slice(i, i + 5)) / Math.sqrt(5) / 1000;
  for (let tick = 0; tick * 5 < mine.length; tick++) {
    watch.add(level(mine, tick * 5), level(theirs, tick * 5));
    if (tick % 5 === 0 && watch.check()) return tick / 10;
  }
  return null;
}

test("my own voice coming back is noticed, however long it takes there and back", () => {
  for (const ms of [160, 300, 500, 800, 1200]) {
    const mine = talk(a, 200);
    const after = noticed(mix(mine), mix(later(mine, ms, 0.06)));
    assert.ok(after !== null && after < 20, `${ms} ms: ${after}`);
  }
});

test("also when they answer in between", () => {
  const mine = talk(a, 0, (t) => t % 8 < 5), theirs = talk(b, 0, (t) => t % 8 >= 5);
  assert.notEqual(noticed(mix(mine), mix(later(mine, 400, 0.1), theirs)), null);
});

test("a normal talk is no echo", () => {
  for (const [me, they] of [[4, 4], [2, 2], [3, 1], [6, 2]]) {
    for (const from of [0, 370, 900]) {
      const mine = talk(a, from, (t) => t % (me + they) < me), theirs = talk(b, from * 2, (t) => t % (me + they) >= me);
      assert.equal(noticed(mix(mine), mix(theirs)), null, `turns of ${me} and ${they} s`);
    }
  }
  assert.equal(noticed(mix(talk(a)), mix(talk(b))), null, "both at once");
  assert.equal(noticed(mix(talk(a)), mix(talk(b).map(() => 0))), null, "they are silent");
});

test("the same film in both rooms is no echo", () => {
  const film = talk(b, 500).map((level) => level * 0.05);
  assert.equal(noticed(mix(talk(a), film), mix(later(film, 300, 1))), null);
});
