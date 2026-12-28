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
