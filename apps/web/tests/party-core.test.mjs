import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./load.mjs";
import * as web from "../src/lib/party.ts";

const core = load(["party-core.js"], "{ makePartyId, readPartyId, videoKey, isSameVideo, pickLeader, pickMovieChooser, withTitle, addressOf, movieToFollow, isSomeoneAhead, isSomeoneInPlace, arrivalTime, labelMembers, tileLayout, OUR_NAMES, withEmoji, partnerOf }");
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
    assert.equal(readPartyId(` https://justus.vedoralabs.com/join/${ID}?x=1 `), ID);
    assert.equal(readPartyId(`Join me: https://justus.vedoralabs.com/join/${ID}`), ID);
    assert.equal(readPartyId(`https://www.primevideo.com/#justus=${ID}&name=A`), ID);
    assert.equal(readPartyId(ID.toUpperCase()), ID);
    for (const bad of ["", null, "ABC123", "https://justus.vedoralabs.com/join/ABC123", `${ID}x`, "hello there"]) {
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

const EP = (n) => `https://www.primevideo.com/region/eu/detail/0SEASON#title=amzn1.dv.gti.${n}`;

test("whoever opens a movie takes everyone along, whenever they arrived", () => {
  const me = (more) => ({ id: "me", since: 1, url: "", seen: 0, chose: 0, ...more });
  const last = member("last", 9, M2, true, { chose: 1 });
  assert.equal(core.movieToFollow([last], me()), M2); // from a home page, though "last" came later
  assert.equal(core.movieToFollow([last], me({ url: `${M2}?t=1` })), null); // already there
  assert.equal(core.movieToFollow([last], me({ seen: 1 })), null); // left it to browse
  assert.equal(core.movieToFollow([{ ...last, url: M1, chose: 2 }], me({ url: M2, seen: 1, chose: 1 })), M1); // the next movie
  assert.equal(core.movieToFollow([{ ...last, chose: 0 }], me()), null); // only looking at its page
  assert.equal(core.movieToFollow([], me()), null);
});

test("two movies opened at the same moment: everyone ends up on the same one", () => {
  const [a, b] = [member("a", 1, M1, true, { chose: 2 }), member("b", 2, M2, true, { chose: 2 })];
  assert.equal(core.movieToFollow([b], { ...a, seen: 2 }), null);
  assert.equal(core.movieToFollow([a], { ...b, seen: 2 }), M1);
  assert.equal(core.pickMovieChooser([b, a]).id, "a");
});

test("episodes of one season are different movies, though they share an address", () => {
  assert.ok(!core.isSameVideo(EP(1), EP(2)));
  assert.ok(core.isSameVideo(EP(1), "https://www.primevideo.com/detail/0OTHER#title=amzn1.dv.gti.1"));
  assert.ok(core.isSameVideo(EP(1), EP(1).split("#")[0])); // nothing playing there yet
  assert.ok(core.isSameVideo(EP(2), "https://www.primevideo.com/detail/amzn1.dv.gti.2"));
  assert.ok(!core.isSameVideo(EP(2), "https://www.primevideo.com/detail/amzn1.dv.gti.1"));
  assert.equal(core.addressOf(EP(2)).href, "https://www.primevideo.com/region/eu/detail/amzn1.dv.gti.2");
  assert.equal(core.addressOf("https://www.amazon.com/gp/video/detail/B0X/x#title=amzn1.dv.gti.2").href, "https://www.amazon.com/gp/video/detail/amzn1.dv.gti.2");
  assert.equal(core.addressOf(M1).href, M1);
  assert.equal(core.withTitle(EP(1), ""), EP(1).split("#")[0]);
});

test("a newcomer comes last, even with a slow clock", () => {
  assert.equal(core.arrivalTime([], 1000), 1000);
  assert.equal(core.arrivalTime([member("a", 900000)], 1000), 900001);
  assert.equal(core.arrivalTime([member("a", 500)], 1000), 1000);
});

test("a newcomer asks whoever was on the movie first, even if they seem not to have opened it", () => {
  const [a, b, c] = [member("a", 1, M1, false), member("b", 2, M1), member("c", 3, M2)];
  assert.equal(core.isSomeoneAhead([a, b, c], "b", `${M1}?t=9`), true);
  assert.equal(core.isSomeoneAhead([a, b, c], "a", M1), false); // the first one sets the time
  assert.equal(core.isSomeoneAhead([a, b, c], "c", M2), false); // nobody else is on that movie
  assert.equal(core.isSomeoneAhead([a, b], "c", M1), false); // not in the list yet
});

test("someone who has only just opened the movie can't say where the party is", () => {
  const others = (more) => [member("a", 1, M1, true, more), member("me", 2, M1)];
  assert.equal(core.isSomeoneInPlace(others({ synced: true }), "me", M1), true);
  assert.equal(core.isSomeoneInPlace(others({ synced: false }), "me", M1), false);
  assert.equal(core.isSomeoneInPlace(others({}), "me", M1), true); // an earlier version doesn't say
  assert.equal(core.isSomeoneInPlace(others({ synced: true, ready: false }), "me", M1), false);
  assert.equal(core.isSomeoneInPlace(others({ synced: true }), "me", M2), false);
});

test("tells people with the same name apart", () => {
  const labels = (list) => [...core.labelMembers(list.map(([name, kind], i) => ({ id: String(i), since: i, name, kind }))).values()];
  assert.deepEqual(labels([["Ann", "iPad"], ["Ben", "Computer"]]), ["Ann", "Ben"]);
  assert.deepEqual(labels([["Ann", "iPad"], ["Ann", "Android"], ["Ben", "iPad"]]), ["Ann (iPad)", "Ann (Android)", "Ben"]);
  assert.deepEqual(labels([["Ann", "iPad"], ["Ann", "iPad"], ["Ann", "Android"]]), ["Ann (iPad 1)", "Ann (iPad 2)", "Ann (Android)"]);
  assert.deepEqual(labels([["", "iPad"], ["", ""]]), ["iPad", "Someone"]);
});

test("our names get their emoji, and other names stay as they are", () => {
  for (const { withEmoji } of [core, web]) {
    assert.deepEqual(["Lion", " mango ", "CHEETAH", "Strawberry"].map(withEmoji), ["🦁 Lion", "🥭 Mango", "🐆 Cheetah", "🍓 Strawberry"]);
    assert.deepEqual(["Ann", "Lionel", "🦁 Lion", "constructor", ""].map(withEmoji), ["Ann", "Lionel", "🦁 Lion", "constructor", ""]);
  }
  assert.deepEqual(Array.from(core.OUR_NAMES, ({ name, emoji }) => ({ name, emoji })), web.OUR_NAMES);
  assert.deepEqual(["Lion", "Strawberry", "Mango", "Cheetah", "Ann", ""].map(core.partnerOf), ["🍓 Strawberry", "🦁 Lion", "🐆 Cheetah", "🥭 Mango", "", ""]);
  const labels = core.labelMembers([{ id: "1", since: 1, name: "Lion", kind: "iPad" }, { id: "2", since: 2, name: "lion", kind: "Android" }, { id: "3", since: 3, name: "Strawberry", kind: "Computer" }]);
  assert.deepEqual([...labels.values()], ["🦁 Lion (iPad)", "🦁 Lion (Android)", "🍓 Strawberry"]);
});

test("the video area has room for everyone", () => {
  for (let count = 0; count <= 9; count++) {
    const { columns, rows, width, height } = core.tileLayout(count);
    assert.ok(columns * rows >= count && width <= 330 && height > 0, String(count));
  }
});
