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
