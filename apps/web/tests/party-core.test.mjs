import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./load.mjs";
import * as web from "../src/lib/party.ts";

const core = load(["party-core.js"], "{ makePartyId, readPartyId, videoKey, isSameVideo, pickLeader, movieToFollow, arrivalTime, labelMembers, tileLayout }");
const ID = "abcdefghjkmnpqrstuvw";
const M1 = "https://www.netflix.com/watch/111";
const M2 = "https://www.netflix.com/watch/222";
const member = (id, since, url = M1, ready = true, more = {}) => ({ id, since, url, ready, name: id, kind: "Computer", ...more });

for (const [where, { makePartyId, readPartyId }] of [["overlay", core], ["website", web]]) {
  test(`${where}: party IDs are long, random and readable from any link`, () => {
    const made = makePartyId();
    assert.match(made, /^[a-z2-9]{20}$/);
    assert.notEqual(made, makePartyId());
    assert.equal(readPartyId(made), made);
    assert.equal(readPartyId(` https://just-us-web.vercel.app/join/${ID}?x=1 `), ID);
    assert.equal(readPartyId(`Join me: https://just-us-web.vercel.app/join/${ID}`), ID);
    assert.equal(readPartyId(`https://www.primevideo.com/#justus=${ID}&name=A`), ID);
    assert.equal(readPartyId(ID.toUpperCase()), ID);
    for (const bad of ["", null, "ABC123", "https://just-us-web.vercel.app/join/ABC123", `${ID}x`, "hello there"]) {
      assert.equal(readPartyId(bad), null, String(bad));
    }
  });
}

test("recognises a movie's page, whatever else is in the address", () => {
  assert.equal(core.videoKey("https://www.primevideo.com/detail/0M1Q/ref=atv_hm?jic=1"), "prime:0M1Q");
  assert.equal(core.videoKey("https://www.primevideo.com/region/eu/detail/0M1Q"), "prime:0M1Q");
  assert.equal(core.videoKey("https://www.amazon.com/gp/video/detail/B0X"), "prime:B0X");
  assert.equal(core.videoKey("https://www.netflix.com/watch/81234?trackId=5"), "netflix:81234");
  assert.equal(core.videoKey("https://m.youtube.com/watch?list=x&v=abc"), "youtube:abc");
  assert.equal(core.videoKey("https://youtu.be/abc"), "youtube:abc");
  for (const other of ["https://www.netflix.com/browse", "https://www.netflix.com/title/8", "https://www.primevideo.com/storefront", "https://www.amazon.com/gp/video/storefront", "https://www.youtube.com/", "https://example.com/watch/1", "", "nonsense"]) {
    assert.equal(core.videoKey(other), null, other);
  }
});

test("compares movies", () => {
  assert.ok(core.isSameVideo(M1, `${M1}?a=1`));
  assert.ok(!core.isSameVideo(M1, M2));
  assert.ok(!core.isSameVideo(M1, ""));
  assert.ok(core.isSameVideo("", "")); // both on pages without a movie address
});

test("the first to arrive leads, and the next one takes over", () => {
  const [a, b, c] = [member("a", 1), member("b", 2), member("c", 3)];
  assert.equal(core.pickLeader([c, b, a]).id, "a");
  assert.equal(core.pickLeader([c, b]).id, "b");
  assert.equal(core.pickLeader([]), null);
});

test("two who arrive in the same millisecond agree on one leader", () => {
  const [a, b] = [member("a", 5), member("b", 5)];
  assert.equal(core.pickLeader([a, b]).id, core.pickLeader([b, a]).id);
});

test("someone whose movie isn't open yet doesn't set the time", () => {
  assert.equal(core.pickLeader([member("a", 1, M1, false), member("b", 2), member("c", 3)]).id, "b");
  assert.equal(core.pickLeader([member("a", 1, M1, false)]), null);
});

test("while people move to the next movie, someone already there sets the time", () => {
  assert.equal(core.pickLeader([member("a", 1, M2, false), member("b", 2, M1), member("c", 3, M2)]).id, "c");
});

test("everyone opens the first person's movie", () => {
  const members = [member("a", 1, M2), member("b", 2, M1), member("c", 3, "")];
  assert.equal(core.movieToFollow(members, "a", M2), null);
  assert.equal(core.movieToFollow(members, "b", M1), M2);
  assert.equal(core.movieToFollow(members, "c", ""), M2);
  assert.equal(core.movieToFollow(members, "b", `${M2}?t=1`), null);
});

test("the first person can browse without being pulled back", () => {
  const members = [member("a", 1, "", false), member("b", 2, M1), member("c", 3, M1)];
  assert.equal(core.movieToFollow(members, "a", ""), null);
  assert.equal(core.movieToFollow(members, "c", M1), null);
  assert.equal(core.movieToFollow(members, "someone not announced yet", ""), null);
});

test("a newcomer comes last, even with a slow clock", () => {
  assert.equal(core.arrivalTime([], 1000), 1000);
  assert.equal(core.arrivalTime([member("a", 900000)], 1000), 900001);
  assert.equal(core.arrivalTime([member("a", 500)], 1000), 1000);
});

test("tells people with the same name apart", () => {
  const labels = (list) => [...core.labelMembers(list.map(([name, kind], i) => ({ id: String(i), since: i, name, kind }))).values()];
  assert.deepEqual(labels([["Ann", "iPad"], ["Ben", "Computer"]]), ["Ann", "Ben"]);
  assert.deepEqual(labels([["Ann", "iPad"], ["Ann", "Android"], ["Ben", "iPad"]]), ["Ann (iPad)", "Ann (Android)", "Ben"]);
  assert.deepEqual(labels([["Ann", "iPad"], ["Ann", "iPad"], ["Ann", "Android"]]), ["Ann (iPad 1)", "Ann (iPad 2)", "Ann (Android)"]);
  assert.deepEqual(labels([["", "iPad"], ["", ""]]), ["iPad", "Someone"]);
});

test("the video area has room for everyone", () => {
  for (let count = 0; count <= 9; count++) {
    const { columns, rows, width, height } = core.tileLayout(count);
    assert.ok(columns * rows >= count && width <= 330 && height > 0, String(count));
  }
});
