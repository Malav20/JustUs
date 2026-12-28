import assert from "node:assert/strict";
import { test } from "node:test";
import { Mailbox, lock, openLock, unlock } from "../src/game/net/mailbox.ts";
import { tellOfNotes, wayToNote } from "../src/game/rules/letters.ts";
import { joinRecords, listRecords } from "../src/game/rules/records.ts";

const PARTY = "abcdefghjkmnpqrstuvw";
const note = (from, more = {}) => ({ kind: "letter", text: "Hi you", from, written: 1, isRead: false, x: 0, y: 1, z: 82, ...more });
const entry = (value, at = 1, by = "a") => ({ value, at, by });
const quiet = async (work) => {
  const { warn } = console;
  console.warn = () => {};
  try { await work(); } finally { console.warn = warn; }
};

/** The server: what each device has put in the box. */
function makeServer() {
  const server = { files: new Map(), isDown: false, writes: 0 };
  server.ask = async ({ box, by, data }) => {
    if (server.isDown) throw new Error("down");
    if (data === undefined) return { parts: [...server.files].filter(([k]) => k.startsWith(box)).map(([k, v]) => ({ by: k.split("/")[1], data: v })) };
    server.files.set(`${box}/${by}`, data);
    server.writes++;
    return {};
  };
  return server;
}

function makeDevice(server, person, records = new Map(), partyId = PARTY) {
  const device = { records, troubles: 0 };
  device.box = new Mailbox({
    partyId, person, ask: server.ask, records: () => device.records,
    onNews: (news) => { device.records = joinRecords(device.records, news); }, onTrouble: () => device.troubles++,
  });
  device.change = (key, value, at) => {
    device.records = joinRecords(device.records, new Map([[key, entry(value, at, person)]]));
    return device.box.keep();
  };
  return device;
}

test("a note reaches a partner who was never there at the same time, and the news that it was read comes back", async () => {
  const server = makeServer();
  const one = makeDevice(server, "aaaaaaaaaa");
  await one.box.look();
  await one.change("note-x", note("Lion"), 10);
  one.box.close();

  const two = makeDevice(server, "bbbbbbbbbb");
  await two.box.look();
  assert.equal(listRecords(two.records, "note")[0][1].text, "Hi you");
  await two.change("note-x", note("Lion", { isRead: true }), 20);

  const again = makeDevice(server, "aaaaaaaaaa", one.records);
  await again.box.look();
  assert.equal(listRecords(again.records, "note")[0][1].isRead, true);
});

test("a note that was taken down stays away", async () => {
  const server = makeServer();
  const one = makeDevice(server, "aaaaaaaaaa"), two = makeDevice(server, "bbbbbbbbbb");
  await one.change("note-x", note("Lion"), 10);
  await two.box.look();
  await one.change("note-x", null, 20);
  await two.box.look();
  await one.box.look();
  assert.equal(listRecords(two.records, "note").length, 0);
  assert.equal(listRecords(one.records, "note").length, 0);
});

test("only notes are sent, locked, and only when something is new", async () => {
  const server = makeServer();
  const one = makeDevice(server, "aaaaaaaaaa", new Map([["day-x", entry({ name: "Our day", month: 2, date: 3, icon: "🎂" })]]));
  await one.box.look();
  assert.equal(server.writes, 0);
  await one.change("note-x", note("Lion"), 10);
  await one.box.keep();
  await one.box.look();
  assert.equal(server.writes, 1);
  const [[path, data]] = server.files;
  assert.ok(!path.includes(PARTY) && !atob(data).includes("Hi you"));
  const { key } = await openLock(PARTY);
  const text = await unlock(data, key);
  assert.ok(text.includes("Hi you") && !text.includes("Our day"));
});

test("another party finds nothing, and cannot open it either", async () => {
  const server = makeServer();
  await makeDevice(server, "aaaaaaaaaa").change("note-x", note("Lion"), 10);
  const other = makeDevice(server, "cccccccccc", new Map(), "zzzzzzzzzzzzzzzzzzzz");
  await other.box.look();
  assert.equal(other.records.size, 0);
  const { key } = await openLock("zzzzzzzzzzzzzzzzzzzz");
  await assert.rejects(unlock([...server.files.values()][0], key));
});

test("without a server the note is kept and sent later, and you are told once", () => quiet(async () => {
  const server = makeServer();
  server.isDown = true;
  const one = makeDevice(server, "aaaaaaaaaa");
  await one.change("note-x", note("Lion"), 10);
  await one.change("note-y", note("Lion"), 11);
  assert.equal(one.troubles, 1);
  server.isDown = false;
  await one.box.keep();
  const two = makeDevice(server, "bbbbbbbbbb");
  await two.box.look();
  assert.equal(two.records.size, 2);
  one.box.close();
}));

test("a damaged file does no harm", async () => {
  const server = makeServer();
  await makeDevice(server, "aaaaaaaaaa").change("note-x", note("Lion"), 10);
  const { box, key } = await openLock(PARTY);
  server.files.set(`${box}/dddddddddd`, "bm9uc2Vuc2U=");
  server.files.set(`${box}/eeeeeeeeee`, await lock('{"not":"a list"}', key));
  const two = makeDevice(server, "bbbbbbbbbb");
  await two.box.look();
  assert.equal(two.records.size, 1);
});

test("the arrow leads to the nearest unread note of your partner", () => {
  const me = { x: 0, y: 0, z: 80 };
  const notes = [["mine", note("Lion")], ["read", note("Strawberry", { isRead: true })], ["far", note("Strawberry", { x: 60 })], ["near", note("Strawberry", { x: 5, kind: "rose" })]];
  const way = wayToNote("Lion", notes, me);
  assert.equal(way.id, "near");
  assert.equal(way.more, 1);
  assert.equal(way.title, "A rose for you");
  assert.match(way.text, /^Strawberry left it in the village$/);
  assert.equal(wayToNote("Lion", notes.slice(0, 2), me), null);
});

test("to a note on the other island it leads to the boat, and into the cottage by its door", () => {
  const me = { x: 0, y: 0, z: 80 };
  const far = wayToNote("Lion", [["a", note("Strawberry", { z: 470, x: -40 })]], me);
  assert.match(far.text, /boat to Bramble's island/);
  assert.ok(Math.abs(far.to.z - 147.2) < 1);
  const inside = [["a", note("Strawberry", { y: 260, x: -33, z: 50 })]];
  assert.match(wayToNote("Lion", inside, me).text, /in your cottage/);
  assert.deepEqual(wayToNote("Lion", inside, me).to, { x: -34, z: 52 });
  assert.deepEqual(wayToNote("Lion", inside, { x: -34, y: 260, z: 52 }).to, { x: -33, z: 50 });
});

test("the news is told in one sentence", () => {
  assert.equal(tellOfNotes([note("Strawberry")]), "Strawberry left you a letter! Follow the blue arrow");
  assert.equal(tellOfNotes([note("Strawberry"), note("Strawberry")]), "Strawberry left you 2 notes! Follow the blue arrow");
});
