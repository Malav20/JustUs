  // ─── Volume of the movie and of the call ────────────────────────────────────
  //
  // iPhones ignore video.volume and audio.volume (iPads do not). There the voices play through Web
  // Audio (src/call/voices.ts), and the video slider moves the device volume through the native app
  // while the call level is adjusted to stay the same.
  // ──────────────────────────────────────────────────────────────────────────

  const MAX_CALL_GAIN = 3;

  let nativeAudio       = null;   // { volume, headphones } reported by the iOS app
  let deviceVolumeSetAt = 0;
  let chosenVideoVolume = null;   // set with our slider; re-applied when the player is replaced
  let videoVolumeSetAt  = 0;
  let callGain          = readCallGain();

  function clampVolume(v) {
    return Math.max(0, Math.min(1, Number(v) || 0));
  }

  function readCallGain() {
    const saved = parseFloat(readSetting("justus_call_gain"));
    return Number.isFinite(saved) ? Math.max(0, Math.min(MAX_CALL_GAIN, saved)) : 1;
  }

  function postNative(name, body) {
    try {
      const handler = window.webkit?.messageHandlers?.[name];
      if (handler) handler.postMessage(body);
    } catch {}
  }

  function applyCallVolume() {
    call.voices.setLevel(getCallVolume() / outputBase());
  }

  // ── volume levels (0..1, as shown on the sliders) ─────────────────────────
  function usesDeviceVolume() {
    return call.voices.isLocked && nativeAudio !== null;
  }

  /** What the device volume already scales the call by. */
  function outputBase() {
    return usesDeviceVolume() ? Math.max(0.05, nativeAudio.volume) : 1;
  }

  function getCallVolume() {
    return Math.min(1, callGain * outputBase());
  }

  function setCallVolume(volume) {
    callGain = Math.min(MAX_CALL_GAIN, clampVolume(volume) / outputBase());
    saveSetting("justus_call_gain", String(callGain));
    call.voices.unlock();
    applyCallVolume();
    renderVolumes();
  }

  function canSetVideoVolume() {
    return !call.voices.isLocked || usesDeviceVolume();
  }

  function getVideoVolume() {
    return usesDeviceVolume() ? nativeAudio.volume : getPlayerVolume();
  }

  function setVideoVolume(volume) {
    const v = clampVolume(volume);
    if (usesDeviceVolume()) {
      const level = getCallVolume();
      nativeAudio.volume = v;
      deviceVolumeSetAt = Date.now();
      postNative("callAudio", { action: "setVolume", value: v });
      setCallVolume(level); // the device volume moves both, so put the call back
      return;
    }
    if (call.voices.isLocked) return;
    chosenVideoVolume = v;
    videoVolumeSetAt = Date.now();
    setPlayerVolume(v);
    renderVolumes();
  }

  // Follow volume changes made with the site's own controls, and carry our
  // slider's level over when the site swaps in a new <video>.
  function trackVideoVolume(videoEl) {
    if (chosenVideoVolume !== null && !call.voices.isLocked) {
      videoVolumeSetAt = Date.now();
      setPlayerVolume(chosenVideoVolume);
    }
    let lastVolume = videoEl.volume;
    videoEl.addEventListener("volumechange", () => {
      const changed = Math.abs(videoEl.volume - lastVolume) > 0.01;
      lastVolume = videoEl.volume;
      if (changed && Date.now() - videoVolumeSetAt > 500) chosenVideoVolume = null;
      renderVolumes();
    });
    renderVolumes();
  }

  // ── iPhones, and what the native app reports ──────────────────────────────
  call.voices.onLocked = () => renderVolumes();

  function handleAppSound({ volume, headphones }) {
    const settling = nativeAudio && Date.now() - deviceVolumeSetAt < 300; // still moving our slider
    nativeAudio = { volume: settling ? nativeAudio.volume : volume, headphones };
    applyCallVolume();
    renderVolumes();
  }
  applyCallVolume();
