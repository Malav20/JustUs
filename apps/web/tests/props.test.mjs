import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));

const file = read("public/models/world/props.glb");
const model = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12)));
const triangles = new Map(model.nodes.filter(({ mesh }) => mesh !== undefined).map(({ name, mesh }) => {
  const { indices } = model.meshes[mesh].primitives[0];
  return [name, model.accessors[indices].count / 3];
}));
const names = [...read("src/game/world/real/props-list.ts").toString().match(/export type PropName = (.*?);/)[1].matchAll(/"(\w+)"/g)].map(([, name]) => name);

test("every baked prop has three levels, each much simpler than the one before", () => {
  assert.ok(names.length > 0);
  assert.equal(triangles.size, names.length * 3);
  for (const name of names) {
    const [near, middle, far] = [0, 1, 2].map((level) => triangles.get(name + level));
    assert.ok(near <= 3000 && middle <= near * 0.5 && far <= middle * 0.5 && far > 0, `${name}: ${near}, ${middle}, ${far}`);
  }
});

test("every point of a prop knows its place on the picture and what it is made of", () => {
  for (const { name, primitives } of model.meshes) {
    const { POSITION, TEXCOORD_0, TEXCOORD_1, COLOR_0, _STUFF } = primitives[0].attributes;
    for (const accessor of [POSITION, TEXCOORD_0, TEXCOORD_1, COLOR_0, _STUFF]) assert.equal(model.accessors[accessor]?.count, model.accessors[POSITION].count, name);
  }
});

test("the props are quick to download", () => {
  const bytes = ["props.glb", "props.webp"].reduce((sum, name) => sum + statSync(new URL(`../public/models/world/${name}`, import.meta.url)).size, 0);
  assert.ok(bytes < 2e6, `${bytes} bytes`);
});
