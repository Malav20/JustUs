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
