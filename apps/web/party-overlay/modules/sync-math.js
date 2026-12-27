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
