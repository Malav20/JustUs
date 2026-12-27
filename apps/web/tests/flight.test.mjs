import test from "node:test";
import assert from "node:assert/strict";
import { PADS } from "../src/game/rules/date.ts";
import { PAD_HEADINGS, REMARKS, flightAt, flightSeconds, headingAt, moodAt, otherPad, remarkBetween } from "../src/game/rules/flight.ts";
import { groundHeight } from "../src/game/rules/terrain.ts";

const WAYS = [0, 1];
/** Things that stand out of the ground: x, z, how wide, and the height of their top above the sea. */
const TALL = [
  { name: "lighthouse", x: 116, z: 6, wide: 6, top: 30 }, { name: "windmill", x: 38, z: 22, wide: 7, top: 14 }, { name: "village", x: 6, z: 82, wide: 27, top: 12 },
  { name: "great tree", x: -44, z: 470, wide: 11, top: 28 }, { name: "beacon", x: 70, z: 434, wide: 6, top: 26 }, { name: "cottage", x: -34, z: 52, wide: 6, top: 10 },
];

test("it takes about two and a half minutes, from one pad to the other and back", () => {
  for (const from of WAYS) {
    const seconds = flightSeconds(from);
    assert.ok(seconds > 140 && seconds < 190, `${seconds}`);
    const [start, end] = [flightAt(from, 0), flightAt(from, seconds + 5)];
    for (const [spot, pad] of [[start, PADS[from]], [end, PADS[otherPad(from)]]]) {
      assert.ok(Math.hypot(spot.x - pad.x, spot.z - pad.z) < 0.01);
      assert.ok(Math.abs(spot.y - groundHeight(pad.x, pad.z)) < 0.01);
    }
  }
});

test("it stays well above the ground and everything on it", () => {
  for (const from of WAYS) {
    for (let age = 0; age < flightSeconds(from); age += 0.5) {
      const { x, y, z } = flightAt(from, age);
      const fromPad = Math.min(...PADS.map((pad) => Math.hypot(pad.x - x, pad.z - z)));
      // Trees grow up to eight metres high
      if (fromPad > 9) assert.ok(y - Math.max(0, groundHeight(x, z)) > (fromPad > 16 ? 14 : 9), `${y.toFixed(1)} at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      for (const { name, x: tx, z: tz, wide, top } of TALL) if (Math.hypot(tx - x, tz - z) < wide + 4) assert.ok(y > top + 5, `${name}: ${y.toFixed(1)}`);
    }
  }
});

test("near a pad it goes almost straight up and down", () => {
  for (const from of WAYS) {
    for (let age = 0; age < flightSeconds(from); age += 0.25) {
      const spot = flightAt(from, age);
      const pad = PADS.find(({ x, z }) => Math.hypot(x - spot.x, z - spot.z) < 30);
      if (pad && spot.y - groundHeight(pad.x, pad.z) < 7) assert.ok(Math.hypot(pad.x - spot.x, pad.z - spot.z) < 1.2);
    }
  }
});

test("it goes evenly, without jerks", () => {
  for (const from of WAYS) {
    let last = flightAt(from, 0), lastSpeed = 0;
    for (let age = 0.5; age < flightSeconds(from); age += 0.5) {
      const spot = flightAt(from, age);
      const speed = Math.hypot(spot.x - last.x, spot.y - last.y, spot.z - last.z) * 2;
      assert.ok(speed < 6.1, `${speed}`);
      assert.ok(Math.abs(speed - lastSpeed) < 0.5, `from ${lastSpeed} to ${speed} after ${age} s`);
      if (age > 18 && age < flightSeconds(from) - 22) assert.ok(speed > 5.4);
      [last, lastSpeed] = [spot, speed];
    }
  }
});

test("it looks ahead, and turns slowly", () => {
  const apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  for (const from of WAYS) {
    assert.ok(apart(headingAt(from, 0), PAD_HEADINGS[from]) < 0.001);
    assert.ok(apart(headingAt(from, flightSeconds(from)), PAD_HEADINGS[otherPad(from)]) < 0.001);
    let fastest = 0;
    for (let age = 0; age < flightSeconds(from); age += 0.25) fastest = Math.max(fastest, apart(headingAt(from, age), headingAt(from, age + 0.25)) * 4);
    assert.ok(fastest < 0.3, `turns by ${fastest.toFixed(2)} a second`);
  }
});

test("every remark is made once, and the evening only goes on", () => {
  for (const from of WAYS) {
    const said = [];
    for (let age = 0; age < flightSeconds(from); age += 0.4) {
      const remark = remarkBetween(from, age, age + 0.4);
      if (remark) said.push(remark.text);
    }
    assert.deepEqual(said, REMARKS[from].map(({ text }) => text));
  }
  for (let share = 0; share < 1; share += 0.01) assert.ok(moodAt(share + 0.01) >= moodAt(share));
  assert.ok(moodAt(0) < 0.71 && moodAt(1) > 0.775);
});
