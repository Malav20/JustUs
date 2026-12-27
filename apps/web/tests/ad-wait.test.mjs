import test, { beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { makeParty, from, M1, M2 } from "./fake-party.mjs";

let sync, player;
beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  ({ sync, player } = makeParty());
});
afterEach(() => mock.timers.reset());

/** Lets time pass, with the regular check running. */
async function pass(ms) {
  for (let i = 0; i < ms; i += 200) {
    mock.timers.tick(200);
    await new Promise((resolve) => setImmediate(resolve));
    sync.checkAds();
  }
}
const without = (id, time, isPlaying) => { const { time: _t, isPlaying: _p, ...rest } = from(id, time, isPlaying); return rest; };

test("waits while someone else has an ad, then goes on with them", async () => {
  sync.handleAdStart(from("last", 100));
  assert.deepEqual([player.isPlaying, player.waiting], [false, "Waiting for last's ad to finish"]);
  await pass(30000);
  assert.equal(player.isPlaying, false);
  sync.handleAdEnd(from("last", 100.4));
  assert.deepEqual([player.isPlaying, player.waiting, player.moves.at(-1)], [true, "", [null, true]]);
});

test("after the ad, everyone goes where the movie is on the device that had it", async () => {
  sync.handleAdStart(from("last", 100));
  await pass(1000);
  sync.handleAdEnd(from("last", 700));
  assert.deepEqual(player.moves.at(-1), [700, true]);
});

test("pressing play doesn't end the wait and isn't sent to the others", async () => {
  sync.handleAdStart(from("last", 100));
  await pass(1000);
  player.isPlaying = true;
  await pass(400);
  assert.equal(player.isPlaying, false);
  assert.deepEqual(player.sent, []);
});

test("with two ads of different length, waits for the longest", async () => {
  sync.handleAdStart(from("first", 100));
  sync.handleAdStart(from("last", 100));
  assert.equal(player.waiting, "Waiting for ads on other devices to finish");
  await pass(400);
  sync.handleAdEnd(without("first"));
  assert.deepEqual([player.isPlaying, player.waiting], [false, "Waiting for last's ad to finish"]);
  sync.handleAdEnd(from("last", 100.4));
  assert.equal(player.isPlaying, true);
});

test("this device's own ad is left alone, and the party hears when it starts and ends", async () => {
  await pass(400);
  player.isAd = true;
  await pass(200);
  assert.deepEqual(player.sent, [{ event: "AD_START", time: 100, isPlaying: true }]);
  assert.deepEqual(player.notices, ["The others wait until your ad is over"]);
  sync.handleRemoteHeartbeat(from("first", 500));
  await pass(15000);
  assert.deepEqual(player.moves, []);
  player.isAd = false;
  await pass(1000);
  assert.deepEqual(player.sent.slice(1), [{ event: "AD_END", time: 100, isPlaying: true }]);
  assert.deepEqual(player.moves, []);
});

test("an ad that starts together with someone else's isn't paused", async () => {
  player.isAd = true; // not noticed yet when the message comes in
  sync.handleAdStart(from("last", 100));
  assert.deepEqual([player.isPlaying, sync.isMyAd, player.waiting], [true, true, ""]);

  ({ sync, player } = makeParty());
  sync.handleAdStart(from("last", 100));
  player.isAd = true; // begins just as this device was paused
  await pass(200);
  assert.deepEqual([player.isPlaying, sync.isMyAd, player.waiting], [true, true, ""]);
});

test("an ad that gets in the way of a jump doesn't lose the jump", async () => {
  sync.handleRemoteSeek(from("first", 900));
  player.time = 400; // the service goes to its ad break instead
  player.isAd = true;
  await pass(1000);
  player.isAd = false;
  await pass(1000);
  assert.equal(player.time, 900);
  assert.equal(player.sent.at(-1).time, 900);
});

test("someone who joins during their own ad starts at the party's place", async () => {
  sync.isSynced = false;
  player.isAd = true;
  sync.handleStateResponse({ ...from("first", 500), to: "me" });
  assert.deepEqual([sync.isMyAd, player.moves], [true, []]);
  await pass(1000);
  player.isAd = false;
  await pass(1000);
  assert.ok(player.time >= 500 && player.time < 501);
  assert.equal(player.sent.at(-1).event, "AD_END");
  assert.ok(player.sent.at(-1).time >= 500);
});

