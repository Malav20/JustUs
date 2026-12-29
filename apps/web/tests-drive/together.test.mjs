import assert from "node:assert/strict";
import test from "node:test";
import { CarBody } from "../src/drive/physics/car.ts";
import { OtherCar } from "../src/drive/physics/other-car.ts";
import { STEP } from "../src/drive/physics/world.ts";
import { CARS } from "../src/drive/rules/cars.ts";
import { ClockGap, Guess } from "../src/drive/rules/guess.ts";
import { LANGUAGE, isCar, packCar, readMessage } from "../src/drive/rules/messages.ts";
import { makeWorld } from "./drive.mjs";

/** The same "random" numbers in every run. */
const dice = (a) => () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
const still = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, steer: 0, rpm: 800, gas: 0, isBraking: false, hasHorn: false, isGhost: false };

test("a car's state arrives as it was sent", () => {
  const state = { ...still, t: 123456, x: -412.123, z: 88.5, qy: 0.7071, qw: 0.7071, vx: 55.25, wy: -0.4, rpm: 6400, gas: 0.75, isBraking: true, isGhost: true };
  const back = readMessage(packCar(state));
  assert.ok(isCar(back));
  for (const key of ["t", "x", "z", "vx", "wy", "rpm", "gas", "isBraking", "hasHorn", "isGhost"]) assert.equal(back[key], state[key], key);
  assert.ok(Math.abs(back.qy - state.qy) < 1e-3);
});

test("whatever is wrong is left out", () => {
  const good = JSON.parse(packCar({ ...still, t: 1 }));
  for (const bad of ["", "{", "null", "[]", "[1,2]", '{"type":"x"}', '{"type":"choice","choice":{"car":"toString","paint":"a"}}', '{"type":"ping","t":"now"}', JSON.stringify(good.with(1, 1e9)), JSON.stringify(good.with(7, 0)), JSON.stringify([...good, 0]), JSON.stringify(good.with(2, null))]) assert.equal(readMessage(bad), null, bad);
  assert.equal(readMessage(JSON.stringify({ type: "hello", language: LANGUAGE, name: "x".repeat(99), person: "p", choice: { car: "bmw", paint: "alpine" } })).name.length, 30);
  assert.equal(readMessage(JSON.stringify({ type: "hello", language: LANGUAGE + 1, choice: { car: "tank", paint: "green" } })).language, LANGUAGE + 1, "a newer version is recognised");
});

test("two clocks are compared to within a few milliseconds on an uneven line", () => {
  const roll = dice(3), gap = new ClockGap();
  for (let i = 0; i < 10; i++) {
    const [there, back] = [30 + roll() * 60, 30 + roll() * 60], asked = i * 1000;
    gap.answer(asked, asked + there + 98765, asked + there + back);
  }
  assert.ok(Math.abs(gap.ahead - 98765) < 15, `${gap.ahead - 98765} ms off`);
});

test("a car at 180 km/h is shown where it really is, over a bad line", () => {
  const roll = dice(11), guess = new Guess();
  // Bends to and fro at 50 m/s
  const truth = [];
  let x = 0, z = 0, heading = 0;
  for (let i = 0; i < 20 * 1000; i++) {
    const turn = 0.22 * Math.sin(i / 1300);
    heading += turn / 1000;
    x += Math.sin(heading) * 0.05;
    z += Math.cos(heading) * 0.05;
    truth.push({ x, z, heading, turn });
  }
  const mail = [];
  for (let t = 0; t < truth.length; t += 50) {
    if (roll() < 0.08) continue; // lost
    const { x, z, heading, turn } = truth[t];
    mail.push({ at: t + 45 + roll() * 70, state: { ...still, t: t + 5000, x, z, qy: Math.sin(heading / 2), qw: Math.cos(heading / 2), vx: Math.sin(heading) * 50, vz: Math.cos(heading) * 50, wy: turn } });
  }
  mail.sort((a, b) => a.at - b.at);
  for (let i = 0; i < 6; i++) guess.clock.answer(0, 5000 + 60 + i * 4, 120 + i * 10);
  const offs = [], jumps = [];
  let before = null;
  for (let t = 0; t < truth.length; t += 16) {
    while (mail.length && mail[0].at <= t) guess.add(mail.shift().state, t);
    const at = guess.at(t);
    if (!at || t < 1000) continue;
    offs.push(Math.hypot(at.x - truth[t].x, at.z - truth[t].z));
    if (before) jumps.push(Math.abs(Math.hypot(at.x - before.x, at.z - before.z) - 0.8));
    before = at;
  }
  offs.sort((a, b) => a - b);
  console.log(`  usually ${offs[offs.length >> 1].toFixed(2)} m off, at worst ${offs.at(-1).toFixed(2)} m; uneven by ${Math.max(...jumps).toFixed(2)} m a picture`);
  assert.ok(offs[offs.length >> 1] < 0.4);
  assert.ok(offs[Math.floor(offs.length * 0.98)] < 1);
  assert.ok(Math.max(...jumps) < 0.35);
});

