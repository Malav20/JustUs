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
