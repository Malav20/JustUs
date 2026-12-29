// When the call is on during a movie: call.js of the party controls, with a stand-in for the call.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { packCall } from "../scripts/build-party-overlay.mjs";
import { load } from "./load.mjs";

const canPack = "stripTypeScriptTypes" in (await import("node:module"));

function makeCall() {
  const page = { now: 1_000_000, log: [], members: [] };
  class Call {
    state = { status: "off", people: [], isMicOn: false, isCamOn: true, problem: null };
    read = () => this.state;
    subscribe = (watcher) => { this.watcher = watcher; };
    show(change) { this.state = { ...this.state, ...change }; this.watcher?.(); }
    join(caller, wants) { page.log.push(["join", caller.partyId, wants.isMicOn, wants.isCamOn]); this.show({ status: "on" }); }
    leave() { page.log.push(["leave"]); this.show({ status: "off", people: [] }); }
  }
  const overlay = load(["call.js"], `{
    updateCall, endCall, restartCall, stopCall, callForAddress, setCallWishes, call,
    get isCallOff() { return isCallOff; }, get isCallKept() { return isCallKept; }, set isCallKept(v) { isCallKept = v; },
  }`, {
    globals: { Call, page, Date: { now: () => page.now }, window: {} },
    setup: `const API_BASE = "", IS_IOS = false, IS_ANDROID = false, partyId = "party", myId = "me", myName = "Lion", myKind = "Computer";
      const otherMembers = () => page.members, saveParty = () => {}, announce = () => {}, renderPanel = () => {}, showNotice = () => {}, handleAppSound = () => {};`,
  });
  return { overlay, page };
}

test("the call starts when somebody else is there, camera on and mic off", () => {
  const { overlay, page } = makeCall();
  overlay.updateCall();
  assert.deepEqual(page.log, []);
  page.members = [{ id: "friend" }];
  overlay.updateCall();
  assert.deepEqual(page.log, [["join", "party", false, true]]);
});

test("alone, it hangs up after a minute", () => {
  const { overlay, page } = makeCall();
  page.members = [{ id: "friend" }];
  overlay.updateCall();
  page.members = [];
  overlay.updateCall();
  page.now += 50_000;
  overlay.updateCall();
  assert.equal(page.log.length, 1);
  page.now += 20_000;
  overlay.updateCall();
  assert.deepEqual(page.log[1], ["leave"]);
  page.now += 20_000;
  overlay.updateCall();
  assert.equal(page.log.length, 2);
});

test("a call from the home page goes on without waiting for the party", () => {
  const { overlay, page } = makeCall();
  overlay.setCallWishes(true, false);
  overlay.isCallKept = true;
  overlay.updateCall();
  assert.deepEqual(page.log, [["join", "party", true, false]]);
  assert.equal(JSON.stringify(overlay.callForAddress()), '{"mic":"1","cam":"0"}');
  page.now += 20 * 60_000;
  overlay.updateCall();
  assert.equal(page.log.length, 1, "even for a long time alone");
  overlay.call.show({ people: [{ id: "friend" }] }); // on the home page, so not a member of the party
  page.now += 20 * 60_000;
  overlay.updateCall();
  assert.equal(page.log.length, 1);
  overlay.call.show({ people: [] });
  overlay.updateCall();
  page.now += 31 * 60_000;
  overlay.updateCall();
  assert.deepEqual(page.log[1], ["leave"]);
});

test("a call that was ended stays off until somebody starts it", () => {
  const { overlay, page } = makeCall();
  page.members = [{ id: "friend" }];
  overlay.updateCall();
  overlay.endCall();
  overlay.updateCall();
  assert.deepEqual(page.log.map(([what]) => what), ["join", "leave"]);
  overlay.restartCall();
  assert.equal(page.log.length, 3);
  assert.equal(overlay.isCallOff, false);
});

test("the website's call fits into the party controls", { skip: !canPack }, () => {
  const Call = vm.runInNewContext(`(() => { ${packCall()}; return Call; })()`, { console, TextEncoder, TextDecoder, navigator: { userAgent: "" }, document: {}, window: {} });
  assert.equal(new Call({ tokenUrl: "", loadKit() {} }).read().status, "off");
});

test("the built controls hold the call as it is now", { skip: !canPack }, () => {
  const built = fs.readFileSync(new URL("../public/party-overlay.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.ok(built.includes(packCall()), "run npm run build:overlay");
});
