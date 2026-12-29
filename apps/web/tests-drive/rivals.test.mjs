import assert from "node:assert/strict";
import test from "node:test";
import { CarBody } from "../src/drive/physics/car.ts";
import { LandBodies, makeShapes } from "../src/drive/physics/land.ts";
import { STEP } from "../src/drive/physics/world.ts";
import { Pilot } from "../src/drive/play/pilot.ts";
import { CARS, PAINTS } from "../src/drive/rules/cars.ts";
import { CIRCUIT } from "../src/drive/rules/circuit.ts";
import { Ground } from "../src/drive/rules/ground.ts";
import { lineUp } from "../src/drive/rules/line-up.ts";
import { isCar, packCar, readMessage } from "../src/drive/rules/messages.ts";
import { gridPlace, placeName } from "../src/drive/rules/race.ts";
import { racingLine, speedsFor } from "../src/drive/rules/racing-line.ts";
import { bakedLand, makeWorld } from "./drive.mjs";

const ground = new Ground(CIRCUIT), [course] = ground.roads, line = racingLine(course), world = makeWorld();
new LandBodies(world, ground, makeShapes(ground, await bakedLand()));
const START = course.find(...Object.values((({ x, z }) => ({ x, z }))(ground.place.things.find(({ model }) => model === "gantry")))).along;

/** Puts drivers on the grid, and lets them race for a lap. */
function race(entrants, { seconds, blocks = [] }) {
  const cars = entrants.map(([id, strength], i) => {
    const spec = CARS[id], grid = gridPlace(i, spec.wheelbase / 2 + spec.frontOverhang), at = course.at(START - grid.before, grid.across);
    const pilot = new Pilot(course, line, spec, strength, (i * 0.37 + 0.2) % 1), body = new CarBody(world, spec, { x: at.x, y: ground.heightAt(at.x, at.z) + 0.03, z: at.z }, at.heading);
    const car = { id, strength, pilot, body, gone: -grid.before, along: START - grid.before, done: null, out: 0, crashes: 0, stuck: 0 };
    pilot.body = body;
    pilot.onStuck = () => { car.stuck++; };
    world.join(pilot);
    return car;
  });
  for (const car of cars) car.pilot.neighbours = () => [...cars.filter((other) => other !== car).map(({ body: { position, velocity } }) => ({ x: position.x, z: position.z, vx: velocity.x, vz: velocity.z })), ...blocks];
  for (let i = 0; i < 120; i++) world.step();
  assert.ok(cars.every(({ body }) => body.speed < 0.3), "they wait for the start");
  cars.forEach(({ pilot, body }) => { pilot.sinceStart = 0; body.hardest = 0; });
  for (let t = 0; t < seconds && cars.some(({ done }) => done === null); t += STEP) {
    world.step();
    for (const car of cars) {
      const spot = course.find(car.body.position.x, car.body.position.z);
      if (!spot) continue;
      const step = spot.along - car.along;
      car.gone += step > course.length / 2 ? step - course.length : step < -course.length / 2 ? step + course.length : step;
      car.along = spot.along;
      car.out = Math.max(car.out, Math.abs(spot.across) - spot.half);
      if (car.body.hardest > 60) car.crashes++;
      car.body.hardest = 0;
      if (car.done === null && car.gone >= course.length) car.done = t;
    }
  }
  cars.forEach(({ pilot, body }) => { world.part(pilot); body.dispose(); });
  return cars;
}

test("the line that racers take stays on the road, and is quicker than the middle of the road", () => {
  for (let i = 0; i < course.count; i++) assert.ok(Math.abs(line.across[i]) <= course.half[i] - 1.5, `${i}`);
  const lap = (way) => {
    const speeds = speedsFor(course, way, () => 15, () => 10, 70), at = (i) => course.at(i * course.spacing, way.across[i % course.count]);
    let seconds = 0;
    for (let i = 0; i < course.count; i++) { const [a, b] = [at(i), at(i + 1)]; seconds += Math.hypot(b.x - a.x, b.z - a.z) / speeds[i]; }
    return seconds;
  };
  const best = lap(line), middle = lap({ across: new Float64Array(course.count), curve: course.curve });
  console.log(`  ${best.toFixed(1)} s on the line, ${middle.toFixed(1)} s in the middle`);
  assert.ok(best < middle * 0.96);
});

