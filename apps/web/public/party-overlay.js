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
  //   synced whether its player is where the party is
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

  /** Whether another device knows where the party is in this movie. */
  function isSomeoneInPlace(members, myId, myUrl) {
    return members.some((m) => m.id !== myId && m.ready && m.synced !== false && isSameVideo(m.url, myUrl));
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
  HEARTBEAT_INTERVAL_MS: 15000,
  HEARTBEAT_AFTER_ACTION_MS: 4500, // once more after a play, pause or jump: has everyone followed?
  USER_ACTION_GRACE_MS: 3500,
  SYNC_ACTION_COOLDOWN_MS: 400,
  // Playing a little faster or slower makes the sound cut, and a jump has to load. So a playing movie
  // is left alone until people are really apart.
  APART_S: 1.5,
  FAR_APART_S: 5,
  JUMP_AGAIN_AFTER_MS: 60000,
  MOST_LEAD_S: 4,
  HARD_SEEK_WHILE_PAUSED_S: 0.2,
  HEARTBEAT_MAX_LATENCY_S: 0.4,
  PLAY_MAX_LATENCY_S: 1.5,
  EVENT_SEEK_THRESHOLD_S: 0.35,
  MIN_MEANINGFUL_TIME_S: 0.5,
};

function clampLatencySeconds(sentAt, now, maxSeconds) {
  return Math.max(0, Math.min(maxSeconds, (now - sentAt) / 1000));
}

function expectedRemoteTime(payloadTime, isPlaying, latencySeconds) {
  return isPlaying ? payloadTime + latencySeconds : payloadTime;
}

function playTargetTime(payloadTime, sentAt, now) {
  const latency = Math.max(0, (now - sentAt) / 1000);
  return payloadTime + (latency > 0 && latency < SYNC.PLAY_MAX_LATENCY_S ? latency : 0);
}

