import test from "node:test";
import assert from "node:assert/strict";
import { PADS } from "../src/game/rules/date.ts";
import { CEILING, FULL_SPEED, VIEWS, canGetOut, fly, landedText, leanAt, moodAt, reachAt, restAt, stepDownAt, viewAt } from "../src/game/rules/flight.ts";
import { Solids, box, post } from "../src/game/rules/solids.ts";
import { groundHeight } from "../src/game/rules/terrain.ts";

const DT = 1 / 60;
const world = (...solids) => {
  const all = new Solids();
  solids.forEach((solid) => all.add(solid));
  return (x, z, reach) => all.around(x, z, reach);
};
const empty = world();
const craftAt = (x, z, up = 0) => ({ x, y: Math.max(0, groundHeight(x, z)) + up, z, heading: 0, vx: 0, vy: 0, vz: 0, isUp: up > 0 });
const wish = (more = {}) => ({ x: 0, z: 0, up: 0, isLanding: false, ...more });
function run(craft, wanted, seconds, near = empty, each = () => {}) {
  for (let t = 0; t < seconds; t += DT) {
    const flown = fly(craft, wanted, DT, near);
    each(craft, flown);
    if (flown.hasLanded) return t;
  }
  return null;
}

test("it stays where it stands until somebody goes up", () => {
  const craft = craftAt(PADS[0].x, PADS[0].z), before = { ...craft };
  run(craft, wish({ x: 1, isLanding: true }), 3);
  assert.deepEqual(craft, before);
  run(craft, wish({ up: 1 }), 5);
  assert.ok(craft.isUp && craft.y - before.y > 12, `${craft.y - before.y}`);
});

test("it goes where you steer, keeps its height, and stops when you let go", () => {
  const craft = craftAt(0, 230, 25);
  run(craft, wish({ z: 1 }), 10);
  assert.ok(craft.z > 305 && Math.abs(craft.x) < 0.1 && Math.abs(craft.y - 25) < 0.5);
  assert.ok(Math.hypot(craft.vx, craft.vz) <= FULL_SPEED + 0.01);
  run(craft, wish(), 8);
  const { z } = craft;
  run(craft, wish(), 5);
  assert.ok(Math.abs(craft.z - z) < 0.1);
});

test("it can't leave the world, neither to the side nor upwards", () => {
  for (const [x, z] of [[1, 0], [-1, 0], [0, -1], [0, 1]]) {
    const craft = craftAt(0, 240, 30);
    run(craft, wish({ x, z, up: 1 }), 90);
    assert.ok(Math.abs(craft.x) < 246 && craft.z > -236 && craft.z < 721 && craft.y < CEILING + 0.1, JSON.stringify(craft));
  }
});

test("it lands all over both islands and on the sea, softly and soon", () => {
  let count = 0;
  for (let x = -120; x <= 120; x += 20) {
    for (const middle of [0, 250, 500]) {
      for (let z = middle - 110; z <= middle + 110; z += 20) {
        const craft = craftAt(x, z, 20);
        let speed = 0;
        const took = run(craft, wish({ isLanding: true }), 40, empty, ({ vy }) => { if (craft.isUp) speed = vy; });
        assert.ok(took !== null, `not down at ${x}, ${z}: ${JSON.stringify(craft)}`);
        assert.ok(speed > -1.3, `hard landing at ${x}, ${z}: ${speed}`);
        assert.ok(Math.hypot(craft.x - x, craft.z - z) < 40, `slid from ${x}, ${z} to ${craft.x}, ${craft.z}`);
        assert.ok(craft.y > groundHeight(craft.x, craft.z) - 0.35 && craft.y >= -0.01);
        count++;
      }
    }
  }
  assert.ok(count > 400);
});

