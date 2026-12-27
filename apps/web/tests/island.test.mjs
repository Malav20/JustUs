import test from "node:test";
import assert from "node:assert/strict";
import { PLACES, groundHeight, heightGrid, natureAt, pathDistance, steepness, VILLAGE_HEIGHT } from "../src/game/rules/terrain.ts";
import { randomFrom } from "../src/game/rules/random.ts";
import { nearestLine } from "../src/game/rules/lines.ts";
import { Solids, box, post } from "../src/game/rules/solids.ts";

const ISLAND_SUM = -13830532;

test("everyone gets the same island", () => {
  // If this has to change, two people with different versions stand on different ground for a while
  const sum = heightGrid().reduce((total, h) => total + Math.round(h * 100), 0);
  assert.equal(sum, ISLAND_SUM);
  const [a, b] = [randomFrom(7), randomFrom(7)];
  for (let i = 0; i < 50; i++) assert.equal(a(), b());
});

test("the island is land in the middle and sea all round", () => {
  for (let a = 0; a < 360; a += 5) {
    const [x, z] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
    assert.ok(groundHeight(x * 168, z * 168) < -2, `open sea at ${a} degrees`);
    assert.ok(groundHeight(x * 85, z * 85) > 0.2, `dry land at ${a} degrees`);
  }
});

test("places are where they should be", () => {
  const { village, hill, beach, forest, meadow, lighthouse, pier } = PLACES;
  for (let d = -20; d <= 20; d += 4) assert.ok(Math.abs(groundHeight(village.x + d, village.z) - VILLAGE_HEIGHT) < 0.05, "the village is level");
  assert.ok(groundHeight(hill.x, hill.z) > 20);
  assert.ok(natureAt(beach.x, beach.z).sand > 0.8);
  assert.ok(natureAt(forest.x + 6, forest.z + 6).forest > 0.8);
  assert.ok(natureAt(meadow.x + 12, meadow.z).flowers > 0.5);
  assert.ok(groundHeight(lighthouse.x, lighthouse.z) > 8);
  assert.ok(groundHeight(pier.x, pier.z + 24) < -2, "there is water at the end of the pier");
});

test("paths can be walked", () => {
  let steepest = 0;
  for (let x = -120; x < 120; x += 1.5) {
    for (let z = -120; z < 120; z += 1.5) {
      if (pathDistance(x, z) < 1) steepest = Math.max(steepest, steepness(x, z));
    }
  }
  assert.ok(steepest < 1, `steepest part of a path is ${steepest.toFixed(2)}`);
});

test("standing on things, and not on things above you", () => {
  const solids = new Solids();
  solids.add(box(0, 0, 2, 2, 0, 1));
  solids.add(box(0, 0, 4, 4, 3, 3.2));
  assert.equal(solids.floorAt(0, 0, 0), -Infinity, "a crate is too high to step on");
  assert.equal(solids.floorAt(0, 0, 0.8), 1);
  assert.equal(solids.floorAt(0, 0, 5), 3.2);
  assert.equal(solids.floorAt(1.5, 0, 2), -Infinity);
  assert.equal(solids.ceilingAt(0, 0, 1), 3);
});

test("walls push out, whichever way they are turned", () => {
  const solids = new Solids();
  solids.add(box(10, 10, 4, 1, 0, 3, Math.PI / 2));
  // Turned a quarter, it is 1 wide along x and 4 along z
  const [x, z] = solids.pushOut(10.6, 11, 0, 0.3, 1);
  assert.ok(Math.abs(x - 10.8) < 1e-6 && Math.abs(z - 11) < 1e-6, `${x}, ${z}`);
  assert.deepEqual(solids.pushOut(12, 10, 0, 0.3, 1), [12, 10]);
  assert.deepEqual(solids.pushOut(10.6, 11, 3, 0.3, 1), [10.6, 11], "not when standing on top");
  solids.add(post(0, 0, 1, 0, 5));
  assert.ok(Math.abs(Math.hypot(...solids.pushOut(0.6, 0.2, 0, 0.3, 1)) - 1.3) < 1e-6);
});

test("a pitched roof is highest along its ridge", () => {
  const solids = new Solids();
  solids.add(box(0, 0, 6, 4, 3, 3.2, 0, 2));
  assert.equal(solids.floorAt(2, 0, 9), 5.2);
  assert.ok(Math.abs(solids.floorAt(2, 1, 9) - 4.2) < 1e-6);
});

test("the quick way to the nearest path finds the same as measuring them all", () => {
  const lines = [[[0, 0], [30, 4], [31, 40]], [[-20, 10], [-20, -30]]];
  const quick = nearestLine(lines);
  const slow = (x, z) => Math.min(...lines.flatMap((line) => line.slice(1).map(([bx, bz], i) => {
    const [ax, az] = line[i];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
  })));
  for (let x = -40; x < 45; x += 1.7) {
    for (let z = -45; z < 55; z += 1.9) {
      const exact = slow(x, z);
      if (exact <= 8) assert.ok(Math.abs(quick(x, z) - exact) < 1e-9, `${x}, ${z}`);
      else assert.equal(quick(x, z), Infinity);
    }
  }
});