test("a short gap between two ads doesn't end the wait", async () => {
  player.isAd = true;
  await pass(200);
  player.isAd = false;
  await pass(200);
  player.isAd = true;
  await pass(3000);
  assert.deepEqual(player.sent.map((s) => s.event), ["AD_START"]);
});

test("when this device's ad ends first, it waits for the other one", async () => {
  await pass(200);
  player.isAd = true;
  await pass(200);
  sync.handleAdStart(from("first", 100));
  assert.equal(player.isPlaying, true); // its own ad keeps running
  player.isAd = false;
  await pass(1000);
  assert.deepEqual(player.sent.at(-1), { event: "AD_END" }); // no place yet: it isn't over
  assert.deepEqual([player.isPlaying, player.waiting], [false, "Waiting for first's ad to finish"]);
  sync.handleAdEnd(from("first", 100.4));
  assert.equal(player.isPlaying, true);
});

test("a pause or jump during this device's ad happens once the ad is over", async () => {
  await pass(200);
  player.isAd = true;
  await pass(200);
  sync.handleRemoteSeek(from("first", 900));
  sync.handleRemotePause(from("first", 900, false));
  assert.deepEqual(player.moves, []);
  player.isAd = false;
  await pass(1000);
  assert.deepEqual(player.moves, [[900, false]]);
  assert.deepEqual(player.sent.at(-1), { event: "AD_END", time: 900, isPlaying: false });
});

test("a pause the player makes just before its ad doesn't leave the party paused", async () => {
  sync.handleRemotePause(from("last", 100, false));
  assert.equal(player.isPlaying, false);
  sync.handleAdStart(from("last", 100, true));
  await pass(1000);
  sync.handleAdEnd(from("last", 100.4, true));
  assert.equal(player.isPlaying, true);
});

test("a paused movie stays paused after an ad on a device that has just opened it", async () => {
  player.isPlaying = false;
  sync.handleAdStart(without("last"));
  await pass(1000);
  sync.handleAdEnd(without("last"));
  assert.equal(player.isPlaying, false);
});

test("the wait ends when the person with the ad leaves, or never reports back", async () => {
  sync.handleAdStart(from("last", 100));
  await pass(1000);
  sync.members = sync.members.filter((m) => m.id !== "last");
  await pass(200);
  assert.equal(player.isPlaying, true);

  sync.handleAdStart(from("first", 100));
  await pass(5 * 60 * 1000 - 1000);
  assert.equal(player.isPlaying, false);
  await pass(2000);
  assert.equal(player.isPlaying, true);
});

test("presence alone is enough, and an older report doesn't undo a newer one", async () => {
  sync.noteAd("last", true, Date.now());
  await pass(200);
  assert.equal(player.isPlaying, false);
  sync.noteAd("last", false, Date.now() - 5000);
  await pass(200);
  assert.equal(player.isPlaying, false);
  sync.noteAd("last", false, Date.now());
  await pass(200);
  assert.equal(player.isPlaying, true);
});

test("an ad on another movie holds nobody up", () => {
  sync.members = sync.members.map((m) => (m.id === "last" ? { ...m, url: M2 } : m));
  sync.handleAdStart(from("last", 100, true, M2));
  assert.deepEqual([player.isPlaying, player.moves], [true, []]);
});

test("someone who joins during the wait gets the place, and waits too", async () => {
  sync.handleAdStart(from("last", 100));
  sync.handleRequestState({ from: "first", url: M1 });
  assert.deepEqual(player.sent.at(-1), { event: "STATE_RESPONSE", to: "first", time: 100, isPlaying: true, rate: 1 });

  ({ sync, player } = makeParty());
  sync.isSynced = false;
  sync.noteAd("last", true, Date.now());
  await pass(200);
  sync.handleStateResponse({ ...from("first", 500), to: "me" });
  assert.deepEqual([player.time > 499, player.isPlaying, sync.isPartyPlaying], [true, false, true]);
});
