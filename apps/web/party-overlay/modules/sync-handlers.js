
  // Handlers do not filter on sender name: the channel never echoes our own events
  // (self: false), and two people may have picked the same name.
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

  // Before a guest has opened the movie there is nothing to move; they sync once it plays.
  function isWaitingForPlayer(sender) {
    if (isPlayerReady()) return false;
    addEventLog("🍿 Is watching. Press play on the movie to join in", sender);
    return true;
  }

  function handleRemotePlay(payload) {
    isInitialSyncCompleted = true;
    const sender = payload.sender || "Friend";
    const timeStr = formatTime(payload.time);
    addEventLog(`▶️ Played video at ${timeStr}`, sender);
    if (isWaitingForPlayer(sender)) return;
    lastUserActionTime = Date.now();
    applySyncPlayerAction(() => {
      const now = Date.now();
      const target = playTargetTime(payload.time, payload.sentAt || now, now);
      return syncPlayerTo(shouldSeek(getCurrentVideoTime(), target) ? target : null, true);
    });
  }

  function handleRemotePause(payload) {
    isInitialSyncCompleted = true;
    const sender = payload.sender || "Friend";
    const timeStr = formatTime(payload.time);
    addEventLog(`⏸️ Paused video at ${timeStr}`, sender);
    if (!isPlayerReady()) return;
    lastUserActionTime = Date.now();
    applySyncPlayerAction(() => {
      const isOff =
        payload.time > SYNC.MIN_MEANINGFUL_TIME_S &&
        Math.abs(getCurrentVideoTime() - payload.time) > SYNC.HARD_SEEK_WHILE_PAUSED_S;
      return syncPlayerTo(isOff ? payload.time : null, false);
    });
  }

  function handleRemoteSeek(payload) {
    if (!payload || payload.time < SYNC.MIN_MEANINGFUL_TIME_S) return;
    isInitialSyncCompleted = true;
    const sender = payload.sender || "Friend";
    const timeStr = formatTime(payload.time);
    const current = getCurrentVideoTime();
    if (Math.abs(current - payload.time) < SYNC.EVENT_SEEK_THRESHOLD_S) return;

    addEventLog(`⏩ Jumped to ${timeStr}`, sender);
    if (!isPlayerReady()) return;
    lastUserActionTime = Date.now();
    applySyncPlayerAction(() => syncPlayerTo(payload.time, isVideoPlaying()));
  }

  function handleRemoteHeartbeat(payload) {
    lastHeartbeatAt = Date.now();
    if (isSyncActionInProgress) return;

    if (Date.now() - lastUserActionTime < SYNC.USER_ACTION_GRACE_MS) return;

    if (followHostTo(payload.videoUrl)) return;
    if (!isPlayerReady()) return;

    const now = Date.now();
    const localPlaying = isVideoPlaying();
    const remotePlaying = !!payload.isPlaying;

    if (!isInitialSyncCompleted) {
      isInitialSyncCompleted = true;
      applySyncPlayerAction(() => {
        const target = playTargetTime(payload.time, payload.sentAt || now, now);
        return syncPlayerTo(target > SYNC.MIN_MEANINGFUL_TIME_S ? target : null, remotePlaying);
      });
      return;
    }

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

    applySyncPlayerAction(() => {
      if (correction.playbackRate !== undefined) setPlaybackRate(correction.playbackRate);
      if (correction.seekTo !== undefined) return syncPlayerTo(correction.seekTo, remotePlaying);
    });
  }

  function handleRequestState(payload) {
    // A peer that has not synced yet would answer with the wrong position
    if (!activeChannel || !isInitialSyncCompleted) return;
    if (!isHost && !isPlayerReady()) return;
    activeChannel.send({
      type: "broadcast",
      event: "STATE_RESPONSE",
      payload: {
        time: getCurrentVideoTime(),
        isPlaying: isVideoPlaying(),
        videoUrl: window.location.href,
        title: document.title,
        sender: currentUserName,
        isHost: isHost,
        sentAt: Date.now(),
      },
    });
  }

  function handleStateResponse(payload) {
    if (isInitialSyncCompleted) return;
    if (followHostTo(payload.videoUrl)) return;
    if (!isPlayerReady()) return;
    isInitialSyncCompleted = true;

    const now = Date.now();
    applySyncPlayerAction(() => {
      const target = playTargetTime(payload.time, payload.sentAt || now, now);
      return syncPlayerTo(target > SYNC.MIN_MEANINGFUL_TIME_S ? target : null, !!payload.isPlaying);
    });
  }

  function startHeartbeat() {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(() => {
      if (!activeChannel || isSyncActionInProgress || !isInitialSyncCompleted) return;
      const current = getCurrentVideoTime();
      if (current < SYNC.MIN_MEANINGFUL_TIME_S && !isVideoPlaying()) return;

      activeChannel.send({
        type: "broadcast",
        event: "SYNC_HEARTBEAT",
        payload: {
          time: current,
          isPlaying: isVideoPlaying(),
          videoUrl: window.location.href,
          title: document.title,
          sender: currentUserName,
          isHost: isHost,
          sentAt: Date.now(),
        },
      });
    }, SYNC.HEARTBEAT_INTERVAL_MS);
  }

  function attachLocalPlayerListeners() {
    const v = findVideoElement();
    if (!v) {
      setTimeout(attachLocalPlayerListeners, 1000);
      return;
    }

    if (boundVideoEl === v) return;
    boundVideoEl = v;
    trackVideoVolume(v);
    // The site may replace its player; events from the old element must not reach the party
    const isStale = () => v !== boundVideoEl;

    // Until a guest has synced, their player's own start-up must not move the whole party
    const canSend = () => activeChannel && !isSyncActionInProgress && (isHost || isInitialSyncCompleted);
    const report = (event, time, isPlaying, logText) => {
      lastUserActionTime = Date.now();
      activeChannel.send({
        type: "broadcast",
        event,
        payload: { time, isPlaying, sender: currentUserName, isHost: isHost, sentAt: Date.now() },
      });
      addEventLog(`${logText} ${formatTime(time)}`, currentUserName);
    };
    const localActions = {
      play() {
        setWakeLock(true);
        if (canSend()) report("PLAY", v.currentTime, true, "▶️ You played the video at");
      },
      pause() {
        setWakeLock(false);
        if (canSend()) report("PAUSE", v.currentTime, false, "⏸️ You paused the video at");
      },
      seeked() {
        if (!canSend() || v.currentTime < SYNC.MIN_MEANINGFUL_TIME_S) return;
        report("SEEK", v.currentTime, !v.paused, "⏩ You jumped to");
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
