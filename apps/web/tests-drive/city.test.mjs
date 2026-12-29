import assert from "node:assert/strict";
import test from "node:test";
import { CarBody } from "../src/drive/physics/car.ts";
import { LandBodies, makeShapes } from "../src/drive/physics/land.ts";
import { STEP } from "../src/drive/physics/world.ts";
import { CARS } from "../src/drive/rules/cars.ts";
import { CIRCUIT } from "../src/drive/rules/circuit.ts";
import { KERB_UP } from "../src/drive/rules/city.ts";
import { Ground } from "../src/drive/rules/ground.ts";
import { TUBE } from "../src/drive/rules/tunnel.ts";
import { bakedLand, follow, makeWorld, surfaceOf } from "./drive.mjs";

const ground = new Ground(CIRCUIT), shapes = makeShapes(ground, await bakedLand()), { city } = ground, { plan } = city;
const link = ground.roads.find(({ id }) => id === "link"), [{ from, to }] = ground.tunnels;
const world = makeWorld();
const bodies = new LandBodies(world, ground, shapes);

/** Drives along a road and tells the hardest bump, in g. */
function drive(id, road, start, metres, most) {
  const at = road.at(start), car = new CarBody(world, CARS[id], { x: at.x, y: at.y + 0.05, z: at.z }, at.heading);
  car.controls.help = "easy";
  let gone = 0, before = start, bump = 0, fastest = 0, where = 0;
  for (let t = 0; t < 90 && gone < metres; t += STEP) {
    const spot = follow(road, car, most, { grip: 7 });
    if (!spot) break;
    world.step();
    let step = spot.along - before;
    if (step < -road.length / 2) step += road.length;
    gone += step;
    before = spot.along;
    fastest = Math.max(fastest, car.speed);
    assert.ok(Math.abs(spot.across) < spot.half, `${road.id}: off the road after ${gone.toFixed(0)} m`);
    if (t > 2 && Math.abs(car.push.y) / 9.81 > bump) [bump, where] = [Math.abs(car.push.y) / 9.81, spot.along];
  }
  car.dispose();
  return { gone, bump, fastest, where };
}

test("from the circuit through the tunnel into the city, fast and without a bump", () => {
  const { gone, bump, fastest, where } = drive("porsche", link, 30, link.length - 42, 60);
  console.log(`  ${gone.toFixed(0)} m, ${(fastest * 3.6).toFixed(0)} km/h, ${bump.toFixed(2)} g at ${where.toFixed(0)} m`);
  assert.ok(gone > link.length - 50, `it came ${gone.toFixed(0)} m far`);
  assert.ok(bump < 0.45, `a bump of ${bump.toFixed(2)} g at ${where.toFixed(0)} m`);
});

test("round the ring road", () => {
  const { gone, bump, fastest } = drive("bmw", city.ring, 100, city.ring.length, 55);
  console.log(`  ${gone.toFixed(0)} m, ${(fastest * 3.6).toFixed(0)} km/h, ${bump.toFixed(2)} g`);
  assert.ok(gone >= city.ring.length - 5 && bump < 0.2, `${gone.toFixed(0)} m, ${bump.toFixed(2)} g`);
});

test("no land, house or lamp is in the way: not in the tunnel, and not on a street", () => {
  const land = surfaceOf([...shapes.lands.flat(), ...shapes.runOffs]);
  for (let along = 0; along < link.length; along += 2) for (let across = -5; across <= 5; across += 2.5) {
    const { x, y, z } = link.at(along, across), high = land(x, z), isInside = along > from && along < to;
    if (isInside) assert.ok(high > y + TUBE.high || high < y, `the hill hangs into the tunnel at ${along} m: ${(high - y).toFixed(1)}`);
    else if (along > 12) assert.ok(high < y + 0.03, `land comes through at ${along} m: ${(high - y).toFixed(2)}`);
  }
  for (const { x, z, size, heading } of shapes.solids) {
    if (city.outside(x, z) > 0) continue;
    for (const sx of [-0.5, 0, 0.5]) for (const sz of [-0.5, 0, 0.5]) {
      const [a, b] = [size.x * sx, size.z * sz], px = x + Math.cos(heading) * a + Math.sin(heading) * b, pz = z - Math.sin(heading) * a + Math.cos(heading) * b;
      assert.ok(city.walkAt(px, pz) > 0.2, `something solid reaches the street at ${px.toFixed(0)}, ${pz.toFixed(0)}`);
    }
  }
  for (const { model, x, z } of ground.streetThings) assert.ok(city.outside(x, z) >= -0.01 || city.walkAt(x, z) > 0.3, `${model} stands on the street at ${x.toFixed(0)}, ${z.toFixed(0)}`);
});

