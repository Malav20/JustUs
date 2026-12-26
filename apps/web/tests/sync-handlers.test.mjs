import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { load } from "./load.mjs";

const M1 = "https://www.netflix.com/watch/111";
const M2 = "https://www.netflix.com/watch/222";
let sync, player;

// This device is "me"; "first" arrived before it and "last" after it.
beforeEach(() => {
  player = { time: 100, isPlaying: true, isOpen: true, rate: 1, moves: [], sent: [], notices: [], 
    move(time, playing) { this.moves.push([time, playing]); },
    send(event, data) { this.sent.push({ event, ...data }); },
  };
  sync = load(["party-core.js", "sync-math.js", "sync-handlers.js"], `{
    handleRemotePlay, handleRemotePause, handleRemoteSeek, handleRemoteHeartbeat, handleRequestState, handleStateResponse,
    get isSynced() { return isSynced; }, set isSynced(v) { isSynced = v; }, set members(v) { members = v; }, get isBlocked() { return isSyncActionInProgress; },
  }`, {
    globals: { player },
    setup: `
      const myId = "me", IS_PRIME_SITE = false;
      let isSyncActionInProgress = false, isSynced = true, stateAskedAt = 0;
      let members = ["first", "me", "last"].map((id, since) => ({ id, since: since + 1, url: "${M1}", ready: true }));
      const isInParty = () => true, labelOf = (id) => id, movieUrl = () => "${M1}";
      const isWatching = () => player.isOpen, isVideoPlaying = () => player.isPlaying, getCurrentVideoTime = () => player.time;
      const setPlaybackRate = (rate) => { player.rate = rate; }, setWakeLock = () => {};
      const showNotice = (text) => player.notices.push(text), sendToParty = (event, data) => player.send(event, data);
      const formatTime = (t) => String(t);
      const syncPlayerTo = (time, playing) => player.move(time, playing);
    `,
  });
});
const from = (id, time, isPlaying = true, url = M1) => ({ from: id, time, isPlaying, url, sentAt: Date.now() });

test("play, pause and jumps from anyone are followed", () => {
  sync.handleRemotePause(from("last", 90, false));
  assert.deepEqual(player.moves.pop(), [90, false]);
  sync.handleRemoteSeek(from("first", 300));
  assert.deepEqual(player.moves.pop(), [300, true]);
  sync.handleRemotePlay(from("last", 100));
  assert.deepEqual(player.moves.pop(), [null, true]);
  assert.deepEqual(player.notices, ["Paused by last", "first jumped to 300", "Played by last"]);
});

test("regular corrections only come from the leader", () => {
  sync.handleRemoteHeartbeat(from("last", 50));
  assert.deepEqual(player.moves, []);
  sync.handleRemoteHeartbeat(from("first", 150));
  assert.equal(Math.round(player.moves[0][0]), 150);
});

test("a small correction doesn't block this person's own buttons", () => {
  sync.handleRemoteHeartbeat(from("first", 100.6));
  assert.equal(player.rate, 1.04);
  assert.equal(sync.isBlocked, false);
  sync.handleRemoteHeartbeat(from("first", 150));
  assert.equal(sync.isBlocked, true); // a jump does, so it isn't reported as their own
});

test("when the leader has left, the next one's corrections count", () => {
  sync.members = [{ id: "other", since: 1, url: M1, ready: true }, { id: "me", since: 2, url: M1, ready: true }];
  sync.handleRemoteHeartbeat(from("other", 150));
  assert.equal(player.moves.length, 1);
});

test("someone still on another movie doesn't move this one", () => {
  sync.handleRemotePause(from("first", 10, false, M2));
  sync.handleRemotePlay(from("first", 10, true, M2));
  sync.handleRemoteSeek(from("first", 10, true, M2));
  sync.handleRemoteHeartbeat(from("first", 10, true, M2));
  assert.deepEqual([player.moves, player.notices], [[], []]);
});

test("broken messages are ignored", () => {
  for (const time of [undefined, NaN, "12", null]) sync.handleRemotePause({ ...from("last", 0), time });
  assert.deepEqual(player.moves, []);
});

test("a newcomer goes to the party's position once, and isn't asked for it before", () => {
  sync.isSynced = false;
  sync.handleRequestState({ from: "last", url: M1 });
  assert.deepEqual(player.sent, []);
  sync.handleStateResponse({ ...from("first", 500, false), to: "last" }); // meant for someone else
  assert.deepEqual(player.moves, []);
  sync.handleStateResponse({ ...from("first", 500, false), to: "me" });
  sync.handleStateResponse({ ...from("last", 700, false), to: "me" });
  assert.deepEqual(player.moves, [[500, false]]);
  sync.handleRequestState({ from: "last", url: M1 });
  assert.deepEqual(player.sent, [{ event: "STATE_RESPONSE", to: "last", time: 100, isPlaying: true }]);
});

test("before the movie is open, it only says that others are watching", () => {
  player.isOpen = false;
  sync.isSynced = false;
  sync.handleRemotePlay(from("first", 60));
  assert.deepEqual(player.moves, []);
  assert.equal(sync.isSynced, false);
  assert.deepEqual(player.notices, ["first is watching. Press play to join in"]);
});
