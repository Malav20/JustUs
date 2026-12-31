import assert from "node:assert/strict";
import test from "node:test";
import { CarBody } from "../src/drive/physics/car.ts";
import { LandBodies, makeShapes } from "../src/drive/physics/land.ts";
import { STEP } from "../src/drive/physics/world.ts";
import { CARS } from "../src/drive/rules/cars.ts";
import { CIRCUIT } from "../src/drive/rules/circuit.ts";
import { Ground } from "../src/drive/rules/ground.ts";
import { VERGE } from "../src/drive/rules/roads.ts";
import { corners } from "../src/drive/rules/trackside.ts";
import { bakedLand, follow, makeWorld, surfaceOf } from "./drive.mjs";

const ground = new Ground(CIRCUIT), shapes = makeShapes(ground, await bakedLand());
const [course] = ground.roads;
const world = makeWorld();
new LandBodies(world, ground, shapes);

for (const id of ["porsche", "bmw"]) {
  test(`${id}: a lap of the circuit at speed`, () => {
    const start = course.at(500);
    const car = new CarBody(world, CARS[id], { x: start.x, y: start.y + 0.05, z: start.z }, start.heading);
    car.controls.help = "easy";
    let gone = 0, before = 500, most = 0, jolt = 0, seconds = 0, widest = -9, where = 0;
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
      if (seconds > 2) jolt = Math.max(jolt, Math.abs(car.push.y) / 9.81);
      const out = Math.abs(spot.across) - spot.half;
      if (out > widest) [widest, where] = [out, spot.along];
      assert.ok(out < 1.5, `off the track at ${spot.along.toFixed(0)} m with ${(car.speed * 3.6).toFixed(0)} km/h`);
      assert.ok(car.up.y > 0.9, "it stays on its wheels");
    }
    console.log(`  ${id}: ${seconds.toFixed(1)} s, ${(most * 3.6).toFixed(0)} km/h at most, closest to the edge at ${where.toFixed(0)} m: ${(-widest).toFixed(1)} m`);
    assert.ok(jolt < 0.45, `a bump of ${jolt.toFixed(2)} g`);
    assert.ok(seconds < 160, `${seconds} s`);
    car.dispose();
  });
}

test("the track is smooth: nothing comes through its asphalt, and it goes up and down gently", () => {
  const landAt = surfaceOf([...shapes.lands.flat(), ...shapes.runOffs]);
  for (let along = 0; along < course.length; along += 1.5) {
    const half = course.half[course.step(Math.round(along / course.spacing), 0)];
    for (let share = -1; share <= 1; share += 0.125) {
      const { x, y, z } = course.at(along, share * (half + VERGE - 0.15));
      assert.ok(landAt(x, z) < y + 0.01, `land comes through at ${along} m, ${(share * half).toFixed(1)} m from the middle`);
      assert.notEqual(ground.surfaceAt(x, z).id, "grass");
      for (const road of ground.roads.slice(1)) {
        const spot = road.find(x, z);
        if (spot && Math.abs(spot.across) < spot.half) assert.ok(spot.height < y + 0.05, `${road.id} lies ${(spot.height - y).toFixed(2)} m over the track at ${along} m`);
      }
    }
  }
  for (let i = 0; i < course.count; i++) {
    const bend = (course.y[course.step(i, 1)] - 2 * course.y[i] + course.y[course.step(i, -1)]) / course.spacing ** 2;
    assert.ok(Math.abs(bend) < 0.0012, `too sharp a crest or dip at ${(i * course.spacing).toFixed(0)} m`);
  }
});

test("the ground beside the track is level with it: no step and no ramp out to the barriers", () => {
  const top = surfaceOf([...shapes.lands.flat(), ...shapes.runOffs, ...shapes.roads]), EACH = 0.2;
  for (let along = 0; along < course.length; along += 5) for (const side of [0, 1]) {
    const i = course.step(Math.round(along / course.spacing), 0), to = 5.2 + 14 * course.gravel[side][i];
    let before = null, slope = null;
    for (let out = -1; out < to; out += EACH) {
      const { x, z } = course.at(along, (side ? 1 : -1) * (course.half[i] + out)), y = top(x, z), next = before === null ? null : (y - before) / EACH;
      const place = `${along} m, ${side ? "right" : "left"}, ${out.toFixed(1)} m from the edge`;
      if (next !== null) assert.ok(Math.abs(next) < 0.17, `${place}: a slope of ${(next * 100).toFixed(0)} %`);
      if (slope !== null) assert.ok(Math.abs(next - slope) < 0.17, `${place}: a step of ${(Math.abs(next - slope) * EACH * 100).toFixed(1)} cm`);
      [before, slope] = [y, next];
    }
  }
});

test("a car that runs wide at 140 km/h rolls out over the gravel without a jump", () => {
  const car = new CarBody(world, CARS.porsche, { x: 0, y: 0.1, z: -235 }, 0);
  let runs = 0;
  for (let along = 0; along < course.length; along += 30) for (const side of [0, 1]) {
    const i = course.step(Math.round(along / course.spacing), 0), sign = side ? 1 : -1;
    if (![0, 10, 20, 30].every((k) => course.gravel[side][course.step(i, k)] > 0.95)) continue;
    const { x, z, heading } = course.at(along, sign * (course.half[i] - 1));
    car.placeAt({ x, y: ground.heightAt(x, z) + 0.03, z }, heading - sign * 0.1, 39);
    let flies = 0;
    for (let t = 0; t < 1.2; t += STEP) {
      Object.assign(car.controls, { steer: 0, gas: 0.3, brake: 0, handbrake: 0 });
      world.step();
      const spot = course.find(car.position.x, car.position.z);
      if (Math.abs(spot.across) - spot.half > 13) break;
      if (t < 0.15) continue;
      assert.ok(Math.abs(car.push.y) / 9.81 < 1.3, `${along} m: a bump of ${(car.push.y / 9.81).toFixed(1)} g`);
      flies += car.wheels.some(({ hasContact }) => hasContact) ? 0 : STEP;
    }
    assert.ok(flies < 0.05, `${along} m: ${flies.toFixed(2)} s in the air`);
    runs++;
  }
  assert.ok(runs > 5, `${runs} places`);
  car.dispose();
});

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
    // In the north there are rails right beside the road, and a barrier in the middle of the highway (north.test.mjs)
    if (["highway", "coast", "pass"].includes(spot?.road.id)) continue;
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