function shouldSeek(currentTime, targetTime, threshold = SYNC.EVENT_SEEK_THRESHOLD_S) {
  return targetTime > 1.0 && Math.abs(currentTime - targetTime) > threshold;
}

  /** Where a paused movie has to go, or null. Nobody hears that, so it may be exact. */
  function pausedCorrection(currentTime, partyTime) {
    const isOff = partyTime > SYNC.MIN_MEANINGFUL_TIME_S && Math.abs(currentTime - partyTime) > SYNC.HARD_SEEK_WHILE_PAUSED_S;
    return isOff ? partyTime : null;
  }

  /**
   * Decides when a playing movie has to jump to the party. Loading takes a moment after every jump, and
   * the party goes on meanwhile: it learns how long that is here, and jumps that much further next time.
   */
  function makeDriftWatch() {
    let lead = 0;
    let lastJump = null; // { at, lead } of the last jump to a party that was already playing
    let correctedAt = -Infinity;
    let wasApart = false;
    return {
      jumped(now, usedLead = 0) {
        lastJump = { at: now, lead: usedLead };
        wasApart = false;
      },
      /** Somebody has just played, paused or jumped: what was seen before no longer counts. */
      reset() {
        lastJump = null;
        wasApart = false;
      },
      /** For every position the leader reports. Says where to jump to, or null. */
      check({ currentTime, payloadTime, sentAt, now }) {
        const expected = expectedRemoteTime(payloadTime, true, clampLatencySeconds(sentAt, now, SYNC.HEARTBEAT_MAX_LATENCY_S));
        const behind = expected - currentTime, gap = Math.abs(behind);
        if (lastJump) {
          if (now - lastJump.at < 30000 && gap < SYNC.FAR_APART_S) lead = Math.max(0, Math.min(SYNC.MOST_LEAD_S, lastJump.lead + behind));
          lastJump = null;
        }
        if (gap <= SYNC.APART_S || expected <= SYNC.MIN_MEANINGFUL_TIME_S) {
          wasApart = false;
          return null;
        }
        // One report may be off, when a device was loading. Only a big gap can't wait
        if (gap < SYNC.FAR_APART_S && (!wasApart || now - correctedAt < SYNC.JUMP_AGAIN_AFTER_MS)) {
          wasApart = true;
          return null;
        }
        correctedAt = now;
        this.jumped(now, lead);
        return expected + lead;
      },
    };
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
    video.muted = true; // the sound comes separately, see src/call/voices.ts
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
  const tileNodes = new Map(); // id → { box, video, note, label, track, unmount }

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

    const canCall = isCalling();
    const isElsewhereInCall = call.read().status === "elsewhere";
    control("hear").hidden = !canCall || !call.read().needsTap;
    control("start-call").hidden = canCall || !(isCallOff || isElsewhereInCall);
    const party = partyMovie();
    const isElsewhere = Boolean(party) && !isSameVideo(party.url, movieUrl());
    control("to-movie").hidden = !isElsewhere;
    if (isElsewhere) setText(control("to-movie"), `Go to ${labelOf(party.id)}'s movie`);
    setIcon(control("mic"), isMicOn() ? "mic" : "micOff");
    control("mic").setAttribute("aria-label", isMicOn() ? "Turn mic off" : "Turn mic on");
    control("mic").classList.toggle("off", !isMicOn());
    setIcon(control("cam"), isCamOn() ? "cam" : "camOff");
    control("cam").setAttribute("aria-label", isCamOn() ? "Turn camera off" : "Turn camera on");
    control("cam").classList.toggle("off", !isCamOn());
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
    const { status } = call.read();
    if (status === "elsewhere") return "You're in the call in another tab";
    if (status === "retrying") return "The call didn't connect. Trying again…";
    if (!otherMembers().length) return `Waiting for ${partnerOf(myName) || "others"} to join`;
    return status === "on" ? "Waiting for others in the call" : "Connecting the call…";
  }

  function renderStage() {
    const { people } = call.read();
    for (const [id, node] of tileNodes) {
      if (people.some((person) => person.id === id)) continue;
      node.unmount();
      node.video.srcObject = null;
      node.box.remove();
      tileNodes.delete(id);
    }
    for (const person of people) {
      const { id } = person;
      const track = person.video?.getVideoTracks()[0] || null;
      const node = tileNodes.get(id) || makeTile(id);
      const member = members.find((m) => m.id === id);
      setText(node.label, member ? labelOf(id) : withEmoji(person.name));
      if (node.track !== track) {
        node.track = track;
        if (track) setVideoSrc(node.video, new MediaStream([track]));
        else node.video.srcObject = null;
      }
      const hasPicture = Boolean(track) && member?.cam !== false;
      node.video.style.visibility = hasPicture ? "visible" : "hidden";
      node.note.style.display = hasPicture ? "none" : "flex";
      setText(node.note, member?.cam ? "Starting camera…" : "Camera off");
    }

    const count = people.length;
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
    const node = { box, video, note, label, track: null, unmount: call.mountPicture(id, video) };
    tileNodes.set(id, node);
    return node;
  }

  function renderOwnCamera() {
    const { myVideo } = call.read();
    const track = isCamOn() ? myVideo?.getVideoTracks()[0] : null;
    if (track?.readyState !== "live") {
      ownVideo.style.display = "none";
      if (!myVideo) ownVideo.srcObject = null;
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
    bindOverlayTap(control(id), () => { lastTouchedAt = Date.now(); call.voices.unlock(); handler(); });
  onTap("hear", () => call.allowSound());
  onTap("start-call", restartCall);
  onTap("to-movie", goToPartyMovie);
  onTap("mic", () => call.toggleMic());
  onTap("cam", () => call.toggleCamera());
  onTap("flip", () => call.flipCamera());
  onTap("end", endCall);
  onTap("open-chat", () => openChat(true));
  onTap("close-chat", () => openChat(false));
  onTap("home", goHome);
  onTap("hide", () => showPanel(false));
  onTap("leave", leaveParty);
  controls.querySelectorAll("[data-reaction]").forEach((btn) => bindOverlayTap(btn, () => sendChat(btn.dataset.reaction)));

  bindOverlayTap(floating.getElementById("pill-home"), goHome);
  bindOverlayTap(floating.getElementById("pill-go"), () => {
    call.voices.unlock();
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
  // The call, from apps/web/src/call
  const { Call } = (() => {
  // ── src/call/patience.ts
  const { inTime } = (() => {
/** An answer, or undefined if it fails or takes too long. A dead connection may never answer. */
function inTime   (answer            , seconds        )                         {
  return Promise.race([answer.catch(() => undefined), new Promise           ((done) => setTimeout(done, seconds * 1000, undefined))]);
}
return { inTime };
  })();

  // ── src/call/store.ts
  const { Store } = (() => {
/** Something the screens show. It announces every change, and React reads it. */
class Store                   {
                   watchers = new Set            ();

          state   ;

  constructor(state   ) {
    this.state = state;
  }

           read = () => this.state;

           subscribe = (watcher            ) => {
    this.watchers.add(watcher);
    return () => { this.watchers.delete(watcher); };
  };

  show(changes            ) {
    if (Object.entries(changes).every(([key, value]) => this.state[key           ] === value)) return;
    this.state = { ...this.state, ...changes };
    this.watchers.forEach((watcher) => watcher());
  }
}
return { Store };
  })();

  // ── src/call/sound-mode.ts
  const { tellApp, listenToApp, setPageSound } = (() => {
// The sound of an iPad or iPhone. In "talk" mode, Apple plays everything else quieter, so it is only
// on while the microphone is. The app has a say in it as well: see SceneDelegate.swift.

/** What the iPad app reports: the device's volume from 0 to 1, and whether it plays into somebody's ears. */

function tellApp(name        , message        ) {
  try { (window             ).webkit?.messageHandlers?.[name]?.postMessage(message); } catch {}
}

function listenToApp(onSound                           ) {
  (window             ).__JUSTUS_ON_AUDIO_STATE__ = (state) => onSound({ volume: Math.max(0, Math.min(1, Number(state?.volume) || 0)), headphones: Boolean(state?.headphones) });
  tellApp("callAudio", { action: "ready" });
}

function setPageSound(mode           , last           ) {
  if (mode === last) return;
  if (mode === "talk") tellApp("prepareCallAudio", {});
  try {
    const session = (navigator                                                   ).audioSession;
    if (session) {
      session.type = mode === "talk" ? "play-and-record" : "playback";
      // "auto" keeps whatever is current, so it has to follow "playback"
      if (mode === "idle") session.type = "auto";
    }
  } catch {}
  if (last === "talk") tellApp("callAudio", { action: "release" });
}
return { tellApp, listenToApp, setPageSound };
  })();

  // ── src/call/picture-watch.ts
  const { PictureWatch } = (() => {
// Notices when somebody's picture has frozen, and says what to try next. It starts with what is
// quick and can't be seen, and only ends with a new connection.

/** Numbers that only grow while everything is fine. */

/**
 * play: start the video again, which iPads stop whenever the sound changes. If it isn't stopped, renew it.
 * renew: hand it the picture anew. again: ask the server for it again.
 * ask: let the other device start its camera again. rejoin: come back with a new connection.
 */

const FROZEN_S = 2.6;
const HEALTHY_S = 8; // after that a cure has worked
const WAITS_S = [2.2, 3, 4, 5, 7, 10, 15, 30];

const NOT_SHOWN         = ["play", "renew", "again", "renew", "ask", "rejoin"];
const NOT_UNPACKED         = ["again", "ask", "again", "rejoin"];
const NOT_ARRIVING         = ["ask", "again", "ask", "rejoin"];

class PictureWatch {
          last              = null;
          shownAt = 0;
          decodedAt = 0;
          bytesAt = 0;
          tries = 0;
          triedAt = -Infinity;

  /** Whether somebody has to wait for the picture right now. */
  get isFrozen()          {
    return this.tries > 0;
  }

  /** Whether the line brings something, even if it can't be seen. */
  get isArriving()          {
    return this.last !== null && this.last.now - this.bytesAt < FROZEN_S;
  }

  /** After a break, such as a hidden page or a camera that was off. */
  reset() {
    this.last = null;
    this.tries = 0;
    this.triedAt = -Infinity;
  }

  /** Call it about once a second. */
  check(look      )              {
    const { last } = this;
    this.last = look;
    const { now } = look;
    if (!last) {
      this.shownAt = this.decodedAt = this.bytesAt = now;
      return null;
    }
    // A new connection counts from the start again, so every change is a sign of life
    if (look.shown !== last.shown) this.shownAt = now;
    if (look.decoded !== last.decoded) this.decodedAt = now;
    if (look.bytes !== last.bytes) this.bytesAt = now;
    if (now - this.shownAt < FROZEN_S) {
      if (now - this.triedAt > HEALTHY_S) this.tries = 0;
      return null;
    }
    if (now - this.triedAt < WAITS_S[Math.min(this.tries, WAITS_S.length) - 1]) return null;
    const cures = now - this.decodedAt < FROZEN_S ? NOT_SHOWN : now - this.bytesAt < FROZEN_S ? NOT_UNPACKED : NOT_ARRIVING;
    const cure = cures[Math.min(this.tries, cures.length - 1)];
    this.tries++;
    this.triedAt = now;
    return cure;
  }
}
return { PictureWatch };
  })();

  // ── src/call/pictures.ts
  const { Pictures } = (() => {
// The others' pictures: keeps each of them moving. Browsers, and iPads most of all, stop a video
// for many reasons and don't start it again by themselves.

const play = (element                  ) => { element.play().catch(() => {}); };

/** Not every browser counts the pictures of a call. Then a clock that goes on has to do. */
const shownBy = ({ element, shown }      ) => shown || (element.paused ? 0 : element.currentTime);

class Pictures {
                   faces = new Map              ();
                   watches = new Map                      ();

                   host              ;

  constructor(host              ) {
    this.host = host;
  }

  /** This element shows somebody's picture. Returns how to let go of it. */
  mount(id        , element                  )             {
    const face       = { element, shown: 0 };
    this.faces.set(id, face);
    const stop = new AbortController();
    // Whatever has stopped it: go on
    for (const type of ["pause", "canplay", "loadeddata"]) element.addEventListener(type, () => { if (element.paused) play(element); }, { signal: stop.signal });
    let handle = 0;
    if ("requestVideoFrameCallback" in element) {
      const count = () => {
        face.shown++;
        handle = element.requestVideoFrameCallback(count);
      };
      handle = element.requestVideoFrameCallback(count);
    }
    if (element.srcObject) play(element);
    return () => {
      stop.abort();
      if (handle) element.cancelVideoFrameCallback(handle);
      if (this.faces.get(id) === face) this.faces.delete(id);
    };
  }

  /** From a tap, or when the page is in front again: then browsers allow what they refused before. */
  nudge() {
    this.faces.forEach(({ element }) => { if (element.paused) play(element); });
  }

  forget(id        ) {
    this.watches.delete(id);
  }

  /** Every second. */
  async check() {
    if (document.hidden) return this.watches.forEach((watch) => watch.reset());
    await Promise.all(this.host.cameras().map(([id, publication]) => this.look(id, publication)));
  }

          async look(id        , publication                        ) {
    let watch = this.watches.get(id);
    if (!watch) this.watches.set(id, (watch = new PictureWatch()));
    if (publication.isMuted) {
      watch.reset();
      this.host.onFrozen(id, false);
      return;
    }
    const track = publication.track                                ;
    const stats = track && (await inTime(track.getReceiverStats(), 0.8));
    if (track && !stats) return;
    if (publication.track !== track) return; // changed meanwhile
    const decoded = stats?.framesDecoded ?? 0, bytes = stats?.bytesReceived ?? 0;
    const face = this.faces.get(id);
    // While the faces are folded away, unpacking is all there is to see
    const cure = watch.check({ now: performance.now() / 1000, shown: face ? shownBy(face) : decoded, decoded, bytes });
    this.host.onFrozen(id, watch.isFrozen);
    if (!cure) return;
    console.warn(`[JustUS] A picture stands still: ${cure}`);
    const isOnlyPaused = cure === "play" && face?.element.paused && face.element.srcObject;
    if (isOnlyPaused) play(face.element);
    else if ((cure === "play" || cure === "renew") && face && track) {
      face.element.srcObject = null;
      face.element.srcObject = new MediaStream([track.mediaStreamTrack]);
      play(face.element);
    }
    if (cure === "again" || (cure === "ask" && !track)) {
      publication.setSubscribed(false);
      setTimeout(() => publication.setSubscribed(true), 300);
    } else if (cure === "ask") this.host.ask(id);
    if (cure === "rejoin") this.host.rejoin(id, watch.isArriving);
  }
}
return { Pictures };
  })();

  // ── src/call/camera.ts
  const { Camera } = (() => {
// My own camera: taking the picture, sending it, and noticing when it has stopped.
//
// It comes straight from getUserMedia and is never stopped in the middle of a call, only muted: on
// iPads the picture would flash and stay black.

const STALLED_MS = 6000;
const MUTED_MS = 3000;
const NEW_MS = 10000; // so long it is left alone, even when the other device asks for it again
const MOST_REPAIRS = 4;

const wait = (ms        ) => new Promise((done) => setTimeout(done, ms));

class Camera {
          stream                     = null;
          sent                         = null;
          isPublishing = false;
          request = 0; // only the newest one counts
  // VP8 is packed by the processor, so it doesn't wait for the graphics chip that draws the game
          codec                 = "vp8";
          frames = -1;
          movedAt = 0;
          liveAt = 0;
          sentAt = 0;
          repairs = 0;

                   host            ;
          facing                         = "user";

  constructor(host            ) {
    this.host = host;
  }

          get raw()                               {
    return this.stream?.getVideoTracks()[0];
  }

          get isNeeded()          {
    return this.host.isWanted() && this.host.room()?.state === "connected";
  }

  /** Takes the picture if it isn't there yet, and sends it. isForced: also if it seems to be fine. */
  async start(isForced = false) {
    let request = ++this.request;
    const { raw } = this;
    if (!isForced && raw?.readyState === "live") {
      raw.enabled = true;
      if (this.sent) await this.sent.unmute().catch(() => {});
      else await this.send(raw);
      return;
    }
    this.stop();
    request = ++this.request;
    let stream             ;
    try {
      stream = await this.take();
    } catch (error) {
      if (request === this.request) this.host.onRefused(error);
      return;
    }
    if (request !== this.request || !this.isNeeded) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.stream = stream;
    this.host.show(stream);
    await this.send(stream.getVideoTracks()[0]);
  }

          async take()                       {
    for (let i = 1; ; i++) {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: this.facing }, width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 } },
          audio: false,
        });
      } catch (error) {
        // Another app may only just be letting go of it
        const isBusy = error instanceof DOMException && ["NotReadableError", "AbortError"].includes(error.name);
        if (!isBusy || i === 3) throw error;
        await wait(1200);
      }
    }
  }

          async send(raw                  ) {
    const kit = this.host.kit(), room = this.host.room();
    if (!kit || !room || this.isPublishing) return;
    const track = new kit.LocalVideoTrack(raw, undefined, true);
    this.sent = track;
    this.frames = -1;
    this.sentAt = this.movedAt = this.liveAt = performance.now();
    this.isPublishing = true;
    try {
      await room.localParticipant.publishTrack(track, {
        source: kit.Track.Source.Camera,
        videoCodec: this.codec,
        videoEncoding: { maxBitrate: 420_000, maxFramerate: 24 },
        // A second, smaller picture: with a weak connection it gets coarser and doesn't stop
        simulcast: true,
        videoSimulcastLayers: [new kit.VideoPreset(240, 180, 110_000, 15)],
        degradationPreference: "maintain-framerate",
      });
    } catch (error) {
      console.warn("[JustUS] Camera: couldn't send the picture yet.", error);
      if (this.sent === track) this.sent = null; // check() tries again
    } finally {
      this.isPublishing = false;
    }
    if (this.sent === track && !this.host.isWanted()) this.mute(); // switched off meanwhile
  }

  /** Off: nothing leaves this device any more, at once. */
  mute() {
    if (this.raw) this.raw.enabled = false;
    this.sent?.mute().catch(() => {});
  }

  /** The camera on the other side of a phone or tablet. Switched off, it stays off. */
  flip() {
    this.facing = this.facing === "user" ? "environment" : "user";
    if (this.host.isWanted()) return this.start(true);
    this.stop();
  }

  /** On iPads, a change of the sound can end the camera. */
  afterSoundChange() {
    const { raw } = this;
    setTimeout(() => {
      if (raw && raw === this.raw && this.isNeeded && !document.hidden && (raw.readyState !== "live" || raw.muted)) this.start(true);
    }, 1500);
  }

  /** The other device doesn't get it, and asks to start it again. */
  answerRequest() {
    if (this.isNeeded && performance.now() - this.sentAt > NEW_MS) this.start(true);
  }

  /** The room is gone, but the picture can go on in the next one. */
  forgetRoom() {
    this.sent = null;
  }

  stop() {
    this.request++;
    const { sent } = this, room = this.host.room();
    this.sent = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.host.show(null);
    if (sent && room?.state === "connected") room.localParticipant.unpublishTrack(sent, false).catch(() => {});
  }

  /** Every two seconds or so: starts the camera again when it, or the sending of it, has stopped. */
  async check() {
    const { sent, raw } = this;
    const now = performance.now();
    if (!raw || !this.isNeeded || this.isPublishing || document.hidden) {
      this.movedAt = this.liveAt = now;
      return;
    }
    // iPads take the camera away when the sound changes, or another app is in front
    if (raw.readyState === "live" && !raw.muted) this.liveAt = now;
    else if (raw.readyState !== "live" || now - this.liveAt > MUTED_MS) return this.repair("the camera has stopped");
    if (!sent) return this.send(raw);
    const stats = await inTime(sent.getSenderStats(), 2);
    if (sent !== this.sent || !stats) return;
    const frames = stats.reduce((sum, layer) => sum + (layer.framesSent ?? 0), 0);
    if (frames !== this.frames) {
      if (now - this.sentAt > 3 * NEW_MS) this.repairs = 0;
      this.frames = frames;
      this.movedAt = now;
    } else if (now - this.movedAt > STALLED_MS) {
      this.codec = this.codec === "vp8" ? "h264" : "vp8";
      return this.repair("no pictures leave this device");
    }
  }

          repair(why        ) {
    this.movedAt = this.liveAt = performance.now();
    if (this.repairs++ >= MOST_REPAIRS) return;
    console.warn(`[JustUS] Camera: ${why}, starting it again`);
    return this.start(true);
  }
}
return { Camera };
  })();

  // ── src/call/echo-watch.ts
  const { TICK_MS, EchoWatch } = (() => {
// Notices when somebody's device sends my own voice back to me: what I say comes out of their
// loudspeaker, and into their microphone. Then their loudness follows mine, always as much later.

/** How often loudness is measured. */
const TICK_MS = 100;

/** How long to listen, how much of that I have to talk, and how alike it has to be, so often in a row. */

const CAREFUL       = { window: 70, said: 28, alike: 0.67, detail: 0.57, looks: 4 };
/** Most echoes are plain to hear: those needn't go on for ten seconds, but only for six. */
const QUICK       = { window: 40, said: 22, alike: 0.84, detail: 0.78, looks: 2 };
const LAGS = [1, 14]; // the way there and back takes 0.1 to 1.4 s
const SILENCE_DB = -60;
const LOUD_DB = -42;

const loudness = (level        ) => (level > 0 ? Math.max(SILENCE_DB, 20 * Math.log10(level)) : SILENCE_DB);
const average = (all          ) => all.reduce((sum, value) => sum + value, 0) / all.length;

/** How alike two curves are, from -1 to 1. */
function alike(a          , b          )         {
  const meanA = average(a), meanB = average(b);
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] - meanA, y = b[i] - meanB;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  // Something that hardly changes says nothing
  return aa < a.length * 9 || bb < b.length * 9 ? 0 : ab / Math.sqrt(aa * bb);
}

/** The ups and downs of single syllables. Taking turns in a talk looks alike without them. */
const details = (all          ) => all.map((value, i) => value - average(all.slice(Math.max(0, i - 3), i + 4)));

class EchoWatch {
          mine           = [];
          theirs           = [];
                   last = new Map                                      ();
  /** Whether I hear myself, or null while I haven't said enough to tell. */
  isEcho                 = null;

  /** Loudness from 0 to 1, once per tick. */
  add(mine        , theirs        ) {
    this.mine.push(loudness(mine));
    this.theirs.push(loudness(theirs));
    if (this.mine.length > CAREFUL.window + LAGS[1]) {
      this.mine.shift();
      this.theirs.shift();
    }
  }

  /** After a gap in the measurements. */
  reset() {
    this.mine = [];
    this.theirs = [];
    this.last.clear();
    this.isEcho = null;
  }

  /** Call it about twice a second. Only the careful look can tell that there is no echo. */
  check()                 {
    const isPlain = this.look(QUICK), isEcho = this.look(CAREFUL);
    return (this.isEcho = isPlain || isEcho);
  }

          look(how      )                 {
    const long = how.window + LAGS[1], mine = this.mine.slice(-long), theirs = this.theirs.slice(-long);
    if (mine.length < long) return null;
    const said = mine.slice(0, how.window);
    // Only around my own words: what they say while I am silent is no echo
    const isTalking = said.map((_, i) => said.slice(Math.max(0, i - 2), i + 3).some((db) => db > LOUD_DB));
    const whileTalking = (all          ) => all.filter((_, i) => isTalking[i]);
    if (whileTalking(said).length < how.said) { // nothing to go by
      this.last.delete(how);
      return null;
    }
    let best = 0, lag = 0;
    for (let i = LAGS[0]; i <= LAGS[1]; i++) {
      const score = alike(whileTalking(said), whileTalking(theirs.slice(i, i + how.window)));
      if (score > best) [best, lag] = [score, i];
    }
    const isAlike = best > how.alike && alike(whileTalking(details(said)), whileTalking(details(theirs.slice(lag, lag + how.window)))) > how.detail;
    const last = this.last.get(how), looks = !isAlike ? 0 : last && Math.abs(lag - last.lag) <= 1 ? last.looks + 1 : 1;
    this.last.set(how, { lag, looks });
    return isAlike ? looks >= how.looks || null : false;
  }
}
return { TICK_MS, EchoWatch };
  })();

  // ── src/call/echo-guard.ts
  const { EchoGuard } = (() => {
// Ends an echo by itself. When somebody's device sends my own voice back, that person is quieter while
// I talk, at once, and their device is asked to take its microphone anew: until now they had to load
// the page again for that. See echo-watch.ts for how it is noticed.

const LOUD = 0.006;
const TAIL_MS = 1300; // so long after my last word its echo may still come
const ASK_EVERY_MS = 25000; // the microphone needs a moment, and then has to be listened to
const MOST_ASKS = 4;
const GOOD_MS = 6000;

/** The browser adds up the energy of every sound: the difference is how loud it was in between. */
async function read(from                               , type        )                        {
  const stats = await inTime(from.getStats(), 1);
  let meter               = null;
  stats?.forEach((entry) => {
    if (entry.type === type && typeof entry.totalAudioEnergy === "number") meter = { energy: entry.totalAudioEnergy, seconds: entry.totalSamplesDuration };
  });
  return meter;
}

function levelSince(last       , now       )         {
  const seconds = now.seconds - last.seconds;
  return seconds > 0 ? Math.sqrt(Math.max(0, now.energy - last.energy) / seconds) : 0;
}

class EchoGuard {
                   host          ;
                   ears = new Map             ();
          timer                                            ;
          mine                                                = null;
          isMeasuring = false;
          ticks = 0;
          at = 0;
          saidAt = -Infinity;

  constructor(host          ) {
    this.host = host;
  }

  start() {
    this.timer ??= setInterval(() => this.tick(), TICK_MS);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.ears.clear();
    this.mine = null;
  }

  /** Whether I hear myself through this person right now. */
  hears(id        )          {
    return this.ears.get(id)?.isEcho ?? false;
  }

          async tick() {
    if (this.isMeasuring) return;
    const { host } = this;
    const sender = host.mine(), others = host.others();
    if (!sender || !others.length) {
      this.mine = null;
      this.ears.forEach((ear, id) => { if (ear.isEcho) host.duck(id, false); ear.watch.reset(); });
      return;
    }
    this.isMeasuring = true;
    try {
      const [mine, ...theirs] = await Promise.all([read(sender, "media-source"), ...others.map(([, receiver]) => read(receiver, "inbound-rtp"))]);
      const now = performance.now(), hasGap = now - this.at > 3 * TICK_MS;
      this.at = now;
      const last = this.mine?.sender === sender ? this.mine.meter : null;
      this.mine = mine && { sender, meter: mine };
      const level = mine && last ? levelSince(last, mine) : null;
      if (level !== null && level > LOUD) this.saidAt = now;
      this.ticks++;
      others.forEach(([id], i) => this.listen(id, level, theirs[i], hasGap, now));
      for (const id of this.ears.keys()) if (!others.some(([other]) => other === id)) this.ears.delete(id);
    } finally {
      this.isMeasuring = false;
    }
  }

          listen(id        , mine               , meter              , hasGap         , now        ) {
    let ear = this.ears.get(id);
    if (!ear) this.ears.set(id, (ear = { watch: new EchoWatch(), meter: null, volume: 1, level: 0, isEcho: false, goodSince: 0, askedAt: -Infinity, asks: 0 }));
    const last = ear.meter;
    ear.meter = meter;
    const volume = this.host.volume(id), hasTurned = volume !== ear.volume;
    ear.volume = volume;
    if (mine === null || !meter || !last || hasGap || volume < 0.0005) return ear.watch.reset();
    // While the volume changes, there is no telling what was measured
    if (!hasTurned) ear.level = levelSince(last, meter) / volume;
    ear.watch.add(mine, ear.level);
    if (this.ticks % 5 === 0) this.judge(id, ear, now);
    if (ear.isEcho) this.host.duck(id, now - this.saidAt < TAIL_MS);
  }

          judge(id        , ear     , now        ) {
    const isEcho = ear.watch.check();
    if (isEcho) {
      ear.goodSince = 0;
      if (!ear.isEcho) console.warn("[JustUS] Echo: my own voice comes back");
      ear.isEcho = true;
      if (now - ear.askedAt > ASK_EVERY_MS && ear.asks < MOST_ASKS) {
        ear.askedAt = now;
        ear.asks++;
        this.host.ask(id);
      }
    } else if (isEcho === false && ear.isEcho) {
      ear.goodSince ||= now;
      if (now - ear.goodSince < GOOD_MS) return;
      ear.isEcho = false;
      ear.asks = 0;
      this.host.duck(id, false);
    } else if (isEcho === false && now - ear.askedAt > 4 * ASK_EVERY_MS) ear.asks = 0;
  }
}
return { EchoGuard };
  })();

  // ── src/call/microphone.ts
  const { Microphone } = (() => {
// My microphone. It is only captured while it is on: on iPads, everything else gets quieter meanwhile.

const MOST_REPAIRS = 4;

/** Which microphones and loudspeakers there are. */
async function soundDevices()                  {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter(({ kind }) => kind !== "videoinput").map(({ kind, deviceId, groupId }) => `${kind} ${deviceId} ${groupId}`).sort().join("\n");
  } catch {
    return "";
  }
}

class Microphone {
                   host                ;
          track                         = null;
          sentTo              = null;
          isBusy = false;
          isStale = false; // take it anew at the next chance
          hasEchoCancelling = true;
          isEchoHeard = false;
          hasHeadphones = false;
          mutedFor = 0;
          repairs = 0;
          devices = "";
          mode            = "idle";

  constructor(host                ) {
    this.host = host;
  }

  /** What is sent right now, to measure how loud it is. */
  get sender()                           {
    return this.track?.sender;
  }

  /**
   * On iPads, echo cancelling turns every other sound down, and headphones don't need it. But a
   * loudspeaker on Bluetooth looks like headphones. If somebody has heard their echo, it stays on.
   */
          get needsEchoCancelling()          {
    return !this.host.isApple || !this.hasHeadphones || this.isEchoHeard;
  }

  setHeadphones(isOn         ) {
    this.hasHeadphones = isOn;
    this.sync();
  }

  /** Somebody hears themselves through this device: cancelling the echo has to start afresh. */
  cureEcho() {
    this.isEchoHeard = true;
    this.renew();
  }

          renew() {
    if (!this.track) return;
    this.isStale = true;
    this.sync();
  }

  /** Silent at once. sync() then lets go of it. */
  silence() {
    if (this.track) this.track.mediaStreamTrack.enabled = false;
  }

  /** Brings the microphone in line with what is wanted, however often that changes meanwhile. */
  async sync() {
    if (this.isBusy) return; // the running loop looks again
    this.isBusy = true;
    const { host } = this;
    try {
      for (;;) {
        const room = host.room();
        const isWanted = host.isWanted() && room?.state === "connected";
        const raw = this.track?.mediaStreamTrack;
        if (isWanted && raw?.readyState === "live" && this.sentTo === room && !this.isStale && this.hasEchoCancelling === this.needsEchoCancelling) {
          raw.enabled = true;
          break;
        }
        if (this.track) await this.release();
        else if (isWanted) await this.take(room );
        else break;
      }
    } finally {
      this.isBusy = false;
    }
    this.setMode(this.track ? "talk" : host.room() ? "listen" : "idle");
  }

          async take(room      ) {
    const { host } = this;
    const isWanted = () => host.isWanted() && host.room() === room && room.state === "connected";
    const echo = this.needsEchoCancelling;
    let raw                          = null;
    this.isStale = false;
    try {
      this.setMode("talk");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: echo, noiseSuppression: echo, autoGainControl: true }, video: false });
      raw = stream.getAudioTracks()[0];
      if (!isWanted()) {
        raw.stop();
        return;
      }
      const kit = host.kit() ;
      // Its own microphone, as the library sees it: or it would take a lost one back without asking us
      const track = new kit.LocalAudioTrack(raw, undefined, true);
      this.hasEchoCancelling = echo;
      await room.localParticipant.publishTrack(track, { source: kit.Track.Source.Microphone });
      this.track = track;
      this.sentTo = room;
      raw.addEventListener("ended", () => { if (this.track === track) this.sync(); });
      host.onSoundChange();
      this.devices = await soundDevices();
    } catch (error) {
      raw?.stop();
      if (!isWanted()) return; // switched off or hung up meanwhile
      console.warn("[JustUS] Microphone:", error);
      host.onRefused(error);
    }
  }

          async release() {
    const { track, sentTo, host } = this;
    this.track = null;
    this.sentTo = null;
    if (!track) return;
    track.mediaStreamTrack.stop();
    track.stop();
    if (!host.isWanted()) this.setMode(host.room() ? "listen" : "idle"); // everything else is loud again right away
    if (sentTo && sentTo === host.room() && sentTo.state === "connected") {
      await inTime(sentTo.localParticipant.unpublishTrack(track), 2);
      host.onSoundChange();
    }
  }

  /** Every two seconds: iPads take the microphone away for other apps, and don't always give it back. */
  check() {
    const isTaken = this.host.isApple && !document.hidden && this.host.isWanted() && Boolean(this.track?.mediaStreamTrack.muted);
    this.mutedFor = isTaken ? this.mutedFor + 1 : 0;
    if (this.mutedFor < 3 || this.repairs >= MOST_REPAIRS) return;
    this.mutedFor = 0;
    this.repairs++;
    this.renew();
  }

  /** Another loudspeaker or microphone. What the browser knew about the echo no longer holds. */
  async onDevices() {
    if (this.host.isApple || !this.track || this.isBusy) return;
    const { track, devices } = this, now = await soundDevices();
    if (track === this.track && devices && now && now !== devices) this.renew();
  }

          setMode(mode           ) {
    if (this.host.isApple) setPageSound(mode, this.mode);
    this.mode = mode;
  }
}
return { Microphone };
  })();

  // ── src/call/voices.ts
  const { Voices } = (() => {
// The others' voices, and how loud they are.
//
// iPhones ignore the volume of a page's sounds. There the voices go through Web Audio, but only while
// they have to be quieter or louder: Safari takes the echo out of the microphone only for voices that
// play directly, and Web Audio makes the sound of the whole page crackle more easily.

const DUCKED = 0.12;
const MOST = 3; // Web Audio can also make them louder than they are

class Voices {
           all = new Map               ();
  /** Whether this device ignores the volume of a page's sounds. */
  isLocked = false;
  /** Called when that is found out. */
  onLocked             = () => {};
          context                      = null;
          limiter                                = null;
          level = 1;

  constructor(isApple         ) {
    if (!isApple) return;
    const lock = () => {
      this.isLocked = true;
      this.adjust();
      this.onLocked();
    };
    const probe = document.createElement("audio");
    let isKnown = false;
    try { isKnown = probe.matches(":volume-locked"); } catch {}
    // Others take the value, then put it back a moment later
    probe.volume = 0.5;
    setTimeout(() => { if (isKnown || probe.volume !== 0.5) lock(); }, isKnown ? 0 : 100);
  }

  play(id        , track             ) {
    this.stop(id);
    const element = track.attach();
    this.all.set(id, { track, element, gain: null, source: null, isDucked: false });
    document.body.appendChild(element); // there it goes on, whatever happens to the window with the faces
    this.adjust();
    this.restIfUnneeded();
  }

  stop(id        , track              ) {
    const voice = this.all.get(id);
    if (!voice || (track && track !== voice.track)) return;
    this.all.delete(id);
    this.disconnect(voice);
    voice.track.detach(voice.element);
    voice.element.remove();
  }

  /** 1 is as loud as they come in. */
  setLevel(level        ) {
    this.level = Math.max(0, Math.min(MOST, level));
    if (this.needsWebAudio && this.context && this.context.state !== "running") this.context.resume().catch(() => {});
    this.adjust();
    this.restIfUnneeded();
  }

  /** Much quieter, while my own echo comes with it. */
  duck(id        , isDucked         ) {
    const voice = this.all.get(id);
    if (!voice || voice.isDucked === isDucked) return;
    voice.isDucked = isDucked;
    this.adjust();
  }

  /** From a tap: only then do iPhones start Web Audio. */
  unlock() {
    if (!this.isLocked) return;
    const isNew = !this.context;
    try {
      if (!this.context) {
        const context = new (window.AudioContext ?? (window                                                          ).webkitAudioContext)();
        context.onstatechange = () => {
          this.adjust();
          if (this.all.size && this.needsWebAudio && context.state !== "running") context.resume().catch(() => {});
        };
        // Louder than they come in must not mean distorted
        this.limiter = context.createDynamicsCompressor();
        this.limiter.threshold.value = -6;
        this.limiter.knee.value = 4;
        this.limiter.ratio.value = 16;
        this.limiter.attack.value = 0.003;
        this.limiter.release.value = 0.2;
        this.limiter.connect(context.destination);
        this.context = context;
      }
      // Once started from a tap, it may start again later without one
      if ((isNew || this.needsWebAudio) && this.context.state !== "running") this.context.resume().then(() => this.restIfUnneeded(), () => {});
    } catch {}
  }

          get needsWebAudio()          {
    return this.isLocked && this.level !== 1 && this.level !== 0;
  }

          restIfUnneeded() {
    if (!this.needsWebAudio && this.context?.state === "running") this.rest();
  }

  rest() {
    this.context?.suspend().catch(() => {});
  }

  /** Chrome measures how loud a voice comes in after turning it up or down here. Others measure it before. */
  measuredThrough(id        )         {
    return /Chrom(e|ium)\//.test(navigator.userAgent) ? this.all.get(id)?.element.volume ?? 1 : 1;
  }

          adjust() {
    for (const voice of this.all.values()) {
      const level = voice.isDucked ? this.level * DUCKED : this.level;
      if (!this.isLocked) {
        voice.element.muted = false;
        voice.element.volume = Math.min(1, level);
        continue;
      }
      const isConnected = this.needsWebAudio && this.connect(voice);
      if (isConnected) voice.gain .gain.setTargetAtTime(level, this.context .currentTime, 0.03);
      else if (voice.gain) this.disconnect(voice);
      // Without Web Audio the element plays by itself, so that nobody goes unheard. It can't be quieter, only silent
      voice.element.muted = isConnected || level === 0 || voice.isDucked;
    }
  }

          disconnect(voice       ) {
    voice.source?.disconnect();
    voice.gain?.disconnect();
    voice.source = voice.gain = null;
  }

          connect(voice       )          {
    const { context } = this;
    if (context?.state !== "running") return false;
    if (voice.gain) return true;
    try {
      voice.source = context.createMediaStreamSource(new MediaStream([voice.track.mediaStreamTrack]));
      voice.gain = context.createGain();
      voice.gain.gain.value = 0;
      voice.source.connect(voice.gain).connect(this.limiter );
      return true;
    } catch (error) {
      console.warn("[JustUS] Volume of the call:", error);
      voice.source = voice.gain = null;
      return false;
    }
  }
}
return { Voices };
  })();

  // ── src/call/call.ts
  const { Call, Line } = (() => {
// The video call: one for everything. The home page, both games and the controls on the streaming
// sites use this file, so it runs without React and without anything else from this app: whatever
// differs comes in as CallHost. scripts/build-party-overlay.mjs packs it for the streaming sites.
//
// What it learned on iPads: the microphone is only captured while it is on, and the camera is never
// stopped in the middle of a call. It also looks after itself: whatever freezes, drops or echoes is
// started again, so that nobody has to load the page anew.

/** Who is calling. The party's ID is the room, and each tab has an ID of its own. */

const HELP_TOPIC = "paw-call"; // between the calls themselves
const LEFT = "left:"; // somebody closed a game, but not the call
const LOST_MS = 10000; // the library tries to get a lost line back; after this we start afresh
const AWAY_MS = 15000;
const REJOIN_EVERY_MS = 60000;

/** Only the camera, not a shared screen. */
const cameraOf = (person                   ) => [...person.trackPublications.values()].find(({ kind, source }) => kind === "video" && !source.startsWith("screen"))                                      ;

const pictureOf = (publication                                    ) =>
  publication?.track && !publication.isMuted ? new MediaStream([publication.track.mediaStreamTrack]) : null;

class Call extends Store            {
  /** After this long alone it hangs up, unless a game is open. */
  aloneLimitMs = Infinity;
           voices        ;
                   host          ;
          caller                = null;
                   lines = new Map              ();
          kit                 = null;
          room              = null;
          attempt = 0; // the newest try to connect; older ones stop when they see it changed
          failures = 0;
          retry                                           ;
                   camera        ;
                   pictures          ;
          care                                            ;
          isCaring = false;
          seconds = 0;
          connectedAt = 0;
          lineAt = 0; // when the line was last fine
          heardAt = 0; // when something last came from anybody
          hiddenAt = 0;
          rejoinedAt = -Infinity;
          aloneSince = 0;
          listeners                         = null;
                   mic            ;
                   echo           ;
                   encoder = new TextEncoder();
                   decoder = new TextDecoder();

  constructor(host          ) {
    super({ status: "off", people: [], myVideo: null, isMicOn: true, isCamOn: true, needsTap: false, problem: null, hasGivenUp: false });
    this.host = host;
    this.voices = new Voices(host.isApple);
    this.camera = new Camera({
      kit: () => this.kit,
      room: () => this.room,
      isWanted: () => this.read().isCamOn,
      show: (myVideo) => { if (myVideo !== this.read().myVideo) this.show({ myVideo }); },
      onRefused: (error) => {
        console.warn("[JustUS] Camera:", error);
        this.show({ isCamOn: false, problem: "Can't use the camera. Allow it in the settings, then switch it on again." });
      },
    });
    this.pictures = new Pictures({
      cameras: () => [...(this.room?.state === "connected" ? this.room.remoteParticipants.values() : [])].flatMap((person) => {
        const publication = cameraOf(person);
        return publication ? [[person.identity, publication]                                    ] : [];
      }),
      ask: (id) => this.askForCamera(id),
      rejoin: (id, isArriving) => {
        if (!isArriving && performance.now() - this.heardAt < 12000) this.askForCamera(id); // the line is fine
        else this.rejoin();
      },
      onFrozen: (id, isFrozen) => {
        if (this.read().people.some((person) => person.id === id && person.isFrozen !== isFrozen)) this.change(id, { isFrozen });
      },
    });
    this.mic = new Microphone({
      kit: () => this.kit,
      room: () => this.room,
      isWanted: () => this.read().isMicOn,
      isApple: host.isApple,
      onRefused: () => this.show({ isMicOn: false, problem: "Can't use the microphone. Allow it in the settings, then switch it on again." }),
      onSoundChange: () => { if (host.isApple) this.camera.afterSoundChange(); },
    });
    this.echo = new EchoGuard({
      mine: () => (this.read().isMicOn ? this.mic.sender : undefined),
      others: () => [...this.voices.all].flatMap(([id, { track }]) => (track.receiver ? [[id, track.receiver]                            ] : [])),
      duck: (id, isDucked) => this.voices.duck(id, isDucked),
      volume: (id) => this.voices.measuredThrough(id),
      ask: (id) => this.tell("echo", id),
    });
    if (host.isApple) listenToApp((sound) => {
      host.onAppSound?.(sound);
      this.mic.setHeadphones(sound.headphones);
    });
  }

  // ── lines for the games ───────────────────────────────────────────────────
  /** A game's own line to the others who have it open. It works for as long as the call does. */
  line(topic        )       {
    const line = new Line({
      send: (text, isReliable) => this.publish(text, topic, isReliable),
      open: () => {
        this.lines.set(topic, line);
        this.read().people.forEach(({ id }) => line.onJoin(id));
      },
      close: () => {
        if (this.lines.get(topic) !== line) return;
        this.lines.delete(topic);
        this.tell(LEFT + topic);
      },
    });
    return line;
  }

          publish(text        , topic        , isReliable         , to         ) {
    const { room } = this;
    if (room?.state !== "connected") return;
    room.localParticipant.publishData(this.encoder.encode(text), { reliable: isReliable, topic, ...(to && { destinationIdentities: [to] }) }).catch(() => {});
  }

  /** From call to call, to one or to all. */
          tell(what        , to         ) {
    this.publish(what, HELP_TOPIC, true, to);
  }

          hear(from        , topic                    , text        ) {
    this.heardAt = performance.now();
    if (topic !== HELP_TOPIC) return this.lines.get(topic ?? "")?.onText(from, text);
    if (text === "camera") this.camera.answerRequest();
    if (text === "echo") this.mic.cureEcho();
    if (text === "ping" || text === "camera") this.tell("pong", from);
    if (text.startsWith(LEFT)) this.lines.get(text.slice(LEFT.length))?.onLeave(from);
  }

  // ── joining and leaving ───────────────────────────────────────────────────
  join(caller        , options                                        ) {
    const { status } = this.read();
    const isSame = this.caller?.partyId === caller.partyId && this.caller.myId === caller.myId;
    if (isSame && status !== "off" && status !== "elsewhere") return; // it goes on, as it is
    if (status !== "off") this.leave();
    this.caller = caller;
    this.show({ isMicOn: options.isMicOn, isCamOn: options.isCamOn, problem: null, hasGivenUp: false });
    this.failures = 0;
    this.aloneSince = 0;
    this.lookAfterIt();
    this.connect();
  }

  /** Another tab of this browser has taken over the call. */
  giveAway() {
    if (this.read().status === "off") return;
    this.leave();
    this.show({ status: "elsewhere" });
  }

  /** From "elsewhere": this one takes the call back. */
  joinAgain() {
    const { isMicOn, isCamOn } = this.read();
    if (this.caller) this.join(this.caller, { isMicOn, isCamOn });
  }

          async connect() {
    clearTimeout(this.retry);
    const attempt = ++this.attempt, caller = this.caller ;
    const isOld = () => attempt !== this.attempt;
    this.show({ status: this.failures ? "retrying" : "connecting" });
    try {
      const kit = (this.kit ??= await this.host.loadKit());
      const access = this.host.isLocal ? { token: caller.myId, wsUrl: `${caller.partyId} ${caller.name}` } : await this.askForAccess(caller);
      if (isOld()) return;

      const room = new kit.Room({ adaptiveStream: false, dynacast: false, stopLocalTrackOnUnpublish: false, publishDefaults: { videoCodec: "vp8" } });
      this.room = room;
      this.listen(kit, room);
      await room.connect(access.wsUrl, access.token);
      if (isOld()) {
        room.disconnect(true);
        return;
      }
      this.failures = 0;
      this.connectedAt = this.lineAt = this.heardAt = performance.now();
      this.show({ status: "on", problem: null });
      room.remoteParticipants.forEach((participant) => this.welcome(participant));
      this.mic.sync();
      if (this.read().isCamOn) await this.camera.start();
    } catch (error) {
      if (isOld()) return;
      console.warn("[JustUS] Call:", error);
      this.room = null;
      this.tryAgainLater("Can't reach the call. Trying again…");
    }
  }

          async askForAccess({ partyId, myId, name }        )                                            {
    const answer = await fetch(this.host.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomName: partyId, identity: myId, name: name || "Someone" }),
      signal: AbortSignal.timeout?.(10000), // older iPads don't have it
    });
    const access = answer.ok ? await answer.json() : null;
    if (!access?.token || !access.wsUrl) throw new Error(`No access to the call (HTTP ${answer.status})`);
    return access;
  }

          tryAgainLater(problem               ) {
    this.failures++;
    this.show({ status: "retrying", problem });
    this.retry = setTimeout(() => this.connect(), Math.min(20000, 1000 * 2 ** (this.failures - 1)));
  }

  // ── looking after it ──────────────────────────────────────────────────────
          lookAfterIt() {
    if (this.care !== undefined) return;
    this.care = setInterval(() => this.check(), 1000);
    this.echo.start();
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    window.addEventListener("online", () => this.hurry(), { signal });
    document.addEventListener("visibilitychange", () => this.onVisibility(), { signal });
    navigator.mediaDevices?.addEventListener?.("devicechange", () => this.mic.onDevices(), { signal });
    // Browsers let a video or a voice start from a tap, and a player taps all the time
    for (const type of ["pointerup", "touchend", "keydown"]) window.addEventListener(type, () => this.nudge(), { signal, capture: true, passive: true });
  }

          nudge() {
    this.pictures.nudge();
    this.voices.unlock();
    this.voices.all.forEach(({ element }) => { if (element.paused) element.play().then(() => this.show({ needsTap: false }), () => {}); });
  }

          async check() {
    if (this.isCaring) return;
    this.isCaring = true;
    try {
      const { room } = this;
      const now = performance.now();
      if (!room || room.state === "connected") this.lineAt = now;
      else if (this.read().status === "on" && now - this.lineAt > LOST_MS) return this.rejoin(true);
      if (this.isAloneTooLong(now)) {
        this.leave();
        this.show({ hasGivenUp: true });
        return;
      }
      this.voices.all.forEach(({ element }) => { if (element.paused) element.play().catch((error) => { if (error?.name === "NotAllowedError") this.show({ needsTap: true }); }); });
      if (++this.seconds % 2 === 0) {
        this.mic.check();
        await this.camera.check();
      }
      await this.pictures.check();
    } finally {
      this.isCaring = false;
    }
  }

          isAloneTooLong(now        )          {
    if (this.read().people.length || this.lines.size) this.aloneSince = 0;
    else this.aloneSince ||= now;
    return this.aloneSince > 0 && now - this.aloneSince > this.aloneLimitMs;
  }

  /** Waiting for the next try to connect: do it now. */
          hurry() {
    if (this.read().status !== "retrying" || this.room) return;
    this.failures = Math.min(this.failures, 1);
    this.connect();
  }

          onVisibility() {
    if (document.hidden) {
      this.hiddenAt = performance.now();
      // A tablet stops the camera behind other apps: better no picture than a frozen one
      if (this.host.isMobile) this.camera.mute();
      return;
    }
    this.nudge();
    this.hurry();
    if (this.room?.state !== "connected") return;
    if (this.read().isCamOn) this.camera.start();
    if (performance.now() - this.hiddenAt < AWAY_MS || !this.read().people.length) return;
    // After a long time the line may be dead without anybody having noticed. If not, somebody answers
    const { room } = this, backAt = performance.now();
    this.tell("ping");
    setTimeout(() => { if (this.room === room && this.heardAt < backAt) this.rejoin(); }, 3500);
  }

          askForCamera(id        ) {
    this.tell("camera", id);
  }

  /** Everything afresh, as if the page had been loaded again, but without anybody noticing much. */
          rejoin(isLost = false) {
    const now = performance.now();
    if (!isLost && now - Math.max(this.rejoinedAt, this.connectedAt) < REJOIN_EVERY_MS) return;
    console.warn("[JustUS] Call: coming back with a new connection");
    this.rejoinedAt = now;
    const { room } = this;
    this.dropRoom();
    room?.disconnect(false);
    this.failures = 0;
    this.connect();
  }

          dropRoom() {
    const { people } = this.read();
    this.room = null;
    this.camera.forgetRoom();
    this.forgetEveryone();
    people.forEach(({ id }) => this.lines.forEach((line) => line.onLeave(id)));
  }

          listen(kit         , room      ) {
    const { RoomEvent, Track, DisconnectReason } = kit;
    const isMine = () => this.room === room;
    room.on(RoomEvent.ParticipantConnected, (participant) => { if (isMine()) this.welcome(participant); });
    room.on(RoomEvent.ParticipantDisconnected, ({ identity }) => {
      if (!isMine()) return;
      this.voices.stop(identity);
      this.pictures.forget(identity);
      this.show({ people: this.read().people.filter((person) => person.id !== identity) });
      this.lines.forEach((line) => line.onLeave(identity));
    });
    const showPicture = (publication                  , participant                      ) => {
      const person = room.remoteParticipants.get(participant.identity);
      if (isMine() && person && publication.kind === Track.Kind.Video) this.change(person.identity, { video: pictureOf(cameraOf(person)), isFrozen: false });
    };
    room.on(RoomEvent.TrackMuted, showPicture);
    room.on(RoomEvent.TrackUnmuted, showPicture);
    room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
      if (!isMine()) return;
      if (track.kind === Track.Kind.Video) showPicture(publication, participant);
      else this.voices.play(participant.identity, track);
    });
    room.on(RoomEvent.TrackUnsubscribed, (track, _publication, participant) => {
      if (!isMine()) return;
      if (track.kind === Track.Kind.Audio) this.voices.stop(participant.identity, track);
      else if (this.read().people.find((p) => p.id === participant.identity)?.video?.getVideoTracks()[0] === track.mediaStreamTrack) this.change(participant.identity, { video: null });
    });
    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      if (!isMine()) return;
      const speaking = new Set(speakers.map((speaker) => speaker.identity));
      this.show({ people: this.read().people.map((person) => (person.isSpeaking === speaking.has(person.id) ? person : { ...person, isSpeaking: speaking.has(person.id) })) });
    });
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => { if (isMine()) this.show({ needsTap: !room.canPlaybackAudio }); });
    room.on(RoomEvent.DataReceived, (data, participant, _kind, topic) => {
      if (isMine() && participant) this.hear(participant.identity, topic, this.decoder.decode(data));
    });
    room.on(RoomEvent.Disconnected, (reason) => {
      if (!isMine()) return;
      this.dropRoom();
      // Joined again from another tab: coming back would throw that one out, and so on for ever
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
        this.attempt++;
        this.camera.stop();
        this.mic.sync();
        this.show({ status: "elsewhere" });
      } else {
        this.mic.sync();
        this.tryAgainLater(null);
      }
    });
  }

          welcome(participant                   ) {
    const { people } = this.read();
    if (!people.some((person) => person.id === participant.identity)) {
      // Joining second, their picture arrives before this: TrackSubscribed had nobody to give it to
      const video = pictureOf(cameraOf(participant));
      this.show({ people: [...people, { id: participant.identity, name: participant.name || "", video, isSpeaking: false, isFrozen: false }] });
    }
    this.lines.forEach((line) => line.onJoin(participant.identity));
  }

          change(id        , changes                     ) {
    this.show({ people: this.read().people.map((person) => (person.id === id ? { ...person, ...changes } : person)) });
  }

          forgetEveryone() {
    [...this.voices.all.keys()].forEach((id) => this.voices.stop(id));
    this.read().people.forEach(({ id }) => this.pictures.forget(id));
    this.show({ people: [] });
  }

  leave() {
    this.attempt++;
    clearTimeout(this.retry);
    clearInterval(this.care);
    this.care = undefined;
    this.listeners?.abort();
    this.echo.stop();
    const { room } = this;
    this.room = null;
    this.camera.stop();
    this.forgetEveryone();
    this.show({ status: "off", needsTap: false });
    this.mic.silence();
    this.mic.sync();
    this.voices.rest();
    room?.disconnect(true);
  }

  /** Call this from a tap. */
  allowSound() {
    this.show({ needsTap: false });
    this.voices.unlock();
    this.room?.startAudio().catch(() => {});
    this.voices.all.forEach(({ element }) => { element.play().catch(() => {}); });
  }

  // ── the pictures ──────────────────────────────────────────────────────────
  /** This element shows somebody's picture, or mine without an id. Returns how to let go of it. */
  mountPicture(id               , element                  )             {
    return this.pictures.mount(id ?? "me", element);
  }

  toggleCamera() {
    const isCamOn = !this.read().isCamOn;
    this.show({ isCamOn });
    if (!isCamOn) this.camera.mute();
    else if (this.room?.state === "connected") this.camera.start();
  }

  /** To the camera on the other side of a phone or tablet. */
  flipCamera() {
    this.camera.flip();
  }

  toggleMic() {
    const isMicOn = !this.read().isMicOn;
    if (!isMicOn) this.mic.silence();
    this.show({ isMicOn });
    this.mic.sync();
  }

  dismissProblem() {
    this.show({ problem: null });
  }
}

