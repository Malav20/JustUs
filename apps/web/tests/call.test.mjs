// The shared call with a stand-in for LiveKit and the browser.
import test, { afterEach, mock } from "node:test";
import assert from "node:assert/strict";

const page = () => ({ addEventListener() {}, removeEventListener() {} });
globalThis.window = { ...page(), webkit: { messageHandlers: {} } };
globalThis.document = { ...page(), hidden: false, body: { appendChild() {} }, createElement: () => ({ matches: () => false, volume: 1 }) };
globalThis.MediaStream = class { constructor(tracks = []) { this.tracks = tracks; } getVideoTracks() { return this.tracks; } };
const asked = [];
const devices = {
  ...page(),
  enumerateDevices: async () => [],
  getUserMedia: async (wishes) => {
    asked.push(wishes);
    const track = { readyState: "live", muted: false, enabled: true, kind: wishes.audio ? "audio" : "video", stop() { this.readyState = "ended"; }, addEventListener() {} };
    return { getAudioTracks: () => [track], getVideoTracks: () => [track], getTracks: () => [track] };
  },
};
Object.defineProperty(globalThis, "navigator", { value: { userAgent: "test", mediaDevices: devices }, configurable: true });
mock.method(console, "warn", () => {});

const { Call } = await import("../src/call/call.ts");

const names = ["ParticipantConnected", "ParticipantDisconnected", "TrackMuted", "TrackUnmuted", "TrackSubscribed", "TrackUnsubscribed", "ActiveSpeakersChanged", "AudioPlaybackStatusChanged", "DataReceived", "Disconnected"];
const rooms = [];
class Room {
  state = "disconnected";
  canPlaybackAudio = true;
  remoteParticipants = new Map();
  listeners = {};
  sent = [];
  tracks = new Set();
  constructor() { rooms.push(this); }
  on(event, listener) { this.listeners[event] = listener; }
  async connect() { this.state = "connected"; }
  async disconnect() { this.state = "disconnected"; }
  localParticipant = {
    publishTrack: async (track) => { this.tracks.add(track); },
    unpublishTrack: async (track) => { this.tracks.delete(track); },
    publishData: async (data, { topic, destinationIdentities }) => { this.sent.push([topic, new TextDecoder().decode(data), destinationIdentities?.[0]]); },
  };
  meet(identity) {
    const person = { identity, name: identity, trackPublications: new Map() };
    this.remoteParticipants.set(identity, person);
    this.listeners.ParticipantConnected(person);
    return person;
  }
  say(identity, topic, text) { this.listeners.DataReceived(new TextEncoder().encode(text), { identity }, 0, topic); }
}
class LocalTrack {
  constructor(raw) { this.mediaStreamTrack = raw; }
  async mute() {}
  async unmute() {}
  stop() {}
  async getSenderStats() { return []; }
}
const kit = { Room, LocalVideoTrack: LocalTrack, LocalAudioTrack: LocalTrack, VideoPreset: class {}, RoomEvent: Object.fromEntries(names.map((name) => [name, name])), Track: { Kind: { Audio: "audio", Video: "video" }, Source: { Camera: "camera", Microphone: "microphone" } }, DisconnectReason: { DUPLICATE_IDENTITY: 2 } };
const me = { partyId: "party", myId: "me", name: "Lion" };
const settle = () => new Promise((done) => setTimeout(done, 5));

const calls = [];
afterEach(() => { calls.splice(0).forEach((call) => call.leave()); });
async function start(options = {}, wants = { isMicOn: true, isCamOn: false }) {
  const call = new Call({ tokenUrl: "", isLocal: true, loadKit: async () => kit, isApple: false, isMobile: false, ...options });
  calls.push(call);
  call.join(me, wants);
  await settle();
  return { call, room: rooms.at(-1) };
}
const lastMic = () => asked.filter(({ audio }) => audio).at(-1)?.audio;

test("a second activity joins the call that is on already", async () => {
  const { call, room } = await start();
  assert.equal(call.read().status, "on");
  const count = rooms.length;
  call.toggleMic();
  call.join(me, { isMicOn: true, isCamOn: true });
  await settle();
  assert.equal(rooms.length, count, "without a new connection");
  assert.equal(call.read().isMicOn, false, "and with the microphone as it was");
  assert.equal(room.state, "connected");
});

test("each game has a line of its own, and the call goes on when it closes", async () => {
  const { call, room } = await start();
  room.meet("friend");
  const news = [];
  const line = call.line("drive");
  line.onJoin = (id) => news.push(`in ${id}`);
  line.onLeave = (id) => news.push(`out ${id}`);
  line.onText = (id, text) => news.push(text);
  line.start();
  assert.deepEqual(news, ["in friend"], "hears of those who were there before");
  room.say("friend", "paw", "meow");
  room.say("friend", "drive", "vroom");
  assert.deepEqual(news.slice(1), ["vroom"]);
  room.say("friend", "paw-call", "left:paw");
  room.say("friend", "paw-call", "left:drive");
  assert.deepEqual(news.slice(2), ["out friend"]);
  line.send("hello", true);
  line.close();
  assert.deepEqual(room.sent.slice(-2), [["drive", "hello", undefined], ["paw-call", "left:drive", undefined]]);
  room.say("friend", "drive", "vroom");
  assert.equal(news.length, 3);
  assert.equal(call.read().status, "on");
  assert.equal(call.read().people.length, 1);
});

test("whoever is told of an echo takes the microphone anew", async () => {
  const { room } = await start();
  room.meet("friend");
  const [before] = room.tracks, count = asked.length;
  room.say("friend", "paw-call", "echo");
  await settle();
  assert.equal(asked.length, count + 1);
  assert.equal(before.mediaStreamTrack.readyState, "ended");
  assert.equal(room.tracks.size, 1);
  assert.equal(room.tracks.has(before), false);
});

test("on an iPad, echo cancelling follows the headphones, until somebody hears an echo", async () => {
  const { room } = await start({ isApple: true });
  room.meet("friend");
  assert.equal(lastMic().echoCancellation, true);
  window.__JUSTUS_ON_AUDIO_STATE__({ volume: 1, headphones: true });
  await settle();
  assert.equal(lastMic().echoCancellation, false);
  window.__JUSTUS_ON_AUDIO_STATE__({ volume: 1, headphones: false });
  await settle();
  assert.equal(lastMic().echoCancellation, true, "back on when they are gone");
  window.__JUSTUS_ON_AUDIO_STATE__({ volume: 1, headphones: true });
  await settle();
  room.say("friend", "paw-call", "echo"); // a loudspeaker on Bluetooth
  await settle();
  assert.equal(lastMic().echoCancellation, true);
  window.__JUSTUS_ON_AUDIO_STATE__({ volume: 0.5, headphones: true });
  await settle();
  assert.equal(lastMic().echoCancellation, true);
});

test("another tab can take the call over, and give it back", async () => {
  const { call } = await start();
  call.giveAway();
  assert.equal(call.read().status, "elsewhere");
  call.joinAgain();
  await settle();
  assert.equal(call.read().status, "on");
});

test("alone for long enough, it hangs up, but not while a game is open", async () => {
  const { call } = await start();
  call.aloneLimitMs = 500;
  const line = call.line("paw");
  line.start();
  await new Promise((done) => setTimeout(done, 2300));
  assert.equal(call.read().status, "on");
  line.close();
  await new Promise((done) => setTimeout(done, 2300));
  assert.equal(call.read().status, "off");
  assert.equal(call.read().hasGivenUp, true);
});
