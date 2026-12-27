  // ─────────────────────────────────────────────────────────────────
  // REGULAR CHECKS: the player, the address and the party
  // Streaming sites change page and swap their player without a page load.
  // ─────────────────────────────────────────────────────────────────
  function checkPage() {
    try {
      ensureMounted();
      attachLocalPlayerListeners();
      partyTick();
      const playing = isVideoPlaying();
      if (playing !== isWakeLockRequested) setWakeLock(playing);
      // Nobody to follow: don't stay on the slightly fast or slow catch-up speed
      if (isInParty() && !isMyAd && Date.now() - lastHeartbeatAt > SYNC.HEARTBEAT_INTERVAL_MS * 4) restorePlaybackRate();
      renderPanel();
    } catch (err) {
      console.warn("[JustUS]", err);
    }
  }

  setInterval(checkPage, 2000);
  // Right when a movie starts, too, so that this device can answer whoever joins next
  document.addEventListener("playing", (e) => { if (!root.contains(e.target)) checkPage(); }, true);
  window.addEventListener("yt-navigate-finish", checkPage);
  window.addEventListener("popstate", checkPage);

  function reconnectIfDropped() {
    if (partyChannel && ["closed", "errored"].includes(partyChannel.state)) disconnectParty();
    checkPage();
  }
  window.addEventListener("online", reconnectIfDropped);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    playTiles();
    reconnectIfDropped();
  });
  window.addEventListener("pagehide", saveParty);

  // ── start ─────────────────────────────────────────────────────────────────
  window.__JUSTUS_ENSURE_MOUNTED__ = ensureMounted;
  ensureMounted();
  restoreParty();
  checkPage();

  // The apps only show their own way home when this is missing
  window.__JUSTUS_HAS_HOME__ = true;
})();