test("five computer drivers race a lap: on the road, without heavy crashes, and the better ones are quicker", () => {
  const cars = race([["porsche", "easy"], ["bmw", "easy"], ["porsche", "medium"], ["bmw", "hard"], ["porsche", "hard"]], { seconds: 150 });
  for (const { id, strength, done, out, crashes, stuck } of cars) {
    console.log(`  ${id} ${strength}: ${done?.toFixed(1)} s, ${crashes} hard bumps`);
    assert.ok(done !== null, `${id} ${strength} arrives`);
    assert.ok(out < 1, `${id} ${strength}: ${out.toFixed(1)} m off the road`);
    assert.ok(crashes < 12 && !stuck, `${id} ${strength}: ${crashes} crashes, stuck ${stuck} times`);
  }
  const [easy, , medium, , hard] = cars;
  assert.ok(easy.done > medium.done + 8 && medium.done > hard.done + 5);
});

test("a computer driver goes round a car that stands on the road", () => {
  const at = course.at(START + 260, line.across[course.step(Math.round((START + 260) / course.spacing), 0)]);
  const [car] = race([["porsche", "medium"]], { seconds: 14, blocks: [{ x: at.x, z: at.z, vx: 0, vz: 0 }] });
  assert.ok(car.gone > 330, `${car.gone.toFixed(0)} m`);
});

test("both devices know the same drivers, and no name twice", () => {
  assert.deepEqual(lineUp("abc123", 5), lineUp("abc123", 5));
  assert.notDeepEqual(lineUp("abc123", 5), lineUp("abc124", 5));
  const mine = { car: "porsche", paint: PAINTS.porsche[0].id };
  for (const id of ["abc123", "zzzz", "q8w7e6r5"]) {
    const all = lineUp(id, 5, [mine]);
    assert.equal(new Set(all.map(({ name }) => name)).size, 5);
    assert.equal(new Set([mine, ...all].map(({ car, paint }) => car + paint)).size, 6, "no two cars look the same");
  }
});

test("news of computer drivers are checked", () => {
  const state = { t: 5, x: 1, y: 0, z: 2, qx: 0, qy: 0, qz: 0, qw: 1, vx: 30, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, steer: 0, rpm: 5000, gas: 1, isBraking: false, hasHorn: false, isGhost: false, bot: 4 };
  const back = readMessage(packCar(state));
  assert.ok(isCar(back) && back.bot === 4);
  for (const bot of [6, -1, 1.5]) assert.equal(readMessage(packCar({ ...state, bot })), null);
  const read = (m) => readMessage(JSON.stringify({ type: "race", id: "abcd12", ...m }));
  assert.equal(read({ step: "bot", bot: 2, seconds: 99.5, best: 0 }).seconds, 99.5);
  assert.equal(read({ step: "drive" }).step, "drive");
  for (const bad of [{ step: "bot", bot: 0, seconds: 9, best: 0 }, { step: "bot", bot: 9, seconds: 9, best: 0 }, { step: "invite", kind: "circuit", laps: 3, bots: 2, strength: "easy" }, { step: "invite", kind: "circuit", laps: 3, bots: 3, strength: "wild" }]) assert.equal(read(bad), null, JSON.stringify(bad));
  assert.deepEqual([1, 2, 3, 4, 7].map(placeName), ["1st", "2nd", "3rd", "4th", "7th"]);
});

test("once somebody has finished, others drive through them, but the ground still holds them", () => {
  const at = course.at(START + 100), body = () => new CarBody(world, CARS.porsche, { x: at.x, y: ground.heightAt(at.x, at.z) + 0.03, z: at.z }, at.heading);
  const standing = body(), from = course.at(START + 70), moving = body();
  standing.setGhost(true);
  moving.placeAt({ x: from.x, y: ground.heightAt(from.x, from.z) + 0.03, z: from.z }, from.heading, 25);
  for (let t = 0; t < 2; t += STEP) world.step();
  assert.ok(moving.speed > 15, `${moving.speed}`);
  assert.ok(Math.hypot(standing.position.x - at.x, standing.position.z - at.z) < 0.5);
  assert.ok(Math.abs(standing.position.y - ground.heightAt(standing.position.x, standing.position.z)) < 0.2);
  [standing, moving].forEach((one) => one.dispose());
});
