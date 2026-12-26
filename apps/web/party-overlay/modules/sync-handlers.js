  // ─────────────────────────────────────────────────────────────────
  // PLAYBACK SYNC
  // Play, pause and jumps from anyone apply to everyone. The regular position corrections
  // come from the leader only: with three or more devices, one that is buffering would
  // otherwise keep pulling the rest back.
  // ─────────────────────────────────────────────────────────────────
  let lastUserActionTime = 0;
  let lastHeartbeatAt = 0;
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
    applySyncPlayerAction(() => {
      const now = Date.now();
      const target = isPlaying ? playTargetTime(payload.time, payload.sentAt || now, now) : payload.time;
      return syncPlayerTo(target > SYNC.MIN_MEANINGFUL_TIME_S ? target : null, isPlaying);
    });
    if (isPlaying) checkItStarted();
  }

  // Browsers may refuse to start a video that nobody touched.
  let startCheck = null;
  function checkItStarted() {
    clearTimeout(startCheck);
    startCheck = setTimeout(() => {
      if (isInParty() && lastRemotePlaying && isWatching() && !isVideoPlaying()) {
        showNotice("Press play on the movie to catch up");
      }
    }, 6000);
  }
  let lastRemotePlaying = false;

  function handleRemotePlay(payload) {
    if (!isAboutMyMovie(payload)) return;
    lastRemotePlaying = true;
    if (!isWatching()) {
      showNotice(`${labelOf(payload.from)} is watching. Press play to join in`);
      return;
    }
    showNotice(`Played by ${labelOf(payload.from)}`);
    lastUserActionTime = Date.now();
    if (!isSynced) { goToParty(payload, true); return; }
    applySyncPlayerAction(() => {
      const now = Date.now();
      const target = playTargetTime(payload.time, payload.sentAt || now, now);
      return syncPlayerTo(shouldSeek(getCurrentVideoTime(), target) ? target : null, true);
    });
    checkItStarted();
  }

  function handleRemotePause(payload) {
    if (!isAboutMyMovie(payload)) return;
    lastRemotePlaying = false;
    if (!isWatching()) return;
    showNotice(`Paused by ${labelOf(payload.from)}`);
    isSynced = true;
    lastUserActionTime = Date.now();
    applySyncPlayerAction(() => {
      const isOff =
        payload.time > SYNC.MIN_MEANINGFUL_TIME_S &&
        Math.abs(getCurrentVideoTime() - payload.time) > SYNC.HARD_SEEK_WHILE_PAUSED_S;
      return syncPlayerTo(isOff ? payload.time : null, false);
    });
  }

  function handleRemoteSeek(payload) {
    if (!isAboutMyMovie(payload) || payload.time < SYNC.MIN_MEANINGFUL_TIME_S || !isWatching()) return;
    if (Math.abs(getCurrentVideoTime() - payload.time) < SYNC.EVENT_SEEK_THRESHOLD_S) return;
    showNotice(`${labelOf(payload.from)} jumped to ${formatTime(payload.time)}`);
    lastUserActionTime = Date.now();
    if (!isSynced) { goToParty(payload, !!payload.isPlaying); return; }
    applySyncPlayerAction(() => syncPlayerTo(payload.time, isVideoPlaying()));
  }

  function handleRemoteHeartbeat(payload) {
    if (payload.from !== pickLeader(members)?.id || !isAboutMyMovie(payload)) return;
    lastHeartbeatAt = Date.now();
    lastRemotePlaying = !!payload.isPlaying;
    if (isSyncActionInProgress || !isWatching()) return;
    if (Date.now() - lastUserActionTime < SYNC.USER_ACTION_GRACE_MS) return;

    const now = Date.now();
    const localPlaying = isVideoPlaying();
    const remotePlaying = !!payload.isPlaying;
    if (!isSynced) { goToParty(payload, remotePlaying); return; }

    // Reconcile play state when explicit PLAY/PAUSE was missed (safe: sync lock blocks echo).
    if (remotePlaying !== localPlaying) {
      applySyncPlayerAction(() => syncPlayerTo(null, remotePlaying));
      return;
    }

    const correction = computeHeartbeatPositionCorrection(
      {
        currentTime: getCurrentVideoTime(),
        payloadTime: payload.time,
        isPlaying: remotePlaying,
        sentAt: payload.sentAt || now,
        now,
      },
      localPlaying
    );
    // Only a jump may block this person's own play and pause; this runs every two seconds
    if (correction.playbackRate !== undefined) setPlaybackRate(correction.playbackRate);
    if (correction.seekTo !== undefined) {
      applySyncPlayerAction(() => syncPlayerTo(correction.seekTo, remotePlaying));
    }
  }

  function handleRequestState(payload) {
    // Someone who has not caught up yet would answer with the wrong position
    if (!isSynced || !isWatching() || !isSameVideo(payload.url, movieUrl())) return;
    sendToParty("STATE_RESPONSE", { to: payload.from, time: getCurrentVideoTime(), isPlaying: isVideoPlaying() });
  }

  function handleStateResponse(payload) {
    if (payload.to !== myId || isSynced || !isAboutMyMovie(payload) || !isWatching()) return;
    lastRemotePlaying = !!payload.isPlaying;
    goToParty(payload, lastRemotePlaying);
  }

  setInterval(() => {
    if (!isSynced || isSyncActionInProgress || !isWatching() || !isLeader()) return;
    setPlaybackRate(1.0); // may have been catching up with an earlier leader
    const time = getCurrentVideoTime();
    const isPlaying = isVideoPlaying();
    if (time < SYNC.MIN_MEANINGFUL_TIME_S && !isPlaying) return;
    sendToParty("SYNC_HEARTBEAT", { time, isPlaying });
  }, SYNC.HEARTBEAT_INTERVAL_MS);

  function attachLocalPlayerListeners() {
    const v = findVideoElement();
    if (!v || boundVideoEl === v) return;
    boundVideoEl = v;
    trackVideoVolume(v);
    // The site may replace its player; events from the old element must not reach the party
    const isStale = () => v !== boundVideoEl;

    // Until this device has caught up, its player's own start-up must not move the whole party
    const report = (event, time, isPlaying) => {
      if (!isInParty() || isSyncActionInProgress || !isSynced) return;
      lastUserActionTime = Date.now();
      lastRemotePlaying = isPlaying;
      sendToParty(event, { time, isPlaying });
    };
    const localActions = {
      play() {
        setWakeLock(true);
        report("PLAY", v.currentTime, true);
      },
      pause() {
        setWakeLock(false);
        report("PAUSE", v.currentTime, false);
      },
      seeked() {
        if (v.currentTime >= SYNC.MIN_MEANINGFUL_TIME_S) report("SEEK", v.currentTime, !v.paused);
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
