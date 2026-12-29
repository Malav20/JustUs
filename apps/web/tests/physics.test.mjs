import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import * as RAPIER from "@dimforge/rapier3d-compat";
import { Physics } from "../src/game/physics/physics.ts";
import { MATERIALS, groundAt, underPaws } from "../src/game/rules/materials.ts";
import { Solids, box } from "../src/game/rules/solids.ts";
import { PLACES, groundHeight } from "../src/game/rules/terrain.ts";

const SQUARE = { x: PLACES.village.x, z: PLACES.village.z }; // level
let physics, solids;
const run = (seconds, each = () => {}) => { for (let t = 0; t < seconds; t += 1 / 60) { each(t); physics.step(1 / 60); } };
before(() => RAPIER.init());
test.beforeEach(() => { solids = new Solids(); physics = new Physics(RAPIER, solids); });
test.afterEach(() => physics.dispose());

test("things come to rest exactly on the ground that is drawn", () => {
  for (const [x, z] of [[SQUARE.x, SQUARE.z], [-7, 21], [20, 60], [-30, 70]]) {
    const ball = physics.add({ kind: "ball", radius: 0.2 }, "straw", x, groundHeight(x, z) + 1, z);
    run(4);
    const at = ball.body.translation();
    assert.ok(Math.abs(at.y - 0.2 - groundHeight(at.x, at.z)) < 0.06, `${x} ${z}: ${at.y - 0.2} on ${groundHeight(at.x, at.z)}`);
  }
});

test("a rubber ball bounces higher than a crate", () => {
  const highest = (shape, material) => {
    const thing = physics.add(shape, material, SQUARE.x, groundHeight(SQUARE.x, SQUARE.z) + 3, SQUARE.z);
    let hasLanded = false, top = 0;
    run(2.5, () => { const y = thing.body.translation().y - groundHeight(SQUARE.x, SQUARE.z); if (y < 0.4) hasLanded = true; if (hasLanded) top = Math.max(top, y); });
    physics.remove(thing);
    return top;
  };
  const ball = highest({ kind: "ball", radius: 0.3 }, "rubber"), crate = highest({ kind: "box", width: 0.6, height: 0.6, depth: 0.6 }, "wood");
  assert.ok(ball > crate + 0.3, `${ball} ${crate}`);
});

test("round things stay where they lie on a gentle slope, and roll down a steep one", () => {
  const gone = (x, z) => {
    const ball = physics.add({ kind: "ball", radius: 0.3 }, "rubber", x, groundHeight(x, z) + 0.31, z);
    run(5);
    const at = ball.body.translation();
    return Math.hypot(at.x - x, at.z - z);
  };
  assert.ok(gone(47, 66.5) < 0.5);
  assert.ok(gone(50, -36) > 4);
});

test("wood floats and stone sinks", () => {
  const [x, z] = [PLACES.pier.x + 14, PLACES.pier.z + 30];
  assert.ok(groundHeight(x, z) < -2, "deep enough");
  const crate = physics.add({ kind: "box", width: 0.6, height: 0.6, depth: 0.6 }, "wood", x, 1, z);
  const stone = physics.add({ kind: "ball", radius: 0.25 }, "rock", x + 3, 1, z);
  run(8);
  assert.ok(Math.abs(crate.body.translation().y) < 0.4, String(crate.body.translation().y));
  assert.ok(stone.body.translation().y < -1.5, String(stone.body.translation().y));
});

test("nothing goes through a wall, and a wall that is taken away is gone", () => {
  const floor = groundHeight(SQUARE.x, SQUARE.z);
  const wall = box(SQUARE.x + 2, SQUARE.z, 0.3, 6, floor - 1, floor + 3);
  solids.add(wall);
  const ball = physics.add({ kind: "ball", radius: 0.3 }, "rubber", SQUARE.x, floor + 0.3, SQUARE.z);
  ball.body.setLinvel({ x: 12, y: 0, z: 0 }, true);
  run(1);
  assert.ok(ball.body.translation().x < SQUARE.x + 2);
  solids.remove(wall);
  run(0.5);
  ball.body.setTranslation({ x: SQUARE.x, y: floor + 0.3, z: SQUARE.z }, true);
  ball.body.setLinvel({ x: 12, y: 0, z: 0 }, true);
  run(1);
  assert.ok(ball.body.translation().x > SQUARE.x + 2.5);
});

test("an animal pushes a crate, and a heavy one slows it down more", () => {
  const floor = groundHeight(SQUARE.x, SQUARE.z);
  const walk = (material) => {
    const crate = physics.add({ kind: "box", width: 0.6, height: 0.6, depth: 0.6 }, material, SQUARE.x + 1.2, floor + 0.3, SQUARE.z);
    let ease = 1;
    physics.moveAnimal("me", SQUARE.x - 5, floor, SQUARE.z, Math.PI / 2, 1);
    physics.step(1 / 60);
    run(2, (t) => { physics.moveAnimal("me", SQUARE.x - 0.5 + t, floor, SQUARE.z, Math.PI / 2, 1); ease = Math.min(ease, physics.meet("me", Math.PI / 2).ease); });
    const moved = crate.body.translation().x - SQUARE.x - 1.2;
    physics.remove(crate);
    return { moved, ease };
  };
  const wood = walk("wood"), stone = walk("rock");
  assert.ok(wood.moved > 0.3, String(wood.moved));
  assert.ok(stone.ease < wood.ease && wood.ease < 0.9, `${stone.ease} ${wood.ease}`);
});

test("you can stand on a crate, but not on thin air", () => {
  const floor = groundHeight(SQUARE.x, SQUARE.z);
  physics.add({ kind: "box", width: 0.7, height: 0.6, depth: 0.7 }, "wood", SQUARE.x, floor + 0.3, SQUARE.z);
  run(1);
  assert.ok(Math.abs(physics.floorAt(SQUARE.x, SQUARE.z, floor + 0.7) - floor - 0.6) < 0.05);
  assert.equal(physics.floorAt(SQUARE.x, SQUARE.z, floor), -Infinity);
  assert.equal(physics.floorAt(SQUARE.x + 3, SQUARE.z, floor + 0.7), -Infinity);
});

test("the ground is what it looks like", () => {
  assert.ok(["sand", "wetSand"].includes(groundAt(PLACES.beach.x, PLACES.beach.z)));
  assert.equal(groundAt(24, -18), "gravel");
  assert.equal(groundAt(PLACES.meadow.x + 6, PLACES.meadow.z + 8, 1), "snow");
  assert.ok(underPaws(PLACES.beach.x, groundHeight(PLACES.beach.x, PLACES.beach.z), PLACES.beach.z).pace < 1);
  for (const [id, m] of Object.entries(MATERIALS)) for (const [key, value] of Object.entries(m)) assert.ok(Number.isFinite(value) && value >= 0, `${id} ${key}`);
});
after(() => {});