test("without news it comes to a stop instead of driving away", () => {
  const guess = new Guess();
  guess.add({ ...still, t: 0, vz: 60 }, 60);
  const later = guess.at(5000);
  assert.ok(later.z < 60 && later.vz === 0);
});

// ── touching ────────────────────────────────────────────────────────────────

/** Two devices, each with its own physics, on a line with this delay. Both count time alike. */
function pair(starts, delay = 60) {
  const sides = starts.map(({ id, z, heading, speed }) => {
    const world = makeWorld();
    world.addBox({ x: 2000, y: 2, z: 2000 }, { x: 0, y: -1, z: 0 });
    const car = new CarBody(world, CARS[id], { x: 0, y: 0.02, z }, heading);
    car.placeAt({ x: 0, y: 0.02, z }, heading, speed);
    return { world, car };
  });
  const mail = [];
  sides.forEach((side, i) => {
    side.guess = new Guess();
    side.other = new OtherCar(side.world, CARS[starts[1 - i].id]);
    side.guess.clock.answer(0, 60, 120);
    side.other.aim = (ahead) => side.guess.at(side.now + ahead * 1000);
    side.now = 0;
  });
  return {
    sides,
    run(seconds, drive = () => {}) {
      const from = sides[0].now;
      for (let k = 0; k * STEP < seconds; k++) {
        const now = from + k * STEP * 1000;
        sides.forEach((side, i) => {
          side.now = now;
          const other = sides[1 - i];
          for (const letter of mail.filter((one) => one.to === i && one.at <= now)) {
            mail.splice(mail.indexOf(letter), 1);
            side.guess.add(letter.state, now);
            side.other.setSolid(true);
          }
          drive(side.car, i);
          side.world.step();
          if (k % 6 === 0) {
            const { position: p, rotation: q, velocity: v, spin: w } = side.car;
            mail.push({ to: 1 - i, at: now + delay, state: readMessage(packCar({ ...still, t: now, x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w, vx: v.x, vy: v.y, vz: v.z, wx: w.x, wy: w.y, wz: w.z })) });
          }
          assert.ok(other);
        });
      }
      sides.forEach((side) => { side.now = from + seconds * 1000; });
    },
  };
}

test("bumping into the other car: both share the push, on both devices", () => {
  const { sides, run } = pair([{ id: "bmw", z: -20, heading: 0, speed: 15 }, { id: "porsche", z: 0, heading: 0, speed: 0 }]);
  run(4);
  const [hitting, hit] = sides.map(({ car }) => car.velocity.z);
  console.log(`  15 m/s into a standing car: ${hitting.toFixed(1)} and ${hit.toFixed(1)} m/s`);
  assert.ok(hit > 2.5, "the standing car is pushed away");
  assert.ok(hitting < 12, "the other one loses speed");
  assert.ok(hitting <= hit + 1.5, "it doesn't drive through");
  // Each device sees the same picture
  for (const [i, side] of sides.entries()) assert.ok(side.other.position.distanceTo(sides[1 - i].car.position) < 1.2, `${side.other.position.distanceTo(sides[1 - i].car.position)} m apart`);
});

test("standing side by side, nobody is pushed", () => {
  const { sides, run } = pair([{ id: "bmw", z: 0, heading: 0, speed: 0 }, { id: "porsche", z: 5.4, heading: 0, speed: 0 }]);
  run(1.5);
  const before = sides.map(({ car }) => car.position.clone());
  run(2);
  sides.forEach(({ car }, i) => assert.ok(car.position.distanceTo(before[i]) < 0.05));
});
