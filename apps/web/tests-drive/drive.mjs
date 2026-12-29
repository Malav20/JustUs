// A test track without a browser: flat asphalt, a car, and a driver who does what the test says.
import { readFile } from "node:fs/promises";
import initJolt from "jolt-physics/wasm-compat";
import { CARS } from "../src/drive/rules/cars.ts";
import { CarBody } from "../src/drive/physics/car.ts";
import { SURFACES } from "../src/drive/rules/surfaces.ts";
import { PhysicsWorld, STEP } from "../src/drive/physics/world.ts";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { readLand } from "../src/drive/rules/land-file.ts";

const kit = await initJolt();
// One world for all tests, as each takes a lot of memory
const world = new PhysicsWorld(kit);
world.addBox({ x: 20000, y: 2, z: 20000 }, { x: 0, y: -1, z: 0 });
let last = null;

/** The land of the real world as the game loads it, which saves many seconds. */
export const bakedLand = async () => {
  const file = await readFile(new URL("../public/drive/ground/land.bin", import.meta.url));
  return readLand(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), MeshoptDecoder);
};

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

/** Follows the middle of the road, a lane beside it, or the line that racers take, and brakes before bends. */
export function follow(course, car, most, { grip = 7, isOnLine = false, lane = 0 } = {}) {
  const { x, z } = car.position;
  const spot = course.find(x, z);
  if (!spot) return null;
  const speed = Math.max(3, car.speed);
  const to = spot.along + 5 + speed * 0.55, aim = course.at(to, isOnLine ? course.lineAt(to) * 0.8 : lane);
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

/** How high the uppermost of some meshes is at a place. */
export function surfaceOf(meshes) {
  const cells = new Map(), CELL = 8, corners = (p, index, k) => [0, 1, 2].map((i) => [0, 1, 2].map((axis) => p[index[k + i] * 3 + axis]));
  for (const { positions, index } of meshes) for (let k = 0; k < index.length; k += 3) {
    const points = corners(positions, index, k), xs = points.map((c) => c[0]), zs = points.map((c) => c[2]);
    for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++) for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++) {
      const key = i * 1e5 + j;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(points);
    }
  }
  return (x, z) => {
    let best = -Infinity;
    for (const [a, b, c] of cells.get(Math.floor(x / CELL) * 1e5 + Math.floor(z / CELL)) ?? []) {
      const all = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (!all) continue;
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / all, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / all;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) best = Math.max(best, u * a[1] + v * b[1] + (1 - u - v) * c[1]);
    }
    return best;
  };
}
