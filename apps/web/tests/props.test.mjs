import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import ts from "typescript";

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

test("without its picture, a prop is built in code at the very same place", () => {
  const stubs = {
    three: THREE,
    "../rules/random": { randomFrom: () => () => 0.5 },
    "./real/mode": { weathered: (color) => color },
    "./real/props-list": { CAP_LIGHT: 2 },
  };
  const code = ts.transpileModule(read("src/game/world/builder.ts").toString(), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const made = { exports: {} };
  new Function("require", "module", "exports", code)((path) => stubs[path] ?? {}, made, made.exports);
  let drawn;
  const [built, bumped] = [null, { hasProps: true, prop: (_, matrix) => { drawn = new THREE.Vector3().setFromMatrixPosition(matrix); } }].map((masons) => {
    const builder = new made.exports.Builder({}, masons);
    let place;
    builder.at(10, 2, -4, 0.7, () => builder.prop("cap", 1, 3, 2, [1, 1, 1], "#ffffff", () => { place = builder.world(0, 0, 0); }));
    return place;
  });
  assert.ok(built.y === 5 && built.distanceTo(drawn) < 1e-9, "built in code where the baked one is drawn");
  assert.ok(bumped.distanceTo(drawn) < 1e-9, "bumped into where it is drawn");
});
