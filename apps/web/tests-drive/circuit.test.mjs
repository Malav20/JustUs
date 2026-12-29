import assert from "node:assert/strict";
import test from "node:test";
import { CarBody } from "../src/drive/physics/car.ts";
import { LandBodies, makeShapes } from "../src/drive/physics/land.ts";
import { STEP } from "../src/drive/physics/world.ts";
import { CARS } from "../src/drive/rules/cars.ts";
import { CIRCUIT } from "../src/drive/rules/circuit.ts";
import { Ground } from "../src/drive/rules/ground.ts";
import { corners } from "../src/drive/rules/trackside.ts";
import { follow, makeWorld } from "./drive.mjs";

const ground = new Ground(CIRCUIT), shapes = makeShapes(ground);
const [course] = ground.roads;
const world = makeWorld();
new LandBodies(world, ground, shapes);

for (const id of ["porsche", "bmw"]) {
  test(`${id}: a lap of the circuit at speed`, () => {
    const start = course.at(500);
    const car = new CarBody(world, CARS[id], { x: start.x, y: start.y + 0.05, z: start.z }, start.heading);
    car.controls.help = "easy";
    let gone = 0, before = 500, most = 0, seconds = 0, widest = -9, where = 0;
    while (gone < course.length && seconds < 220) {
      const spot = follow(course, car, 90, { grip: 7, isOnLine: true });
      assert.ok(spot, `it is on the circuit after ${gone.toFixed(0)} m`);
      world.step();
      seconds += STEP;
      let step = spot.along - before;
      if (step < -course.length / 2) step += course.length;
      gone += step;
      before = spot.along;
      most = Math.max(most, car.speed);
      const out = Math.abs(spot.across) - spot.half;
      if (out > widest) [widest, where] = [out, spot.along];
      assert.ok(out < 1.5, `off the track at ${spot.along.toFixed(0)} m with ${(car.speed * 3.6).toFixed(0)} km/h`);
      assert.ok(car.up.y > 0.9, "it stays on its wheels");
    }
    console.log(`  ${id}: ${seconds.toFixed(1)} s, ${(most * 3.6).toFixed(0)} km/h at most, closest to the edge at ${where.toFixed(0)} m: ${(-widest).toFixed(1)} m`);
    assert.ok(seconds < 160, `${seconds} s`);
    car.dispose();
  });
}

test("cars start on free asphalt, on the track's side of every wall", () => {
  for (const { x, z } of CIRCUIT.starts) {
    assert.equal(ground.surfaceAt(x, z).id, "asphalt");
    for (const solid of shapes.solids) assert.ok(Math.hypot(solid.x - x, solid.z - z) > 3, `something stands at ${x}, ${z}`);
  }
});

test("nothing solid stands on a road or a kerb", () => {
  for (const { x, z, size, heading } of shapes.solids) for (const side of [-0.5, 0, 0.5]) {
    const at = { x: x + Math.sin(heading) * size.z * side, z: z + Math.cos(heading) * size.z * side };
    const spot = ground.nearest(at.x, at.z);
    assert.ok(!spot || Math.abs(spot.across) - spot.half > 1.2, `${at.x.toFixed(0)}, ${at.z.toFixed(0)}`);
  }
});

test("walls, rails and tyres stop a car at 160 km/h", () => {
  const car = new CarBody(world, CARS.bmw, { x: 0, y: 0.1, z: -235 }, 0);
  const hits = [
    { x: 0, z: -235, heading: Math.PI * 0.85, name: "the wall at the stands" }, { x: 60, z: -235, heading: 0.3, name: "the pit wall" },
    ...corners(course).map(({ along }) => { const { x, z, heading } = course.at(along - 10); return { x, z, heading, name: `the bend at ${along.toFixed(0)} m` }; }),
  ];
  for (const { x, z, heading, name } of hits) {
    const y = ground.heightAt(x, z) + 0.05;
    car.placeAt({ x, y, z }, heading, 45);
    car.controls.gas = car.controls.brake = 0;
    let furthest = 0;
    for (let i = 0; i < 480; i++) {
      world.step();
      furthest = Math.max(furthest, Math.abs(ground.nearest(car.position.x, car.position.z)?.across ?? 99));
    }
    console.log(`  ${name}: ${furthest.toFixed(1)} m from the middle, height ${(car.position.y - y).toFixed(1)}`);
    // Rails stand at most 19.5 metres from the edge
    assert.ok(furthest < 27.5, `${name}: it got ${furthest.toFixed(1)} m away`);
    assert.ok(car.position.y - ground.heightAt(car.position.x, car.position.z) < 0.8, `${name}: it is on top of it`);
  }
  car.dispose();
});