test("it rises over hills and never gets into the ground", () => {
  for (const [x, z, dx, dz] of [[0, -60, 1, 0], [120, -60, -1, 0], [60, 30, 0, -1], [0, 420, 0, 1], [-10, 520, -1, 0], [70, 520, 0, -1]]) {
    const craft = craftAt(x, z, 3);
    run(craft, wish({ x: dx, z: dz }), 20, empty, (at) => assert.ok(at.y > groundHeight(at.x, at.z) - 0.3, `at ${at.x.toFixed(1)}, ${at.z.toFixed(1)}`));
    assert.ok(Math.hypot(craft.x - x, craft.z - z) > 60, `stuck at ${craft.x}, ${craft.z}`);
  }
});

test("a tower stops it, and a flat roof carries it", () => {
  const ground = groundHeight(0, 14);
  const tower = world(post(0, 40, 3, ground, ground + 30));
  const craft = craftAt(0, 14, 8);
  run(craft, wish({ z: 1 }), 15, tower, (at) => { if (at.y < ground + 20) assert.ok(Math.hypot(at.x, at.z - 40) > 3 + 3, `${at.z}`); });
  const roof = world(box(0, 14, 8, 8, ground - 1, ground + 5));
  const above = craftAt(0, 14, 15);
  assert.ok(run(above, wish({ isLanding: true }), 30, roof) !== null);
  assert.ok(Math.abs(above.y - ground - 5) < 0.05);
  assert.equal(restAt(roof, 0, 14, above.y).on, "roof");
  assert.match(landedText(0, 14, "roof").text, /on top/);
  assert.match(landedText(0, 14, "ground").text, /in the meadow/);
});

test("it comes down beside a trunk, and tells when there is no room", () => {
  const ground = groundHeight(0, 14);
  const trunk = world(post(0.1, 14, 0.3, ground - 1, ground + 4.6));
  const craft = craftAt(0, 14, 15);
  assert.ok(run(craft, wish({ isLanding: true }), 40, trunk) !== null);
  assert.ok(Math.hypot(craft.x - 0.1, craft.z - 14) > 1.6 && craft.y < ground + 1.5);
  // An alley that is narrower than the balloon
  const alley = world(box(-4, 14, 4, 30, ground - 1, ground + 20), box(4, 14, 4, 30, ground - 1, ground + 20));
  const stuck = craftAt(0, 14, 24);
  let wasBlocked = false;
  assert.equal(run(stuck, wish({ isLanding: true }), 20, alley, (_, flown) => { wasBlocked ||= flown.isBlocked; }), null);
  assert.ok(wasBlocked && stuck.y > ground + 5);
  run(stuck, wish({ up: 1 }), 10, alley);
  assert.ok(stuck.y > ground + 25);
});

test("it leans with a slope, and reaches out farthest where it is widest", () => {
  const lean = leanAt({ y: 0, on: "ground", slopeX: 0, slopeZ: 0.1, slide: null }, 0);
  assert.ok(lean.pitch < 0 && Math.abs(lean.roll) < 1e-9);
  for (let h = 0; h < 14; h += 0.5) assert.ok(reachAt(h + 0.5) >= reachAt(h));
});

test("you get out next to the basket, not into a wall, and not far out at sea", () => {
  const { x, z } = PADS[0], y = groundHeight(x, z);
  const wall = world(box(x, z + 2, 6, 0.4, y - 1, y + 3));
  for (const near of [empty, wall]) {
    const spot = stepDownAt({ x, y, z }, 0, near);
    assert.ok(Math.abs(Math.hypot(spot.x - x, spot.z - z) - 2) < 0.01);
    if (near === wall) assert.ok(Math.abs(spot.z - z - 2) > 0.45);
  }
  assert.ok(canGetOut(x, z) && canGetOut(0, 160) && !canGetOut(200, 250));
});

test("there is something to see on both islands, and the evening only goes on", () => {
  for (const { x, z, text } of VIEWS) assert.ok(viewAt(x, z) >= 0, text);
  for (const { x, z } of PADS) assert.ok(viewAt(x, z) >= 0);
  assert.equal(viewAt(200, 640), -1);
  for (let share = 0; share < 1; share += 0.01) assert.ok(moodAt(share + 0.01) >= moodAt(share));
  assert.ok(moodAt(0) < 0.71 && moodAt(1) > 0.775 && moodAt(5) === moodAt(1));
});
