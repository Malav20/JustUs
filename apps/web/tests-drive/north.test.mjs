// The highway with its bridge, the coast road and the mountain pass.
import assert from "node:assert/strict";
import test from "node:test";
import { CarBody } from "../src/drive/physics/car.ts";
import { LandBodies, makeShapes } from "../src/drive/physics/land.ts";
import { STEP } from "../src/drive/physics/world.ts";
import { CARS } from "../src/drive/rules/cars.ts";
import { CIRCUIT } from "../src/drive/rules/circuit.ts";
import { SEA, inlandAt } from "../src/drive/rules/coast.ts";
import { Ground } from "../src/drive/rules/ground.ts";
import { stampOf } from "../src/drive/rules/land-file.ts";
import { bakedLand, follow, makeWorld, surfaceOf } from "./drive.mjs";

const ground = new Ground(CIRCUIT), baked = await bakedLand(), shapes = makeShapes(ground, baked), world = makeWorld();
new LandBodies(world, ground, shapes);
const [highway, coast, pass] = ["highway", "coast", "pass"].map((id) => ground.roads.find((road) => road.id === id));
const road = surfaceOf(shapes.roads), land = surfaceOf([...shapes.lands.flat(), ...shapes.runOffs]);

test("the land in the file is still the land that the rules describe", async () => {
  const { readFile } = await import("node:fs/promises"), file = await readFile(new URL("../public/drive/ground/land.bin", import.meta.url));
  const { stamp } = JSON.parse(file.subarray(4, 4 + file.readUInt32LE(0)).toString());
  assert.equal(stamp, stampOf(ground), "run: node --no-warnings models/drive/world/land-pack.mjs");
});

for (const [id, course, most, limit] of [["porsche", highway, 75, 0.45], ["bmw", coast, 45, 0.45], ["porsche", pass, 36, 0.6]]) test(`${course.id}: from one end to the other, fast and without a bump`, () => {
  const lane = course === highway ? 5 : 2, at = course.at(20, lane), car = new CarBody(world, CARS[id], { x: at.x, y: at.y + 0.05, z: at.z }, at.heading);
  car.controls.help = "easy";
  let far = 20, bump = 0, where = 0, fastest = 0, seconds = 0;
  for (; far < course.length - 40 && seconds < 220; seconds += STEP) {
    const spot = follow(course, car, most, { grip: 7, lane: course === highway && far > course.length - 300 ? 3 : lane });
    assert.ok(spot && Math.abs(spot.across) < spot.half, `off the road after ${far.toFixed(0)} m`);
    far = spot.along;
    world.step();
    fastest = Math.max(fastest, car.speed);
    if (seconds > 2 && Math.abs(car.push.y) / 9.81 > bump) [bump, where] = [Math.abs(car.push.y) / 9.81, far];
  }
  car.dispose();
  console.log(`  ${far.toFixed(0)} of ${course.length.toFixed(0)} m, ${seconds.toFixed(0)} s, up to ${(fastest * 3.6).toFixed(0)} km/h, ${bump.toFixed(2)} g at ${where.toFixed(0)} m`);
  assert.ok(far >= course.length - 40, `it came ${far.toFixed(0)} m far`);
  assert.ok(bump < limit, `a bump of ${bump.toFixed(2)} g at ${where.toFixed(0)} m`);
});

test("where one road ends, the next one begins: no step and no corner", () => {
  for (const [a, b] of [[highway, coast], [coast, pass]]) {
    const end = a.at(a.length), start = b.at(0);
    assert.ok(Math.hypot(end.x - start.x, end.z - start.z) < 0.3 && Math.abs(end.y - start.y) < 0.02, `${a.id} → ${b.id}`);
    assert.ok(Math.abs(Math.sin(end.heading - start.heading)) < 0.03, `${a.id} → ${b.id} bends`);
  }
});

