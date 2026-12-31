import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeParty, from, M1, M2 } from "./fake-party.mjs";

let sync, player;
beforeEach(() => ({ sync, player } = makeParty()));

test("play, pause and jumps from anyone are followed", () => {
  sync.handleRemotePause(from("last", 90, false));
  assert.deepEqual(player.moves.pop(), [90, false]);
  sync.handleRemoteSeek(from("first", 300));
  assert.deepEqual(player.moves.pop(), [300, false]); // a jump doesn't start a paused movie
  sync.handleRemotePlay(from("last", 300));
  assert.deepEqual(player.moves.pop(), [null, true]);
  assert.deepEqual(player.notices, ["Paused by last", "first jumped to 300", "Played by last"]);
});

test("regular corrections only come from the leader", () => {
  sync.handleRemoteHeartbeat(from("last", 50));
  assert.deepEqual(player.moves, []);
  sync.handleRemoteHeartbeat(from("first", 150));
  assert.equal(Math.round(player.moves[0][0]), 150);
});

test("a second apart, a playing movie is left alone, and so are this person's buttons", () => {
  for (let i = 0; i < 5; i++) sync.handleRemoteHeartbeat(from("first", 101.2));
  assert.deepEqual(player.moves, []);
  assert.equal(sync.isBlocked, false);
  sync.handleRemoteHeartbeat(from("first", 150));
  assert.equal(sync.isBlocked, true); // a jump does, so it isn't reported as their own
});

test("while this device is loading, nothing is corrected", () => {
  player.readyState = 2;
  sync.handleRemoteHeartbeat(from("first", 150));
  assert.deepEqual(player.moves, []);
});

test("the leader reports four times a minute, and once soon after somebody did something", () => {
  sync.members = [{ id: "me", since: 1, url: M1, ready: true }, { id: "last", since: 2, url: M1, ready: true }];
  const now = Date.now(), reports = () => player.sent.filter(({ event }) => event === "SYNC_HEARTBEAT").length;
  sync.reportedAt = now - 14000;
  sync.sendHeartbeatIfDue();
  assert.equal(reports(), 0);
  sync.reportedAt = now - 15000;
  sync.sendHeartbeatIfDue();
  sync.sendHeartbeatIfDue();
  assert.equal(reports(), 1);
  sync.reportedAt = now - 6000;
  sync.userActedAt = now - 5000;
  sync.sendHeartbeatIfDue();
  sync.sendHeartbeatIfDue();
  assert.equal(reports(), 2);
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
  assert.deepEqual(player.sent, [{ event: "STATE_RESPONSE", to: "last", time: 500, isPlaying: false }]);
});

test("before the movie is open, it only says that others are watching", () => {
  player.isOpen = false;
  sync.isSynced = false;
  sync.handleRemotePlay(from("first", 60));
  assert.deepEqual(player.moves, []);
  assert.equal(sync.isSynced, false);
  assert.deepEqual(player.notices, ["first is watching. Press play to join in"]);
});
