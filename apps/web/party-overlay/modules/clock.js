  // ─────────────────────────────────────────────────────────────────
  // COMPARING CLOCKS with the other devices, see sync-math.js for why
  // ─────────────────────────────────────────────────────────────────
  const CLOCK_ASK_EVERY_MS = 30 * 1000;
  const CLOCK_ASK_AT_FIRST_MS = 400;
  const CLOCK_SAMPLES_AT_FIRST = 5;

  const clocks = new Map(); // id → { samples, asked }
  let clockAskedAt = 0;

  /** How far that device's clock is ahead of this one, in ms, or null while it isn't known. */
  function clockOffsetOf(id) {
    return bestSample(clocks.get(id)?.samples || [])?.offset ?? null;
  }

  setInterval(() => {
    if (!isConnected || !isInParty()) return;
    const others = otherMembers();
    if (!others.length) return;
    // A device with an earlier version never answers: don't keep asking quickly
    const isNew = (m) => {
      const clock = clocks.get(m.id);
      return !clock || (clock.samples.length < CLOCK_SAMPLES_AT_FIRST && clock.asked < CLOCK_SAMPLES_AT_FIRST * 2);
    };
    if (Date.now() - clockAskedAt < (others.some(isNew) ? CLOCK_ASK_AT_FIRST_MS : CLOCK_ASK_EVERY_MS)) return;
    clockAskedAt = Date.now();
    for (const { id } of others) {
      const clock = clocks.get(id) || { samples: [], asked: 0 };
      clocks.set(id, { ...clock, asked: clock.asked + 1 });
    }
    sendToParty("CLOCK_ASK");
  }, 200);

  function handleClockAsk(payload) {
    sendToParty("CLOCK_ANSWER", { to: payload.from, askedAt: payload.sentAt });
  }

  function handleClockAnswer(payload) {
    if (payload.to !== myId || !Number.isFinite(payload.askedAt) || !Number.isFinite(payload.sentAt)) return;
    const sample = compareClocks(payload.askedAt, payload.sentAt, Date.now());
    if (sample.trip < 0 || sample.trip > 5000) return;
    const clock = clocks.get(payload.from) || { samples: [], asked: 0 };
    clocks.set(payload.from, { ...clock, samples: addClockSample(clock.samples, sample) });
  }
