import test from "node:test";
import assert from "node:assert/strict";
import { REEF, REEF_PLACES, reefHeight } from "../src/game/rules/reef.ts";
import { BUOYS, DOCKS, FULL_SAIL, LEAST_DEPTH, SEATS, dockNear, isAfloat, sail, strayed } from "../src/game/rules/sailing.ts";
import { FLOAT_COUNT, SEA_COUNT, SEA_FINDS, SEA_FLOATS } from "../src/game/rules/sea-finds.ts";
import { countHearts, readMarks } from "../src/game/rules/progress.ts";
import { randomFrom } from "../src/game/rules/random.ts";
import { groundHeight, keepNear } from "../src/game/rules/terrain.ts";

const vessel = (x, z, heading) => ({ x, z, heading, speed: 0, sail: 0, water: 0 });
const between = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

test("a boat can lie at both docks and sail away from them", () => {
  for (const dock of DOCKS) {
    assert.ok(isAfloat(dock), `${dock.name} is deep enough`);
    assert.ok(groundHeight(dock.x, dock.z) < -2);
    assert.ok(Math.hypot(dock.x - dock.deck.x, dock.z - dock.deck.z) < 2.6, "one step from the pier");
    const out = Math.sign(dock.x - dock.deck.x);
    assert.equal(Math.sign(Math.sin(dock.leaving)), out, "it turns away from the pier");
    const boat = vessel(dock.x + out * 3.4, dock.z, dock.leaving);
    for (let t = 0; t < 4; t += 0.05) sail(boat, { sail: 1, turn: 0 }, 0.05);
    assert.ok(Math.hypot(boat.x - dock.x, boat.z - dock.z) > 15, "nothing holds it back");
  }
  assert.equal(dockNear(DOCKS[1].x + 3, DOCKS[1].z), 1);
  assert.equal(dockNear(0, 250), -1);
});

test("the crossing takes about half a minute", () => {
  const [home, shore] = DOCKS;
  const boat = vessel(home.x - 3.4, home.z, home.leaving);
  let seconds = 0;
  while (Math.hypot(boat.x - shore.x, boat.z - shore.z) > 14 && seconds < 90) {
    const to = Math.atan2(shore.x + 6 - boat.x, shore.z - boat.z);
    sail(boat, { sail: 1, turn: -Math.max(-1, Math.min(1, between(boat.heading, to) * 3)) }, 0.05);
    seconds += 0.05;
  }
  assert.ok(seconds > 18 && seconds < 36, `${seconds.toFixed(0)} seconds`);
});

test("water in the boat makes it slow, but it always gets on", () => {
  const speeds = [0, 0.5, 1].map((water) => {
    const boat = { ...vessel(0, 250, 0), water };
    for (let t = 0; t < 8; t += 0.05) sail(boat, { sail: 1, turn: 1 }, 0.05);
    return boat.speed;
  });
  assert.ok(Math.abs(speeds[0] - FULL_SAIL) < 0.1);
  assert.ok(speeds[0] > speeds[1] && speeds[1] > speeds[2] && speeds[2] > 4, speeds.join(" "));
});

test("whoever steers, the boat never runs aground and never gets lost", () => {
  for (let seed = 1; seed <= 24; seed++) {
    const random = randomFrom(seed);
    const boat = vessel(DOCKS[seed % 2].x + (seed % 2 ? 4 : -4), DOCKS[seed % 2].z, random() * 6);
    let helm = { sail: 1, turn: 0 };
    for (let i = 0; i < 4000; i++) {
      if (i % 40 === 0) helm = { sail: random() < 0.85 ? 1 : -1, turn: Math.round(random() * 2 - 1) };
      sail(boat, helm, 0.05);
      assert.ok(groundHeight(boat.x, boat.z) < -LEAST_DEPTH && isAfloat(boat), `seed ${seed}: aground at ${boat.x.toFixed(1)}, ${boat.z.toFixed(1)}`);
    }
    assert.ok(strayed(boat.x, boat.z).share < 1, `seed ${seed} is lost at sea`);
  }
});

test("straight at an island, it stops at the beach and can turn round", () => {
  const boat = vessel(60, 250, Math.PI);
  for (let i = 0; i < 1200; i++) sail(boat, { sail: 1, turn: 0 }, 0.05);
  assert.ok(isAfloat(boat));
  const { x, z } = boat;
  for (let i = 0; i < 200; i++) sail(boat, { sail: i < 60 ? -1 : 1, turn: i < 60 ? 0 : 1 }, 0.05);
  assert.ok(Math.hypot(boat.x - x, boat.z - z) > 3, "it comes free again");
});

test("the reef meets the flat bottom of the sea at its edges", () => {
  for (let v = -80; v <= 80; v += 4) {
    for (const [x, z] of [[v, 170], [v, 330], [-80, 250 + v], [80, 250 + v]]) assert.ok(Math.abs(reefHeight(x, z) + 6) < 0.02, `${x}, ${z}`);
  }
  for (let x = -78; x < 78; x += 3) for (let z = 172; z < 328; z += 3) assert.ok(reefHeight(x, z) < -3.6, "deep enough to sail over");
  assert.ok(reefHeight(REEF_PLACES.deep.x, REEF_PLACES.deep.z) < -18);
  assert.ok(reefHeight(REEF_PLACES.wreck.x, REEF_PLACES.wreck.z) < -13);
});

test("everything in the sea can be reached", () => {
  for (const { id, x, z, y, reach } of SEA_FINDS) {
    const ground = groundHeight(x, z);
    assert.ok(Math.abs(x) < REEF.size / 2 && Math.abs(z - REEF.z) < REEF.size / 2, `${id} is on the reef`);
    assert.ok(ground < -4, `${id} is deep enough to dive to`);
    if (y !== undefined) assert.ok(y > ground && y - ground < 3.2, `${id} is ${(y - ground).toFixed(1)} m above the ground`);
    assert.deepEqual(keepNear(x, z), [x, z], `${id} is where you may swim`);
    assert.ok(reach >= 1.5);
  }
  for (const { id, x, z } of SEA_FLOATS) assert.ok(isAfloat({ x, z, heading: 0 }), `${id} can be sailed over`);
  for (const { x, z } of BUOYS) assert.ok(groundHeight(x, z) < -4);
  for (const float of SEA_FLOATS) for (const buoy of BUOYS) assert.ok(Math.hypot(float.x - buoy.x, float.z - buoy.z) > 6);
});

test("finds in the sea have marks of their own, and bring hearts", () => {
  const ids = [...SEA_FINDS, ...SEA_FLOATS].map(({ id }) => id);
  assert.equal(new Set(ids).size, SEA_COUNT + FLOAT_COUNT);
  assert.equal(readMarks(ids).size, ids.length);
  assert.equal(countHearts(new Set(ids)), ids.length * 3);
});

test("nobody sits on anybody else's lap", () => {
  SEATS.forEach((a, i) => SEATS.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1)));
});
