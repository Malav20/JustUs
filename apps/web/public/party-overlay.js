// JustUS party controls, built from apps/web/party-overlay/modules.
// Don't edit this file: change the modules, then run npm run build:overlay

// JustUS party controls: the button, the call window, chat and playback sync.
// The iPad and Android apps load this from the website; the Chrome extension ships a copy.
//
// A standalone vanilla script that runs inside streaming pages, so it can't import anything.

(function () {
  // The iPad app loads this on every page it opens, including JustUS itself and sign-in pages.
  // amazon.com also hosts the shop and Prime's sign-in.
  const isStreamingPage =
    /(^|\.)(primevideo|netflix|youtube)\./.test(location.hostname) ||
    (/(^|\.)amazon\./.test(location.hostname) && location.pathname.includes("/gp/video"));
  if (!isStreamingPage) return;

  window.__JUSTUS_OVERLAY_VERSION__ = "together-v1";
  if (window.__JUSTUS_PARTY_OVERLAY_LOADED__) {
    if (typeof window.__JUSTUS_ENSURE_MOUNTED__ === "function") {
      window.__JUSTUS_ENSURE_MOUNTED__();
    }
    return;
  }
  window.__JUSTUS_PARTY_OVERLAY_LOADED__ = true;

  let SUPABASE_URL = window.__JUSTUS_CONFIG__?.supabaseUrl || "";
  let SUPABASE_ANON_KEY = window.__JUSTUS_CONFIG__?.supabaseAnonKey || "";
  const API_BASE = window.__JUSTUS_CONFIG__?.appUrl || "https://justus.vedoralabs.com";

  function readSetting(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function saveSetting(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }

  // YouTube enforces Trusted Types, which rejects plain strings for innerHTML,
  // script.src and eval. Browsers without Trusted Types take the string as is.
  const trustedPolicy = (() => {
    try {
      return window.trustedTypes?.createPolicy("justus-overlay", {
        createHTML: (s) => s,
        createScript: (s) => s,
        createScriptURL: (s) => s,
      }) || null;
    } catch { return null; }
  })();

  /** Callers must escape any user-supplied text in `html` (see escapeOverlayHtml). */
  function setHtml(el, html) {
    el.innerHTML = trustedPolicy ? trustedPolicy.createHTML(html) : html;
  }

  /** Load a library. YouTube's CSP blocks outside <script> tags but allows fetch + eval. */
  async function loadScript(url) {
    try {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.onload = resolve;
        script.onerror = reject;
        script.src = trustedPolicy ? trustedPolicy.createScriptURL(url) : url;
        (document.head || document.documentElement).appendChild(script);
      });
    } catch {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
      const code = await res.text();
      (0, eval)(trustedPolicy ? trustedPolicy.createScript(code) : code);
    }
  }

  async function ensureConfigLoaded() {
    if (SUPABASE_URL && SUPABASE_ANON_KEY) return;
    try {
      const res = await fetch(`${API_BASE}/api/config`);
      if (res.ok) {
        const config = await res.json();
        if (config.supabaseUrl) SUPABASE_URL = config.supabaseUrl;
        if (config.supabaseAnonKey) SUPABASE_ANON_KEY = config.supabaseAnonKey;
      }
    } catch (e) {
      console.warn("[JustUS] Could not load dynamic config:", e);
    }
  }

  // Kept for this tab only, so a party survives page loads but not a closed tab.
  function readSession(key) {
    try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
  }
  function saveSession(key, value) {
    try {
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  let supabaseClient = null;
  let isSyncActionInProgress = false; // the player is moving because of someone else
  let boundVideoEl = null;

  // Load the Supabase SDK and create one shared client. Rejects when sync is unavailable.
  let supabaseLoading = null;
  function loadSupabase() {
    supabaseLoading = supabaseLoading || (async () => {
      await ensureConfigLoaded();
      if (!window.supabase?.createClient) {
        await loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.min.js");
      }
      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error("Supabase is not configured");
      supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
    })();
    supabaseLoading.catch(() => { supabaseLoading = null; }); // allow another try
    return supabaseLoading;
  }

  // ── Touch / mobile helpers (iPad WKWebView + YouTube gesture competition) ──
  const IS_ANDROID = !!window.__JUSTUS_NATIVE_ANDROID__;
  const IS_IOS =
    !!window.__JUSTUS_NATIVE_IOS__ ||
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const IS_TOUCH_DEVICE = IS_IOS || IS_ANDROID || navigator.maxTouchPoints > 0;

  /** One handler per tap: touchstart for fingers, click for a mouse (some laptops have both). */
  function bindOverlayTap(el, handler) {
    if (!el || !handler) return;
    let lastTap = 0;
    const run = (e) => {
      if (e) {
        try {
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        } catch (err) {}
      }
      const now = Date.now();
      if (now - lastTap < 400) return;
      lastTap = now;
      handler(e);
    };
    if (IS_TOUCH_DEVICE) el.addEventListener("touchstart", run, { passive: false, capture: true });
    el.addEventListener("click", run);
  }

  // ─────────────────────────────────────────────────────────────────
  // PARTY RULES
  // Plain functions without page or network access: the room ID, which movie a page shows,
  // who picks the movie, and who sets the time. Tested in apps/web/tests, and also loaded on
  // its own by the extension's popup.
  //
  // A member is { id, name, kind, since, url, ready }:
  //   since  when that device entered the party (ms)
  //   url    the movie page it is on, or ""; see withTitle() for episodes
  //   ready  whether a movie is open in its player
  //   chose  which choice its movie belongs to, see movie-choice.js
  //   seen   the last choice it went along with
  // ─────────────────────────────────────────────────────────────────

  // The ID is all it takes to join the camera call, so it is long and random.
  // Mirrored in apps/web/src/lib/party.ts.
  const PARTY_ID_LENGTH = 20;
  const PARTY_ID_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";

  function makePartyId() {
    const bytes = crypto.getRandomValues(new Uint8Array(PARTY_ID_LENGTH));
    return Array.from(bytes, (b) => PARTY_ID_CHARS[b % PARTY_ID_CHARS.length]).join("");
  }

  /** The party ID in a pasted link, an address, or the bare ID. Null if there is none. */
  function readPartyId(text) {
    const match = String(text || "").trim().match(/(?:^|\/join\/|[#&]justus=)([a-z0-9]{20})(?![a-z0-9])/i);
    return match ? match[1].toLowerCase() : null;
  }

  // Our names for each other, and who each one watches with. Shown with their emoji everywhere.
  // Mirrored in apps/web/src/lib/party.ts.
  const OUR_NAMES = [
    { name: "Lion", emoji: "🦁", partner: "Strawberry" },
    { name: "Strawberry", emoji: "🍓", partner: "Lion" },
    { name: "Mango", emoji: "🥭", partner: "Cheetah" },
    { name: "Cheetah", emoji: "🐆", partner: "Mango" },
  ];

  function findOurName(name) {
    const wanted = String(name || "").trim().toLowerCase();
    return OUR_NAMES.find((n) => n.name.toLowerCase() === wanted);
  }

  /** "Lion" becomes "🦁 Lion". Any other name stays as it is. */
  function withEmoji(name) {
    const ours = findOurName(name);
    return ours ? `${ours.emoji} ${ours.name}` : name || "";
  }

  /** Who to expect in the party, such as "🍓 Strawberry" for Lion, or "" for any other name. */
  function partnerOf(name) {
    return withEmoji(findOurName(name)?.partner);
  }

  /** Which movie a page address is for, such as "netflix:8001", or null for home and browse pages. */
  function videoKey(rawUrl) {
    let url;
    try { url = new URL(rawUrl); } catch { return null; }
    const host = url.hostname;
    const path = url.pathname;
    if (/(^|\.)netflix\./.test(host)) {
      const id = path.match(/\/watch\/(\d+)/);
      return id && `netflix:${id[1]}`;
    }
    if (/(^|\.)(primevideo|amazon)\./.test(host)) {
      const id = path.match(/\/detail\/([^/]+)/);
      return id && `prime:${id[1]}`;
    }
    if (/(^|\.)youtube\./.test(host)) {
      const id = path === "/watch" ? url.searchParams.get("v") : path.match(/^\/(?:live|shorts)\/([^/]+)/)?.[1];
      return id ? `youtube:${id}` : null;
    }
    if (host === "youtu.be") return path.length > 1 ? `youtube:${path.split("/")[1]}` : null;
    return null;
  }

  // Prime has one address for a whole season. The episode that is playing goes behind it.
  function withTitle(url, title) {
    return url.split("#")[0] + (title ? `#title=${title}` : "");
  }

  function titleOf(url) {
    return String(url || "").match(/#title=([\w.-]+)/)?.[1] || "";
  }

  /** The address that opens exactly this movie or episode, as a URL. */
  function addressOf(url) {
    const address = new URL(url);
    const title = titleOf(url);
    address.hash = "";
    if (title) address.pathname = address.pathname.replace(/\/detail\/.*/, `/detail/${title}`);
    return address;
  }

  // Tracking parameters differ between viewers, so whole addresses are only compared
  // where there is no movie ID.
  function isSameVideo(url1, url2) {
    const title1 = titleOf(url1);
    const title2 = titleOf(url2);
    if (title1 && title2) return title1 === title2;
    const key1 = videoKey(url1);
    const key2 = videoKey(url2);
    if ((title1 && key2 === `prime:${title1}`) || (title2 && key1 === `prime:${title2}`)) return true;
    if (key1 || key2) return key1 === key2;
    const page = (url) => String(url || "").split(/[?#]/)[0];
    return page(url1) === page(url2);
  }

  function byArrival(a, b) {
    return a.since - b.since || (a.id < b.id ? -1 : 1);
  }

  /** Devices with an earlier version don't number their choices. */
  function choiceOf(member) {
    return member.chose ?? (videoKey(member.url) ? 1 : 0);
  }

  /** Whoever has the movie that was opened last. Of several, the first to arrive. */
  function pickMovieChooser(members) {
    const onMovie = members.filter((m) => videoKey(m.url) && choiceOf(m) > 0);
    return onMovie.sort((a, b) => choiceOf(b) - choiceOf(a) || byArrival(a, b))[0] || null;
  }

  /** Sets the time for everyone: the first to arrive who has the party's movie in the player. */
  function pickLeader(members) {
    const ready = members.filter((m) => m.ready).sort(byArrival);
    const chooser = pickMovieChooser(members);
    return (chooser && ready.find((m) => isSameVideo(m.url, chooser.url))) || ready[0] || null;
  }

  /**
   * The movie this device should open, or null. `me` is { id, since, url, chose, seen }, where
   * `seen` is the last choice it went along with.
   */
  function movieToFollow(others, me) {
    const chooser = pickMovieChooser(others);
    if (!chooser || isSameVideo(chooser.url, me.url)) return null;
    if (choiceOf(chooser) > me.seen) return chooser.url;
    // Two people opened a movie at the same moment: the one who was here first wins
    const isTie = me.chose > 0 && me.chose === choiceOf(chooser);
    return isTie && byArrival(chooser, me) < 0 ? chooser.url : null;
  }

  /** Whether someone who came earlier has this movie's page open, so the time is theirs to set. */
  function isSomeoneAhead(members, myId, myUrl) {
    const me = members.find((m) => m.id === myId);
    return Boolean(me) && members.some((m) => byArrival(m, me) < 0 && isSameVideo(m.url, myUrl));
  }

  /** Device clocks differ, so a newcomer always counts as later than everyone already there. */
  function arrivalTime(members, now) {
    return Math.max(now, ...members.map((m) => m.since + 1));
  }

  /** Map of id to a name that tells people apart: "Alex", or "Alex (iPad)" when two share a name. */
  function labelMembers(members) {
    const nameOf = (m) => withEmoji(m.name) || m.kind || "Someone";
    const countBy = (key) => members.reduce((map, m) => map.set(key(m), (map.get(key(m)) || 0) + 1), new Map());
    const withKind = (m) => `${nameOf(m)} (${m.kind || "device"})`;
    const names = countBy(nameOf);
    const kinds = countBy(withKind);
    const seen = new Map();
    const labels = new Map();
    for (const m of [...members].sort(byArrival)) {
      if (names.get(nameOf(m)) === 1) {
        labels.set(m.id, nameOf(m));
        continue;
      }
      const key = withKind(m);
      const nth = (seen.get(key) || 0) + 1;
      seen.set(key, nth);
      labels.set(m.id, kinds.get(key) === 1 ? key : `${nameOf(m)} (${m.kind || "device"} ${nth})`);
    }
    return labels;
  }

  /** Columns, rows and pixel size of the video area for this many people. */
  function tileLayout(count) {
    if (count <= 1) return { columns: 1, rows: 1, width: 264, height: 198 };
    if (count === 2) return { columns: 2, rows: 1, width: 330, height: 165 };
    const columns = count <= 4 ? 2 : 3;
    const rows = Math.ceil(count / columns);
    return { columns, rows, width: 330, height: rows * (columns === 2 ? 124 : 96) };
  }
  // Timing rules for playback sync. Tested in apps/web/tests.
  const SYNC = {
    HEARTBEAT_INTERVAL_MS: 2000,
    STEER_INTERVAL_MS: 500,
    SYNC_ACTION_COOLDOWN_MS: 400,
    // How long the leader needs to hear about something this person did
    USER_ACTION_GRACE_MS: 3500,
    USER_ACTION_GRACE_EXACT_MS: 1500, // when the clocks have been compared
    START_CORRECTING_S: 0.06,
    STOP_CORRECTING_S: 0.02,
    HARD_SEEK_WHILE_PLAYING_S: 1.2,
    HARD_SEEK_WHILE_PAUSED_S: 0.2,
    EVENT_SEEK_THRESHOLD_S: 0.35,
    MIN_MEANINGFUL_TIME_S: 0.5,
    MAX_JUMP_LEAD_S: 3,
    USUAL_TRIP_MS: 100,               // guess for a message's way here
    MAX_TRIP_MS: 10000,
  };

  // ── whose clock says what ─────────────────────────────────────────────────
  // Two devices' clocks are easily a few tenths of a second apart. Taking the other one's word
  // for when it sent something would keep the movies exactly that far apart, without either
  // noticing. So the devices ask each other what time it is. The answer that came back fastest
  // says it best: at most half of its trip can be wrong.

  /** One question and answer. `offset` is how far their clock is ahead of ours, in ms. */
  function compareClocks(askedAt, theirTime, now) {
    return { offset: theirTime - (askedAt + now) / 2, trip: now - askedAt };
  }

  function bestSample(samples) {
    return samples.reduce((best, s) => (!best || s.trip < best.trip ? s : best), null);
  }

  /** Keeps the last few answers, or only the new one if a clock was set in between. */
  function addClockSample(samples, sample) {
    const best = bestSample(samples);
    const wasSet = best && Math.abs(best.offset - sample.offset) > (best.trip + sample.trip) / 2 + 20;
    return [...(wasSet ? [] : samples), sample].slice(-8);
  }

  /** When a message was sent, by this device's clock. `offset` is null while it isn't known. */
  function sentAtHere(sentAt, offset, now) {
    if (offset !== null) return Math.min(now, Math.max(now - SYNC.MAX_TRIP_MS, sentAt - offset));
    const trip = now - sentAt;
    return now - (trip >= 0 && trip <= 400 ? trip : SYNC.USUAL_TRIP_MS);
  }

  // ── where the movie is ────────────────────────────────────────────────────
  // A place is { time, at, isPlaying, rate }: the movie was at `time` when our clock said `at`.

  function placeNow(place, now) {
    return place.isPlaying ? place.time + ((now - place.at) / 1000) * place.rate : place.time;
  }

  /** Players tell their time a little unevenly. Small differences are averaged out. */
  function blendPlace(old, fresh) {
    if (!old || !old.isPlaying || !fresh.isPlaying || old.rate !== fresh.rate) return fresh;
    const off = fresh.time - placeNow(old, fresh.at);
    return Math.abs(off) < 0.12 ? { ...fresh, time: fresh.time - off * 0.65 } : fresh;
  }

  /**
   * How much faster or slower to play, such as 0.05 for 5% faster. `gap` is how far this device
   * is behind, in seconds. Once started, it goes on until the gap is nearly gone.
   */
  function chooseCorrection(gap, current) {
    const off = Math.abs(gap);
    const isGoingOn = current !== 0 && Math.sign(current) === Math.sign(gap);
    if (off < (isGoingOn ? SYNC.STOP_CORRECTING_S : SYNC.START_CORRECTING_S)) return 0;
    return Math.sign(gap) * (off > 0.3 ? 0.08 : off > 0.1 ? 0.05 : 0.025);
  }

  /** After a jump a player needs a moment to load. The next jump aims ahead by what was missing. */
  function nextJumpLead(lead, gap) {
    return Math.max(0, Math.min(SYNC.MAX_JUMP_LEAD_S, lead + gap * 0.8));
  }

  function shouldSeek(currentTime, targetTime, threshold = SYNC.EVENT_SEEK_THRESHOLD_S) {
    return targetTime > 1.0 && Math.abs(currentTime - targetTime) > threshold;
  }

  /** The speed someone picked in a player's menu, or null for a correction or something odd. */
  function chosenSpeed(rate) {
    const step = Math.round(rate * 20) / 20;
    return Math.abs(rate - step) < 0.001 && step >= 0.25 && step <= 4 ? step : null;
  }

  // ── ads that are part of a player's clock ─────────────────────────────────
  // `ads` is a list of { at, length } in order, with `at` in movie time. All in seconds.

  /** Movie time at a position of the clock. It stands still during an ad. */
  function movieTimeAt(clock, ads) {
    let adsSoFar = 0;
    for (const ad of ads) {
      if (clock <= ad.at + adsSoFar) break;
      if (clock < ad.at + adsSoFar + ad.length) return ad.at;
      adsSoFar += ad.length;
    }
    return clock - adsSoFar;
  }

  /** Where the clock is at a moment of the movie. */
  function clockAt(movieTime, ads) {
    return ads.reduce((clock, ad) => (ad.at < movieTime ? clock + ad.length : clock), movieTime);
  }
  const IS_YOUTUBE_SITE = /(^|\.)youtube\./.test(window.location.hostname);

  // Detect Video Player (YouTube, Netflix API, Prime, or HTML5 video)
  function findVideoElement() {
    const main = document.querySelector(".html5-main-video, .watch-video video, .sizing-wrapper video, #dv-web-player video, .webPlayerUIContainer video, .rendererContainer video");
    // Never treat our own call window, or the trailer on Prime's title pages, as the movie.
    return main || Array.from(document.querySelectorAll("video")).find((v) => !v.closest("#justus-party-overlay-root, .draper-player-container")) || null;
  }

  function getYouTubePlayer() {
    try {
      const ytp = document.getElementById("movie_player") || document.querySelector(".html5-video-player");
      if (ytp && typeof ytp.playVideo === "function") {
        return ytp;
      }
    } catch (e) {}
    return null;
  }

  function getNetflixPlayer() {
    try {
      const netflix = window.netflix;
      if (
        netflix &&
        netflix.appContext &&
        netflix.appContext.state &&
        netflix.appContext.state.playerApp &&
        netflix.appContext.state.playerApp.getAPI
      ) {
        const videoPlayer = netflix.appContext.state.playerApp.getAPI().videoPlayer;
        if (videoPlayer) {
          const sessionIds = videoPlayer.getAllPlayerSessionIds();
          if (sessionIds && sessionIds.length > 0) {
            for (let i = sessionIds.length - 1; i >= 0; i--) {
              const player = videoPlayer.getVideoPlayerBySessionId(sessionIds[i]);
              if (player && typeof player.play === "function") return player;
            }
            return videoPlayer.getVideoPlayerBySessionId(sessionIds[0]);
          }
        }
      }
    } catch (e) {}
    return null;
  }
  // ─────────────────────────────────────────────────────────────────
  // AMAZON PRIME VIDEO PLAYER
  // Prime pauses and resumes itself around every seek, and drops a play() that comes right
  // after one. Applied naively that leaves viewers stuck on pause, and tells the party
  // about pauses nobody made.
  // ─────────────────────────────────────────────────────────────────
  const IS_PRIME_SITE = /(^|\.)(primevideo|amazon)\./.test(window.location.hostname);
  const PRIME_SETTLE_MS = 500;
  const PRIME_MAX_SEEK_MS = 10000;

  let primeSeekWasPlaying = null; // play state from before the seek in progress, else null
  let primeTask = 0;
  const pauseFor = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // False on Prime until a movie is open: title pages keep an empty player around, and trailers
  // play in the same player.
  function isPlayerReady() {
    if (!IS_PRIME_SITE) return true;
    const v = findVideoElement();
    return Boolean(v && v.readyState >= 1 && !isTrailer(getPrimeStores()));
  }

  // Resolves once the player has settled, so the caller can keep its sync lock until then.
  async function primeGoTo(time, playing) {
    const task = ++primeTask;
    const v = findVideoElement();
    if (!v) return;
    const isReplaced = () => task !== primeTask || v !== findVideoElement();
    const play = () => v.play().catch(() => {});

    if (!playing) {
      v.pause();
      if (time !== null) v.currentTime = time;
      await pauseFor(PRIME_SETTLE_MS);
      if (!isReplaced() && !v.paused) v.pause();
      return;
    }

    const startedAt = Date.now();
    if (v.paused) {
      play();
      if (time !== null) await pauseFor(300);
      if (isReplaced()) return;
    }
    if (time !== null) v.currentTime = time + (Date.now() - startedAt) / 1000;
    for (let i = 0; i < 12; i++) {
      await pauseFor(400);
      if (isReplaced()) return;
      if (v.paused) play();
      else if (!v.seeking) return;
    }
  }

  // Reports what the user did, without the pause/play pairs Prime adds around a seek.
  function watchPrimePlayer(v, isStale, report) {
    let lastPlaying = !v.paused;
    let settleTimer = null;
    let seekStartedAt = 0;
    let isFromSync = false;
    primeSeekWasPlaying = null;

    const settle = () => {
      if (isStale()) return;
      // Still buffering the new position. (A paused player never reports the seek as done.)
      if (v.seeking && primeSeekWasPlaying && Date.now() - seekStartedAt < PRIME_MAX_SEEK_MS) {
        settleTimer = setTimeout(settle, PRIME_SETTLE_MS);
        return;
      }
      const wasPlaying = primeSeekWasPlaying;
      primeSeekWasPlaying = null;
      lastPlaying = !v.paused;
      if (isFromSync || isSyncActionInProgress) return;
      report.seeked();
      if (lastPlaying && !wasPlaying) report.play();
      if (!lastPlaying && wasPlaying) report.pause();
    };

    const onEvent = (e) => {
      if (isStale()) return;
      if (primeSeekWasPlaying === null) {
        if (e.type === "play" || e.type === "pause") {
          lastPlaying = e.type === "play";
          report[e.type]();
          return;
        }
        if (e.type !== "seeking") return;
        primeSeekWasPlaying = lastPlaying;
        seekStartedAt = Date.now();
        isFromSync = false;
      }
      if (isSyncActionInProgress) isFromSync = true;
      else lastUserActionTime = Date.now(); // keeps heartbeats from undoing the seek meanwhile
      clearTimeout(settleTimer);
      settleTimer = setTimeout(settle, PRIME_SETTLE_MS);
    };
    ["play", "pause", "seeking", "seeked"].forEach((type) => v.addEventListener(type, onEvent));

    // Someone who opens the movie late joins at the party's position, rather than
    // pulling everyone to wherever Prime resumes for them.
    v.addEventListener("loadstart", () => {
      if (!isStale() && isInParty() && !isMyAd) isSynced = isNobodyToAsk();
    });
    v.addEventListener("playing", () => {
      if (!isStale() && isInParty() && !isSynced) requestPartyState();
    });
  }
  // SCREEN WAKE LOCK CONTROLLER (Keep Screen Awake while Playing)
  // ─────────────────────────────────────────────────────────────────
  let overlayWakeLockSentinel = null;
  let isWakeLockRequested = false;

  async function setWakeLock(enable) {
    isWakeLockRequested = enable;

    // 1. Android Native Bridge
    try {
      if (window.AndroidWakeLock && typeof window.AndroidWakeLock.setKeepScreenOn === "function") {
        window.AndroidWakeLock.setKeepScreenOn(enable);
      }
    } catch (e) {}

    // 2. iOS WKWebView Message Handler Bridge
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.wakeLock) {
        window.webkit.messageHandlers.wakeLock.postMessage({ keepAwake: enable });
      }
    } catch (e) {}

    // 3. Web Screen Wake Lock API (Safari 16.4+, Chrome, Edge, Mobile Browsers)
    try {
      if ("wakeLock" in navigator && typeof navigator.wakeLock.request === "function") {
        if (enable) {
          if (!overlayWakeLockSentinel || overlayWakeLockSentinel.released) {
            overlayWakeLockSentinel = await navigator.wakeLock.request("screen");
            overlayWakeLockSentinel.addEventListener("release", () => {
              overlayWakeLockSentinel = null;
            });
          }
        } else {
          if (overlayWakeLockSentinel && !overlayWakeLockSentinel.released) {
            await overlayWakeLockSentinel.release();
            overlayWakeLockSentinel = null;
          }
        }
      }
    } catch (e) {}
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && (isWakeLockRequested || isVideoPlaying())) setWakeLock(true);
  });

  // Move the player to a time in the movie (null to stay where it is) and leave it playing or paused.
  function syncPlayerTo(movieTime, playing) {
    const time = movieTime === null ? null : toPlayerClock(movieTime);
    if (IS_PRIME_SITE) {
      setWakeLock(playing);
      return primeGoTo(time, playing);
    }
    if (!playing) pauseVideo();
    if (time !== null) seekVideo(time);
    if (playing && !isVideoPlaying()) playVideo();
  }

  function playVideo() {
    setWakeLock(true);
    // 1. Netflix Player API
    const netflixPlayer = getNetflixPlayer();
    if (netflixPlayer && typeof netflixPlayer.play === "function") {
      try {
        netflixPlayer.play();
        return;
      } catch (e) {}
    }

    // 2. YouTube Player API
    const ytp = getYouTubePlayer();
    if (ytp) {
      try {
        ytp.playVideo();
      } catch (e) {}
    }

    // YouTube Large Play Button (unstarted stream overlay)
    const ytpLargePlay = document.querySelector(".ytp-large-play-button, .ytp-cued-thumbnail-overlay-image");
    if (ytpLargePlay) {
      try {
        ytpLargePlay.click();
      } catch (e) {}
    }

    // YouTube Play/Pause Toggle button
    const ytpPlayBtn = document.querySelector(".ytp-play-button, button.player-control-play-pause-icon, .player-controls-middle button");
    const v = findVideoElement();
    if (ytpPlayBtn && v && v.paused) {
      try {
        ytpPlayBtn.click();
      } catch (e) {}
    }

    // 3. HTML5 Video Element Fallback
    if (v) {
      if (v.paused) {
        const playPromise = v.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {
            const playBtn = document.querySelector("button[data-uia='control-play-pause'], .ytp-play-button, .ytp-large-play-button");
            if (playBtn) playBtn.click();
          });
        }
      }
    }
  }

  function pauseVideo() {
    setWakeLock(false);
    // 1. Netflix Player API
    const netflixPlayer = getNetflixPlayer();
    if (netflixPlayer && typeof netflixPlayer.pause === "function") {
      try {
        netflixPlayer.pause();
        return;
      } catch (e) {}
    }

    // 2. YouTube Player API
    const ytp = getYouTubePlayer();
    if (ytp) {
      try {
        ytp.pauseVideo();
      } catch (e) {}
    }

    const v = findVideoElement();
    // YouTube Play/Pause Toggle button
    const ytpPlayBtn = document.querySelector(".ytp-play-button");
    if (ytpPlayBtn && v && !v.paused) {
      try {
        ytpPlayBtn.click();
      } catch (e) {}
    }

    // 3. HTML5 Video Element
    if (v && !v.paused) {
      try {
        v.pause();
      } catch (e) {}
      const playBtn = document.querySelector("button[data-uia='control-play-pause']");
      if (playBtn) playBtn.click();
    }
  }

  function seekVideo(timeInSeconds) {
    if (timeInSeconds < 0.5) return;
    // 1. Netflix Player API
    const netflixPlayer = getNetflixPlayer();
    if (netflixPlayer && typeof netflixPlayer.seek === "function") {
      try {
        netflixPlayer.seek(timeInSeconds * 1000);
        return;
      } catch (e) {}
    }

    // 2. YouTube Player API
    const ytp = getYouTubePlayer();
    if (ytp && typeof ytp.seekTo === "function") {
      try {
        ytp.seekTo(timeInSeconds, true);
      } catch (e) {}
    }

    // 3. HTML5 Video Element
    const v = findVideoElement();
    if (v) {
      try {
        v.currentTime = timeInSeconds;
      } catch (e) {}
    }
  }

  // Straight on the element: it takes any speed, where the sites' own menus only have steps.
  let rateSetHere = 1;
  function setPlaybackRate(rate) {
    rateSetHere = rate;
    const v = findVideoElement();
    if (!v || isOwnRate(v.playbackRate)) return;
    try { v.playbackRate = rate; } catch (e) {}
  }

  function isOwnRate(rate) {
    return Math.abs(rate - rateSetHere) < 0.001;
  }

  // Site players keep their own volume, so go through their API when there is one.
  function getPlayerVolume() {
    try {
      const netflixPlayer = getNetflixPlayer();
      if (typeof netflixPlayer?.getVolume === "function") return netflixPlayer.getVolume();
      const ytp = getYouTubePlayer();
      if (typeof ytp?.getVolume === "function") return ytp.isMuted?.() ? 0 : ytp.getVolume() / 100;
    } catch (e) {}
    const v = findVideoElement();
    if (!v) return 1;
    return v.muted ? 0 : v.volume;
  }

  function setPlayerVolume(volume) {
    try {
      const netflixPlayer = getNetflixPlayer();
      const ytp = getYouTubePlayer();
      if (typeof netflixPlayer?.setVolume === "function") {
        netflixPlayer.setVolume(volume);
      } else if (typeof ytp?.setVolume === "function") {
        ytp.setVolume(Math.round(volume * 100));
        if (volume > 0) ytp.unMute?.();
      } else {
        const v = findVideoElement();
        if (v) v.volume = volume;
      }
    } catch (e) {}
    const v = findVideoElement();
    if (v && volume > 0 && v.muted) v.muted = false;
  }

  /** The player's own clock, which may include ads: see getMovieTime() in ads.js. */
  function getCurrentVideoTime() {
    const netflixPlayer = getNetflixPlayer();
    if (netflixPlayer && typeof netflixPlayer.getCurrentTime === "function") {
      return netflixPlayer.getCurrentTime() / 1000;
    }
    const ytp = getYouTubePlayer();
    if (ytp && typeof ytp.getCurrentTime === "function") {
      const t = ytp.getCurrentTime();
      if (typeof t === "number" && !isNaN(t) && t > 0) return t;
    }
    const v = findVideoElement();
    return v ? v.currentTime : 0;
  }

  function isVideoPlaying() {
    if (primeSeekWasPlaying !== null) return primeSeekWasPlaying;
    const netflixPlayer = getNetflixPlayer();
    if (netflixPlayer && typeof netflixPlayer.isPlaying === "function") {
      return netflixPlayer.isPlaying();
    }
    const ytp = getYouTubePlayer();
    if (ytp && typeof ytp.getPlayerState === "function") {
      const s = ytp.getPlayerState();
      // 1 = PLAYING, 3 = BUFFERING
      if (s === 1 || s === 3) return true;
      if (s === 2 || s === 0 || s === -1) return false;
    }
    const v = findVideoElement();
    return Boolean(v && !v.paused && !v.ended);
  }

  function formatTime(seconds) {
    if (isNaN(seconds) || seconds < 0) return "00:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const formattedMins = mins < 10 ? `0${mins}` : `${mins}`;
    const formattedSecs = secs < 10 ? `0${secs}` : `${secs}`;
    return `${formattedMins}:${formattedSecs}`;
  }
  // ─────────────────────────────────────────────────────────────────
  // ADS IN THIS PLAYER: is one showing, and what time is it in the movie itself
  //
  // On Prime the ads are part of the video: after a 60-second ad its clock is a minute ahead of
  // a device that had none. So everything sent to the party is movie time, without the ads.
  // YouTube's player already answers in movie time. Netflix doesn't say, so there the jump in
  // its clock during an ad is measured.
  // ─────────────────────────────────────────────────────────────────
  const PRIME_MOVIE_PARTS = ["Feature", "UnresolvedMain"]; // the rest is ads, promos and recaps
  const NETFLIX_AD_SELECTOR = "[data-uia='ads-info-container'], [data-uia='ads-info-time']";
  const PRIME_AD_SELECTOR = "[class*='atvwebplayersdk-ad-timer']";
  const YOUTUBE_AD_SELECTOR = ".html5-video-player.ad-showing, .html5-video-player.ad-interrupting";

  let primeStores = null;      // Prime's own player state, read from its page
  let primeStoresAt = 0;
  let clockOffset = 0;         // Prime's clock compared to its timeline; normally 0
  let areAdsInClock = true;
  let lastClockSample = null;
  let measuredAds = [];        // for players that don't list their ads
  let measuredFor = "";
  let clockBeforeAd = null;
  let lastJumpAt = 0;

  // Prime's page is built with React, which keeps the player's state reachable from its elements.
  function getPrimeStores() {
    // Prime makes a new player for every movie, so look again now and then
    if (Date.now() - primeStoresAt < (primeStores ? 2000 : 300)) return primeStores;
    primeStoresAt = Date.now();
    primeStores = null;
    let looked = 0;
    for (const el of document.querySelectorAll("#dv-web-player *, .webPlayerUIContainer *")) {
      const key = Object.keys(el).find((k) => /^__react(Fiber|InternalInstance)\$/.test(k));
      if (!key) continue;
      for (let node = el[key]; node; node = node.return) {
        const stores = node.stateNode?.context?.stores;
        if (stores?.timeline && stores.adPlayback) return (primeStores = stores);
      }
      if (++looked >= 40) break;
    }
    return null;
  }

  function isTrailer(stores) {
    return stores?.uiConfigurations?.currentContentConfig?.trailer === true;
  }

  /** Prime's ID of the movie or episode in the player. "" without one, and for a trailer. */
  function getPrimeTitle() {
    if (!IS_PRIME_SITE) return "";
    try {
      const stores = getPrimeStores();
      const id = String(stores?.timeline?.playhead?.item?.period?.chapter?.title?.id || "");
      return !isTrailer(stores) && /^amzn1\.dv\.gti\.[\w-]+$/.test(id) ? id : "";
    } catch {
      return "";
    }
  }

  /** Prime's timeline as { ads: [{ at, length }], part, time, adsBefore } in seconds, or null. */
  function readPrimeTimeline() {
    try {
      const timeline = getPrimeStores()?.timeline;
      const playhead = timeline?.playhead;
      if (!playhead?.item) return null;
      const titleOf = (item) => item.period?.chapter?.title?.id;
      const isMovie = (item) => PRIME_MOVIE_PARTS.includes(item.contentInfo?.contentType);
      const ads = [];
      let movie = 0;
      let extra = 0;
      let now = null;
      for (const item of timeline.items) {
        if (titleOf(item) !== titleOf(playhead.item)) continue;
        if (item === playhead.item || (item.id && item.id === playhead.item.id)) {
          const into = playhead.offsetMs / 1000;
          now = { part: item, isAd: !isMovie(item), time: movie + (isMovie(item) ? into : 0), adsBefore: extra + (isMovie(item) ? 0 : into) };
        }
        const length = Number.isFinite(item.durationMs) ? item.durationMs / 1000 : 0;
        if (isMovie(item)) { movie += length; continue; }
        if (length) ads.push({ at: movie, length });
        extra += length;
      }
      return now && Number.isFinite(now.time) ? { ads, ...now } : null;
    } catch {
      return null; // Prime changed its page: go by what is on screen
    }
  }

  function isAdShowing() {
    if (IS_YOUTUBE_SITE) return Boolean(document.querySelector(YOUTUBE_AD_SELECTOR));
    if (IS_PRIME_SITE) {
      const timeline = readPrimeTimeline();
      if (timeline) return timeline.isAd;
    }
    const isVisible = (el) => (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0);
    return [...document.querySelectorAll(IS_PRIME_SITE ? PRIME_AD_SELECTOR : NETFLIX_AD_SELECTOR)].some(isVisible);
  }

  function adsInClock() {
    if (!areAdsInClock) return [];
    return (IS_PRIME_SITE && readPrimeTimeline()?.ads) || (measuredFor === movieUrl() ? measuredAds : []);
  }

  function getMovieTime() {
    return Math.max(0, movieTimeAt(getCurrentVideoTime() - clockOffset, adsInClock()));
  }

  function toPlayerClock(movieTime) {
    return clockAt(movieTime, adsInClock()) + clockOffset;
  }

  /** Runs a few times a second while the movie plays, to see how the clock treats ads. */
  function followClock(v) {
    if (v.seeking) lastJumpAt = Date.now();
    const hasJumped = Date.now() - lastJumpAt < 1500;
    if (hasJumped) clockBeforeAd = null;
    if (hasJumped || v.paused) { lastClockSample = null; return; }
    clockBeforeAd = getCurrentVideoTime();
    const timeline = IS_PRIME_SITE ? readPrimeTimeline() : null;
    if (!timeline || timeline.isAd) { lastClockSample = null; return; }

    // Prime updates its timeline about four times a second, so it runs slightly behind
    const difference = clockBeforeAd - timeline.time;
    const hasAds = timeline.adsBefore <= 1 || Math.abs(difference - timeline.adsBefore) <= Math.abs(difference);
    const rest = difference - (hasAds ? timeline.adsBefore : 0);
    const offset = Math.abs(rest) < 1 ? 0 : rest;
    const last = lastClockSample;
    lastClockSample = { part: timeline.part, time: timeline.time, offset, hasAds };
    // Only believe it when the timeline moves along and says the same twice
    if (!last || last.part !== timeline.part || last.time === timeline.time) return;
    if (last.hasAds !== hasAds || Math.abs(last.offset - offset) > 0.6) return;
    if (timeline.adsBefore > 1) areAdsInClock = hasAds;
    if (Math.abs(clockOffset - offset) > 0.6) clockOffset = offset;
  }

  /** After an ad on a player that doesn't list them: did its clock run on during the ad? */
  function measureAd(clockAfter, shownForMs) {
    if (IS_YOUTUBE_SITE || clockBeforeAd === null || (IS_PRIME_SITE && readPrimeTimeline())) return;
    const length = clockAfter - clockBeforeAd;
    if (length < 3 || length > shownForMs / 1000 + 5) return; // it stood still, or someone jumped
    if (measuredFor !== movieUrl()) { measuredFor = movieUrl(); measuredAds = []; }
    const at = movieTimeAt(clockBeforeAd, measuredAds);
    measuredAds = [...measuredAds, { at, length }].sort((a, b) => a.at - b.at);
  }
  // ─── Chat: sent to whoever is in the party, kept only in this tab ───────────
  const MAX_CHAT_MESSAGES = 200;
  const MAX_CHAT_LENGTH = 500;

  let chatMessages = readSession("justus_chat") || []; // { name, text, isMine }
  let unreadCount = 0;

  function addChatMessage(message) {
    chatMessages = [...chatMessages, message].slice(-MAX_CHAT_MESSAGES);
    saveSession("justus_chat", chatMessages);
    renderChat();
  }

  function sendChat(text) {
    const message = text.trim().slice(0, MAX_CHAT_LENGTH);
    if (!message) return false;
    if (!isConnected || !isInParty()) {
      showNotice("Not connected. Try again in a moment.");
      return false;
    }
    sendToParty("CHAT", { text: message });
    addChatMessage({ name: "You", text: message, isMine: true });
    return true;
  }

  function receiveChat(payload) {
    const text = String(payload.text || "").slice(0, MAX_CHAT_LENGTH);
    if (!text) return;
    const name = labelOf(payload.from);
    addChatMessage({ name, text, isMine: false });
    if (isChatVisible()) return;
    unreadCount++;
    showNotice(`${name}: ${text}`);
    renderPanel();
  }

  function clearChat() {
    chatMessages = [];
    unreadCount = 0;
    saveSession("justus_chat", null);
    renderChat();
  }
  // ─── Look of the floating button, the messages and the window's controls ────
  const ICON = (paths, size = 20) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICONS = {
    mic: ICON('<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>'),
    micOff: ICON('<path d="m2 2 20 20"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V5a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/><path d="M12 19v3"/>'),
    cam: ICON('<path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2"/>'),
    camOff: ICON('<path d="m2 2 20 20"/><path d="M10.7 6H14a2 2 0 0 1 2 2v2.5l1 1L22 8v8"/><path d="M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2"/>'),
    flip: ICON('<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/>'),
    chat: ICON('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>'),
    end: ICON('<path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 1.72 1.84 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/><path d="m22 2-20 20"/>'),
    home: ICON('<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9 22v-9h6v9"/>', 18),
    back: ICON('<path d="m15 18-6-6 6-6"/>', 18),
  };

  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const BASE_CSS = `
    * { box-sizing: border-box; font-family: ${FONT}; }
    [hidden] { display: none !important; }
    button { margin: 0; border: 0; padding: 0; color: inherit; background: none; font-size: 13px; font-weight: 600; cursor: pointer; touch-action: manipulation; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    button:focus-visible, input:focus-visible { outline: 2px solid #A5B4FC; outline-offset: 2px; }
    .badge { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: #DC2626; color: #fff; font-size: 11px; line-height: 18px; text-align: center; font-weight: 700; }
  `;

  const FLOATING_CSS = `${BASE_CSS}
    :host { display: block; color: #F1F5F9; }
    .pill { position: absolute; right: max(16px, env(safe-area-inset-right)); bottom: calc(96px + env(safe-area-inset-bottom)); display: flex; align-items: stretch; height: 44px; border-radius: 22px; background: #12141F; border: 1px solid rgba(255,255,255,0.22); box-shadow: 0 8px 24px rgba(0,0,0,0.55); overflow: hidden; pointer-events: auto; transition: opacity 0.4s; }
    .pill.quiet { opacity: 0.3; }
    .pill button { display: flex; align-items: center; gap: 8px; padding: 0 16px; max-width: 260px; }
    .pill span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pill #pill-home { padding: 0 12px 0 14px; border-right: 1px solid rgba(255,255,255,0.16); }
    .pill.live { background: #4338CA; }
    .notice { position: absolute; top: calc(24px + env(safe-area-inset-top)); left: 50%; transform: translateX(-50%); max-width: min(420px, 86vw); padding: 10px 16px; border-radius: 12px; background: rgba(18,20,31,0.94); border: 1px solid rgba(255,255,255,0.16); font-size: 14px; line-height: 1.4; text-align: center; overflow-wrap: anywhere; opacity: 0; transition: opacity 0.25s; }
    .notice.on { opacity: 1; }
    @media (prefers-reduced-motion: reduce) { .pill, .notice { transition: none; } }
  `;

  const CONTROLS_CSS = `${BASE_CSS}
    :host { display: block; color: #F1F5F9; }
    #main, #chat-page { padding: 10px 12px 12px; }
    .bar { display: flex; justify-content: center; gap: 8px; margin-bottom: 6px; }
    .round { position: relative; flex: none; width: 40px; height: 40px; border-radius: 20px; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.14); }
    .round.off { background: rgba(255,255,255,0.05); color: #94A3B8; }
    .round.red { background: #B91C1C; }
    .round .badge { position: absolute; top: -4px; right: -4px; }
    .wide { display: block; width: 100%; height: 40px; border-radius: 10px; background: #4F46E5; margin-bottom: 8px; }
    .row { display: grid; grid-template-columns: 44px 1fr 38px; align-items: center; gap: 8px; height: 36px; font-size: 13px; }
    .row output { text-align: right; color: #CBD5E1; font-size: 12px; font-variant-numeric: tabular-nums; }
    input[type="range"] { width: 100%; height: 36px; margin: 0; accent-color: #818CF8; touch-action: pan-y; }
    input:disabled { opacity: 0.35; }
    .hint { margin: 0 0 6px; font-size: 12px; line-height: 1.4; color: #A3B0C2; }
    .foot { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 6px; }
    .foot button { height: 36px; border-radius: 10px; background: rgba(255,255,255,0.08); }
    .foot #leave { color: #FCA5A5; }
    .head { display: flex; align-items: center; height: 32px; }
    .head button { display: flex; align-items: center; gap: 2px; height: 32px; padding-right: 10px; margin-left: -4px; }
    #messages { height: 144px; overflow-y: auto; overscroll-behavior: contain; margin: 4px 0 8px; font-size: 14px; line-height: 1.4; -webkit-user-select: text; user-select: text; }
    #messages p { margin: 0 0 6px; overflow-wrap: anywhere; }
    #messages b { color: #A5B4FC; font-weight: 600; margin-right: 6px; }
    #messages .mine b { color: #CBD5E1; }
    #messages .empty { color: #A3B0C2; }
    .reactions { display: grid; grid-template-columns: repeat(5, 1fr); justify-items: center; margin-bottom: 8px; }
    .reactions button { width: 36px; height: 36px; font-size: 20px; line-height: 36px; border-radius: 10px; }
    form { display: flex; gap: 8px; margin: 0; }
    form input { flex: 1; min-width: 0; height: 40px; padding: 0 12px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.2); background: #090A14; color: #F1F5F9; font-size: 16px; } /* 16px: iOS zooms in on anything smaller */
    form button { flex: none; height: 40px; padding: 0 14px; border-radius: 10px; background: #4F46E5; }
    @media (hover: hover) { button:hover { filter: brightness(1.2); } }
  `;
  // ─────────────────────────────────────────────────────────────────
  // THE BUTTON AND THE WINDOW
  //
  // #justus-party-overlay-root      covers the screen, lets taps through
  //   floating (shadow)             the button and short messages
  //   panel                         the movable window, while in a party
  //     stage                       everyone's video
  //     controls (shadow)           call buttons, volume, Home / Hide / Leave, and chat
  //
  // Streaming sites' CSS can't reach into the shadow parts. The videos stay outside them,
  // with inline styles: iOS WKWebView doesn't play video inline inside a shadow root.
  // ─────────────────────────────────────────────────────────────────
  const HIDE_CONTROLS_AFTER_MS = 6000;
  const REACTIONS = ["❤️", "😂", "🍿", "🔥", "😮", ...OUR_NAMES.map((n) => n.emoji), "👏"];

  function makeElement(tag, css, parent) {
    const el = document.createElement(tag);
    el.style.cssText = css;
    parent?.appendChild(el);
    return el;
  }

  function makeVideo(css, parent) {
    const video = makeElement("video", css, parent);
    video.muted = true; // sound goes through call-audio.js
    video.playsInline = true;
    for (const [name, value] of [["playsinline", ""], ["webkit-playsinline", ""], ["x-webkit-airplay", "deny"], ["disablepictureinpicture", ""], ["controlslist", "nodownload nofullscreen noremoteplayback"]]) {
      video.setAttribute(name, value);
    }
    return video;
  }

  const root = makeElement("div", "all:initial;position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;display:block;overflow:visible;background:transparent;z-index:2147483647;pointer-events:none;");
  root.id = "justus-party-overlay-root";

  // ── the button and short messages ─────────────────────────────────────────
  const floatingHost = makeElement("div", "position:absolute;inset:0;display:block;pointer-events:none;", root);
  const floating = floatingHost.attachShadow({ mode: "open" });
  setHtml(floating, `
    <style>${FLOATING_CSS}</style>
    <div class="pill" id="pill" hidden>
      <button id="pill-home" aria-label="Home">${ICONS.home}</button>
      <button id="pill-go"><span id="pill-text"></span><b class="badge" id="pill-badge" hidden></b></button>
    </div>
    <div class="notice" id="notice" role="status"></div>
  `);
  const pill = floating.getElementById("pill");

  let noticeTimer = null;
  let steadyNotice = "";
  function showNotice(text) {
    const notice = floating.getElementById("notice");
    notice.textContent = text;
    notice.classList.add("on");
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(showSteadyNotice, Math.min(8000, 2500 + text.length * 40));
  }

  /** Stays on screen until it is replaced by "", and comes back after short messages. */
  function setSteadyNotice(text) {
    if (text === steadyNotice) return;
    steadyNotice = text;
    clearTimeout(noticeTimer);
    showSteadyNotice();
  }
  function showSteadyNotice() {
    const notice = floating.getElementById("notice");
    if (steadyNotice) notice.textContent = steadyNotice;
    notice.classList.toggle("on", Boolean(steadyNotice));
  }

  // ── the window ────────────────────────────────────────────────────────────
  const panel = makeElement("div", `position:absolute;display:none;width:264px;box-sizing:border-box;background:#12141F;border:1px solid rgba(255,255,255,0.2);border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,0.7);overflow:hidden;pointer-events:auto;cursor:default;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;font-family:${FONT};`, root);
  panel.id = "justus-panel";
  const stage = makeElement("div", "position:relative;width:100%;background:#090A14;cursor:grab;touch-action:none;", panel);
  const tiles = makeElement("div", "position:absolute;inset:0;display:grid;gap:2px;", stage);
  const stageText = makeElement("div", "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:0 20px;color:#CBD5E1;font-size:13px;font-weight:600;line-height:1.4;text-align:center;box-sizing:border-box;", stage);
  const ownVideo = makeVideo("position:absolute;top:8px;left:8px;width:64px;height:48px;object-fit:cover;border-radius:8px;border:1.5px solid rgba(255,255,255,0.55);background:#1A1C2A;box-sizing:border-box;display:none;", stage);

  const controlsHost = makeElement("div", "display:block;", panel);
  const controls = controlsHost.attachShadow({ mode: "open" });
  setHtml(controls, `
    <style>${CONTROLS_CSS}</style>
    <div id="main">
      <button class="wide" id="hear" hidden>Tap to hear the call</button>
      <button class="wide" id="start-call" hidden>Start call</button>
      <button class="wide" id="to-movie" hidden></button>
      <div class="bar">
        <button class="round" id="mic"></button>
        <button class="round" id="cam"></button>
        <button class="round" id="flip" aria-label="Switch camera">${ICONS.flip}</button>
        <button class="round" id="open-chat" aria-label="Chat">${ICONS.chat}<b class="badge" id="chat-badge" hidden></b></button>
        <button class="round red" id="end" aria-label="End call">${ICONS.end}</button>
      </div>
      <label class="row"><span>Movie</span><input type="range" id="video" min="0" max="100" aria-label="Movie volume"><output id="video-value"></output></label>
      <label class="row"><span>Call</span><input type="range" id="call" min="0" max="100" aria-label="Call volume"><output id="call-value"></output></label>
      <p class="hint" id="locked-hint" hidden>Use the volume buttons for the movie. Update the app to get this slider.</p>
      <div class="foot"><button id="home">Home</button><button id="hide">Hide</button><button id="leave">Leave</button></div>
    </div>
    <div id="chat-page" hidden>
      <div class="head"><button id="close-chat">${ICONS.back}Back</button></div>
      <div id="messages" role="log" aria-label="Chat"></div>
      <div class="reactions">${REACTIONS.map((r) => `<button data-reaction="${r}" aria-label="Send ${r}">${r}</button>`).join("")}</div>
      <form><input id="chat-input" maxlength="${MAX_CHAT_LENGTH}" placeholder="Message" aria-label="Message" autocomplete="off" enterkeyhint="send"><button>Send</button></form>
    </div>
  `);
  const control = (id) => controls.getElementById(id);

  let isPanelOpen = false;
  let areControlsOpen = false;
  let isDraggingSlider = false;
  let lastTouchedAt = 0;     // the window
  let lastActivityAt = 0;    // anywhere on the page
  const tileNodes = new Map(); // id → { box, video, note, label, track }

  const isChatVisible = () => isPanelOpen && !control("chat-page").hidden;

  function showPanel(open) {
    isPanelOpen = open;
    panel.style.display = open ? "block" : "none";
    if (!open) { control("chat-page").hidden = true; control("main").hidden = false; }
    if (open) { openControls(); playTiles(); }
    renderPanel();
  }

  function openControls() {
    lastTouchedAt = Date.now();
    if (areControlsOpen) return;
    areControlsOpen = true;
    renderPanel();
  }

  function openChat(open) {
    control("chat-page").hidden = !open;
    control("main").hidden = open;
    if (open) { unreadCount = 0; renderChat(); }
    lastTouchedAt = Date.now();
    renderPanel();
  }

  setInterval(() => {
    if (!areControlsOpen || !isPanelOpen || isDraggingSlider || isChatVisible()) return;
    if (Date.now() - lastTouchedAt < HIDE_CONTROLS_AFTER_MS) return;
    areControlsOpen = false;
    renderPanel();
  }, 1000);

  // ── drawing ───────────────────────────────────────────────────────────────
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }
  function setIcon(el, icon) {
    if (el.dataset.icon === icon) return;
    el.dataset.icon = icon;
    setHtml(el, ICONS[icon]);
  }
  function setBadge(el, count) {
    el.hidden = !count;
    setText(el, count > 99 ? "99+" : String(count));
  }

  function renderPanel() {
    renderPill();
    if (!isPanelOpen) return;
    renderStage();
    controlsHost.style.display = areControlsOpen ? "block" : "none";

    const canCall = isVideoCallActive || isLkConnecting;
    const hasOthers = otherMembers().length > 0;
    control("hear").hidden = !isSoundBlocked;
    control("start-call").hidden = canCall || !isCallOff || !hasOthers;
    const party = partyMovie();
    const isElsewhere = Boolean(party) && !isSameVideo(party.url, movieUrl());
    control("to-movie").hidden = !isElsewhere;
    if (isElsewhere) setText(control("to-movie"), `Go to ${labelOf(party.id)}'s movie`);
    setIcon(control("mic"), isMicEnabled ? "mic" : "micOff");
    control("mic").setAttribute("aria-label", isMicEnabled ? "Turn mic off" : "Turn mic on");
    control("mic").classList.toggle("off", !isMicEnabled);
    setIcon(control("cam"), isCamEnabled ? "cam" : "camOff");
    control("cam").setAttribute("aria-label", isCamEnabled ? "Turn camera off" : "Turn camera on");
    control("cam").classList.toggle("off", !isCamEnabled);
    control("mic").hidden = control("cam").hidden = control("end").hidden = !canCall;
    control("flip").hidden = !canCall || !(IS_IOS || IS_ANDROID);
    setBadge(control("chat-badge"), unreadCount);
    renderVolumes();
    placePanel();
  }

  function renderPill() {
    const others = otherMembers();
    let text;
    if (!partyId) text = "Set up JustUS";
    else if (isInParty()) text = `JustUS · ${others.length + 1}`;
    else if (others.length) text = `Join ${labelOf(others[0].id)}${others.length > 1 ? ` + ${others.length - 1}` : ""}`;
    else text = "Watch together";
    setText(floating.getElementById("pill-text"), text);
    setBadge(floating.getElementById("pill-badge"), isInParty() ? unreadCount : 0);
    const canJoin = !isInParty() && others.length > 0;
    pill.classList.toggle("live", canJoin);
    pill.classList.toggle("quiet", !canJoin && isVideoPlaying() && Date.now() - lastActivityAt > 4000);
    // On a computer, stay out of the way until there is a movie or a party
    const isUseful = IS_IOS || IS_ANDROID || others.length > 0 || isInParty() || isWatching() || videoKey(location.href);
    pill.hidden = isPanelOpen || !isUseful;
    floating.getElementById("pill-home").hidden = !(IS_IOS || IS_ANDROID);
  }

  function stageMessage() {
    if (isCallOff) return "You left the call";
    if (!isConnected) return isUnreachable ? "Can't reach JustUS. Trying again…" : "Connecting…";
    if (!otherMembers().length) return `Waiting for ${partnerOf(myName) || "others"} to join`;
    if (callFailures) return "The call didn't connect. Trying again…";
    return isVideoCallActive ? "Waiting for others in the call" : "Connecting the call…";
  }

  function renderStage() {
    for (const [id, node] of tileNodes) {
      if (callPeople.has(id)) continue;
      node.video.srcObject = null;
      node.box.remove();
      tileNodes.delete(id);
    }
    for (const [id, person] of callPeople) {
      const node = tileNodes.get(id) || makeTile(id);
      const member = members.find((m) => m.id === id);
      setText(node.label, member ? labelOf(id) : withEmoji(person.name));
      if (node.track !== person.track) {
        node.track = person.track;
        if (person.track) setVideoSrc(node.video, new MediaStream([person.track]));
        else node.video.srcObject = null;
      }
      const hasPicture = Boolean(person.track) && member?.cam !== false;
      node.video.style.visibility = hasPicture ? "visible" : "hidden";
      node.note.style.display = hasPicture ? "none" : "flex";
      setText(node.note, member?.cam === false ? "Camera off" : "Starting camera…");
    }

    const count = callPeople.size;
    const layout = tileLayout(count);
    const width = Math.min(layout.width, window.innerWidth - 24);
    panel.style.width = `${width}px`;
    stage.style.height = count ? `${Math.round((layout.height * width) / layout.width)}px` : "88px";
    tiles.style.gridTemplateColumns = `repeat(${layout.columns}, 1fr)`;
    tiles.style.gridTemplateRows = `repeat(${layout.rows}, 1fr)`;
    stageText.style.display = count ? "none" : "flex";
    if (!count) setText(stageText, stageMessage());
    renderOwnCamera();
  }

  function makeTile(id) {
    const box = makeElement("div", "position:relative;overflow:hidden;background:#0D0F1A;min-width:0;min-height:0;", tiles);
    const video = makeVideo("position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;background:#0D0F1A;", box);
    const note = makeElement("div", "position:absolute;inset:0;display:none;align-items:center;justify-content:center;color:#A3B0C2;font-size:12px;font-weight:600;", box);
    const label = makeElement("div", "position:absolute;right:6px;bottom:6px;max-width:calc(100% - 12px);box-sizing:border-box;padding:2px 8px;border-radius:8px;background:rgba(9,10,20,0.72);color:#F1F5F9;font-size:12px;font-weight:600;line-height:1.5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", box);
    const node = { box, video, note, label, track: null };
    tileNodes.set(id, node);
    return node;
  }

  function renderOwnCamera() {
    const track = isCamEnabled ? localCameraStream?.getVideoTracks()[0] : null;
    if (track?.readyState !== "live") {
      ownVideo.style.display = "none";
      if (!localCameraStream) ownVideo.srcObject = null;
      return;
    }
    if (ownVideo.srcObject?.getVideoTracks()[0] !== track) setVideoSrc(ownVideo, new MediaStream([track]));
    else if (ownVideo.paused) ownVideo.play().catch(() => {});
    ownVideo.style.display = "block";
  }

  // Mirrors LiveKit's own Safari workaround in Track.ts:
  //   - No `autoplay` attribute (iOS low-power mode shows pause overlay)
  //   - srcObject assigned twice with setTimeout(0) to force WebKit repaint
  //   - play() called exactly once, inside the timeout
  function setVideoSrc(videoEl, stream) {
    videoEl.srcObject = stream;
    setTimeout(() => {
      if (videoEl.srcObject !== stream) return;
      videoEl.srcObject = stream;
      videoEl.play().catch((err) => {
        // AbortError = a second play() raced us; ignore.
        if (err?.name !== "AbortError") console.warn("[JustUS] play():", err);
      });
    }, 0);
  }

  /** Browsers pause these when the window moves, hides or comes back from the background. */
  function playTiles() {
    for (const video of [ownVideo, ...[...tileNodes.values()].map((n) => n.video)]) {
      if (video.srcObject && video.paused) video.play().catch(() => {});
    }
  }

  function renderVolumes() {
    const canSetVideo = canSetVideoVolume();
    const video = Math.round(getVideoVolume() * 100);
    const call = Math.round(getCallVolume() * 100);
    control("video").value = video;
    control("video").disabled = !canSetVideo;
    setText(control("video-value"), canSetVideo ? `${video}%` : "–");
    control("call").value = call;
    setText(control("call-value"), `${call}%`);
    control("locked-hint").hidden = canSetVideo;
  }

  function renderChat() {
    const list = control("messages");
    list.textContent = "";
    if (!chatMessages.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "No messages yet";
      list.appendChild(empty);
    }
    for (const message of chatMessages) {
      const line = document.createElement("p");
      const name = document.createElement("b");
      name.textContent = message.name;
      if (message.isMine) line.className = "mine";
      line.append(name, message.text); // as text, never as HTML
      list.appendChild(line);
    }
    list.scrollTop = list.scrollHeight;
  }

  // ── position ──────────────────────────────────────────────────────────────
  // Kept as distances from the bottom right corner, so the window grows up and to the left.
  let place = { right: 16, bottom: 96 };
  try { place = { ...place, ...JSON.parse(readSetting("justus_window") || "{}") }; } catch {}

  function placePanel() {
    const { offsetWidth: width, offsetHeight: height } = panel;
    const view = window.visualViewport;
    const keyboard = view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0;
    const fit = (value, size, space) => Math.max(4, Math.min(space - size - 4, value));
    const bottom = Math.max(place.bottom, keyboard > 80 ? keyboard + 8 : 0);
    panel.style.right = `${fit(place.right, width, window.innerWidth)}px`;
    panel.style.bottom = `${fit(bottom, height, window.innerHeight)}px`;
  }
  window.addEventListener("resize", () => { if (isPanelOpen) renderPanel(); });
  window.visualViewport?.addEventListener("resize", () => { if (isPanelOpen) placePanel(); });

  (function makeWindowMovable() {
    let drag = null;
    const start = (x, y) => {
      const box = panel.getBoundingClientRect();
      drag = { x, y, right: window.innerWidth - box.right, bottom: window.innerHeight - box.bottom, moved: false };
    };
    const move = (x, y) => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 8) return;
      drag.moved = true;
      place = { right: drag.right - (x - drag.x), bottom: drag.bottom - (y - drag.y) };
      placePanel();
    };
    const end = () => {
      if (!drag) return;
      const { moved } = drag;
      drag = null;
      if (!moved) return false;
      place = { right: parseFloat(panel.style.right), bottom: parseFloat(panel.style.bottom) };
      saveSetting("justus_window", JSON.stringify(place));
      return true;
    };
    const toggleControls = () => {
      if (!areControlsOpen) { openControls(); return; }
      if (isChatVisible()) return;
      areControlsOpen = false;
      renderPanel();
    };

    // Touch events on touch screens: pointer events get cancelled there by YouTube's gestures
    stage.addEventListener("touchstart", (e) => { e.preventDefault(); start(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
    stage.addEventListener("touchmove", (e) => { e.preventDefault(); move(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
    stage.addEventListener("touchend", (e) => { e.preventDefault(); if (end() === false) toggleControls(); }, { passive: false });
    stage.addEventListener("touchcancel", () => { drag = null; });

    stage.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch" || e.button !== 0) return;
      try { stage.setPointerCapture(e.pointerId); } catch {}
      start(e.clientX, e.clientY);
    });
    stage.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") move(e.clientX, e.clientY); });
    stage.addEventListener("pointerup", (e) => { if (e.pointerType !== "touch") end(); });
    // With a mouse, pointing at the window is enough to open its controls
    panel.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") openControls(); });
  })();

  // ── buttons ───────────────────────────────────────────────────────────────
  const onTap = (id, handler) =>
    bindOverlayTap(control(id), () => { lastTouchedAt = Date.now(); unlockCallAudio(); handler(); });
  onTap("hear", allowSound);
  onTap("start-call", restartCall);
  onTap("to-movie", goToPartyMovie);
  onTap("mic", toggleMic);
  onTap("cam", toggleCam);
  onTap("flip", flipCamera);
  onTap("end", endCall);
  onTap("open-chat", () => openChat(true));
  onTap("close-chat", () => openChat(false));
  onTap("home", goHome);
  onTap("hide", () => showPanel(false));
  onTap("leave", leaveParty);
  controls.querySelectorAll("[data-reaction]").forEach((btn) => bindOverlayTap(btn, () => sendChat(btn.dataset.reaction)));

  bindOverlayTap(floating.getElementById("pill-home"), goHome);
  bindOverlayTap(floating.getElementById("pill-go"), () => {
    unlockCallAudio();
    if (!partyId) openPage(HOME_URL);
    else if (isInParty()) showPanel(true);
    else enterParty();
  });

  control("video").addEventListener("input", (e) => { lastTouchedAt = Date.now(); setVideoVolume(e.target.value / 100); });
  control("call").addEventListener("input", (e) => { lastTouchedAt = Date.now(); setCallVolume(e.target.value / 100); });
  ["video", "call"].forEach((id) => {
    control(id).addEventListener("pointerdown", () => { isDraggingSlider = true; });
    ["pointerup", "pointercancel", "change"].forEach((type) =>
      control(id).addEventListener(type, () => { isDraggingSlider = false; lastTouchedAt = Date.now(); })
    );
  });
  controls.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (sendChat(control("chat-input").value)) control("chat-input").value = "";
  });

  // ── living inside someone else's page ─────────────────────────────────────
  // Taps and keys meant for us must not reach the site (on YouTube, "m" mutes and "k" pauses)
  ["click", "dblclick", "mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "touchmove", "touchend", "wheel", "contextmenu", "submit"].forEach((type) =>
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  );
  ["keydown", "keyup", "keypress"].forEach((type) =>
    window.addEventListener(type, (e) => { if (root.contains(e.target)) e.stopImmediatePropagation(); }, true)
  );
  ["pointermove", "pointerdown", "touchstart", "keydown"].forEach((type) =>
    window.addEventListener(type, () => {
      lastActivityAt = Date.now();
      if (pill.classList.contains("quiet")) pill.classList.remove("quiet");
    }, { capture: true, passive: true })
  );

  // In full screen, Chrome only shows and only lets people use what is inside that element
  function mountPoint() {
    const full = document.fullscreenElement;
    if (full && !["VIDEO", "IFRAME", "HTML", "BODY"].includes(full.tagName)) return full;
    return document.body || document.documentElement;
  }

  function ensureMounted() {
    const parent = mountPoint();
    if (!parent || root.parentElement === parent) return;
    try {
      parent.moveBefore(root, null); // newer browsers: keeps the videos playing
    } catch {
      parent.appendChild(root);
    }
    playTiles();
  }
  document.addEventListener("fullscreenchange", ensureMounted);
  // ─── Call audio: microphone, the others' voices, and volume balance ─────────
  //
  // Why the video used to get quieter in a call: on iOS, capturing the mic with
  // echo cancelling on starts Apple's voice processing, which turns down every
  // other sound. WebKit then keeps that "call" audio session for as long as the
  // video plays, even after the mic has stopped. So:
  //   - the mic is captured only while it is on, and released when it is muted
  //   - the page's audio session goes back to "playback" whenever the mic is off
  //   - on headphones, where there is no echo, echo cancelling stays off, so the
  //     video is not turned down while talking either
  //
  // iPhones also ignore video.volume and audio.volume (iPads do not). There the
  // call plays through Web Audio, and the video slider moves the device volume
  // through the native app while the call level is adjusted to stay the same.
  // ──────────────────────────────────────────────────────────────────────────

  const MAX_CALL_GAIN = 3;

  let lkLocalAudioTrack = null;   // published mic track; exists only while the mic is on
  let micRoom           = null;   // room the mic is published to
  let micEcho           = true;   // echo cancelling used by the current mic track
  let micSyncRunning    = false;
  let audioMode         = "idle"; // idle | listen | talk

  const voices          = new Map(); // person's id → { track, el, source, gain }
  let callAudioCtx      = null;

  let volumesLocked     = false;  // true on iPhone: media element volume has no effect
  let nativeAudio       = null;   // { volume, headphones } reported by the iOS app
  let deviceVolumeSetAt = 0;
  let chosenVideoVolume = null;   // set with our slider; re-applied when the player is replaced
  let videoVolumeSetAt  = 0;
  let callGain          = readCallGain();

  function clampVolume(v) {
    return Math.max(0, Math.min(1, Number(v) || 0));
  }

  function readCallGain() {
    const saved = parseFloat(readSetting("justus_call_gain"));
    return Number.isFinite(saved) ? Math.max(0, Math.min(MAX_CALL_GAIN, saved)) : 1;
  }

  function postNative(name, body) {
    try {
      const handler = window.webkit?.messageHandlers?.[name];
      if (handler) handler.postMessage(body);
    } catch {}
  }

  // ── audio session ─────────────────────────────────────────────────────────
  function setAudioMode(mode) {
    if (!IS_IOS || mode === audioMode) return;
    const wasTalking = audioMode === "talk";
    audioMode = mode;

    if (mode === "talk") postNative("prepareCallAudio", {});
    try {
      if (navigator.audioSession) {
        navigator.audioSession.type = mode === "talk" ? "play-and-record" : "playback";
        // "auto" keeps whatever session is current, so it must follow "playback".
        if (mode === "idle") navigator.audioSession.type = "auto";
      }
    } catch {}
    if (wasTalking) postNative("callAudio", { action: "release" });
  }

  // ── microphone ────────────────────────────────────────────────────────────
  function wantsEchoCancelling() {
    return !IS_IOS || !nativeAudio?.headphones; // only iOS turns the video down for it
  }

  function toggleMic() {
    if (livekitRoom?.state !== "connected") return;
    isMicEnabled = !isMicEnabled;
    if (!isMicEnabled && lkLocalAudioTrack) lkLocalAudioTrack.mediaStreamTrack.enabled = false; // silent at once
    saveParty();
    renderPanel();
    syncMic();
  }

  /** Bring the captured mic in line with isMicEnabled, the room and the echo setting. */
  async function syncMic() {
    if (micSyncRunning) return; // the running loop re-checks what is wanted
    micSyncRunning = true;
    try {
      for (;;) {
        const room = livekitRoom;
        const wanted = isMicEnabled && room?.state === "connected";
        const raw = lkLocalAudioTrack?.mediaStreamTrack;
        if (wanted && raw?.readyState === "live" && micRoom === room && micEcho === wantsEchoCancelling()) {
          raw.enabled = true;
          break;
        }
        if (lkLocalAudioTrack) await releaseMic();
        else if (wanted) await acquireMic(room);
        else break;
      }
    } finally {
      micSyncRunning = false;
    }
    setAudioMode(lkLocalAudioTrack ? "talk" : isVideoCallActive ? "listen" : "idle");
  }

  async function acquireMic(room) {
    const stillWanted = () => isMicEnabled && livekitRoom === room && room.state === "connected";
    const echo = wantsEchoCancelling();
    let raw = null;
    try {
      const LK = window.LivekitClient;
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("not supported here");
      setAudioMode("talk");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: echo, noiseSuppression: echo, autoGainControl: true },
        video: false,
      });
      raw = stream.getAudioTracks()[0];
      if (!stillWanted()) { raw.stop(); return; }

      // userProvidedTrack = true: otherwise LiveKit re-captures an interrupted mic
      // itself, with echo cancelling back on.
      const track = new LK.LocalAudioTrack(raw, undefined, true);
      await room.localParticipant.publishTrack(track, { source: LK.Track.Source.Microphone });
      raw.addEventListener("ended", () => { if (lkLocalAudioTrack === track) syncMic(); });
      lkLocalAudioTrack = track;
      micRoom = room;
      micEcho = echo;
      checkCameraAfterAudioChange();
    } catch (err) {
      try { raw?.stop(); } catch {}
      if (!stillWanted()) return; // muted, hung up or dropped meanwhile: not a mic problem
      console.warn("[JustUS] Mic:", err);
      isMicEnabled = false;
      renderPanel();
      showNotice("Can't use the microphone. Allow it in the settings, then try again.");
    }
  }

  async function releaseMic() {
    const track = lkLocalAudioTrack;
    const room = micRoom;
    lkLocalAudioTrack = null;
    micRoom = null;
    if (!track) return;
    try { track.mediaStreamTrack.stop(); } catch {}
    try { track.stop(); } catch {}
    if (!isMicEnabled) setAudioMode(isVideoCallActive ? "listen" : "idle"); // full video volume right away
    if (livekitRoom === room && room?.state === "connected") {
      try {
        await Promise.race([
          room.localParticipant.unpublishTrack(track),
          new Promise((resolve) => setTimeout(resolve, 2000)),
        ]);
      } catch {}
      checkCameraAfterAudioChange();
    }
  }

  // Changing the audio session can stall or end the camera on iOS.
  function checkCameraAfterAudioChange() {
    [200, 600].forEach((ms) => setTimeout(renderOwnCamera, ms));
    setTimeout(() => {
      if (!isCamEnabled || livekitRoom?.state !== "connected") return;
      const vt = localCameraStream?.getVideoTracks()[0];
      if (!vt || vt.readyState !== "live" || vt.muted) startLocalCamera(true);
    }, 1500);
  }

  // ── the others' voices ────────────────────────────────────────────────────
  function playVoice(id, track) {
    stopVoice(id);
    const el = track.attach();
    voices.set(id, { track, el, source: null, gain: null });
    document.body.appendChild(el); // in body, so it keeps playing when the call window moves or hides
    applyCallVolume();
  }

  function stopVoice(id, track) {
    const voice = voices.get(id);
    if (!voice || (track && track !== voice.track)) return;
    voices.delete(id);
    try { voice.source?.disconnect(); } catch {}
    try { voice.gain?.disconnect(); } catch {}
    try { voice.track.detach(voice.el); } catch {}
    voice.el.remove();
  }

  function stopAllVoices() {
    [...voices.keys()].forEach((id) => stopVoice(id));
  }

  /** iPhone only. iOS starts audio contexts from a tap, so call this from tap handlers. */
  function unlockCallAudio() {
    if (!volumesLocked) return;
    try {
      if (!callAudioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        callAudioCtx = new Ctx();
        callAudioCtx.onstatechange = () => {
          applyCallVolume();
          if (isVideoCallActive && callAudioCtx.state !== "running") callAudioCtx.resume().catch(() => {});
        };
      }
      if (callAudioCtx.state !== "running") callAudioCtx.resume().catch(() => {});
    } catch {}
  }

  function connectGain(voice) {
    if (callAudioCtx?.state !== "running") return false;
    if (voice.gain) return true;
    try {
      voice.source = callAudioCtx.createMediaStreamSource(new MediaStream([voice.track.mediaStreamTrack]));
      voice.gain = callAudioCtx.createGain();
      voice.source.connect(voice.gain);
      voice.gain.connect(callAudioCtx.destination);
      return true;
    } catch (err) {
      console.warn("[JustUS] Call volume:", err);
      voice.source = voice.gain = null;
      return false;
    }
  }

  function applyCallVolume() {
    const level = getCallVolume() / outputBase();
    for (const voice of voices.values()) {
      if (!volumesLocked) {
        voice.el.muted = false;
        voice.el.volume = level;
        continue;
      }
      const viaWebAudio = connectGain(voice);
      if (viaWebAudio) voice.gain.gain.value = level;
      // Without a running audio context, play the element itself so the call is never lost.
      voice.el.muted = viaWebAudio || level === 0;
    }
  }

  // ── volume levels (0..1, as shown on the sliders) ─────────────────────────
  function usesDeviceVolume() {
    return volumesLocked && nativeAudio !== null;
  }

  /** What the device volume already scales the call by. */
  function outputBase() {
    return usesDeviceVolume() ? Math.max(0.05, nativeAudio.volume) : 1;
  }

  function getCallVolume() {
    return Math.min(1, callGain * outputBase());
  }

  function setCallVolume(volume) {
    callGain = Math.min(MAX_CALL_GAIN, clampVolume(volume) / outputBase());
    saveSetting("justus_call_gain", String(callGain));
    unlockCallAudio();
    applyCallVolume();
    renderVolumes();
  }

  function canSetVideoVolume() {
    return !volumesLocked || usesDeviceVolume();
  }

  function getVideoVolume() {
    return usesDeviceVolume() ? nativeAudio.volume : getPlayerVolume();
  }

  function setVideoVolume(volume) {
    const v = clampVolume(volume);
    if (usesDeviceVolume()) {
      const call = getCallVolume();
      nativeAudio.volume = v;
      deviceVolumeSetAt = Date.now();
      postNative("callAudio", { action: "setVolume", value: v });
      setCallVolume(call); // the device volume moves both, so put the call back
      return;
    }
    if (volumesLocked) return;
    chosenVideoVolume = v;
    videoVolumeSetAt = Date.now();
    setPlayerVolume(v);
    renderVolumes();
  }

  // Follow volume changes made with the site's own controls, and carry our
  // slider's level over when the site swaps in a new <video>.
  function trackVideoVolume(videoEl) {
    if (chosenVideoVolume !== null && !volumesLocked) {
      videoVolumeSetAt = Date.now();
      setPlayerVolume(chosenVideoVolume);
    }
    let lastVolume = videoEl.volume;
    videoEl.addEventListener("volumechange", () => {
      const changed = Math.abs(videoEl.volume - lastVolume) > 0.01;
      lastVolume = videoEl.volume;
      if (changed && Date.now() - videoVolumeSetAt > 500) chosenVideoVolume = null;
      renderVolumes();
    });
    renderVolumes();
  }

  // ── iPhone detection and native app state ─────────────────────────────────
  (function detectVolumeLock() {
    if (!IS_IOS) return;
    const setLocked = (locked) => { volumesLocked = locked; renderVolumes(); };
    const probe = document.createElement("audio");
    try {
      if (probe.matches(":volume-locked")) { setLocked(true); return; }
    } catch {}
    // A locked element accepts the value, then puts it back a moment later.
    probe.volume = 0.5;
    setTimeout(() => setLocked(probe.volume !== 0.5), 100);
  })();

  window.__JUSTUS_ON_AUDIO_STATE__ = (state) => {
    const settling = nativeAudio && Date.now() - deviceVolumeSetAt < 300; // still moving our slider
    nativeAudio = {
      volume: settling ? nativeAudio.volume : clampVolume(state?.volume),
      headphones: !!state?.headphones,
    };
    applyCallVolume();
    renderVolumes();
    if (isMicEnabled) syncMic(); // headphones in or out changes the echo setting
  };
  postNative("callAudio", { action: "ready" });
  // ─── Video call ────────────────────────────────────────────────────────────
  // Starts by itself once two people are in the party, camera on and mic off.
  // The window that shows it is in panel.js; mic, voices and volume are in call-audio.js.
  //
  // Camera: getUserMedia() directly, with LiveKit only for transport (publishTrack).
  // Its own mute/restart logic causes a "flash then black" camera on iOS WKWebView.
  // Camera off: mediaStreamTrack.enabled = false. Never stop the track mid-call on iOS.
  // ──────────────────────────────────────────────────────────────────────────
  const HANG_UP_WHEN_ALONE_MS = 60 * 1000; // people come and go when they change pages

  let livekitRoom        = null;
  let lkLocalVideoTrack  = null;   // LiveKit LocalVideoTrack (published camera)
  let localCameraStream  = null;   // raw MediaStream from getUserMedia
  let cameraRoom         = null;   // room the camera is published to
  let cameraRequest      = 0;      // newest camera request; older ones discard their stream
  let callAttempt        = 0;      // newest connect attempt; older ones stop when they see it changed

  const callPeople       = new Map(); // id → { name, track }; everyone else in the call
  let isVideoCallActive  = false;
  let isLkConnecting     = false;
  let isMicEnabled       = false;
  let isCamEnabled       = true;
  let isCallOff          = false;  // this person ended the call; it stays off until they start it
  let isSoundBlocked     = false;  // the browser wants a tap before it plays the call
  let currentFacingMode  = "user";
  let callFailures       = 0;
  let nextCallTry        = 0;
  let aloneSince         = 0;

  // ── when to be in the call ─────────────────────────────────────────────────
  function updateCall() {
    if (isCallOff) return;
    if (!otherMembers().length) {
      if (!livekitRoom) return;
      aloneSince = aloneSince || Date.now();
      if (Date.now() - aloneSince > HANG_UP_WHEN_ALONE_MS) hangUp();
      return;
    }
    aloneSince = 0;
    if (!livekitRoom && !isLkConnecting && Date.now() >= nextCallTry) connectCall();
  }

  function endCall() {
    isCallOff = true;
    hangUp();
    saveParty();
  }

  function restartCall() {
    isCallOff = false;
    callFailures = nextCallTry = 0;
    unlockCallAudio();
    saveParty();
    updateCall();
    renderPanel();
  }

  /** For leaving the party: the next one starts with the call on again. */
  function stopCall() {
    hangUp();
    isCallOff = false;
    isCamEnabled = true;
    callFailures = nextCallTry = 0;
  }

  // ── connecting ─────────────────────────────────────────────────────────────
  async function loadLiveKitSDK() {
    if (window.LivekitClient) return;
    await loadScript("https://cdn.jsdelivr.net/npm/livekit-client@2.6.0/dist/livekit-client.umd.min.js");
  }

  async function fetchCallAccess() {
    const res = await fetch(`${API_BASE}/api/livekit/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomName: partyId, identity: myId, name: myName || myKind }),
    });
    const access = res.ok ? await res.json() : null;
    if (!access?.token || !access.wsUrl) throw new Error(`No access to the call (HTTP ${res.status})`);
    return access;
  }

  async function connectCall() {
    const attempt = ++callAttempt;
    const isCancelled = () => attempt !== callAttempt; // hung up (or started again) meanwhile
    isLkConnecting = true;
    renderPanel();

    let room = null;
    try {
      await loadLiveKitSDK();
      const LK = window.LivekitClient;
      const access = await fetchCallAccess();
      if (isCancelled()) return;

      room = new LK.Room({
        adaptiveStream: false,
        dynacast: false,
        publishDefaults: { simulcast: false, videoCodec: "vp8" },
      });
      livekitRoom = room;
      listenToCall(LK, room);

      await room.connect(access.wsUrl, access.token);
      if (isCancelled()) { room.disconnect(true); return; }
      isVideoCallActive = true;
      callFailures = 0;
      room.remoteParticipants.forEach(addPerson);
      renderPanel();
      syncMic(); // sets the audio session, and restores the mic after a page load or a dropped connection
      if (isCamEnabled) await startLocalCamera();
    } catch (err) {
      if (isCancelled()) return;
      console.warn("[JustUS] Call:", err);
      if (livekitRoom === room) livekitRoom = null;
      callFailures++;
      nextCallTry = Date.now() + Math.min(60000, 2500 * 2 ** callFailures);
    } finally {
      if (!isCancelled()) isLkConnecting = false;
      renderPanel();
    }
  }

  function addPerson(participant) {
    const person = callPeople.get(participant.identity) || { name: "", track: null };
    person.name = participant.name || "";
    callPeople.set(participant.identity, person);
    return person;
  }

  function listenToCall(LK, room) {
    const on = (event, handler) =>
      room.on(event, (...args) => {
        if (livekitRoom !== room) return;
        handler(...args);
        renderPanel();
      });
    on(LK.RoomEvent.ParticipantConnected, addPerson);
    on(LK.RoomEvent.ParticipantDisconnected, ({ identity }) => {
      callPeople.delete(identity);
      stopVoice(identity);
    });
    // Video goes to our own element through srcObject, not track.attach(); see setVideoSrc
    on(LK.RoomEvent.TrackSubscribed, (track, _publication, participant) => {
      const person = addPerson(participant);
      if (track.kind === LK.Track.Kind.Video) person.track = track.mediaStreamTrack;
      else playVoice(participant.identity, track);
    });
    on(LK.RoomEvent.TrackUnsubscribed, (track, _publication, participant) => {
      const person = callPeople.get(participant.identity);
      if (track.kind === LK.Track.Kind.Audio) stopVoice(participant.identity, track);
      else if (person?.track === track.mediaStreamTrack) person.track = null;
    });
    on(LK.RoomEvent.AudioPlaybackStatusChanged, () => { isSoundBlocked = !room.canPlaybackAudio; });
    on(LK.RoomEvent.Disconnected, () => {
      // Dropped, not hung up: updateCall connects again, with the mic as it was
      livekitRoom = null;
      isVideoCallActive = false;
      nextCallTry = Date.now() + 2500;
      callPeople.clear();
      stopAllVoices();
      syncMic();
    });
  }

  function allowSound() {
    isSoundBlocked = false;
    unlockCallAudio();
    livekitRoom?.startAudio().catch(() => {});
    voices.forEach((voice) => voice.el.play().catch(() => {}));
    renderPanel();
  }

  function hangUp() {
    callAttempt++;
    isLkConnecting = false;
    isSoundBlocked = false;
    aloneSince = 0;
    const room = livekitRoom;
    livekitRoom = null;
    isVideoCallActive = false;
    isMicEnabled = false;
    cameraRequest++;
    stopLocalCamera(); // safe to stop hardware on hang up, unlike toggling
    callPeople.clear();
    stopAllVoices();
    syncMic();
    try { callAudioCtx?.suspend(); } catch {}
    if (room) { try { room.disconnect(true); } catch {} }
    renderPanel();
  }

  // ── own camera ─────────────────────────────────────────────────────────────
  async function startLocalCamera(force = false) {
    const request = ++cameraRequest;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera access here");
      const current = localCameraStream?.getVideoTracks()[0];
      if (!force && current?.readyState === "live") {
        current.enabled = isCamEnabled;
        renderOwnCamera();
        if (cameraRoom !== livekitRoom) await publishCameraTrack(current);
        return;
      }

      await stopLocalCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: currentFacingMode },
          width: { ideal: 480 },
          height: { ideal: 360 },
          frameRate: { ideal: 24 },
        },
        audio: false,
      });
      // Hung up, switched off or asked again while the camera was starting
      if (request !== cameraRequest || !isCamEnabled || livekitRoom?.state !== "connected") {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      localCameraStream = stream;
      renderOwnCamera();
      await publishCameraTrack(stream.getVideoTracks()[0]);
    } catch (err) {
      if (request !== cameraRequest) return;
      console.warn("[JustUS] Camera:", err);
      isCamEnabled = false;
      announce();
      renderPanel();
      showNotice("Can't use the camera. Allow it in the settings, then try again.");
    }
  }

  async function stopLocalCamera() {
    localCameraStream?.getTracks().forEach((t) => { try { t.stop(); } catch {} });
    localCameraStream = null;
    renderOwnCamera();
    await unpublishCamera();
  }

  async function unpublishCamera() {
    const track = lkLocalVideoTrack;
    lkLocalVideoTrack = null;
    cameraRoom = null;
    if (!track || livekitRoom?.state !== "connected") return;
    try { await livekitRoom.localParticipant.unpublishTrack(track, false); } catch {}
  }

  async function publishCameraTrack(rawTrack) {
    if (!rawTrack || !livekitRoom) return;
    const LK = window.LivekitClient;
    try {
      await unpublishCamera();
      const room = livekitRoom;
      const track = new LK.LocalVideoTrack(rawTrack, undefined, false);
      await room.localParticipant.publishTrack(track, { videoCodec: "vp8", simulcast: false });
      lkLocalVideoTrack = track;
      cameraRoom = room;
    } catch (err) {
      console.warn("[JustUS] publishCamera:", err);
    }
  }

  async function toggleCam() {
    isCamEnabled = !isCamEnabled;
    localCameraStream?.getVideoTracks().forEach((t) => { t.enabled = isCamEnabled; });
    if (lkLocalVideoTrack?.mediaStreamTrack) lkLocalVideoTrack.mediaStreamTrack.enabled = isCamEnabled;
    saveParty();
    announce();
    renderPanel();
    // The call may have started with the camera off, or iOS may have ended the capture
    if (isCamEnabled && livekitRoom?.state === "connected") await startLocalCamera();
  }

  async function flipCamera() {
    currentFacingMode = currentFacingMode === "user" ? "environment" : "user";
    if (isCamEnabled) await startLocalCamera(true);
    else await stopLocalCamera(); // stay off; the new side is used when it is switched on
  }
  // ─────────────────────────────────────────────────────────────────
  // COMPARING CLOCKS with the other devices, see sync-math.js for why
  // ─────────────────────────────────────────────────────────────────
  const CLOCK_ASK_EVERY_MS = 30 * 1000;
  const CLOCK_ASK_AT_FIRST_MS = 400;
  const CLOCK_SAMPLES_AT_FIRST = 5;

  const clocks = new Map(); // id → { samples, asked }
  let clockAskedAt = 0;

  /** How far that device's clock is ahead of this one, in ms, or null while it isn't known. */
  function clockOffsetOf(id) {
    return bestSample(clocks.get(id)?.samples || [])?.offset ?? null;
  }

  setInterval(() => {
    if (!isConnected || !isInParty()) return;
    const others = otherMembers();
    if (!others.length) return;
    // A device with an earlier version never answers: don't keep asking quickly
    const isNew = (m) => {
      const clock = clocks.get(m.id);
      return !clock || (clock.samples.length < CLOCK_SAMPLES_AT_FIRST && clock.asked < CLOCK_SAMPLES_AT_FIRST * 2);
    };
    if (Date.now() - clockAskedAt < (others.some(isNew) ? CLOCK_ASK_AT_FIRST_MS : CLOCK_ASK_EVERY_MS)) return;
    clockAskedAt = Date.now();
    for (const { id } of others) {
      const clock = clocks.get(id) || { samples: [], asked: 0 };
      clocks.set(id, { ...clock, asked: clock.asked + 1 });
    }
    sendToParty("CLOCK_ASK");
  }, 200);

  function handleClockAsk(payload) {
    sendToParty("CLOCK_ANSWER", { to: payload.from, askedAt: payload.sentAt });
  }

  function handleClockAnswer(payload) {
    if (payload.to !== myId || !Number.isFinite(payload.askedAt) || !Number.isFinite(payload.sentAt)) return;
    const sample = compareClocks(payload.askedAt, payload.sentAt, Date.now());
    if (sample.trip < 0 || sample.trip > 5000) return;
    const clock = clocks.get(payload.from) || { samples: [], asked: 0 };
    clocks.set(payload.from, { ...clock, samples: addClockSample(clock.samples, sample) });
  }
  // ─────────────────────────────────────────────────────────────────
  // PLAYBACK SYNC
  // Play, pause, jumps and speed from anyone apply to everyone. The fine corrections follow the
  // leader only: with three or more devices, one that is loading would otherwise keep pulling
  // the rest back. Between the leader's messages each device works out where the leader is.
  // ─────────────────────────────────────────────────────────────────
  let lastUserActionTime = 0;
  let lastHeartbeatAt = 0;
  let syncLockId = 0;
  let leaderPlace = null;   // see sync-math.js
  let correction = 0;       // how much faster or slower this device plays to even out a gap
  let partyRate = 1;        // the speed people chose
  // How long this site's player needs to load after a jump on this device, in seconds
  let jumpLead = nextJumpLead(Number(readSetting("justus_jump_lead")) || 0, 0);
  let hasJumped = false;    // a jump whose landing hasn't been checked yet

  // Blocks outgoing events while a remote action runs, including one that takes a while (Prime).
  function applySyncPlayerAction(fn) {
    isSyncActionInProgress = true;
    const lockId = ++syncLockId;
    const release = () => {
      setTimeout(() => {
        if (lockId === syncLockId) isSyncActionInProgress = false;
      }, SYNC.SYNC_ACTION_COOLDOWN_MS);
    };
    let running;
    try {
      running = fn();
    } finally {
      Promise.resolve(running).then(release, release);
    }
  }

  // Someone still on another movie must not move this one.
  function isAboutMyMovie(payload) {
    return Number.isFinite(payload.time) && isSameVideo(payload.url, movieUrl());
  }

  // ── where the others are ──────────────────────────────────────────────────
  /** What a message says about the movie, by this device's clock. */
  function placeFrom(payload, isPlaying = Boolean(payload.isPlaying)) {
    const at = sentAtHere(payload.sentAt || Date.now(), clockOffsetOf(payload.from), Date.now());
    return { time: payload.time, at, isPlaying, rate: payload.rate || partyRate, notedAt: Date.now() };
  }

  /** Where to land in the movie to be at `place` once it plays there. */
  function landingTime(place) {
    if (place.isPlaying) hasJumped = true;
    return placeNow(place, Date.now()) + (place.isPlaying ? jumpLead * place.rate : 0);
  }

  function restorePlaybackRate() {
    correction = 0;
    setPlaybackRate(partyRate);
  }

  function setPartyRate(rate) {
    if (!rate || rate === partyRate) return false;
    partyRate = rate;
    restorePlaybackRate();
    return true;
  }

  function goToParty(payload, isPlaying) {
    isSynced = true;
    setPartyRate(payload.rate);
    const place = (leaderPlace = placeFrom(payload, isPlaying));
    applySyncPlayerAction(() => {
      const target = landingTime(place);
      return moveWithParty(target > SYNC.MIN_MEANINGFUL_TIME_S ? target : null, isPlaying);
    });
    if (isPlaying) checkItStarted();
  }

  // Browsers may refuse to start a video that nobody touched.
  let startCheck = null;
  function checkItStarted() {
    clearTimeout(startCheck);
    startCheck = setTimeout(() => {
      if (isInParty() && isPartyPlaying && !isHeld && !isMyAd && isWatching() && !isVideoPlaying()) {
        showNotice("Press play on the movie to catch up");
      }
    }, 6000);
  }

  // ── what others do ────────────────────────────────────────────────────────
  function handleRemotePlay(payload) {
    if (!isAboutMyMovie(payload)) return;
    if (!isWatching()) {
      showNotice(`${labelOf(payload.from)} is watching. Press play to join in`);
      return;
    }
    showNotice(`Played by ${labelOf(payload.from)}`);
    lastUserActionTime = Date.now();
    if (!isSynced) { goToParty(payload, true); return; }
    const place = (leaderPlace = placeFrom(payload, true));
    applySyncPlayerAction(() => {
      const isOff = shouldSeek(getPartyPlace(), placeNow(place, Date.now()));
      return moveWithParty(isOff ? landingTime(place) : null, true);
    });
    checkItStarted();
  }

  function handleRemotePause(payload) {
    if (!isAboutMyMovie(payload)) return;
    if (!isWatching()) return;
    showNotice(`Paused by ${labelOf(payload.from)}`);
    isSynced = true;
    lastUserActionTime = Date.now();
    leaderPlace = placeFrom(payload, false);
    restorePlaybackRate();
    applySyncPlayerAction(() => {
      const isOff =
        payload.time > SYNC.MIN_MEANINGFUL_TIME_S &&
        Math.abs(getPartyPlace() - payload.time) > SYNC.HARD_SEEK_WHILE_PAUSED_S;
      return moveWithParty(isOff ? payload.time : null, false);
    });
  }

  function handleRemoteSeek(payload) {
    if (!isAboutMyMovie(payload) || payload.time < SYNC.MIN_MEANINGFUL_TIME_S || !isWatching()) return;
    if (Math.abs(getPartyPlace() - payload.time) < SYNC.EVENT_SEEK_THRESHOLD_S) return;
    showNotice(`${labelOf(payload.from)} jumped to ${formatTime(payload.time)}`);
    lastUserActionTime = Date.now();
    if (!isSynced) { goToParty(payload, !!payload.isPlaying); return; }
    const isPlaying = isHeld || isMyAd ? isPartyPlaying : isVideoPlaying();
    const place = (leaderPlace = placeFrom(payload, isPlaying));
    applySyncPlayerAction(() => moveWithParty(landingTime(place), isPlaying));
  }

  function handleRemoteRate(payload) {
    if (!isAboutMyMovie(payload) || !chosenSpeed(payload.rate)) return;
    if (setPartyRate(payload.rate)) showNotice(`${labelOf(payload.from)} set the speed to ${payload.rate}x`);
    lastUserActionTime = Date.now();
    leaderPlace = placeFrom(payload);
  }

  function handleRemoteHeartbeat(payload) {
    if (payload.from !== pickLeader(members)?.id || !isAboutMyMovie(payload)) return;
    lastHeartbeatAt = Date.now();
    if (isSyncActionInProgress || isHeld || isMyAd || !isWatching()) return;
    const isExact = clockOffsetOf(payload.from) !== null;
    const grace = isExact ? SYNC.USER_ACTION_GRACE_EXACT_MS : SYNC.USER_ACTION_GRACE_MS;
    if (Date.now() - lastUserActionTime < grace) return;

    const isPlaying = !!payload.isPlaying;
    if (!isSynced) { goToParty(payload, isPlaying); return; }
    setPartyRate(payload.rate);
    leaderPlace = blendPlace(leaderPlace, placeFrom(payload));

    // Reconcile play state when explicit PLAY/PAUSE was missed (safe: sync lock blocks echo).
    if (isPlaying !== isVideoPlaying()) {
      applySyncPlayerAction(() => moveWithParty(null, isPlaying));
      return;
    }
    if (isPlaying) { steer(); return; }
    restorePlaybackRate();
    const isOff = Math.abs(getMovieTime() - payload.time) > SYNC.HARD_SEEK_WHILE_PAUSED_S;
    if (isOff && payload.time > SYNC.MIN_MEANINGFUL_TIME_S) applySyncPlayerAction(() => moveWithParty(payload.time, false));
  }

  // ── staying together ──────────────────────────────────────────────────────
  /** Evens out what is left of the gap to the leader, by speed or with a jump. */
  function steer() {
    if (!leaderPlace?.isPlaying || !isSynced || isSyncActionInProgress || isHeld || isMyAd) return;
    if (!isInParty() || !isWatching() || !isVideoPlaying() || isLeader()) return;
    if (lastUserActionTime > leaderPlace.notedAt) return; // this person did something the leader hasn't heard about
    const v = findVideoElement();
    if (!v || v.seeking || v.readyState < 3) return; // still loading
    const now = Date.now();
    if (now - leaderPlace.at > SYNC.HEARTBEAT_INTERVAL_MS * 4) { restorePlaybackRate(); return; }

    const gap = placeNow(leaderPlace, now) - getMovieTime();
    if (hasJumped) {
      hasJumped = false;
      if (Math.abs(gap) < SYNC.MAX_JUMP_LEAD_S) {
        jumpLead = nextJumpLead(jumpLead, gap);
        saveSetting("justus_jump_lead", jumpLead.toFixed(2));
      }
    }
    if (Math.abs(gap) > SYNC.HARD_SEEK_WHILE_PLAYING_S) {
      restorePlaybackRate();
      const place = leaderPlace;
      applySyncPlayerAction(() => moveWithParty(landingTime(place), true));
      return;
    }
    // Speed only: this runs all the time and mustn't block this person's own play and pause
    correction = chooseCorrection(gap, correction);
    setPlaybackRate(partyRate * (1 + correction));
  }

  setInterval(() => {
    try { steer(); } catch (err) { console.warn("[JustUS]", err); }
  }, SYNC.STEER_INTERVAL_MS);

  setInterval(() => {
    if (!isSynced || isSyncActionInProgress || isHeld || isMyAd || !isWatching() || !isLeader()) return;
    restorePlaybackRate(); // may have been catching up with an earlier leader
    const time = getMovieTime();
    const isPlaying = isVideoPlaying();
    if (time < SYNC.MIN_MEANINGFUL_TIME_S && !isPlaying) return;
    sendToParty("SYNC_HEARTBEAT", { time, isPlaying, rate: partyRate });
  }, SYNC.HEARTBEAT_INTERVAL_MS);

  // ── newcomers ─────────────────────────────────────────────────────────────
  function handleRequestState(payload) {
    // Someone who has not caught up yet would answer with the wrong position
    if (!isSynced || isMyAd || !isWatching() || !isSameVideo(payload.url, movieUrl())) return;
    const isPlaying = isHeld || isSyncActionInProgress ? isPartyPlaying : isVideoPlaying();
    sendToParty("STATE_RESPONSE", { to: payload.from, time: getMovieTime(), isPlaying, rate: partyRate });
  }

  function handleStateResponse(payload) {
    if (payload.to !== myId || isSynced || !isAboutMyMovie(payload) || !isWatching()) return;
    goToParty(payload, !!payload.isPlaying);
  }

  // ── what this person does ─────────────────────────────────────────────────
  function attachLocalPlayerListeners() {
    const v = findVideoElement();
    if (!v || boundVideoEl === v) return;
    boundVideoEl = v;
    trackVideoVolume(v);
    // The site may replace its player; events from the old element must not reach the party
    const isStale = () => v !== boundVideoEl;

    // Until this device has caught up, its player's own start-up must not move the whole party
    const report = (event, isPlaying) => {
      if (!isInParty() || isSyncActionInProgress || !isSynced) return;
      if (isMyAd || isAdShowing()) return; // the ad's own starts and stops
      const time = getMovieTime();
      if (isHeld) { // jumping is fine meanwhile, but playing has to wait
        if (event === "SEEK") sendToParty(event, { time, isPlaying: isPartyPlaying, rate: partyRate });
        updateWait();
        return;
      }
      if (event === "SEEK" && time < SYNC.MIN_MEANINGFUL_TIME_S) return;
      lastUserActionTime = Date.now();
      leaderPlace = null; // the leader's last word is from before this
      restorePlaybackRate();
      isPartyPlaying = isPlaying;
      sendToParty(event, { time, isPlaying, rate: partyRate });
    };
    const localActions = {
      play() {
        setWakeLock(true);
        report("PLAY", true);
      },
      pause() {
        setWakeLock(false);
        report("PAUSE", false);
      },
      seeked() {
        report("SEEK", !v.paused);
      },
    };

    if (IS_PRIME_SITE) {
      watchPrimePlayer(v, isStale, localActions);
    } else {
      ["play", "pause", "seeked"].forEach((type) =>
        v.addEventListener(type, () => {
          if (!isStale()) localActions[type]();
        })
      );
    }

    // Someone picked another speed in the player's menu. A player that loads something goes back
    // to normal speed by itself, which doesn't count.
    v.addEventListener("ratechange", () => {
      if (isStale() || isOwnRate(v.playbackRate) || v.readyState < 2 || v.seeking) return;
      const rate = chosenSpeed(v.playbackRate);
      if (!rate || !isInParty() || !isSynced || isMyAd || isAdShowing()) return;
      if (setPartyRate(rate)) report("RATE", isVideoPlaying());
      else restorePlaybackRate();
    });

    v.addEventListener("playing", () => {
      if (!isStale()) setWakeLock(true);
    });
    ["ended", "emptied"].forEach((type) =>
      v.addEventListener(type, () => {
        if (!isStale()) setWakeLock(false);
      })
    );
  }
  // ─────────────────────────────────────────────────────────────────
  // WAITING FOR ADS: when one device gets an ad, the others pause until it is over
  //
  // The ad itself is never paused or skipped. Whoever's ad ends last says where the movie is,
  // and everyone goes on from there. "ad" is also part of each device's presence, so the wait
  // ends by itself when that person leaves, and someone who joins meanwhile waits too.
  // ─────────────────────────────────────────────────────────────────
  const AD_CHECK_MS = 200;
  const AD_GAP_MS = 400;                 // between two ads of the same break
  const MOVIE_BACK_WITHIN_MS = 8000;
  const MAX_AD_WAIT_MS = 5 * 60 * 1000;  // never stay stuck behind a device that went quiet
  const WAIT_AHEAD_S = 0.4;              // the movie runs on this long before everyone knows the ad is over

  let isMyAd = false;
  let isHeld = false;            // paused here because of someone else's ad
  let isPartyPlaying = false;    // what the party wants, also while ads are in the way
  let myAdStartedAt = 0;
  let myAdGoneAt = 0;
  let clockAfterAd = 0;
  let placeAtAd = 0;             // movie time when this device's ad began
  let placeAfterAd = null;       // where the party went meanwhile
  let lastPartyMove = { time: null, at: 0 };
  const adReports = new Map();   // id → { on, sentAt, heardAt }

  function noteAd(id, on, sentAt) {
    const last = adReports.get(id);
    if (last && last.sentAt >= sentAt) return; // both times are from that device's own clock
    adReports.set(id, { on, sentAt, heardAt: last?.on === on ? last.heardAt : Date.now() });
  }

  function membersInAd() {
    const mine = movieUrl();
    return otherMembers().filter((m) => {
      const report = adReports.get(m.id);
      return report?.on && Date.now() - report.heardAt < MAX_AD_WAIT_MS && isSameVideo(m.url, mine);
    });
  }

  /**
   * Every move that comes from the party goes through here. During this device's own ad the
   * player is left alone and the place kept for later; while waiting, the movie stays paused.
   */
  function moveWithParty(time, playing) {
    isPartyPlaying = playing;
    if (!isMyAd && isAdShowing()) startMyAd();
    if (time !== null) lastPartyMove = { time, at: Date.now() };
    if (isMyAd) {
      if (time !== null) placeAfterAd = time;
      return;
    }
    return syncPlayerTo(time, playing && !isHeld);
  }

  function getPartyPlace() {
    return isMyAd ? placeAfterAd ?? placeAtAd : getMovieTime();
  }

  // ── this device's own ads ─────────────────────────────────────────────────
  function checkAds() {
    if (!isInParty()) return;
    const v = findVideoElement();
    const isShowing = isWatching() && isAdShowing();
    if (isMyAd) {
      if (isShowing) myAdGoneAt = 0;
      else if (!myAdGoneAt) { myAdGoneAt = Date.now(); clockAfterAd = getCurrentVideoTime(); }
      const goneFor = myAdGoneAt ? Date.now() - myAdGoneAt : 0;
      const isMovieBack = isWatching() && v.readyState >= 3 && !v.seeking;
      if ((goneFor >= AD_GAP_MS && isMovieBack) || goneFor > MOVIE_BACK_WITHIN_MS) endMyAd();
    } else if (isShowing && (isHeld || !v.paused)) {
      startMyAd();
    } else if (!isShowing && isWatching()) {
      followClock(v);
      placeAtAd = getMovieTime();
    }
    updateWait();
  }

  function startMyAd() {
    const wasHeld = isHeld;
    isMyAd = true;
    myAdStartedAt = Date.now();
    myAdGoneAt = 0;
    // An ad that starts right after a jump gets in its way: finish the jump afterwards
    placeAfterAd = Date.now() - lastPartyMove.at < 3000 ? lastPartyMove.time : null;
    if (IS_PRIME_SITE && readPrimeTimeline()) placeAtAd = readPrimeTimeline().time;
    setPlaybackRate(1); // ads at normal speed
    // An ad only plays when the movie was playing. Some players pause it a moment before.
    if (isSynced && !isHeld) isPartyPlaying = true;
    isHeld = false;
    setSteadyNotice("");
    sendToParty("AD_START", isSynced ? { time: placeAtAd, isPlaying: isPartyPlaying } : {});
    announce();
    // Two ads at the same moment: don't hold this one up because of the other
    if (wasHeld && !isVideoPlaying()) applySyncPlayerAction(() => syncPlayerTo(null, true));
    if (isSomeoneElseWatching()) showNotice("The others wait until your ad is over");
  }

  function endMyAd() {
    measureAd(clockAfterAd, myAdGoneAt - myAdStartedAt);
    isMyAd = false;
    restorePlaybackRate();
    const isThere = placeAfterAd === null || Math.abs(getMovieTime() - placeAfterAd) < 1; // Prime also finishes jumps itself
    const time = isThere ? null : placeAfterAd;
    placeAfterAd = null;
    const isLastAd = !membersInAd().length;
    if (!isLastAd) isHeld = true;
    // Someone who hasn't caught up yet doesn't know the place; the others tell it (partyTick)
    if (isSynced && isWatching() && (time !== null || isVideoPlaying() !== (isPartyPlaying && !isHeld))) {
      applySyncPlayerAction(() => moveWithParty(time, isPartyPlaying));
    }
    sendToParty("AD_END", isSynced && isLastAd ? { time: time ?? getMovieTime(), isPlaying: isPartyPlaying } : {});
    announce();
    if (!isSynced && isWatching() && isSomeoneElseWatching()) requestPartyState();
  }

  // ── someone else's ads ────────────────────────────────────────────────────
  function handleAdStart(payload) {
    noteAd(payload.from, true, payload.sentAt);
    updateWait(isAboutMyMovie(payload) ? payload : null);
  }

  function handleAdEnd(payload) {
    noteAd(payload.from, false, payload.sentAt);
    updateWait(isAboutMyMovie(payload) ? payload : null);
  }

  /** Starts, keeps or ends the wait. `payload` is what the device with the ad said, if anything. */
  function updateWait(payload = null) {
    const inAd = isInParty() && !isMyAd && isWatching() ? membersInAd() : [];
    if (!inAd.length) {
      if (isHeld) stopWaiting(payload);
      return;
    }
    const names = inAd.map((m) => labelOf(m.id));
    if (!isHeld && isAdShowing()) { startMyAd(); return; }
    setSteadyNotice(names.length > 1 ? "Waiting for ads on other devices to finish" : `Waiting for ${names[0]}'s ad to finish`);
    if (!isHeld) {
      isHeld = true;
      if (isSynced) isPartyPlaying = payload ? !!payload.isPlaying : isVideoPlaying();
      restorePlaybackRate();
      // There is plenty of time to load, so get in place now rather than when the ad ends
      const place = payload ? payload.time + WAIT_AHEAD_S : null;
      const isOff = isSynced && place > 1 && Math.abs(getMovieTime() - place) > 0.7;
      applySyncPlayerAction(() => syncPlayerTo(isOff ? place : null, false));
    } else if (isVideoPlaying() && !isSyncActionInProgress) {
      applySyncPlayerAction(() => syncPlayerTo(null, false)); // someone pressed play
    }
  }

  function stopWaiting(payload) {
    isHeld = false;
    setSteadyNotice("");
    if (!isWatching()) return;
    if (payload && !isSynced) { goToParty(payload, !!payload.isPlaying); return; }
    if (!isSynced) { requestPartyState(); return; }
    const playing = payload ? !!payload.isPlaying : isPartyPlaying;
    const place = payload ? (leaderPlace = placeFrom(payload, playing)) : null;
    applySyncPlayerAction(() => {
      // Jumping makes the player load again; small differences are quicker to even out by speed
      const isOff = place && shouldSeek(getMovieTime(), placeNow(place, Date.now()), 1);
      return moveWithParty(isOff ? landingTime(place) : null, playing);
    });
    if (playing) checkItStarted();
  }

  function resetAds() {
    isMyAd = false;
    isHeld = false;
    placeAfterAd = null;
    lastPartyMove = { time: null, at: 0 };
    adReports.clear();
    setSteadyNotice("");
  }

  setInterval(() => {
    try { checkAds(); } catch (err) { console.warn("[JustUS]", err); }
  }, AD_CHECK_MS);
  // ─────────────────────────────────────────────────────────────────
  // WHICH MOVIE: whoever opens one takes everyone along
  //
  // Every movie somebody opens during the party gets the next number, its "choice". Each device
  // goes along with a new choice once. So people on a home page or on the last movie follow, and
  // someone who leaves the movie to look for the next one isn't pulled back.
  // ─────────────────────────────────────────────────────────────────
  const NEXT_EPISODE_WITHIN_MS = 6000;     // the next one often starts by itself on every device
  const NEAR_THE_END = { part: 0.15, seconds: 10 * 60 };
  const ARRIVES_WITHIN_MS = 60 * 1000;     // a sign-in page may come in between

  let seenChoice = 0;        // the last choice this device went along with; null = whatever is on now
  let myChoice = 0;          // the choice this device's movie belongs to; 0 = none
  let myChoiceUrl = "";
  let isStartingHere = false; // "Watch together" was just tapped on this movie's page
  let waitingSince = 0;
  let strayFrom = "";

  // Prime answers some titles at another address than the one that was opened, and a season page
  // plays any of its episodes. What this device was sent to is kept in "justus_followed":
  //   url     the party's movie
  //   landed  the page it led to
  //   played  the first title that started there
  function readFollowed() {
    const sent = readSession("justus_followed");
    return sent && sent.landed && sent.landed === videoKey(location.href) ? sent : null;
  }

  function noteArrival() {
    const sent = readSession("justus_followed");
    const here = videoKey(location.href);
    if (!sent || !here) return;
    const landed = sent.landed || (Date.now() - sent.at < ARRIVES_WITHIN_MS ? here : null);
    const played = sent.played || (landed === here && getPrimeTitle()) || null;
    if (landed !== sent.landed || played !== (sent.played || null)) saveSession("justus_followed", { ...sent, landed, played });
  }

  /** Prime can have the same movie under two IDs. If this page doesn't know the other one, it's that. */
  function isSameUnderOtherId(sent) {
    const wanted = titleOf(sent.url);
    if (!wanted || sent.played !== getPrimeTitle()) return false;
    return ![...document.scripts].some((s) => s.textContent.includes(`"gti":"${wanted}"`));
  }

  /** This device's movie, with the episode where the address doesn't say it. "" when there is none. */
  function movieUrl() {
    if (!videoKey(location.href)) return "";
    const title = getPrimeTitle();
    const sent = readFollowed();
    if (sent && (!title || !titleOf(sent.url) || title === titleOf(sent.url) || isSameUnderOtherId(sent))) {
      return titleOf(sent.url) || !title ? sent.url : withTitle(sent.url, title);
    }
    const url = new URL(location.href);
    const youtubeId = url.searchParams.get("v");
    return withTitle(url.origin + url.pathname.replace(/\/ref=.*$/, "") + (youtubeId ? `?v=${youtubeId}` : ""), title);
  }

  /** Prime started another episode than the one this device was sent to: nobody chose that. */
  function isStray() {
    const sent = readFollowed();
    const wanted = sent && titleOf(sent.url);
    const title = getPrimeTitle();
    return Boolean(wanted && title && title !== wanted && title === sent.played);
  }

  const partyMovie = () => pickMovieChooser(otherMembers());

  /** Notices what this device is watching, and opens the party's movie if it should. True when leaving the page. */
  function checkMovie() {
    noteArrival();
    const mine = movieUrl();
    const party = partyMovie();
    if (seenChoice === null) seenChoice = party ? choiceOf(party) : 0;
    if (myChoiceUrl && mine && !isSameVideo(myChoiceUrl, mine)) {
      isSynced = false; // another movie or the next episode: partyTick sees whether anyone is ahead
      stateAsks = 0;
      leaderPlace = null;
    }
    if (myChoice && !isSameVideo(myChoiceUrl, mine)) myChoice = 0;

    if (mine && party && isSameVideo(party.url, mine)) {
      setMyChoice(Math.max(choiceOf(party), myChoice), mine);
      return false;
    }
    const me = { id: myId, since: partySince, url: mine, seen: seenChoice, chose: myChoice };
    if (movieToFollow(otherMembers(), me)) return follow(party);
    waitingSince = 0;

    if (isStray()) {
      if (strayFrom !== mine && party) showNotice(`${labelOf(party.id)} is watching another episode. Choose it here to watch together`);
      strayFrom = mine;
      return false;
    }
    if (myChoice) setMyChoice(myChoice, mine);
    else if (mine && (isWatching() || isStartingHere)) {
      // Also counting what the others have seen: perhaps nobody is on the last movie any more
      const numbers = otherMembers().flatMap((m) => [choiceOf(m), m.seen || 0]);
      setMyChoice(Math.max(seenChoice, ...numbers) + 1, mine);
    }
    return false;
  }

  function setMyChoice(number, url) {
    isStartingHere = false;
    waitingSince = 0;
    myChoice = number;
    myChoiceUrl = url;
    seenChoice = Math.max(seenChoice, number);
  }

  function isNearTheEnd() {
    const v = findVideoElement();
    if (!v || !isWatching()) return false;
    return v.ended || getCurrentVideoTime() > v.duration - Math.min(NEAR_THE_END.seconds, v.duration * NEAR_THE_END.part);
  }

  function follow(party) {
    if (isNearTheEnd()) {
      if (!waitingSince) {
        waitingSince = Date.now();
        setTimeout(partyTick, NEXT_EPISODE_WITHIN_MS + 50);
      }
      if (Date.now() - waitingSince < NEXT_EPISODE_WITHIN_MS) return false;
    }
    seenChoice = choiceOf(party);
    myChoice = 0;
    openPartyMovie(party);
    return true;
  }

  /** The way back for someone who left the movie. */
  function goToPartyMovie() {
    const party = partyMovie();
    if (!party) return;
    seenChoice = choiceOf(party);
    myChoice = 0;
    openPartyMovie(party);
  }

  function openPartyMovie(party) {
    saveSession("justus_followed", { url: party.url, landed: null, at: Date.now() });
    showNotice(`Opening ${labelOf(party.id)}'s movie`);

    const next = addressOf(party.url);
    if (IS_YOUTUBE_SITE && /(^|\.)youtube\./.test(next.hostname)) next.hostname = location.hostname;
    if (videoKey(party.url).startsWith("prime:")) next.searchParams.set("autoplay", "1"); // open Prime's player
    // Only the part after "#" would change, and the page would stay as it is
    if (next.host + next.pathname + next.search === location.host + location.pathname + location.search) {
      next.searchParams.set("justus", String(Date.now() % 1e6));
    }
    next.hash = partyHash(party.url);
    saveParty();
    openPage(next.toString());
  }
  // ─────────────────────────────────────────────────────────────────
  // THE PARTY: who is here, starting, joining, following and leaving
  //
  // A device that is set up listens to the party's channel while the page is open, so its
  // button can say "Join". Only those who tapped the button announce themselves (Realtime
  // presence), and only they send or obey playback events. There is no host: see party-core.js
  // for who picks the movie and who sets the time.
  // ─────────────────────────────────────────────────────────────────
  const HOME_URL = `${API_BASE}/mobile`;
  const REJOIN_WITHIN_MS = 2 * 60 * 1000;  // a page load counts as the same visit for this long
  const ANSWER_WITHIN_MS = 1500;           // how long to wait for "where are you in the movie?"
  const LEFT_NOTICE_AFTER_MS = 10 * 1000;  // people disappear for a moment when they change pages

  const myKind = IS_ANDROID
    ? "Android"
    : IS_IOS
    ? Math.min(screen.width, screen.height) < 500 ? "iPhone" : "iPad"
    : "Computer";
  // One ID per tab: it has to survive page loads, and two tabs are two members.
  const myId = readSession("justus_tab") || makePartyId().slice(0, 10);
  saveSession("justus_tab", myId);

  let partyId = readPartyId(readSetting("justus_room"));
  // Earlier versions made up names such as "iPad_User_123"
  let myName = (readSetting("justus_username") || "").replace(/^(iPad_)?(User|Viewer)_\d+$/, "");

  let partyChannel = null;
  let isConnected = false;
  let connectedAt = 0;
  let isPresenceKnown = false; // whether the list of members has arrived
  let connectStartedAt = 0;
  let isUnreachable = false; // the last try to connect failed
  let announced = "";       // what the others last heard about this device
  let hiddenSince = 0;

  let partySince = 0;       // when this device entered the party; 0 = only listening
  let isPlaceSettled = false; // false when it entered before knowing who was already there
  let suggestedSince = 0;   // place in the party brought along from another site
  let isSynced = false;     // whether this player is where the party is
  let stateAskedAt = 0;
  let stateAsks = 0;        // unanswered so far
  let members = [];
  let memberLabels = new Map();
  const knownMembers = new Map(); // id → label, for "joined" and "left" messages
  const memberNews = new Map();   // id → what that device last said about itself

  const isInParty = () => partySince > 0;
  const labelOf = (id) => memberLabels.get(id) || "Someone";
  const otherMembers = () => members.filter((m) => m.id !== myId);
  const isLeader = () => isInParty() && pickLeader(members)?.id === myId;

  // ── this device's movie ───────────────────────────────────────────────────

  function isWatching() {
    if (IS_PRIME_SITE) return isPlayerReady();
    return Boolean(videoKey(location.href)) && (findVideoElement()?.readyState || 0) >= 1;
  }

  function isSomeoneElseWatching() {
    const mine = movieUrl();
    return otherMembers().some((m) => m.ready && isSameVideo(m.url, mine));
  }

  /** The list can be seconds behind, so whoever came earlier counts even if listed as not watching. */
  function isNobodyToAsk() {
    return members.some((m) => m.id === myId) && !isSomeoneElseWatching() && !isSomeoneAhead(members, myId, movieUrl());
  }

  // The apps open other sites through native code; elsewhere this is an ordinary link.
  function openPage(url) {
    const streamAuth = window.webkit?.messageHandlers?.streamAuth;
    if (new URL(url).host === location.host) location.href = url;
    else if (streamAuth) streamAuth.postMessage({ url });
    else if (window.AndroidStreamAuth?.loadUrl) window.AndroidStreamAuth.loadUrl(url);
    else location.href = url;
  }

  // ── keeping the party across page loads ───────────────────────────────────
  function saveParty() {
    saveSession("justus_party", isInParty()
      ? { id: partyId, since: partySince, at: Date.now(), seen: seenChoice, choice: myChoice, choiceUrl: myChoiceUrl, call: !isCallOff, cam: isCamEnabled, mic: isMicEnabled, open: isPanelOpen }
      : null);
  }

  /** For pages on another site, which can't read this site's storage. */
  function partyHash(movie) {
    const hash = new URLSearchParams({ justus: partyId, name: myName, join: "1", since: String(partySince), seen: String(seenChoice), movie });
    if (isCallOff) hash.set("call", "0");
    if (!isCamEnabled) hash.set("cam", "0");
    return hash.toString();
  }

  function takePartyHash() {
    // The extension keeps a copy from before the site could change its address
    const raw = location.hash.includes("justus=") ? location.hash : readSession("justus_hash") || "";
    saveSession("justus_hash", null);
    const hash = new URLSearchParams(raw.replace(/^#/, ""));
    const id = readPartyId(hash.get("justus"));
    if (!id) return null;
    // Drop it from the address, or a reload would rejoin a party the user has left
    if (location.hash.includes("justus=")) {
      try { history.replaceState(history.state, "", location.pathname + location.search); } catch {}
    }
    return {
      id,
      name: hash.get("name"),
      join: hash.get("join") === "1",
      since: Number(hash.get("since")) || 0,
      // Someone who comes from the home page to open the next movie has seen what is on now
      seen: hash.has("seen") ? Number(hash.get("seen")) || 0 : null,
      movie: hash.get("movie") || "",
      call: hash.get("call") !== "0",
      cam: hash.get("cam") !== "0",
      mic: false,
    };
  }

  function restoreParty() {
    const link = takePartyHash();
    if (link) {
      // A link must never put someone on camera with strangers. In Chrome, where any page can
      // link here, only the party chosen in the extension counts. In the apps a new ID comes
      // from the app's own home page, and joining it still takes a tap.
      const isNewParty = link.id !== partyId;
      if (isNewParty && readSetting("justus_extension")) return;
      if (link.name !== null) { myName = link.name; saveSetting("justus_username", myName); }
      suggestedSince = link.since;
      if (isNewParty) {
        partyId = link.id;
        saveSetting("justus_room", partyId);
        return;
      }
      if (link.movie && readSession("justus_followed")?.url !== link.movie) {
        saveSession("justus_followed", { url: link.movie, landed: null, at: Date.now() });
      }
      if (link.join) { enterParty(link); return; }
    }
    const saved = readSession("justus_party");
    if (saved && saved.id === partyId && Date.now() - saved.at < REJOIN_WITHIN_MS) enterParty(saved);
  }

  // ── entering and leaving ──────────────────────────────────────────────────
  function enterParty(saved) {
    if (!partyId || isInParty()) return;
    const keptSince = saved?.since || suggestedSince;
    partySince = keptSince || arrivalTime(members, Date.now());
    isPlaceSettled = Boolean(keptSince) || isPresenceKnown;
    suggestedSince = 0;
    isCallOff = saved?.call === false;
    isCamEnabled = saved?.cam !== false;
    isMicEnabled = saved?.mic === true;
    isSynced = false; // partyTick decides whether there is anything to catch up with
    stateAsks = 0;
    seenChoice = saved ? saved.seen ?? null : 0;
    myChoice = saved?.choice || 0;
    myChoiceUrl = saved?.choiceUrl || "";
    isStartingHere = !saved && !partyMovie() && Boolean(movieUrl());
    partyRate = chosenSpeed(findVideoElement()?.playbackRate || 1) || 1;
    otherMembers().forEach((m) => knownMembers.set(m.id, labelOf(m.id)));
    showPanel(saved?.open !== false);
    saveParty();
    connectParty();
    announce();
    partyTick();
  }

  function leaveParty() {
    if (!isInParty()) return;
    partySince = 0;
    isSynced = false;
    resetAds();
    knownMembers.clear();
    saveParty();
    stopCall();
    clearChat();
    restorePlaybackRate(); // sync may have left it slightly fast or slow
    announced = "";
    if (isConnected) partyChannel.untrack().catch(() => {});
    memberNews.delete(myId);
    members = members.filter((m) => m.id !== myId);
    showPanel(false);
    renderPanel();
  }

  /** Home keeps this device's place, so opening another service there brings everyone along. */
  function goHome() {
    const place = isInParty() ? `#since=${partySince}` : "";
    if (isInParty()) leaveParty();
    openPage(HOME_URL + place);
  }

  // ── connection ────────────────────────────────────────────────────────────
  async function connectParty() {
    if (!partyId || partyChannel || Date.now() - connectStartedAt < 5000) return;
    connectStartedAt = Date.now();
    const id = partyId;
    try {
      await loadSupabase();
    } catch (err) {
      console.warn("[JustUS] Sync service unavailable:", err);
      if (isInParty() && !isUnreachable) showNotice("Can't reach JustUS. Trying again…"); // once; the window keeps saying it
      isUnreachable = true;
      renderPanel();
      return;
    }
    if (partyChannel || id !== partyId) return;

    const channel = supabaseClient.channel(`party:${id}`, {
      config: { broadcast: { self: false }, presence: { key: myId } },
    });
    partyChannel = channel;
    const on = (event, handler) =>
      channel.on("broadcast", { event }, ({ payload }) => {
        if (channel === partyChannel && isInParty() && payload) handler(payload);
      });
    on("PLAY", handleRemotePlay);
    on("PAUSE", handleRemotePause);
    on("SEEK", handleRemoteSeek);
    on("SYNC_HEARTBEAT", handleRemoteHeartbeat);
    on("REQUEST_STATE", handleRequestState);
    on("STATE_RESPONSE", handleStateResponse);
    on("RATE", handleRemoteRate);
    on("CLOCK_ASK", handleClockAsk);
    on("CLOCK_ANSWER", handleClockAnswer);
    on("MEMBER", handleMemberNews);
    on("AD_START", handleAdStart);
    on("AD_END", handleAdEnd);
    on("CHAT", receiveChat);
    channel.on("presence", { event: "sync" }, () => {
      if (channel === partyChannel) updateMembers();
    });
    // Runs again after every reconnect
    channel.subscribe((status) => {
      if (channel !== partyChannel) return;
      isConnected = status === "SUBSCRIBED";
      if (isConnected) isUnreachable = false;
      if (isConnected) connectedAt = Date.now();
      announced = "";
      if (isConnected) announce();
      renderPanel();
    });
  }

  function disconnectParty() {
    const channel = partyChannel;
    partyChannel = null;
    isConnected = false;
    isPresenceKnown = false;
    announced = "";
    members = [];
    connectStartedAt = 0;
    if (channel) supabaseClient.removeChannel(channel).catch(() => {});
  }

  function sendToParty(event, payload = {}) {
    if (!isConnected || !isInParty()) return;
    partyChannel
      .send({ type: "broadcast", event, payload: { ...payload, from: myId, url: movieUrl(), sentAt: Date.now() } })
      .catch(() => {});
  }

  /** Tells the others who and where this device is, whenever that has changed. */
  function announce() {
    if (!isConnected || !isInParty()) return;
    if (!isPresenceKnown && Date.now() - connectedAt < 3000) return; // first learn who is here
    const me = { name: myName, kind: myKind, since: partySince, url: movieUrl(), ready: isWatching(), chose: myChoice, seen: seenChoice || 0, cam: isCamEnabled, ad: isMyAd };
    const text = JSON.stringify(me);
    if (text === announced) return;
    announced = text;
    const news = { ...me, at: Date.now() };
    memberNews.set(myId, news);
    listMembers();
    partyChannel.track(news).catch(() => { announced = ""; });
    sendToParty("MEMBER", { news }); // the list of members can take seconds to pass this on
  }

  function handleMemberNews(payload) {
    if (!payload.news || !(payload.news.since > 0)) return;
    memberNews.set(payload.from, payload.news);
    if (isPresenceKnown) updateMembers();
  }

  function listMembers() {
    // After a page load, the old connection can linger next to the new one: use the newest
    members = Object.entries(partyChannel.presenceState())
      .map(([id, entries]) => ({ id, ...[...entries, memberNews.get(id) || {}].reduce((a, b) => ((b.at || 0) > (a.at || 0) ? b : a)) }))
      .filter((m) => m.since > 0);
    // This device doesn't have to wait until the list has it as well
    if (isInParty() && memberNews.has(myId) && !members.some((m) => m.id === myId)) {
      members.push({ id: myId, ...memberNews.get(myId) });
    }
    memberLabels = labelMembers(members);
  }

  function updateMembers() {
    listMembers();
    members.forEach((m) => noteAd(m.id, Boolean(m.ad), m.at || 0));
    const isFirstList = !isPresenceKnown;
    isPresenceKnown = true;

    if (isInParty()) {
      if (!isPlaceSettled) {
        isPlaceSettled = true;
        partySince = arrivalTime(otherMembers(), partySince);
      }
      if (isFirstList) otherMembers().forEach((m) => knownMembers.set(m.id, labelOf(m.id)));
      for (const m of otherMembers()) {
        const label = labelOf(m.id);
        if (!knownMembers.has(m.id) && ![...knownMembers.values()].includes(label)) showNotice(`${label} joined`);
        knownMembers.set(m.id, label);
      }
      for (const [id, label] of knownMembers) {
        if (members.some((m) => m.id === id)) continue;
        setTimeout(() => {
          if (!isInParty() || !knownMembers.has(id) || members.some((m) => m.id === id)) return;
          knownMembers.delete(id);
          if (!otherMembers().some((m) => labelOf(m.id) === label)) showNotice(`${label} left`);
        }, LEFT_NOTICE_AFTER_MS);
      }
      partyTick();
    }
    renderPanel();
  }

  // ── regular check ─────────────────────────────────────────────────────────
  function partyTick() {
    if (!partyId) return;
    if (!isInParty()) {
      // Don't keep a connection open for every tab in the background
      if (document.visibilityState === "visible") { hiddenSince = 0; connectParty(); }
      else if (!hiddenSince) hiddenSince = Date.now();
      else if (partyChannel && Date.now() - hiddenSince > 30000) disconnectParty();
      return;
    }
    if (partyChannel && partyChannel.state === "closed") disconnectParty();
    connectParty();
    saveParty();
    announce();
    if (!isConnected || !isPresenceKnown || !members.some((m) => m.id === myId)) return; // not sure who is here yet
    if (checkMovie()) return;
    announce();
    updateCall();
    if (!isSynced && isWatching()) {
      // Nobody to catch up with, or nobody who knows: all of them may just have opened the movie
      const isUnanswered = stateAsks > 0 && Date.now() - stateAskedAt >= ANSWER_WITHIN_MS;
      const isUpToMe = isNobodyToAsk() || (isUnanswered && !isSomeoneElseWatching()) || (stateAsks >= 3 && isLeader());
      if (isUpToMe && !isMyAd) isSynced = true;
      else if (Date.now() - stateAskedAt > 3000) requestPartyState();
    }
    if (isSynced) stateAsks = 0;
  }

  function requestPartyState() {
    stateAskedAt = Date.now();
    stateAsks++;
    sendToParty("REQUEST_STATE");
    setTimeout(partyTick, ANSWER_WITHIN_MS + 50);
  }

  // The extension reports a new name or party ID from its popup
  window.addEventListener("justus-settings", () => {
    const id = readPartyId(readSetting("justus_room"));
    const name = readSetting("justus_username") || "";
    if (id !== partyId) {
      leaveParty();
      disconnectParty();
      partyId = id;
    }
    myName = name;
    partyTick();
    renderPanel();
  });
  // ─────────────────────────────────────────────────────────────────
  // REGULAR CHECKS: the player, the address and the party
  // Streaming sites change page and swap their player without a page load.
  // ─────────────────────────────────────────────────────────────────
  function checkPage() {
    try {
      ensureMounted();
      attachLocalPlayerListeners();
      partyTick();
      const playing = isVideoPlaying();
      if (playing !== isWakeLockRequested) setWakeLock(playing);
      // Nobody to follow: don't stay on the slightly fast or slow catch-up speed
      if (isInParty() && !isMyAd && Date.now() - lastHeartbeatAt > SYNC.HEARTBEAT_INTERVAL_MS * 4) restorePlaybackRate();
      renderPanel();
    } catch (err) {
      console.warn("[JustUS]", err);
    }
  }

  setInterval(checkPage, 2000);
  // Right when a movie starts, too, so that this device can answer whoever joins next
  document.addEventListener("playing", (e) => { if (!root.contains(e.target)) checkPage(); }, true);
  window.addEventListener("yt-navigate-finish", checkPage);
  window.addEventListener("popstate", checkPage);

  function reconnectIfDropped() {
    if (partyChannel && ["closed", "errored"].includes(partyChannel.state)) disconnectParty();
    checkPage();
  }
  window.addEventListener("online", reconnectIfDropped);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    playTiles();
    reconnectIfDropped();
  });
  window.addEventListener("pagehide", saveParty);

  // ── start ─────────────────────────────────────────────────────────────────
  window.__JUSTUS_ENSURE_MOUNTED__ = ensureMounted;
  ensureMounted();
  restoreParty();
  checkPage();

  // The apps only show their own way home when this is missing
  window.__JUSTUS_HAS_HOME__ = true;
})();
