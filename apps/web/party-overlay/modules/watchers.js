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
      if (Date.now() - lastHeartbeatAt > SYNC.HEARTBEAT_INTERVAL_MS * 4) setPlaybackRate(1.0);
      renderPanel();
    } catch (err) {
      console.warn("[JustUS]", err);
    }
  }

  setInterval(checkPage, 2000);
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

  // The apps hide their own Home button once this one is there
  try { window.webkit?.messageHandlers?.overlayReady?.postMessage({}); } catch {}
  try { window.AndroidStreamAuth?.overlayReady?.(); } catch {}
})();
