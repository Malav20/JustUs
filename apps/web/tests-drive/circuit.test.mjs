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
  // The land's triangles, looked up by place
  const cells = new Map(), CELL = 16;
  for (const { positions: p, index } of shapes.land) for (let t = 0; t < index.length; t += 3) {
    const corners3 = [0, 1, 2].map((k) => [0, 1, 2].map((axis) => p[index[t + k] * 3 + axis]));
    const x = Math.floor(Math.min(...corners3.map((c) => c[0])) / CELL), z = Math.floor(Math.min(...corners3.map((c) => c[2])) / CELL);
    const key = `${x},${z}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(corners3);
  }
  const landAt = (x, z) => {
    for (const dx of [0, -1]) for (const dz of [0, -1]) for (const [a, b, c] of cells.get(`${Math.floor(x / CELL) + dx},${Math.floor(z / CELL) + dz}`) ?? []) {
      const all = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / all, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / all;
      if (u >= 0 && v >= 0 && u + v <= 1) return u * a[1] + v * b[1] + (1 - u - v) * c[1];
    }
    return -Infinity;
  };
  for (let along = 0; along < course.length; along += 1.5) {
    const half = course.half[course.step(Math.round(along / course.spacing), 0)];
    for (let share = -1; share <= 1; share += 0.125) {
      const { x, y, z } = course.at(along, share * (half + VERGE - 0.05));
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
