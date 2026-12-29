import assert from "node:assert/strict";
import test from "node:test";
import { MOST_TURN, fullTurn, turnWheel } from "../src/drive/rules/wheel.ts";

const wind = (by, speed, from = { turn: 0, steer: 0 }) => {
  for (let i = 0; i < Math.abs(by); i++) from = turnWheel(from, Math.sign(by), speed);
  return from;
};

test("the wheel turns with the thumb, well past half a turn, to both sides", () => {
  assert.deepEqual([wind(200, 0).turn, wind(-200, 40).turn], [200, -200]);
  assert.deepEqual(wind(500, 3), { turn: MOST_TURN, steer: 1 });
  assert.deepEqual(wind(-500, 60), { turn: -MOST_TURN, steer: -1 });
});

test("fast, less turning gives all of the steering", () => {
  assert.ok(fullTurn(0) > 120 && fullTurn(50) < 90);
  assert.ok(wind(86, 50).steer === 1 && wind(86, 2).steer < 0.7);
});

test("turning back steers less at once, and wheel and steering meet in the middle", () => {
  for (const speed of [2, 14, 50]) {
    const wound = wind(260, speed), back = wind(-10, speed, wound);
    assert.ok(back.steer < 0.95 && back.turn < wound.turn);
    let now = wound;
    while (now.steer > 0) now = turnWheel(now, -1, speed);
    assert.ok(Math.abs(now.turn) < 1.5, `${now.turn} degrees at ${speed} m/s`);
    assert.ok(wind(-20, speed, now).turn < -15);
  }
});
