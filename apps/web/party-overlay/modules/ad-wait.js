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
