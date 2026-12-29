import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

// The browser's audio thread, as far as the engine needs it
globalThis.sampleRate = 48000;
globalThis.AudioWorkletProcessor = class { port = {}; };
let EngineVoice;
globalThis.registerProcessor = (_name, made) => { EngineVoice = made; };
await import("../public/drive/engine-voice.js");

/** A pretend recording: a pure tone that sounds once with every firing, so that its pitch tells the engine speed. */
function run(from, to, cycles = 300) {
  const marks = [0], rpm = [];
  for (let i = 0; i <= cycles; i++) {
    rpm.push(from * (to / from) ** (i / cycles));
    marks.push(marks[i] + (120 / rpm[i]) * sampleRate);
  }
  marks.pop();
  const sound = new Float32Array(Math.ceil(marks[cycles]) + 4);
  for (let i = 0; i < cycles; i++) for (let at = Math.ceil(marks[i]); at < marks[i + 1]; at++) sound[at] = 0.5 * Math.sin((2 * Math.PI * 6 * (at - marks[i])) / (marks[i + 1] - marks[i]));
  return { sound, marks: Float32Array.from(marks), rpm: Float32Array.from(rpm) };
}
const start = () => new EngineVoice({ processorOptions: { pull: run(750, 7200), coast: run(7000, 750) } });

function listen(voice, seconds, wanted) {
  const heard = [];
  for (let i = 0; i < (seconds * sampleRate) / 128; i++) {
    voice.port.onmessage({ data: { redline: 7200, idle: 750, boost: 0, isFar: false, ...wanted(i / (seconds * sampleRate / 128)) } });
    const sides = [new Float32Array(128), new Float32Array(128)];
    voice.process([], [sides]);
    heard.push(...sides[0]);
  }
  return heard;
}
const loud = (sound) => Math.sqrt(sound.reduce((sum, x) => sum + x * x, 0) / sound.length);
/** Six firings in two turns, so rpm / 20 tones a second. */
const pitch = (sound) => sound.filter((x, i) => i && x >= 0 && sound[i - 1] < 0).length / (sound.length / sampleRate) * 20;

test("the pitch follows the engine speed, on the gas and off it, and beyond what was recorded", () => {
  for (const gas of [0, 1]) for (const rpm of [760, 1800, 4200, 6900, 7130]) {
    const voice = start();
    listen(voice, 0.3, () => ({ rpm, gas }));
    const heard = pitch(listen(voice, 1.5, () => ({ rpm, gas })));
    assert.ok(Math.abs(heard / rpm - 1) < 0.02, `${rpm} rpm with gas ${gas} sounds like ${heard.toFixed(0)}`);
  }
});

test("no clicks and no gaps, not even when a gear changes", () => {
  const voice = start();
  listen(voice, 0.3, () => ({ rpm: 3000, gas: 1 }));
  const sound = [
    ...listen(voice, 1, (t) => ({ rpm: 3000 + 4000 * t, gas: 1 })),
    ...listen(voice, 0.1, (t) => ({ rpm: 7000 - 2200 * t, gas: 0.1 })),
    ...listen(voice, 1, (t) => ({ rpm: 4800 + 1000 * t, gas: 1 })),
  ];
  const steepest = 2 * Math.PI * (7000 / 20) / sampleRate * 0.5;
  assert.ok(sound.every((x, i) => !i || Math.abs(x - sound[i - 1]) < steepest * 1.5), "a click");
  for (let i = 0; i + 960 < sound.length; i += 960) assert.ok(loud(sound.slice(i, i + 960)) > 0.12, `a gap at ${(i / sampleRate).toFixed(2)} s`);
});

test("it is quieter off the gas at speed, cuts out at the limit, and rests when far away", () => {
  const at = (rpm, gas) => {
    const voice = start();
    listen(voice, 0.3, () => ({ rpm, gas }));
    return loud(listen(voice, 0.5, () => ({ rpm, gas })));
  };
  assert.ok(at(5000, 0) < at(5000, 1) * 0.7);
  assert.ok(at(7190, 1) < at(7000, 1) * 0.9);
  const voice = start();
  assert.ok(listen(voice, 0.1, () => ({ rpm: 3000, gas: 1, isFar: true })).every((x) => x === 0));
  voice.port.onmessage({ data: "stop" });
  assert.equal(voice.process([], [[new Float32Array(128)]]), false);
});

test("the recordings of both cars are there and cover every engine speed", () => {
  const folder = new URL("../public/drive/sound/", import.meta.url);
  const { cars } = JSON.parse(readFileSync(new URL("marks.json", folder)));
  for (const car of ["porsche", "bmw"]) for (const load of ["pull", "coast"]) {
    const { file, marks, rpm } = cars[car][load];
    assert.ok(existsSync(new URL(file, folder)), file);
    assert.equal(marks.length, rpm.length);
    assert.ok(marks.every((mark, i) => !i || mark > marks[i - 1]), "cycles go forward");
    const way = Math.sign(rpm.at(-1) - rpm[0]);
    assert.ok(rpm.every((speed, i) => !i || (speed - rpm[i - 1]) * way >= 0), "speeds go one way");
    assert.ok(Math.min(...rpm) < 760 && Math.max(...rpm) > 6500);
  }
});
