import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GAITS, MOVE_OF, STROLL, gaitMix } from "../src/game/animal/real/gaits.ts";

const SIZE = { cat: 1, dog: 1.3 };
const models = Object.fromEntries(["cat", "dog"].map((kind) => {
  const data = readFileSync(new URL(`../public/models/paws/${kind}.glb`, import.meta.url));
  return [kind, JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString()).extras];
}));
const mostOf = (kind, metres) => {
  const mix = gaitMix(kind, metres / SIZE[kind], {});
  assert.ok(Math.abs(GAITS.reduce((sum, gait) => sum + mix[gait], 0) - 1) < 1e-9);
  return GAITS.reduce((best, gait) => (mix[gait] > mix[best] ? gait : best));
};

test("it walks when it strolls, trots when it hurries and gallops when it runs", () => {
  for (const kind of ["cat", "dog"]) {
    assert.equal(mostOf(kind, 0), "stand");
    assert.equal(mostOf(kind, STROLL[kind] * 0.35), "amble");
    // At the speeds that people keep there is one gait and not a bit of two
    assert.ok(gaitMix(kind, STROLL[kind] / SIZE[kind], {}).walk > 0.99, `${kind} strolls`);
    assert.ok(gaitMix(kind, 5.6 / SIZE[kind], {}).run > 0.99, `${kind} runs`);
    assert.equal(mostOf(kind, 2.3 * SIZE[kind]), "trot");
  }
});

test("paws land in the order of real animals", () => {
  for (const kind of ["cat", "dog"]) {
    const order = (gait) => Object.entries(models[kind].moves[gait].steps).sort((a, b) => a[1][0] - b[1][0]).map(([leg]) => leg);
    for (const gait of ["amble", "walk"]) {
      assert.deepEqual(order(gait), ["hindL", "frontL", "hindR", "frontR"]);
      for (const [, down] of Object.values(models[kind].moves[gait].steps)) assert.ok(down > 0.5, "walking, each paw is down for more than half of the time");
    }
    const { trot, run } = models[kind].moves;
    assert.ok(Math.abs(trot.steps.hindL[0] - trot.steps.frontR[0]) < 0.05, "trotting, two paws across land together");
    assert.ok(Object.values(run.steps).every(([, down]) => down < 0.3), "galloping, it is in the air a lot");
  }
});

test("the models have every move and every bone that the game asks for", () => {
  for (const kind of ["cat", "dog"]) {
    const { moves, joints } = models[kind];
    for (const name of [...GAITS, ...Object.values(MOVE_OF).filter(Boolean), "swim", "rise", "fall"]) assert.ok(moves[name], `${kind} ${name}`);
    for (const bone of ["head", "neck", "jaw", "earL", "earR", "chest", "tail0", "tail6"]) assert.ok(joints.some(({ name }) => name === bone), `${kind} ${bone}`);
  }
});

test("every point of the skin knows its hair", () => {
  for (const kind of ["cat", "dog"]) {
    const data = readFileSync(new URL(`../public/models/paws/${kind}.glb`, import.meta.url));
    const { accessors, meshes } = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
    const hair = readFileSync(new URL(`../public/models/paws/${kind}-fur.bin`, import.meta.url));
    // Built from another version of the model, it would grow in the wrong places
    assert.equal(hair.length, accessors[meshes[0].primitives[0].attributes.POSITION].count * 8, `${kind}: run models/paws/fur.py after build.py`);
  }
});
