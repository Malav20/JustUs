import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PHOTO_METRES, PHOTO_PIXELS, SEEN_FROM_AFAR, sharpnessOf } from "../src/game/world/textures/sizes.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));

/** Width and height, from the first bytes of a lossy webp. */
function sizeOf(name) {
  const file = read(`public/models/world/${name}.webp`);
  assert.equal(file.toString("latin1", 12, 16), "VP8 ", `${name} is not a plain webp`);
  return [file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff];
}

const names = Object.keys(PHOTO_METRES);

test("the pictures have one square for each photo of the ground and the walls", () => {
  for (const [end, side] of [["", PHOTO_PIXELS], ["-small", PHOTO_PIXELS / 2]]) {
    assert.deepEqual(sizeOf(`traits${end}`), [side, side * names.length]);
    for (const name of ["skins", "bumps"]) assert.deepEqual(sizeOf(`${name}${end}`), [side, side * (names.length - 2)]);
  }
});

test("the ground, the photos and traits.py agree on the order", () => {
  const listed = read("src/game/world/real/land.ts").toString().match(/export const SKIN = \{(.*?)\}/)[1];
  const order = [...listed.matchAll(/(\w+): (\d)/g)].map(([, name, i]) => (assert.equal(names[i], name), name));
  assert.deepEqual([...order, "paving", "strand"], names);
  const python = read("models/world/traits.py").toString();
  const inPython = (list) => [...python.match(new RegExp(`^${list} = \\[(.*?)\\]`, "m"))[1].matchAll(/"(\w+)"/g)].map(([, name]) => name);
  assert.deepEqual(inPython("SKINS"), [...read("models/world/ground.py").toString().matchAll(/^ {4}\("(\w+)", /gm)].map(([, name]) => name));
  assert.equal(inPython("SKINS").length + inPython("MORE").length, names.length);
});

test("no photo is much sharper than the one next to it", () => {
  for (const name of names) {
    const wanted = SEEN_FROM_AFAR.includes(name) ? 256 : 512;
    const sharpness = sharpnessOf(name);
    assert.ok(sharpness > wanted * 0.8 && sharpness < wanted * 1.25, `${name}: ${sharpness.toFixed(0)} pixels to a metre`);
  }
});
