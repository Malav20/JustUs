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
