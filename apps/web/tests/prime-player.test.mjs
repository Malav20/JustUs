import test, { beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { load } from "./load.mjs";
import { FakePrimeVideo } from "./fake-prime.mjs";

let player, prime, events;

async function pass(ms) {
  for (let i = 0; i < ms; i += 50) {
    mock.timers.tick(50);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  player = new FakePrimeVideo();
  prime = load(["prime-player.js"], `{ isPlayerReady, primeGoTo, watchPrimePlayer, isPlaying: () => primeSeekWasPlaying ?? !findVideoElement().paused,
    get isSynced() { return isSynced; }, set isSomeoneToAsk(v) { isSomeoneToAsk = v; } }`, {
    globals: { window: { location: { hostname: "www.primevideo.com" } }, findVideoElement: () => player, player },
    setup: "let isSyncActionInProgress = false, lastUserActionTime = 0, isSynced = true, isMyAd = false, isSomeoneToAsk = false; const isInParty = () => true, isNobodyToAsk = () => !isSomeoneToAsk, requestPartyState = () => {}, getPrimeStores = () => player.stores, isTrailer = (stores) => stores?.isTrailer === true;",
  });
  events = [];
  prime.watchPrimePlayer(player, () => false, {
    play: () => events.push("play"),
    pause: () => events.push("pause"),
    seeked: () => events.push("seeked"),
  });
});
afterEach(() => mock.timers.reset());

test("ends up playing at the new position after a remote play", async () => {
  prime.primeGoTo(30, true);
  await pass(6000);
  assert.equal(player.paused, false);
  assert.ok(player.currentTime >= 30);
});

test("keeps trying when Prime cancels the first play", async () => {
  player.currentTime = 30; // a paused seek is still under way
  prime.primeGoTo(null, true);
  await pass(6000);
  assert.equal(player.paused, false);
});

test("lets a remote pause win over a play that is still running", async () => {
  prime.primeGoTo(30, true);
  await pass(350);
  prime.primeGoTo(31, false);
  await pass(6000);
  assert.equal(player.paused, true);
  assert.equal(player.currentTime, 31);
});

test("reports a jump by the user as one seek, and stays 'playing' meanwhile", async () => {
  await player.play();
  events.length = 0;
  player.currentTime = 50;
  assert.equal(prime.isPlaying(), true);
  await pass(2000);
  assert.deepEqual(events, ["seeked"]);
});

test("still reports real plays and pauses, and a pause made during a jump", async () => {
  await player.play();
  player.pause();
  assert.deepEqual(events, ["play", "pause"]);
  await player.play();
  events.length = 0;
  player.currentTime = 60;
  await pass(300);
  player.pause();
  await pass(2000);
  assert.deepEqual(events, ["seeked", "pause"]);
});

test("is not ready until a movie is open", () => {
  assert.equal(prime.isPlayerReady(), true);
  player.readyState = 0;
  assert.equal(prime.isPlayerReady(), false);
});

test("a movie that opens while there is someone to ask doesn't count as the party's place", () => {
  prime.isSomeoneToAsk = true;
  player.dispatchEvent(new Event("loadstart"));
  assert.equal(prime.isSynced, false);
  prime.isSomeoneToAsk = false;
  player.dispatchEvent(new Event("loadstart"));
  assert.equal(prime.isSynced, true);
});