class Line                 {
  onText                 = () => {};
  onJoin                 = () => {};
  onLeave                  = () => {};
           send              ;
  /** Once the game listens. It then hears of everybody who is there. */
           start            ;
  /** Closes the game's line. The call goes on. */
           close            ;

  constructor(ends      ) {
    this.send = ends.send;
    this.start = ends.open;
    this.close = ends.close;
  }
}
return { Call, Line };
  })();

  return { Call };
  })();
  // ─── Video call ────────────────────────────────────────────────────────────
  // The call itself is the same as on the home page and in the games: src/call, put in before this
  // by the build. Here is only when it is on during a party, and how it survives page loads.
  // The window that shows it is in panel.js, the volumes are in call-audio.js.
  //
  // It starts by itself once two people are in the party, camera on and mic off. A call that somebody
  // brings along from the home page goes on as it was, even while nobody else is in the party.
  // ──────────────────────────────────────────────────────────────────────────
  const HANG_UP_WHEN_ALONE_MS = 60 * 1000; // people come and go when they change pages
  const HANG_UP_KEPT_MS = 30 * 60 * 1000;  // the same as on the home page, see my-call.ts

  let isCallOff  = false;  // this person ended the call; it stays off until they start it
  let isCallKept = false;  // it was on before the party, and doesn't depend on it
  let aloneSince = 0;

  const call = new Call({
    tokenUrl: `${API_BASE}/api/livekit/token`,
    loadKit: async () => {
      if (!window.LivekitClient) await loadScript("https://cdn.jsdelivr.net/npm/livekit-client@2.22.0/dist/livekit-client.umd.min.js");
      return window.LivekitClient;
    },
    isApple: IS_IOS,
    isMobile: IS_IOS || IS_ANDROID,
    onAppSound: (sound) => handleAppSound(sound),
  });
  setCallWishes(false, true);

  /** Mic and camera for the next time the call starts. */
  function setCallWishes(isMicOn, isCamOn) {
    call.show({ isMicOn, isCamOn });
  }

  const isMicOn = () => call.read().isMicOn;
  const isCamOn = () => call.read().isCamOn;
  const isCalling = () => !["off", "elsewhere"].includes(call.read().status);

  let lastCallState = call.read();
  call.subscribe(() => {
    const now = call.read(), last = lastCallState;
    lastCallState = now;
    if (now.isMicOn !== last.isMicOn || now.isCamOn !== last.isCamOn) {
      saveParty();
      announce();
    }
    // Trouble with the connection stands in the window
    if (now.problem && now.problem !== last.problem && now.status === "on") {
      showNotice(now.problem);
      call.dismissProblem();
    }
    renderPanel();
  });

  // ── when to be in the call ─────────────────────────────────────────────────
  function updateCall() {
    if (isCallOff) return;
    const isAlone = !otherMembers().length && !call.read().people.length;
    if (!isAlone) aloneSince = 0;
    else {
      aloneSince = aloneSince || Date.now();
      if (isCalling() && Date.now() - aloneSince > (isCallKept ? HANG_UP_KEPT_MS : HANG_UP_WHEN_ALONE_MS)) {
        isCallKept = false;
        hangUp();
      }
      if (!isCallKept) return;
    }
    if (call.read().status === "off") startCall();
  }

  function startCall() {
    call.join({ partyId, myId, name: myName || myKind }, { isMicOn: isMicOn(), isCamOn: isCamOn() });
  }

  function endCall() {
    isCallOff = true;
    isCallKept = false;
    hangUp();
    saveParty();
  }

  function restartCall() {
    isCallOff = false;
    isCallKept = !otherMembers().length; // somebody may be on the home page
    aloneSince = 0;
    saveParty();
    startCall();
  }

  /** For leaving the party: the next one starts with the call on again. */
  function stopCall() {
    hangUp();
    isCallOff = isCallKept = false;
    setCallWishes(false, true);
  }

  function hangUp() {
    aloneSince = 0;
    call.leave();
    setCallWishes(false, isCamOn());
  }

  /** How the call is, for the address of another site. */
  function callForAddress() {
    return { mic: isCalling() && isMicOn() ? "1" : "0", cam: isCamOn() ? "1" : "0" };
  }
  // ─── Volume of the movie and of the call ────────────────────────────────────
  //
  // iPhones ignore video.volume and audio.volume (iPads do not). There the voices play through Web
  // Audio (src/call/voices.ts), and the video slider moves the device volume through the native app
  // while the call level is adjusted to stay the same.
  // ──────────────────────────────────────────────────────────────────────────

  const MAX_CALL_GAIN = 3;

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

  function applyCallVolume() {
    call.voices.setLevel(getCallVolume() / outputBase());
  }

  // ── volume levels (0..1, as shown on the sliders) ─────────────────────────
  function usesDeviceVolume() {
    return call.voices.isLocked && nativeAudio !== null;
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
    call.voices.unlock();
    applyCallVolume();
    renderVolumes();
  }

  function canSetVideoVolume() {
    return !call.voices.isLocked || usesDeviceVolume();
  }

  function getVideoVolume() {
    return usesDeviceVolume() ? nativeAudio.volume : getPlayerVolume();
  }

  function setVideoVolume(volume) {
    const v = clampVolume(volume);
    if (usesDeviceVolume()) {
      const level = getCallVolume();
      nativeAudio.volume = v;
      deviceVolumeSetAt = Date.now();
      postNative("callAudio", { action: "setVolume", value: v });
      setCallVolume(level); // the device volume moves both, so put the call back
      return;
    }
    if (call.voices.isLocked) return;
    chosenVideoVolume = v;
    videoVolumeSetAt = Date.now();
    setPlayerVolume(v);
    renderVolumes();
  }

  // Follow volume changes made with the site's own controls, and carry our
  // slider's level over when the site swaps in a new <video>.
  function trackVideoVolume(videoEl) {
    if (chosenVideoVolume !== null && !call.voices.isLocked) {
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

  // ── iPhones, and what the native app reports ──────────────────────────────
  call.voices.onLocked = () => renderVolumes();

  function handleAppSound({ volume, headphones }) {
    const settling = nativeAudio && Date.now() - deviceVolumeSetAt < 300; // still moving our slider
    nativeAudio = { volume: settling ? nativeAudio.volume : volume, headphones };
    applyCallVolume();
    renderVolumes();
  }
  applyCallVolume();
  // ─────────────────────────────────────────────────────────────────
  // PLAYBACK SYNC
  // Play, pause and jumps from anyone apply to everyone. The regular position corrections
  // come from the leader only: with three or more devices, one that is buffering would
  // otherwise keep pulling the rest back.
  // ─────────────────────────────────────────────────────────────────
  let lastUserActionTime = 0;
  let heartbeatSentAt = 0;
  const drift = makeDriftWatch();
  let syncLockId = 0;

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

  function goToParty(payload, isPlaying) {
    isSynced = true;
    if (isPlaying) drift.jumped(Date.now());
    applySyncPlayerAction(() => {
      const now = Date.now();
      const target = isPlaying ? playTargetTime(payload.time, payload.sentAt || now, now) : payload.time;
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

  function handleRemotePlay(payload) {
    if (!isAboutMyMovie(payload)) return;
    if (!isWatching()) {
      showNotice(`${labelOf(payload.from)} is watching. Press play to join in`);
      return;
    }
    showNotice(`Played by ${labelOf(payload.from)}`);
    lastUserActionTime = Date.now();
    drift.reset();
    if (!isSynced) { goToParty(payload, true); return; }
    applySyncPlayerAction(() => {
      const now = Date.now();
      const target = playTargetTime(payload.time, payload.sentAt || now, now);
      return moveWithParty(shouldSeek(getPartyPlace(), target) ? target : null, true);
    });
    checkItStarted();
  }

  function handleRemotePause(payload) {
    if (!isAboutMyMovie(payload)) return;
    if (!isWatching()) return;
    showNotice(`Paused by ${labelOf(payload.from)}`);
    isSynced = true;
    lastUserActionTime = Date.now();
    drift.reset();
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
    drift.reset();
    if (!isSynced) { goToParty(payload, !!payload.isPlaying); return; }
    applySyncPlayerAction(() => moveWithParty(payload.time, isHeld || isMyAd ? isPartyPlaying : isVideoPlaying()));
  }

  function handleRemoteHeartbeat(payload) {
    if (payload.from !== pickLeader(members)?.id || !isAboutMyMovie(payload)) return;
    if (isSyncActionInProgress || isHeld || isMyAd || !isWatching()) return;
    if (Date.now() - lastUserActionTime < SYNC.USER_ACTION_GRACE_MS) return;

    const now = Date.now();
    const localPlaying = isVideoPlaying();
    const remotePlaying = !!payload.isPlaying;
    if (!isSynced) { goToParty(payload, remotePlaying); return; }

    // Reconcile play state when explicit PLAY/PAUSE was missed (safe: sync lock blocks echo).
    if (remotePlaying !== localPlaying) {
      applySyncPlayerAction(() => moveWithParty(null, remotePlaying));
      return;
    }

    if (localPlaying && isLoading()) return; // it stands still for a moment: that says nothing
    const target = localPlaying
      ? drift.check({ currentTime: getMovieTime(), payloadTime: payload.time, sentAt: payload.sentAt || now, now })
      : pausedCorrection(getMovieTime(), payload.time);
    if (target !== null) applySyncPlayerAction(() => moveWithParty(target, remotePlaying));
  }

  function isLoading() {
    const v = findVideoElement();
    return Boolean(v) && (v.seeking || v.readyState < 3);
  }

  const earlyQuestions = new Map(); // id → what it asked before this device knew the answer

  function answerEarlyQuestions() {
    for (const payload of earlyQuestions.values()) {
      earlyQuestions.delete(payload.from);
      if (Date.now() - payload.heardAt < 5000) handleRequestState(payload);
    }
  }

  function handleRequestState(payload) {
    if (!isSameVideo(payload.url, movieUrl())) return;
    // Someone who has not caught up yet would answer with the wrong position
    if (!isSynced || isMyAd || !isWatching()) {
      earlyQuestions.set(payload.from, { ...payload, heardAt: Date.now() });
      return;
    }
    const isPlaying = isHeld || isSyncActionInProgress ? isPartyPlaying : isVideoPlaying();
    sendToParty("STATE_RESPONSE", { to: payload.from, time: getMovieTime(), isPlaying });
  }

  function handleStateResponse(payload) {
    if (payload.to !== myId || isSynced || !isAboutMyMovie(payload) || !isWatching()) return;
    goToParty(payload, !!payload.isPlaying);
  }

  /** The leader says where the movie is: now and then, and once after somebody did something. */
  function sendHeartbeatIfDue() {
    const now = Date.now();
    const isAfterAction = lastUserActionTime > heartbeatSentAt && now - lastUserActionTime >= SYNC.HEARTBEAT_AFTER_ACTION_MS;
    if (!isAfterAction && now - heartbeatSentAt < SYNC.HEARTBEAT_INTERVAL_MS) return;
    if (!isSynced || isSyncActionInProgress || isHeld || isMyAd || !isWatching() || !isLeader()) return;
    const time = getMovieTime();
    const isPlaying = isVideoPlaying();
    if ((time < SYNC.MIN_MEANINGFUL_TIME_S && !isPlaying) || (isPlaying && isLoading())) return;
    heartbeatSentAt = now;
    sendToParty("SYNC_HEARTBEAT", { time, isPlaying });
  }
  setInterval(sendHeartbeatIfDue, 1000);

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
      // The end isn't a pause. It would stop the others just before theirs, and the next episode with it
      if (event === "PAUSE" && v.ended) return;
      const time = getMovieTime();
      if (isHeld) { // jumping is fine meanwhile, but playing has to wait
        if (event === "SEEK") sendToParty(event, { time, isPlaying: isPartyPlaying });
        updateWait();
        return;
      }
      if (event === "SEEK" && time < SYNC.MIN_MEANINGFUL_TIME_S) return;
      lastUserActionTime = Date.now();
      drift.reset();
      isPartyPlaying = isPlaying;
      sendToParty(event, { time, isPlaying });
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
    applySyncPlayerAction(() => {
      const now = Date.now();
      const target = payload ? (playing ? playTargetTime(payload.time, payload.sentAt || now, now) : payload.time) : null;
      // Jumping makes the player load again; small differences are quicker to even out by speed
      return moveWithParty(target !== null && shouldSeek(getMovieTime(), target, 1) ? target : null, playing);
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

  /** Whether this device has only just followed someone here, who knows where the party is. */
  function hasJustFollowed() {
    const sent = readFollowed();
    return Boolean(sent) && Date.now() - sent.at < ARRIVES_WITHIN_MS;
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
  let hasIntroduced = false;      // to the others, since the last connection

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

  /**
   * Whether this device may take its own place in the movie for the party's. If several have just
   * opened it, the first to arrive decides, even when the list says they haven't opened it yet:
   * it can be seconds behind, or lack someone whose entry is just being renewed.
   */
  function isNobodyToAsk() {
    const mine = movieUrl();
    if (hasJustFollowed()) return false;
    return members.some((m) => m.id === myId) && !isSomeoneInPlace(members, myId, mine) && !isSomeoneAhead(members, myId, mine);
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
      ? { id: partyId, since: partySince, at: Date.now(), seen: seenChoice, choice: myChoice, choiceUrl: myChoiceUrl, call: !isCallOff, talk: isCallKept, cam: isCamOn(), mic: isMicOn(), open: isPanelOpen }
      : null);
  }

  /** For pages on another site, which can't read this site's storage. */
  function partyHash(movie) {
    const hash = new URLSearchParams({ justus: partyId, name: myName, join: "1", since: String(partySince), seen: String(seenChoice), movie, ...callForAddress() });
    if (isCallOff) hash.set("call", "0");
    if (isCallKept) hash.set("talk", "1");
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
      mic: hash.get("mic") === "1",
      talk: hash.get("talk") === "1", // the call was on already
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
    isCallKept = saved?.talk === true && !isCallOff;
    setCallWishes(saved?.mic === true, saved?.cam !== false);
    isSynced = false; // partyTick decides whether there is anything to catch up with
    stateAsks = 0;
    seenChoice = saved ? saved.seen ?? null : 0;
    myChoice = saved?.choice || 0;
    myChoiceUrl = saved?.choiceUrl || "";
    isStartingHere = !saved && !partyMovie() && Boolean(movieUrl());
    otherMembers().forEach((m) => knownMembers.set(m.id, labelOf(m.id)));
    showPanel(saved?.open !== false);
    saveParty();
    connectParty();
    announce();
    if (isCallKept) updateCall(); // it doesn't have to wait for the party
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
    announced = "";
    if (isConnected) partyChannel.untrack().catch(() => {});
    memberNews.delete(myId);
    members = members.filter((m) => m.id !== myId);
    showPanel(false);
    renderPanel();
  }

  /**
   * Home keeps this device's place, so opening another service there brings everyone along. The call
   * goes on there as it is here.
   */
  function goHome() {
    const place = new URLSearchParams({ talk: isCalling() ? "1" : "0", ...callForAddress() });
    if (isInParty()) place.set("since", String(partySince));
    if (isInParty()) leaveParty();
    openPage(`${HOME_URL}#${place}`);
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
      hasIntroduced = false;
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
    const me = { name: myName, kind: myKind, since: partySince, url: movieUrl(), ready: isWatching(), chose: myChoice, seen: seenChoice || 0, synced: isSynced, cam: isCamOn(), ad: isMyAd };
    const text = JSON.stringify(me);
    if (text === announced) return;
    announced = text;
    const news = { ...me, at: Date.now() };
    memberNews.set(myId, news);
    listMembers();
    partyChannel.track(news).catch(() => { announced = ""; });
    // The list of members can take seconds to pass this on. A newcomer also asks for the others' news
    sendToParty("MEMBER", { news, isNew: !hasIntroduced });
    hasIntroduced = true;
  }

  function handleMemberNews(payload) {
    if (!payload.news || !(payload.news.since > 0)) return;
    memberNews.set(payload.from, payload.news);
    if (payload.isNew && memberNews.has(myId)) sendToParty("MEMBER", { news: memberNews.get(myId) });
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
      const isInPlace = isSomeoneInPlace(members, myId, movieUrl());
      const isUpToMe = isNobodyToAsk() || (isUnanswered && !isInPlace) || (stateAsks >= 3 && isLeader());
      if (isUpToMe && !isMyAd) isSynced = true;
      else if (Date.now() - stateAskedAt > 3000) requestPartyState();
    }
    if (isSynced) {
      stateAsks = 0;
      answerEarlyQuestions();
    }
    announce();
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