test("the ground that is drawn is as high as the wheels are told, all over the city", () => {
  const { floor, streets, kerbs, walks, lawns, lots } = shapes.city, top = surfaceOf([floor, streets, kerbs, walks, lawns, lots]);
  let n = 0;
  for (let x = plan.ring.x[0] - 11; x < plan.ring.x[1] + 11; x += 7.3) for (let z = plan.ring.z[0] - 11; z < plan.ring.z[1] + 11; z += 7.7) {
    if (city.outside(x, z) > -0.5) continue;
    const drawn = top(x, z), told = ground.heightAt(x, z);
    assert.ok(Math.abs(drawn - told) < 0.045 || (Math.abs(city.walkAt(x, z)) < 1.2 && drawn > plan.y - 0.03), `${x.toFixed(0)}, ${z.toFixed(0)}: ${drawn.toFixed(2)} instead of ${told.toFixed(2)}`);
    n++;
  }
  assert.ok(n > 8000, `${n} places`);
});

test("a kerb is low enough to drive over at 60 km/h", () => {
  const block = city.blocks.find(({ use }) => use === "lot"), z = (block.z[0] + block.z[1]) / 2 - 20;
  const car = new CarBody(world, CARS.porsche, { x: block.x[0] - 10.5, y: plan.y + 0.05, z }, Math.PI / 2);
  car.placeAt({ x: block.x[0] - 10.5, y: plan.y + 0.03, z }, Math.PI / 2, 17);
  let jump = 0, least = 1;
  for (let t = 0; t < 1.6; t += STEP) {
    Object.assign(car.controls, { steer: 0, gas: 0.2, brake: 0, handbrake: 0 });
    world.step();
    if (t > 0.2) [jump, least] = [Math.max(jump, car.position.y - plan.y - KERB_UP), Math.min(least, car.up.y)];
  }
  assert.ok(car.position.x > block.x[0] + 5, `it got to ${car.position.x.toFixed(0)}`);
  console.log(`  it rises ${(jump * 100).toFixed(1)} cm over its place`);
  assert.ok(least > 0.99 && jump < 0.08 && Math.abs(car.position.z - z) < 0.3);
  car.dispose();
});

test("back on the road: on the right of a street, along it", () => {
  for (const { x, z } of [{ x: 1700, z: -150 }, { x: 1560, z: 60 }, { x: 2100, z: -300 }, { x: 1372, z: -300 }]) {
    const back = ground.wayBack(x, z, 0.3);
    assert.equal(city.coverAt(back.x, back.z), "street", `${x}, ${z} → ${back.x.toFixed(0)}, ${back.z.toFixed(0)}`);
    assert.ok(Math.hypot(back.x - x, back.z - z) < 90);
  }
  const deep = link.at(500), back = ground.wayBack(deep.x, deep.z, deep.heading);
  assert.ok(Math.hypot(back.x - deep.x, back.z - deep.z) < 1, "in the tunnel it stays in the tunnel");
  assert.ok(ground.floorAt(deep.x, deep.z, deep.y + 1) < deep.y + 0.1 && ground.heightAt(deep.x, deep.z) > deep.y + 20);
});

test("the starts on the car park are free, and it is open ahead up to the street", () => {
  assert.equal(city.starts.length, 4);
  for (const { x, z, heading } of city.starts) for (let far = -4; far < 100; far += 1) {
    const at = { x: x + Math.sin(heading) * far, z: z + Math.cos(heading) * far };
    if (city.coverAt(at.x, at.z) === "street") break;
    for (const thing of [...ground.streetThings, ...ground.streetTrees]) assert.ok(Math.hypot(thing.x - at.x, thing.z - at.z) > 1.6, `${thing.model ?? "a tree"} is in the way at ${at.x.toFixed(0)}, ${at.z.toFixed(0)}`);
  }
});

test("a lamp falls over when a car hits it, and stands again once everybody is far away", () => {
  const { loose } = bodies, lamp = loose.find(({ thing }) => shapes.things[thing].model === "lamp"), { x, z } = lamp.start;
  // Along the kerb, as the lamps stand beside it
  const heading = city.segments.some(({ from, to }) => Math.abs(from.x - to.x) < 1 && Math.abs(from.x - x) < 14 && z > Math.min(from.z, to.z) && z < Math.max(from.z, to.z)) ? 0 : Math.PI / 2;
  const at = { x: x - Math.sin(heading) * 9, z: z - Math.cos(heading) * 9 };
  const car = new CarBody(world, CARS.porsche, { ...at, y: ground.heightAt(at.x, at.z) + 0.05 }, heading);
  car.placeAt({ ...at, y: ground.heightAt(at.x, at.z) + 0.05 }, heading, 20);
  for (let t = 0; t < 3; t += STEP) world.step();
  const turn = world.bodies.GetRotation(lamp.id), up = 1 - 2 * (turn.GetX() ** 2 + turn.GetZ() ** 2);
  console.log(`  the lamp leans ${((Math.acos(up) * 180) / Math.PI).toFixed(0)} degrees, the car still drives ${(car.speed * 3.6).toFixed(0)} km/h`);
  assert.ok(up < 0.5 && car.speed > 8 && car.up.y > 0.95);
  car.dispose();
  lamp.moved = 1;
  assert.equal(bodies.mend(30, [{ x, z }]).length, 0, "it stood up in front of somebody");
  assert.deepEqual(bodies.mend(30, [{ x: 0, z: 0 }]), [lamp]);
  assert.ok(Math.abs(world.bodies.GetRotation(lamp.id).GetX()) < 0.01);
});
