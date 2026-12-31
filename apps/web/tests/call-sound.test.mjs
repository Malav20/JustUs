// During a call on an iPhone or iPad no Web Audio may run without need: Safari then breaks up the
// call's sound, and what is played goes past the part that takes the echo away.

import test from "node:test";
import assert from "node:assert/strict";
import { isSafariEngine, toWav } from "../src/game/sound-clips.ts";
import { EchoWatch } from "../src/call/echo-watch.ts";
import { Voices } from "../src/call/voices.ts";

const contexts = [];
const node = () => { const self = { connect: (to) => to, disconnect() {}, gain: { value: 1, setTargetAtTime(value) { self.gain.value = value; } }, ...Object.fromEntries(["threshold", "knee", "ratio", "attack", "release"].map((name) => [name, { value: 0 }])) }; return self; };
class FakeContext {
  state = "suspended"; currentTime = 0; destination = node();
  constructor() { contexts.push(this); }
  change(state) { this.state = state; this.onstatechange?.(); }
  async resume() { this.change("running"); }
  async suspend() { this.change("suspended"); }
  createGain = node; createDynamicsCompressor = node; createMediaStreamSource = node;
}
globalThis.window = { AudioContext: FakeContext };
globalThis.MediaStream = class {};
globalThis.document = { body: { appendChild() {} }, createElement: () => ({ matches: () => true, volume: 1 }) };
const settle = () => new Promise((done) => setTimeout(done, 5));

async function iPhone() {
  contexts.length = 0;
  const voices = new Voices(true), element = { muted: false, volume: 1, remove() {} };
  await settle();
  voices.unlock();
  voices.play("her", { attach: () => element, detach() {}, mediaStreamTrack: {} });
  await settle();
  return { voices, element };
}

test("on an iPhone the voice plays directly, and Web Audio rests, also after more taps", async () => {
  const { voices, element } = await iPhone();
  assert.equal(element.muted, false);
  assert.equal(contexts[0].state, "suspended");
  let starts = 0;
  contexts[0].resume = async () => { starts++; };
  voices.unlock();
  assert.equal(starts, 0);
});

test("only another volume brings Web Audio in, and the voice never plays twice", async () => {
  const { voices, element } = await iPhone();
  voices.setLevel(0.5);
  await settle();
  assert.equal(contexts[0].state, "running");
  assert.equal(element.muted, true);
  assert.equal(voices.all.get("her").gain.gain.value, 0.5);
  voices.setLevel(1);
  await settle();
  assert.equal(contexts[0].state, "suspended");
  assert.equal(element.muted, false);
  assert.equal(voices.all.get("her").gain, null);
});

test("while an echo comes back, an iPhone is silent instead of starting Web Audio", async () => {
  const { voices, element } = await iPhone();
  voices.duck("her", true);
  assert.equal(element.muted, true);
  assert.equal(contexts[0].state, "suspended");
  voices.duck("her", false);
  assert.equal(element.muted, false);
});

test("a plain echo is noticed within seven seconds", () => {
  const watch = new EchoWatch(), said = Array.from({ length: 80 }, (_, i) => 0.02 + 0.1 * Math.abs(Math.sin(i * 1.7) * Math.sin(i * 0.61)));
  const at = said.findIndex((level, i) => { watch.add(level, (said[i - 3] ?? 0) * 0.3); return i % 5 === 0 && watch.check(); });
  assert.ok(at > 0 && at <= 70, `after ${at / 10} s`);
});

test("knows Safari's engine under every name", () => {
  const apple = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  assert.ok(isSafariEngine(`${apple} Version/19.0 Mobile/15E148 Safari/604.1`));
  assert.ok(isSafariEngine(`${apple} CriOS/140.0 Mobile/15E148 Safari/604.1`));
  assert.ok(isSafariEngine(apple)); // inside our app
  assert.ok(!isSafariEngine("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36"));
  assert.ok(!isSafariEngine("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36"));
});

test("a recording is a proper WAV file and never wraps around", () => {
  const view = new DataView(toWav(new Float32Array([0, 1.7, -1.7]), 32000));
  assert.equal(view.byteLength, 50);
  assert.equal(view.getUint32(24, true), 32000);
  assert.deepEqual([44, 46, 48].map((at) => view.getInt16(at, true)), [0, 32767, -32767]);
});
