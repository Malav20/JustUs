// A test track without a browser: flat asphalt, a car, and a driver who does what the test says.
import initJolt from "jolt-physics/wasm-compat";
import { CARS } from "../src/drive/rules/cars.ts";
import { CarBody } from "../src/drive/physics/car.ts";
import { SURFACES } from "../src/drive/rules/surfaces.ts";
import { PhysicsWorld, STEP } from "../src/drive/physics/world.ts";

const kit = await initJolt();
// One world for all tests, as each takes a lot of memory
const world = new PhysicsWorld(kit);
world.addBox({ x: 20000, y: 2, z: 20000 }, { x: 0, y: -1, z: 0 });
let last = null;

/** Another world in the same engine, for a test with a real place. */
export const makeWorld = () => new PhysicsWorld(kit);

export function track(id, { wetness = 0, surface = SURFACES.asphalt } = {}) {
  last?.dispose();
  world.wetness = wetness;
  world.surfaceAt = () => surface;
  const car = last = new CarBody(world, CARS[id], { x: 0, y: 0.02, z: 0 });
  const run = (seconds, drive = () => {}, until = () => false) => {
    for (let t = 0; t < seconds; t += STEP) {
      drive(car.controls, car, t);
      world.step();
      if (until(car, t)) return t + STEP;
    }
    return seconds;
  };
  run(1.5); // settles on its springs
  return { world, car, run };
}

/** Follows the middle of the road, or the line that racers take, and brakes before bends. */
export function follow(course, car, most, { grip = 7, isOnLine = false } = {}) {
  const { x, z } = car.position;
  const spot = course.find(x, z);
  if (!spot) return null;
  const speed = Math.max(3, car.speed);
  const to = spot.along + 5 + speed * 0.55, aim = course.at(to, isOnLine ? course.lineAt(to) * 0.8 : 0);
  const wanted = Math.atan2(aim.x - x, aim.z - z), heading = Math.atan2(car.ahead.x, car.ahead.z);
  const off = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
  let limit = most;
  for (let far = 0; far < 130; far += 6) {
    const i = course.step(Math.round((spot.along + far) / course.spacing), 0);
    const inBend = Math.sqrt(grip / Math.max(1e-4, Math.abs(course.curve[i])));
    limit = Math.min(limit, Math.sqrt(inBend ** 2 + 2 * grip * 0.85 * far));
  }
  car.controls.steer = Math.max(-1, Math.min(1, -off * 2.2));
  car.controls.gas = speed < limit ? 1 : 0;
  car.controls.brake = speed > limit + 1 ? Math.min(1, (speed - limit) / 5) : 0;
  return spot;
}
