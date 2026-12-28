import assert from "node:assert/strict";
import test from "node:test";
import { CarBody } from "../src/drive/physics/car.ts";
import { LandBodies, makeShapes } from "../src/drive/physics/land.ts";
import { STEP } from "../src/drive/physics/world.ts";
import { CARS } from "../src/drive/rules/cars.ts";
import { Ground } from "../src/drive/rules/ground.ts";
import { PROVING_GROUND } from "../src/drive/rules/places.ts";
import { makeWorld } from "./drive.mjs";

const ground = new Ground(PROVING_GROUND);
const [course] = ground.roads;
const world = makeWorld();
const land = new LandBodies(world, ground, makeShapes(ground));

/** Follows the middle of the road, and brakes before bends. */
function follow(car, most) {
  const { x, z } = car.position;
  const spot = course.find(x, z);
  if (!spot) return null;
  const speed = Math.max(3, car.speed);
  const aim = course.at(spot.along + 5 + speed * 0.55);
  const wanted = Math.atan2(aim.x - x, aim.z - z), heading = Math.atan2(car.ahead.x, car.ahead.z);
  const off = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
  let limit = most;
  for (let far = 0; far < 130; far += 6) {
    const i = course.step(Math.round((spot.along + far) / course.spacing), 0);
    const inBend = Math.sqrt(7 / Math.max(1e-4, Math.abs(course.curve[i])));
    limit = Math.min(limit, Math.sqrt(inBend ** 2 + 2 * 6 * far));
  }
  car.controls.steer = Math.max(-1, Math.min(1, -off * 2.2));
  car.controls.gas = speed < limit ? 1 : 0;
  car.controls.brake = speed > limit + 1 ? Math.min(1, (speed - limit) / 5) : 0;
  return spot;
}

for (const id of ["porsche", "bmw"]) {
  test(`${id}: a careful driver gets round the course without leaving the road`, () => {
    const start = course.at(20);
    const car = new CarBody(world, CARS[id], { x: start.x, y: start.y + 0.05, z: start.z }, start.heading);
    car.controls.help = "easy";
    let gone = 0, before = 20, most = 0, seconds = 0, widest = 0;
    while (gone < course.length && seconds < 150) {
      const spot = follow(car, 60);
      assert.ok(spot, "it is on the course");
      world.step();
      seconds += STEP;
      let step = spot.along - before;
      if (step < -course.length / 2) step += course.length;
      gone += step;
      before = spot.along;
      most = Math.max(most, car.speed);
      widest = Math.max(widest, Math.abs(spot.across));
      assert.ok(Math.abs(spot.across) < spot.half, `off the road at ${spot.along.toFixed(0)} m with ${(car.speed * 3.6).toFixed(0)} km/h`);
      assert.ok(car.up.y > 0.9, "it stays on its wheels");
    }
    console.log(`  ${id}: ${seconds.toFixed(1)} s, ${(most * 3.6).toFixed(0)} km/h at most, ${widest.toFixed(1)} m from the middle`);
    assert.ok(seconds < 110, `${seconds} s`);
    car.dispose();
  });
}

test("the rail holds a car, and a cone doesn't", () => {
  const car = new CarBody(world, CARS.bmw, { x: 0, y: 0.05, z: -100 }, Math.PI, 0);
  car.placeAt({ x: 0, y: 0.02, z: -100 }, Math.PI * 0.8, 25);
  for (let i = 0; i < 360; i++) world.step();
  assert.ok(car.position.z > -112, `it went through the rail: ${car.position.z}`);
  const cone = land.cones[3], at = () => world.bodies.GetPosition(cone.id).GetZ();
  car.placeAt({ x: cone.start.x, y: 0.02, z: cone.start.z - 12 }, 0, 15);
  for (let i = 0; i < 150; i++) world.step();
  assert.ok(at() - cone.start.z > 2, `the cone stayed: ${at() - cone.start.z}`);
  land.tidy();
  assert.ok(Math.abs(at() - cone.start.z) < 0.01);
  car.dispose();
});
