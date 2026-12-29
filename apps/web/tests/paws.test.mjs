import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { reachFor } from "../src/game/animal/real/reach.ts";
import { THINGS, THING_KINDS } from "../src/game/rules/things.ts";
import { groundHeight, steepness } from "../src/game/rules/terrain.ts";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** A hind leg: hip, knee in front, and the paw. */
function leg() {
  const hip = V(0.05, 0.42, -0.25), bend = V(0.09, 0.26, -0.165), paw = V(0.09, 0.145, -0.293);
  return { hip, bend, paw, upper: new THREE.Quaternion(), lower: new THREE.Quaternion(), long: bend.clone().sub(hip), short: paw.clone().sub(bend) };
}

test("a leg reaches the ground wherever it can, with bones as long as before", () => {
  for (const off of [V(0, 0.08, 0), V(0, -0.03, 0), V(0.03, 0.05, 0.06), V(0, 0, 0)]) {
    const l = leg(), goal = l.paw.clone().add(off);
    reachFor(goal, l.hip, l.bend, l.paw, l.upper, l.lower);
    assert.ok(l.paw.distanceTo(goal) < 1e-4, `${off.toArray()}: ${l.paw.distanceTo(goal)}`);
    // The turned bones end where the joints are said to be
    assert.ok(l.hip.clone().add(l.long.clone().applyQuaternion(l.upper)).distanceTo(l.bend) < 1e-4);
    assert.ok(l.bend.clone().add(l.short.clone().applyQuaternion(l.lower)).distanceTo(l.paw) < 1e-4);
    assert.ok(l.bend.z > l.hip.z, "the knee stays in front");
  }
});

test("a leg that is too short stretches as far as it goes", () => {
  const l = leg(), long = l.long.length() + l.short.length();
  reachFor(l.paw.clone().add(V(0, -1, 0)), l.hip, l.bend, l.paw, l.upper, l.lower);
  assert.ok(Math.abs(l.paw.distanceTo(l.hip) - long) < 0.002);
  assert.ok([...l.upper.toArray(), ...l.lower.toArray()].every(Number.isFinite));
});

test("loose things lie on dry, level ground, and not in each other", () => {
  const wide = ({ shape }) => (shape.kind === "box" ? Math.max(shape.width, shape.depth) / 2 : shape.kind === "tube" ? shape.radius : shape.radius);
  assert.equal(new Set(THINGS.map(({ id }) => id)).size, THINGS.length);
  for (const a of THINGS) {
    assert.ok(/^[a-z0-9-]{1,30}$/.test(a.id));
    assert.ok(groundHeight(a.x, a.z) > 0.3, `${a.id} is in the water: ${groundHeight(a.x, a.z)}`);
    assert.ok(steepness(a.x, a.z) < 0.3, `${a.id} is on a slope: ${steepness(a.x, a.z)}`);
    for (const b of THINGS) if (a !== b && !a.up && !b.up) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > (wide(THING_KINDS[a.look]) + wide(THING_KINDS[b.look])) * 0.95, `${a.id} is in ${b.id}`);
  }
});
