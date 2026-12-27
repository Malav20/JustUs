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