test("no land comes through the roads, and all of them are above the sea", () => {
  for (const course of [highway, coast, pass]) for (let along = 8; along < course.length - 8; along += 3) for (const share of [-0.85, -0.4, 0, 0.4, 0.85]) {
    const { x, y, z } = course.at(along, share * course.half[course.step(Math.round(along / course.spacing), 0)]);
    assert.ok(y > SEA + 1, `${course.id} at ${along} m is ${(y - SEA).toFixed(1)} m above the sea`);
    const drawn = road(x, z), high = land(x, z);
    assert.ok(Math.abs(drawn - y) < 0.06, `${course.id} at ${along} m: drawn ${drawn.toFixed(2)}, told ${y.toFixed(2)}`);
    assert.ok(!(high > y + 0.03), `${course.id}: land comes through at ${along} m, ${(high - y).toFixed(2)} m`);
  }
});

test("the bridge crosses deep water, with room for a boat, and a car can't fall through it", () => {
  const [from, to] = highway.bridge;
  let wet = 0;
  for (let along = from + 40; along < to - 40; along += 10) {
    const { x, y, z } = highway.at(along);
    if (inlandAt(x, z) > 0) continue;
    wet += 10;
    assert.ok(ground.landAt(x, z) < SEA && y - SEA > 6, `at ${along} m: ${(y - SEA).toFixed(1)} m over the water`);
    assert.ok(Math.abs(ground.heightAt(x, z) - y) < 0.3 || Math.abs(ground.floorAt(x, z, y + 1) - y) < 0.3);
  }
  assert.ok(wet > 150, `${wet} m of water`);
});

test("the starts at the beach and on the pass are free, level and near the road", () => {
  for (const [name, starts] of Object.entries(ground.place.more)) {
    assert.equal(starts.length, 4);
    for (const { x, z, heading } of starts) {
      const heights = [-2, 0, 2].map((far) => ground.heightAt(x + Math.sin(heading) * far, z + Math.cos(heading) * far));
      assert.ok(Math.max(...heights) - Math.min(...heights) < 0.25 && heights[1] > SEA + 1, `${name}: ${heights.map((y) => y.toFixed(2))}`);
      assert.equal(ground.surfaceUnder(x, z, heights[1]).name, ground.surfaceUnder(...Object.values(coast.at(500)).slice(0, 1), coast.at(500).z, coast.at(500).y).name, `${name} stands on asphalt`);
      for (const solid of shapes.solids) assert.ok(Math.hypot(solid.x - x, solid.z - z) > Math.min(solid.size.x, solid.size.z) / 2 + 2.2, `${name}: something is in the way`);
    }
  }
});

test("things beside the road leave it free", () => {
  for (const { x, y, z, size } of shapes.solids) {
    const spot = ground.nearest(x, z);
    if (!spot || !/^(highway|coast|pass|yard\d)$/.test(spot.road.id) || size.y > 50 || y - size.y / 2 > spot.height + 4.5 || y + size.y / 2 < spot.height) continue;
    // In the middle of the highway there is a barrier
    if (spot.road === highway && Math.abs(spot.across) < 1.2) continue;
    assert.ok(Math.abs(spot.across) > spot.half - 0.35, `${spot.road.id} at ${spot.along.toFixed(0)} m, ${spot.across.toFixed(1)} m from the middle`);
  }
});

test("the way back from the sea and the highway leads onto the road beside it, not into the barrier", () => {
  for (const [x, z] of [[620, -1905], [300, -2100], [1200, -2200]]) {
    const back = ground.wayBack(x, z, 0), road = back && ground.nearest(back.x, back.z);
    assert.ok(road && ["coast", "highway", "pass"].includes(road.road.id) && Math.hypot(back.x - x, back.z - z) < 500, `from ${x}, ${z}: ${road?.road.id}`);
  }
  for (let along = 40; along < highway.length - 40; along += 50) for (const turn of [0, Math.PI]) {
    const { x, z, heading } = highway.at(along, 1), back = ground.wayBack(x, z, heading + turn), spot = highway.find(back.x, back.z);
    // On the right of the way it faces, and clear of everything solid
    assert.ok(spot.across * (turn ? -1 : 1) > 1.8 && Math.abs(spot.across) < spot.half - 1.2, `at ${along} m: ${spot.across.toFixed(1)} of ${spot.half.toFixed(1)}`);
    for (const solid of shapes.solids) if (Math.abs(solid.y - spot.height) < 2) assert.ok(Math.hypot(solid.x - back.x, solid.z - back.z) > 1.4, `at ${along} m: into something`);
  }
});
