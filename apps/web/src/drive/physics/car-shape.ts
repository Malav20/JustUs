// What of a car can hit something.

import type Jolt from "jolt-physics/wasm";
import type { CarSpec } from "../rules/cars.ts";
import type { PhysicsWorld } from "./world.ts";

/** The outline of a car for crashes, with its weight where it is in the real one. Smooth all
 * round, so that it glides along walls. The lower edge is high enough for kerbs. */
export function carShape({ kit }: PhysicsWorld, { width, length, height, wheelbase, frontOverhang, massHeight, frontWeight }: CarSpec): Jolt.Shape {
  const nose = wheelbase / 2 + frontOverhang, tail = nose - length, half = width / 2 - 0.02;
  const hull = new kit.ConvexHullShapeSettings();
  const corner = new kit.Vec3(0, 0, 0);
  const add = (x: number, y: number, z: number) => [-1, 1].forEach((side) => { corner.Set(side * x, y, z); hull.mPoints.push_back(corner); });
  add(half * 0.72, 0.2, nose - 0.06);
  add(half * 0.72, 0.62, nose - 0.1);
  add(half, 0.2, nose - 0.55);
  add(half, 0.68, nose - 0.6);
  add(half, 0.2, tail + 0.4);
  add(half, 0.78, tail + 0.4);
  add(half * 0.78, 0.26, tail + 0.05);
  add(half * 0.78, 0.86, tail + 0.05);
  add(half * 0.62, height - 0.02, -0.05);
  add(half * 0.6, height - 0.05, -0.8);
  const made = hull.Create();
  if (made.HasError()) throw new Error("The car's shape could not be made");
  const shape = made.Get();
  const now = shape.GetCenterOfMass();
  corner.Set(-now.GetX(), massHeight - now.GetY(), (frontWeight - 0.5) * wheelbase - now.GetZ());
  const settings = new kit.OffsetCenterOfMassShapeSettings(corner, hull);
  const shifted = settings.Create().Get();
  shifted.AddRef();
  kit.destroy(settings);
  kit.destroy(corner);
  return shifted;
}
