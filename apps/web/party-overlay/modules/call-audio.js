  // ─── Call audio: microphone, the others' voices, and volume balance ─────────
  //
  // Why the video used to get quieter in a call: on iOS, capturing the mic with
  // echo cancelling on starts Apple's voice processing, which turns down every
  // other sound. WebKit then keeps that "call" audio session for as long as the
  // video plays, even after the mic has stopped. So:
  //   - the mic is captured only while it is on, and released when it is muted
  //   - the page's audio session goes back to "playback" whenever the mic is off
  //   - on headphones, where there is no echo, echo cancelling stays off, so the
  //     video is not turned down while talking either
  //
  // iPhones also ignore video.volume and audio.volume (iPads do not). There the
  // call plays through Web Audio, and the video slider moves the device volume
  // through the native app while the call level is adjusted to stay the same.
  // ──────────────────────────────────────────────────────────────────────────

  const MAX_CALL_GAIN = 3;

  let lkLocalAudioTrack = null;   // published mic track; exists only while the mic is on
  let micRoom           = null;   // room the mic is published to
  let micEcho           = true;   // echo cancelling used by the current mic track
  let micSyncRunning    = false;
  let audioMode         = "idle"; // idle | listen | talk

  const voices          = new Map(); // person's id → { track, el, source, gain }
  let callAudioCtx      = null;

  let volumesLocked     = false;  // true on iPhone: media element volume has no effect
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

  // ── audio session ─────────────────────────────────────────────────────────
  function setAudioMode(mode) {
    if (!IS_IOS || mode === audioMode) return;
    const wasTalking = audioMode === "talk";
    audioMode = mode;

    if (mode === "talk") postNative("prepareCallAudio", {});
    try {
      if (navigator.audioSession) {
        navigator.audioSession.type = mode === "talk" ? "play-and-record" : "playback";
        // "auto" keeps whatever session is current, so it must follow "playback".
        if (mode === "idle") navigator.audioSession.type = "auto";
      }
    } catch {}
    if (wasTalking) postNative("callAudio", { action: "release" });
  }

  // ── microphone ────────────────────────────────────────────────────────────
  function wantsEchoCancelling() {
    return !IS_IOS || !nativeAudio?.headphones; // only iOS turns the video down for it
  }

  function toggleMic() {
    if (livekitRoom?.state !== "connected") return;
    isMicEnabled = !isMicEnabled;
    if (!isMicEnabled && lkLocalAudioTrack) lkLocalAudioTrack.mediaStreamTrack.enabled = false; // silent at once
    saveParty();
    renderPanel();
    syncMic();
  }

  /** Bring the captured mic in line with isMicEnabled, the room and the echo setting. */
  async function syncMic() {
    if (micSyncRunning) return; // the running loop re-checks what is wanted
    micSyncRunning = true;
    try {
      for (;;) {
        const room = livekitRoom;
        const wanted = isMicEnabled && room?.state === "connected";
        const raw = lkLocalAudioTrack?.mediaStreamTrack;
        if (wanted && raw?.readyState === "live" && micRoom === room && micEcho === wantsEchoCancelling()) {
          raw.enabled = true;
          break;
        }
        if (lkLocalAudioTrack) await releaseMic();
        else if (wanted) await acquireMic(room);
        else break;
      }
    } finally {
      micSyncRunning = false;
    }
    setAudioMode(lkLocalAudioTrack ? "talk" : isVideoCallActive ? "listen" : "idle");
  }

  async function acquireMic(room) {
    const stillWanted = () => isMicEnabled && livekitRoom === room && room.state === "connected";
    const echo = wantsEchoCancelling();
    let raw = null;
    try {
      const LK = window.LivekitClient;
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("not supported here");
      setAudioMode("talk");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: echo, noiseSuppression: echo, autoGainControl: true },
        video: false,
      });
      raw = stream.getAudioTracks()[0];
      if (!stillWanted()) { raw.stop(); return; }

      // userProvidedTrack = true: otherwise LiveKit re-captures an interrupted mic
      // itself, with echo cancelling back on.
      const track = new LK.LocalAudioTrack(raw, undefined, true);
      await room.localParticipant.publishTrack(track, { source: LK.Track.Source.Microphone });
      raw.addEventListener("ended", () => { if (lkLocalAudioTrack === track) syncMic(); });
      lkLocalAudioTrack = track;
      micRoom = room;
      micEcho = echo;
      checkCameraAfterAudioChange();
    } catch (err) {
      try { raw?.stop(); } catch {}
      if (!stillWanted()) return; // muted, hung up or dropped meanwhile: not a mic problem
      console.warn("[JustUS] Mic:", err);
      isMicEnabled = false;
      renderPanel();
      showNotice("Can't use the microphone. Allow it in the settings, then try again.");
    }
  }

  async function releaseMic() {
    const track = lkLocalAudioTrack;
    const room = micRoom;
    lkLocalAudioTrack = null;
    micRoom = null;
    if (!track) return;
    try { track.mediaStreamTrack.stop(); } catch {}
    try { track.stop(); } catch {}
    if (!isMicEnabled) setAudioMode(isVideoCallActive ? "listen" : "idle"); // full video volume right away
    if (livekitRoom === room && room?.state === "connected") {
      try {
        await Promise.race([
          room.localParticipant.unpublishTrack(track),
          new Promise((resolve) => setTimeout(resolve, 2000)),
        ]);
      } catch {}
      checkCameraAfterAudioChange();
    }
  }

  // Changing the audio session can stall or end the camera on iOS.
  function checkCameraAfterAudioChange() {
    [200, 600].forEach((ms) => setTimeout(renderOwnCamera, ms));
    setTimeout(() => {
      if (!isCamEnabled || livekitRoom?.state !== "connected") return;
      const vt = localCameraStream?.getVideoTracks()[0];
      if (!vt || vt.readyState !== "live" || vt.muted) startLocalCamera(true);
    }, 1500);
  }

  // ── the others' voices ────────────────────────────────────────────────────
  function playVoice(id, track) {
    stopVoice(id);
    const el = track.attach();
    voices.set(id, { track, el, source: null, gain: null });
    document.body.appendChild(el); // in body, so it keeps playing when the call window moves or hides
    applyCallVolume();
  }

  function stopVoice(id, track) {
    const voice = voices.get(id);
    if (!voice || (track && track !== voice.track)) return;
    voices.delete(id);
    try { voice.source?.disconnect(); } catch {}
    try { voice.gain?.disconnect(); } catch {}
    try { voice.track.detach(voice.el); } catch {}
    voice.el.remove();
  }

  function stopAllVoices() {
    [...voices.keys()].forEach((id) => stopVoice(id));
  }

  /** iPhone only. iOS starts audio contexts from a tap, so call this from tap handlers. */
  function unlockCallAudio() {
    if (!volumesLocked) return;
    try {
      if (!callAudioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        callAudioCtx = new Ctx();
        callAudioCtx.onstatechange = () => {
          applyCallVolume();
          if (isVideoCallActive && callAudioCtx.state !== "running") callAudioCtx.resume().catch(() => {});
        };
      }
      if (callAudioCtx.state !== "running") callAudioCtx.resume().catch(() => {});
    } catch {}
  }

  function connectGain(voice) {
    if (callAudioCtx?.state !== "running") return false;
    if (voice.gain) return true;
    try {
      voice.source = callAudioCtx.createMediaStreamSource(new MediaStream([voice.track.mediaStreamTrack]));
      voice.gain = callAudioCtx.createGain();
      voice.source.connect(voice.gain);
      voice.gain.connect(callAudioCtx.destination);
      return true;
    } catch (err) {
      console.warn("[JustUS] Call volume:", err);
      voice.source = voice.gain = null;
      return false;
    }
  }

  function applyCallVolume() {
    const level = getCallVolume() / outputBase();
    for (const voice of voices.values()) {
      if (!volumesLocked) {
        voice.el.muted = false;
        voice.el.volume = level;
        continue;
      }
      const viaWebAudio = connectGain(voice);
      if (viaWebAudio) voice.gain.gain.value = level;
      // Without a running audio context, play the element itself so the call is never lost.
      voice.el.muted = viaWebAudio || level === 0;
    }
  }

  // ── volume levels (0..1, as shown on the sliders) ─────────────────────────
  function usesDeviceVolume() {
    return volumesLocked && nativeAudio !== null;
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
    unlockCallAudio();
    applyCallVolume();
    renderVolumes();
  }

  function canSetVideoVolume() {
    return !volumesLocked || usesDeviceVolume();
  }

  function getVideoVolume() {
    return usesDeviceVolume() ? nativeAudio.volume : getPlayerVolume();
  }

  function setVideoVolume(volume) {
    const v = clampVolume(volume);
    if (usesDeviceVolume()) {
      const call = getCallVolume();
      nativeAudio.volume = v;
      deviceVolumeSetAt = Date.now();
      postNative("callAudio", { action: "setVolume", value: v });
      setCallVolume(call); // the device volume moves both, so put the call back
      return;
    }
    if (volumesLocked) return;
    chosenVideoVolume = v;
    videoVolumeSetAt = Date.now();
    setPlayerVolume(v);
    renderVolumes();
  }

  // Follow volume changes made with the site's own controls, and carry our
  // slider's level over when the site swaps in a new <video>.
  function trackVideoVolume(videoEl) {
    if (chosenVideoVolume !== null && !volumesLocked) {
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

  // ── iPhone detection and native app state ─────────────────────────────────
  (function detectVolumeLock() {
    if (!IS_IOS) return;
    const setLocked = (locked) => { volumesLocked = locked; renderVolumes(); };
    const probe = document.createElement("audio");
    try {
      if (probe.matches(":volume-locked")) { setLocked(true); return; }
    } catch {}
    // A locked element accepts the value, then puts it back a moment later.
    probe.volume = 0.5;
    setTimeout(() => setLocked(probe.volume !== 0.5), 100);
  })();

  window.__JUSTUS_ON_AUDIO_STATE__ = (state) => {
    const settling = nativeAudio && Date.now() - deviceVolumeSetAt < 300; // still moving our slider
    nativeAudio = {
      volume: settling ? nativeAudio.volume : clampVolume(state?.volume),
      headphones: !!state?.headphones,
    };
    applyCallVolume();
    renderVolumes();
    if (isMicEnabled) syncMic(); // headphones in or out changes the echo setting
  };
  postNative("callAudio", { action: "ready" });
