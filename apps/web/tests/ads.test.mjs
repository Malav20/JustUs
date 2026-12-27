import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./load.mjs";

const title = (id) => ({ chapter: { title: { id } } });
const part = (id, contentType, seconds, movie = "m1") => ({ id, durationMs: seconds * 1000, period: title(movie), contentInfo: { contentType } });
// 30 s ad, 10 minutes of movie, two ads of 20 s, the rest of the movie, and the next episode
const parts = [
  part("a", "Advertisement", 30), part("b", "Feature", 600), part("c", "Advertisement", 20), part("d", "Advertisement", 20),
  part("e", "Feature", 3000), part("f", "Advertisement", 15, "m2"), part("g", "Feature", 100, "m2"),
];

function makePage({ host = "www.primevideo.com", items = parts, screen = {} } = {}) {
  const page = { clock: 0, now: 1_000_000, video: { paused: false, seeking: false }, timeline: { items, playhead: null }, screen };
  const element = { "__reactInternalInstance$abc": { return: { stateNode: { context: { stores: { timeline: page.timeline, adPlayback: {} } } } } } };
  page.ads = load(["sync-math.js", "ads.js"], "{ movieTimeAt, clockAt, isAdShowing, getMovieTime, toPlayerClock, followClock, measureAd }", {
    globals: {
      Date: { now: () => page.now },
      document: {
        querySelector: (selector) => page.screen[selector] || null,
        querySelectorAll: (selector) => selector.includes("#dv-web-player") ? (items ? [{}, element] : []) : Object.values(page.screen),
      },
      page,
    },
    setup: `const IS_PRIME_SITE = ${host.includes("prime")}, IS_YOUTUBE_SITE = ${host.includes("youtube")};
      const getCurrentVideoTime = () => page.clock, movieUrl = () => "movie";`,
  });
  /** Puts Prime's playhead `into` seconds into part `id`, with the video's clock at `clock`. */
  page.at = (id, into, clock) => {
    page.now += 250;
    page.timeline.playhead = { item: items.find((i) => i.id === id), offsetMs: into * 1000 };
    page.clock = clock;
    page.ads.followClock(page.video);
  };
  return page;
}

test("movie time leaves out the ads, and stands still during one", () => {
  const { movieTimeAt, clockAt } = makePage().ads;
  const ads = [{ at: 0, length: 30 }, { at: 600, length: 40 }];
  assert.deepEqual([10, 30, 90, 629, 650, 671].map((t) => movieTimeAt(t, ads)), [0, 0, 60, 599, 600, 601]);
  for (const t of [5, 300, 599, 601, 2000]) assert.equal(movieTimeAt(clockAt(t, ads), ads), t);
  assert.deepEqual([movieTimeAt(50, []), clockAt(50, [])], [50, 50]);
});

test("Prime: knows an ad from the movie, and the time in the movie", () => {
  const page = makePage();
  page.at("a", 10, 10);
  assert.deepEqual([page.ads.isAdShowing(), page.ads.getMovieTime()], [true, 0]);
  page.at("b", 60, 90);
  assert.deepEqual([page.ads.isAdShowing(), page.ads.getMovieTime()], [false, 60]);
  page.at("d", 5, 655);
  assert.deepEqual([page.ads.isAdShowing(), page.ads.getMovieTime()], [true, 600]);
  page.at("e", 100, 770);
  assert.deepEqual([page.ads.isAdShowing(), page.ads.getMovieTime(), page.ads.toPlayerClock(60), page.ads.toPlayerClock(700)], [false, 700, 90, 770]);
});

test("Prime: also right if its clock turns out not to include the ads", () => {
  const page = makePage();
  for (let i = 0; i < 12; i++) page.at("e", 100 + i / 4, 700 + i / 4);
  assert.deepEqual([page.ads.getMovieTime(), page.ads.toPlayerClock(900)], [702.75, 900]);
});

test("Prime: a clock that starts somewhere else is corrected", () => {
  const page = makePage({ items: [part("x", "Feature", 3000)] });
  for (let i = 0; i < 12; i++) page.at("x", 100 + i / 4, 110 + i / 4);
  assert.deepEqual([page.ads.getMovieTime(), page.ads.toPlayerClock(200)], [102.75, 210]);
});

test("Prime: right after a jump, its timeline is behind and isn't believed", () => {
  const page = makePage({ items: [part("x", "Feature", 3000)] });
  page.at("x", 100, 100);
  page.video.seeking = true;
  page.at("x", 100, 900);
  page.video.seeking = false;
  for (let i = 0; i < 5; i++) page.at("x", 100 + i / 100, 900 + i / 4);
  assert.equal(page.ads.getMovieTime(), 901);
});

test("Prime: goes by the countdown on screen when its state can't be read", () => {
  const page = makePage({ items: null });
  assert.equal(page.ads.isAdShowing(), false);
  page.screen.timer = { checkVisibility: () => false };
  assert.equal(page.ads.isAdShowing(), false);
  page.screen.timer = { checkVisibility: () => true };
  assert.equal(page.ads.isAdShowing(), true);
});

test("Netflix: an ad that moved the clock is left out afterwards", () => {
  const page = makePage({ host: "www.netflix.com", items: null });
  page.now += 5000;
  page.clock = 300;
  page.ads.followClock(page.video);
  page.ads.measureAd(330, 30000);
  page.clock = 340;
  assert.deepEqual([page.ads.getMovieTime(), page.ads.toPlayerClock(400), page.ads.toPlayerClock(100)], [310, 430, 100]);
});

test("Netflix: a clock that stood still, or a jump, isn't taken for an ad", () => {
  const page = makePage({ host: "www.netflix.com", items: null });
  page.now += 5000;
  page.clock = 300;
  page.ads.followClock(page.video);
  page.ads.measureAd(300.5, 30000);
  page.ads.measureAd(900, 30000);
  page.video.seeking = true;
  page.ads.followClock(page.video);
  page.ads.measureAd(330, 30000);
  page.clock = 330;
  assert.equal(page.ads.getMovieTime(), 330);
});
