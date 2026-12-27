import test, { beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { load } from "./load.mjs";

const HOME = "https://www.primevideo.com/region/eu/storefront";
const SEASON = "https://www.primevideo.com/region/eu/detail/0SEASON";
const FILM = "https://www.primevideo.com/region/eu/detail/0FILM";
const ep = (n) => `amzn1.dv.gti.${n}`;
let me, movie;

// One device ("me", second to arrive) on Prime. `other` is what the first one says about itself.
function makeDevice() {
  const device = {
    href: HOME, title: "", isWatching: false, time: 100, duration: 6000, scripts: "", session: {}, opened: [], notices: [], other: { chose: 0, url: "" },
    go(href, title = "") { Object.assign(this, { href, title, isWatching: Boolean(title) }); },
    arrive(title) { this.go(this.opened.at(-1), title); },
  };
  const module = load(["party-core.js", "movie-choice.js"], `{ checkMovie, movieUrl, goToPartyMovie,
    get myChoice() { return myChoice; }, get seenChoice() { return seenChoice; }, set seenChoice(v) { seenChoice = v; },
    set isStartingHere(v) { isStartingHere = v; }, get isSynced() { return isSynced; } }`, {
    globals: { device },
    setup: `
      const myId = "me", partySince = 2, IS_YOUTUBE_SITE = false;
      let isSynced = true, stateAsks = 0;
      const followPlace = () => {};
      const location = { get href() { return device.href; }, get host() { return new URL(device.href).host; }, get pathname() { return new URL(device.href).pathname; }, get search() { return new URL(device.href).search; } };
      const document = { get scripts() { return [{ textContent: device.scripts }]; } };
      const readSession = (k) => device.session[k] ?? null, saveSession = (k, v) => { device.session[k] = v; };
      const otherMembers = () => [{ id: "other", since: 1, ready: true, ...device.other }], labelOf = (id) => id;
      const getPrimeTitle = () => device.title, isWatching = () => device.isWatching, getCurrentVideoTime = () => device.time;
      const findVideoElement = () => ({ duration: device.duration, ended: false });
      const showNotice = (text) => device.notices.push(text), saveParty = () => {}, partyHash = () => "justus=x", partyTick = () => {};
      const openPage = (url) => device.opened.push(url.split("#")[0]);
    `,
  });
  return [device, module];
}

beforeEach(() => {
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1e12 });
  [me, movie] = makeDevice();
});
afterEach(() => mock.timers.reset());

test("someone on the home page goes along when another device opens a movie", () => {
  assert.equal(movie.checkMovie(), false);
  me.other = { url: `${FILM}#title=${ep("film")}`, chose: 1 };
  assert.equal(movie.checkMovie(), true);
  assert.deepEqual(me.opened, [`https://www.primevideo.com/region/eu/detail/${ep("film")}?autoplay=1`]);
  me.arrive(ep("film"));
  assert.equal(movie.checkMovie(), false);
  assert.deepEqual([movie.myChoice, me.opened.length], [1, 1]);
});

test("looking around doesn't move the others, playing something does", () => {
  me.go(FILM);
  movie.checkMovie();
  assert.equal(movie.myChoice, 0);
  me.go(FILM, ep("film"));
  movie.checkMovie();
  assert.equal(movie.myChoice, 1);
});

test("starting the party on a movie's page counts, so that others can join there", () => {
  me.go(FILM);
  movie.isStartingHere = true;
  movie.checkMovie();
  assert.equal(movie.myChoice, 1);
});

test("someone who leaves the movie to browse isn't pulled back, and can go back", () => {
  me.other = { url: FILM, chose: 1 };
  movie.checkMovie();
  me.arrive(ep("film"));
  movie.checkMovie();
  me.go(HOME);
  assert.equal(movie.checkMovie(), false);
  me.go("https://www.primevideo.com/detail/0OTHER");
  assert.equal(movie.checkMovie(), false);
  movie.goToPartyMovie();
  assert.equal(me.opened.length, 2);
  me.arrive(ep("film"));
  movie.checkMovie();
  assert.equal(movie.myChoice, 1);
  // what they pick next takes the others along
  me.go("https://www.primevideo.com/detail/0OTHER", ep("other"));
  movie.checkMovie();
  assert.equal(movie.myChoice, 2);
});

test("when everyone has left the last movie, the next one still counts as new", () => {
  me.other = { url: "", chose: 0, seen: 5 };
  me.go(FILM, ep("film"));
  movie.checkMovie();
  assert.equal(movie.myChoice, 6);
});

test("coming from the JustUS home page to pick the next movie, the current one doesn't pull", () => {
  movie.seenChoice = null;
  me.other = { url: FILM, chose: 4 };
  assert.equal(movie.checkMovie(), false);
  assert.equal(movie.seenChoice, 4);
});

test("another episode of the same season is opened, although the address is the same", () => {
  me.go(SEASON, ep(8));
  me.other = { url: `${SEASON}#title=${ep(8)}`, chose: 1 };
  movie.checkMovie();
  me.other = { url: `${SEASON}#title=${ep(3)}`, chose: 2 };
  assert.equal(movie.checkMovie(), true);
  assert.equal(me.opened[0], `https://www.primevideo.com/region/eu/detail/${ep(3)}?autoplay=1`);
});

test("at the end of an episode, it first waits whether the next one starts here by itself", () => {
  me.go(SEASON, ep(8));
  me.other = { url: `${SEASON}#title=${ep(8)}`, chose: 1 };
  movie.checkMovie();
  me.time = 5900;
  me.other = { url: `${SEASON}#title=${ep(9)}`, chose: 2 };
  assert.equal(movie.checkMovie(), false);
  mock.timers.tick(3000);
  me.go(SEASON, ep(9));
  assert.equal(movie.checkMovie(), false);
  assert.deepEqual([movie.myChoice, movie.isSynced, me.opened], [2, false, []]); // it still asks where the others are

  me.time = 5900;
  me.other = { url: `${SEASON}#title=${ep(10)}`, chose: 3 };
  movie.checkMovie();
  mock.timers.tick(6100);
  assert.equal(movie.checkMovie(), true);
});

test("the next episode, started here first, takes the others along", () => {
  me.go(SEASON, ep(8));
  me.other = { url: `${SEASON}#title=${ep(8)}`, chose: 1 };
  movie.checkMovie();
  me.go(SEASON, ep(9));
  assert.equal(movie.checkMovie(), false);
  assert.equal(movie.myChoice, 2);
});

test("when Prime starts the wrong episode, nobody else is dragged there", () => {
  me.other = { url: `${SEASON}#title=${ep(8)}`, chose: 1 };
  movie.checkMovie();
  me.scripts = `{"gti":"${ep(8)}"},{"gti":"${ep(3)}"}`;
  me.arrive(ep(3));
  movie.checkMovie();
  movie.checkMovie();
  assert.deepEqual([movie.myChoice, me.opened.length], [0, 1]);
  assert.deepEqual(me.notices.slice(1), ["other is watching another episode. Choose it here to watch together"]);
  me.title = ep(8); // chosen by hand
  movie.checkMovie();
  assert.equal(movie.myChoice, 1);
});

test("a movie that Prime has under another ID here still counts as the same", () => {
  me.other = { url: `${FILM}#title=${ep("film")}`, chose: 1 };
  movie.checkMovie();
  me.scripts = `{"gti":"${ep("local")}"}`;
  me.arrive(ep("local"));
  movie.checkMovie();
  assert.equal(movie.myChoice, 1);
  assert.equal(movie.movieUrl(), me.other.url);
});
