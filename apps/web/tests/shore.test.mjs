import test from "node:test";
import assert from "node:assert/strict";
import { BEACON_HEIGHT, CAMP_HEIGHT, HARBOUR_HEIGHT, SHORE, SHORE_PATHS, SHORE_PLACES, SHORE_SPOTS, SOURCE_HEIGHT, shorePathDistance } from "../src/game/rules/shore.ts";
import { whereIs } from "../src/game/rules/places.ts";
import { TILES, groundHeight, heightGrid, keepNear, natureAt, steepness } from "../src/game/rules/terrain.ts";

const SHORE_SUM = -34332007;
const level = (a, b, allowed = 0.05) => assert.ok(Math.abs(a - b) <= allowed, `${a} is not ${b}`);

test("the far shore is land in the middle and sea all round", () => {
  for (let a = 0; a < 360; a += 5) {
    const [x, z] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
    assert.ok(groundHeight(SHORE.x + x * 165, SHORE.z + z * 165) < -2, `open sea at ${a} degrees`);
    assert.ok(groundHeight(SHORE.x + x * 74, SHORE.z + z * 74) > 0.2, `dry land at ${a} degrees`);
  }
});

test("it has the same shape on every device", () => {
  // If this has to change, two people with different versions stand on different ground for a while
  const sum = heightGrid(TILES[2]).reduce((total, h) => total + Math.round(h * 100), 0);
  assert.equal(sum, SHORE_SUM);
});

test("the ground is level where something stands", () => {
  const { harbour, beacon, camp, boathouse, source } = SHORE_PLACES;
  for (let d = -14; d <= 14; d += 2) level(groundHeight(harbour.x + d, harbour.z), HARBOUR_HEIGHT);
  for (const [x, z] of [[-4, 0], [4, 0], [0, -4], [0, 4]]) {
    level(groundHeight(beacon.x + x, beacon.z + z), BEACON_HEIGHT);
    level(groundHeight(camp.x + x, camp.z + z), CAMP_HEIGHT);
    level(groundHeight(boathouse.x + x, boathouse.z + z), HARBOUR_HEIGHT);
  }
  for (const [x, z] of [[-2, 0], [0, -2], [0, 2]]) level(groundHeight(source.x + x, source.z + z), SOURCE_HEIGHT);
  // Where the tent and the hammock stand
  for (const [x, z] of [[12, 507], [-5, 508]]) assert.ok(steepness(x, z) < 0.12, `${x}, ${z}`);
});

test("every path can be walked", () => {
  let steepest = 0;
  for (let x = SHORE.x - 100; x < SHORE.x + 100; x += 1.5) {
    for (let z = SHORE.z - 96; z < SHORE.z + 100; z += 1.5) if (shorePathDistance(x, z) < 0.8) steepest = Math.max(steepest, steepness(x, z));
  }
  assert.ok(steepest < 1, `steepest part of a path is ${steepest.toFixed(2)}`);
  for (const path of SHORE_PATHS) for (const [x, z] of path) assert.ok(groundHeight(x, z) > 0.3 || z < 404, `${x}, ${z} is under water`);
});

test("whatever the story needs lies on land or on the pier", () => {
  const spots = Object.values(SHORE_SPOTS).flatMap((spots) => ("x" in spots ? [spots] : Object.values(spots)));
  assert.equal(spots.length, 39);
  for (const { x, z } of spots) {
    const isOnPier = Math.abs(x) < 1.6 && z > 370 && z < 405;
    assert.ok(isOnPier || groundHeight(x, z) > 0.5, `${x}, ${z}`);
  }
});

test("the pools can be bathed in, and the hollow stays dry", () => {
  const { falls, spring, hollow } = SHORE_PLACES;
  assert.ok(groundHeight(falls.x, falls.z) < -1.5);
  assert.ok(groundHeight(spring.x, spring.z) < -0.4 && groundHeight(spring.x, spring.z) > -1);
  assert.ok(groundHeight(hollow.x, hollow.z) > 0.3 && groundHeight(hollow.x, hollow.z) < 0.8);
  assert.ok(groundHeight(hollow.x - 5, hollow.z) > 9, "there is a cliff behind it");
});

test("the lavender is open ground, and the great tree stands in a wood", () => {
  const { lavender, tree } = SHORE_PLACES;
  assert.ok(natureAt(lavender.x + 6, lavender.z + 6).flowers > 0.8);
  assert.ok(natureAt(tree.x - 10, tree.z - 10).forest > 0.5);
});

test("swimmers can reach both islands and the reef, but not the open sea", () => {
  for (const [x, z] of [[0, 160], [40, 250], [0, 380], [60, 430], [-100, 540]]) assert.deepEqual(keepNear(x, z), [x, z]);
  for (const [x, z] of [[300, 0], [200, 250], [0, 700], [-220, 500]]) {
    const [nx, nz] = keepNear(x, z);
    assert.notDeepEqual([nx, nz], [x, z]);
    const [again, too] = keepNear(nx, nz);
    assert.ok(Math.hypot(again - nx, too - nz) < 1e-6);
  }
});

test("places have words", () => {
  assert.equal(whereIs(0, 2.4, 418), "in Bramble's harbour");
  assert.equal(whereIs(-44, 19.5, 470), "at the top of the great tree");
  assert.equal(whereIs(70, 20, 431), "at the top of the beacon");
  assert.equal(whereIs(10, 0, 250), "out at sea");
  assert.equal(whereIs(-30, -10, 258), "at the old wreck");
  assert.equal(whereIs(6, 2.6, 82), "in the village");
  assert.equal(whereIs(6, 1.45, 150), "on the pier");
});
