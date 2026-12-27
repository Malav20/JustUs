  // ─── Video call ────────────────────────────────────────────────────────────
  // Starts by itself once two people are in the party, camera on and mic off.
  // The window that shows it is in panel.js; mic, voices and volume are in call-audio.js.
  //
  // Camera: getUserMedia() directly, with LiveKit only for transport (publishTrack).
  // Its own mute/restart logic causes a "flash then black" camera on iOS WKWebView.
  // Camera off: mediaStreamTrack.enabled = false. Never stop the track mid-call on iOS.
  // ──────────────────────────────────────────────────────────────────────────
  const HANG_UP_WHEN_ALONE_MS = 60 * 1000; // people come and go when they change pages

  let livekitRoom        = null;
  let lkLocalVideoTrack  = null;   // LiveKit LocalVideoTrack (published camera)
  let localCameraStream  = null;   // raw MediaStream from getUserMedia
  let cameraRoom         = null;   // room the camera is published to
  let cameraRequest      = 0;      // newest camera request; older ones discard their stream
  let callAttempt        = 0;      // newest connect attempt; older ones stop when they see it changed

  const callPeople       = new Map(); // id → { name, track }; everyone else in the call
  let isVideoCallActive  = false;
  let isLkConnecting     = false;
  let isMicEnabled       = false;
  let isCamEnabled       = true;
  let isCallOff          = false;  // this person ended the call; it stays off until they start it
  let isSoundBlocked     = false;  // the browser wants a tap before it plays the call
  let currentFacingMode  = "user";
  let callFailures       = 0;
  let nextCallTry        = 0;
  let aloneSince         = 0;

  // ── when to be in the call ─────────────────────────────────────────────────
  function updateCall() {
    if (isCallOff) return;
    if (!otherMembers().length) {
      if (!livekitRoom) return;
      aloneSince = aloneSince || Date.now();
      if (Date.now() - aloneSince > HANG_UP_WHEN_ALONE_MS) hangUp();
      return;
    }
    aloneSince = 0;
    if (!livekitRoom && !isLkConnecting && Date.now() >= nextCallTry) connectCall();
  }

  function endCall() {
    isCallOff = true;
    hangUp();
    saveParty();
  }

  function restartCall() {
    isCallOff = false;
    callFailures = nextCallTry = 0;
    unlockCallAudio();
    saveParty();
    updateCall();
    renderPanel();
  }

  /** For leaving the party: the next one starts with the call on again. */
  function stopCall() {
    hangUp();
    isCallOff = false;
    isCamEnabled = true;
    callFailures = nextCallTry = 0;
  }

  // ── connecting ─────────────────────────────────────────────────────────────
  async function loadLiveKitSDK() {
    if (window.LivekitClient) return;
    await loadScript("https://cdn.jsdelivr.net/npm/livekit-client@2.6.0/dist/livekit-client.umd.min.js");
  }

  async function fetchCallAccess() {
    const res = await fetch(`${API_BASE}/api/livekit/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomName: partyId, identity: myId, name: myName || myKind }),
    });
    const access = res.ok ? await res.json() : null;
    if (!access?.token || !access.wsUrl) throw new Error(`No access to the call (HTTP ${res.status})`);
    return access;
  }

  async function connectCall() {
    const attempt = ++callAttempt;
    const isCancelled = () => attempt !== callAttempt; // hung up (or started again) meanwhile
    isLkConnecting = true;
    renderPanel();

    let room = null;
    try {
      await loadLiveKitSDK();
      const LK = window.LivekitClient;
      const access = await fetchCallAccess();
      if (isCancelled()) return;

      room = new LK.Room({
        adaptiveStream: false,
        dynacast: false,
        publishDefaults: { simulcast: false, videoCodec: "vp8" },
      });
      livekitRoom = room;
      listenToCall(LK, room);

      await room.connect(access.wsUrl, access.token);
      if (isCancelled()) { room.disconnect(true); return; }
      isVideoCallActive = true;
      callFailures = 0;
      room.remoteParticipants.forEach(addPerson);
      renderPanel();
      syncMic(); // sets the audio session, and restores the mic after a page load or a dropped connection
      if (isCamEnabled) await startLocalCamera();
    } catch (err) {
      if (isCancelled()) return;
      console.warn("[JustUS] Call:", err);
      if (livekitRoom === room) livekitRoom = null;
      callFailures++;
      nextCallTry = Date.now() + Math.min(60000, 2500 * 2 ** callFailures);
    } finally {
      if (!isCancelled()) isLkConnecting = false;
      renderPanel();
    }
  }

  function addPerson(participant) {
    const person = callPeople.get(participant.identity) || { name: "", track: null };
    person.name = participant.name || "";
    callPeople.set(participant.identity, person);
    return person;
  }

  function listenToCall(LK, room) {
    const on = (event, handler) =>
      room.on(event, (...args) => {
        if (livekitRoom !== room) return;
        handler(...args);
        renderPanel();
      });
    on(LK.RoomEvent.ParticipantConnected, addPerson);
    on(LK.RoomEvent.ParticipantDisconnected, ({ identity }) => {
      callPeople.delete(identity);
      stopVoice(identity);
    });
    // Video goes to our own element through srcObject, not track.attach(); see setVideoSrc
    on(LK.RoomEvent.TrackSubscribed, (track, _publication, participant) => {
      const person = addPerson(participant);
      if (track.kind === LK.Track.Kind.Video) person.track = track.mediaStreamTrack;
      else playVoice(participant.identity, track);
    });
    on(LK.RoomEvent.TrackUnsubscribed, (track, _publication, participant) => {
      const person = callPeople.get(participant.identity);
      if (track.kind === LK.Track.Kind.Audio) stopVoice(participant.identity, track);
      else if (person?.track === track.mediaStreamTrack) person.track = null;
    });
    on(LK.RoomEvent.AudioPlaybackStatusChanged, () => { isSoundBlocked = !room.canPlaybackAudio; });
    on(LK.RoomEvent.Disconnected, () => {
      // Dropped, not hung up: updateCall connects again, with the mic as it was
      livekitRoom = null;
      isVideoCallActive = false;
      nextCallTry = Date.now() + 2500;
      callPeople.clear();
      stopAllVoices();
      syncMic();
    });
  }

  function allowSound() {
    isSoundBlocked = false;
    unlockCallAudio();
    livekitRoom?.startAudio().catch(() => {});
    voices.forEach((voice) => voice.el.play().catch(() => {}));
    renderPanel();
  }

  function hangUp() {
    callAttempt++;
    isLkConnecting = false;
    isSoundBlocked = false;
    aloneSince = 0;
    const room = livekitRoom;
    livekitRoom = null;
    isVideoCallActive = false;
    isMicEnabled = false;
    cameraRequest++;
    stopLocalCamera(); // safe to stop hardware on hang up, unlike toggling
    callPeople.clear();
    stopAllVoices();
    syncMic();
    try { callAudioCtx?.suspend(); } catch {}
    if (room) { try { room.disconnect(true); } catch {} }
    renderPanel();
  }

  // ── own camera ─────────────────────────────────────────────────────────────
  async function startLocalCamera(force = false) {
    const request = ++cameraRequest;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera access here");
      const current = localCameraStream?.getVideoTracks()[0];
      if (!force && current?.readyState === "live") {
        current.enabled = isCamEnabled;
        renderOwnCamera();
        if (cameraRoom !== livekitRoom) await publishCameraTrack(current);
        return;
      }

      await stopLocalCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: currentFacingMode },
          width: { ideal: 480 },
          height: { ideal: 360 },
          frameRate: { ideal: 24 },
        },
        audio: false,
      });
      // Hung up, switched off or asked again while the camera was starting
      if (request !== cameraRequest || !isCamEnabled || livekitRoom?.state !== "connected") {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      localCameraStream = stream;
      renderOwnCamera();
      await publishCameraTrack(stream.getVideoTracks()[0]);
    } catch (err) {
      if (request !== cameraRequest) return;
      console.warn("[JustUS] Camera:", err);
      isCamEnabled = false;
      announce();
      renderPanel();
      showNotice("Can't use the camera. Allow it in the settings, then try again.");
    }
  }

  async function stopLocalCamera() {
    localCameraStream?.getTracks().forEach((t) => { try { t.stop(); } catch {} });
    localCameraStream = null;
    renderOwnCamera();
    await unpublishCamera();
  }

  async function unpublishCamera() {
    const track = lkLocalVideoTrack;
    lkLocalVideoTrack = null;
    cameraRoom = null;
    if (!track || livekitRoom?.state !== "connected") return;
    try { await livekitRoom.localParticipant.unpublishTrack(track, false); } catch {}
  }

  async function publishCameraTrack(rawTrack) {
    if (!rawTrack || !livekitRoom) return;
    const LK = window.LivekitClient;
    try {
      await unpublishCamera();
      const room = livekitRoom;
      const track = new LK.LocalVideoTrack(rawTrack, undefined, false);
      await room.localParticipant.publishTrack(track, { videoCodec: "vp8", simulcast: false });
      lkLocalVideoTrack = track;
      cameraRoom = room;
    } catch (err) {
      console.warn("[JustUS] publishCamera:", err);
    }
  }

  async function toggleCam() {
    isCamEnabled = !isCamEnabled;
    localCameraStream?.getVideoTracks().forEach((t) => { t.enabled = isCamEnabled; });
    if (lkLocalVideoTrack?.mediaStreamTrack) lkLocalVideoTrack.mediaStreamTrack.enabled = isCamEnabled;
    saveParty();
    announce();
    renderPanel();
    // The call may have started with the camera off, or iOS may have ended the capture
    if (isCamEnabled && livekitRoom?.state === "connected") await startLocalCamera();
  }

  async function flipCamera() {
    currentFacingMode = currentFacingMode === "user" ? "environment" : "user";
    if (isCamEnabled) await startLocalCamera(true);
    else await stopLocalCamera(); // stay off; the new side is used when it is switched on
  }
