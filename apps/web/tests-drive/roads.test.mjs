import assert from "node:assert/strict";
import test from "node:test";
import { Ground } from "../src/drive/rules/ground.ts";
import { PROVING_GROUND } from "../src/drive/rules/places.ts";
import { Road } from "../src/drive/rules/roads.ts";

const ground = new Ground(PROVING_GROUND);
const [course] = ground.roads;

test("the course is about two kilometres and never tighter than a car can turn", () => {
  assert.ok(course.length > 1800 && course.length < 2600, `${course.length}`);
  assert.ok(Math.max(...course.curve.map(Math.abs)) < 1 / 22, `radius ${1 / Math.max(...course.curve.map(Math.abs))}`);
});

test("a place on the road is found again, with its side", () => {
  for (let along = 5; along < course.length; along += 37.3) {
    for (const across of [-5, -1, 0.5, 4]) {
      const { x, z, y } = course.at(along, across);
      const spot = course.find(x, z);
      assert.ok(Math.abs(spot.along - along) < 0.6, `${along}: ${spot.along}`);
      assert.ok(Math.abs(spot.across - across) < 0.1, `${across}: ${spot.across}`);
      assert.ok(Math.abs(spot.height - y) < 0.05);
    }
  }
});

test("heading 0 goes to +z, and right is -x", () => {
  const road = new Road({ id: "a", kind: "street", isClosed: false, width: 8, points: [{ x: 0, z: 0 }, { x: 0, z: 50 }, { x: 0, z: 100 }] });
  const at = road.at(50, 2);
  assert.ok(Math.abs(at.heading) < 1e-6 && Math.abs(at.x + 2) < 1e-6 && Math.abs(at.z - 50) < 1e-6);
  assert.equal(road.find(0, -5), null, "past its start there is no road");
  assert.equal(road.find(0, 105), null);
});

test("bends lean inwards: the outside is higher", () => {
  for (let i = 0; i < course.count; i++) if (Math.abs(course.curve[i]) > 1 / 80) assert.ok(course.bank[i] * course.curve[i] > 0);
});

test("the land has no steps: neither at the edge of the road nor beside it", () => {
  for (let i = 0; i < course.count; i += 12) {
    const along = i * course.spacing;
    let before = null;
    for (let across = -45; across <= 45; across += 0.1) {
      const { x, z } = course.at(along, across);
      const height = ground.heightAt(x, z);
      if (before !== null) assert.ok(Math.abs(height - before) < 0.16, `${along} ${across}: ${height - before}`);
      before = height;
    }
  }
});

test("on the road the land is as high as the road", () => {
  for (let along = 0; along < course.length; along += 11) for (const across of [-5.5, 0, 5.5]) {
    const { x, y, z } = course.at(along, across);
    assert.ok(Math.abs(ground.heightAt(x, z) - y) < 0.12, `${along}: ${ground.heightAt(x, z) - y}`);
  }
});

test("each place has its surface", () => {
  assert.equal(ground.surfaceAt(0, 0).id, "asphalt"); // the open area
  assert.equal(ground.surfaceAt(0, -100).id, "asphalt"); // the straight
  assert.equal(ground.surfaceAt(0, -78).id, "grass");
  const i = course.curve.findIndex((curve) => curve < -1 / 60); // a right-hand bend: gravel is on the left
  const { x, z } = course.at((i + 5) * course.spacing, -(course.half[i] + 8));
  assert.equal(ground.surfaceAt(x, z).id, "gravel");
  const inside = course.at((i + 5) * course.spacing, course.half[i] + 0.5);
  assert.equal(ground.surfaceAt(inside.x, inside.z).id, "kerb");
});

test("the starts are paved and apart", () => {
  const { starts } = PROVING_GROUND;
  starts.forEach((a, i) => {
    assert.equal(ground.surfaceAt(a.x, a.z).id, "asphalt");
    starts.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 3));
  });
});
