  // ─── Video call ────────────────────────────────────────────────────────────
  // The call itself is the same as on the home page and in the games: src/call, put in before this
  // by the build. Here is only when it is on during a party, and how it survives page loads.
  // The window that shows it is in panel.js, the volumes are in call-audio.js.
  //
  // It starts by itself once two people are in the party, camera on and mic off. A call that somebody
  // brings along from the home page goes on as it was, even while nobody else is in the party.
  // ──────────────────────────────────────────────────────────────────────────
  const HANG_UP_WHEN_ALONE_MS = 60 * 1000; // people come and go when they change pages
  const HANG_UP_KEPT_MS = 30 * 60 * 1000;  // the same as on the home page, see my-call.ts

  let isCallOff  = false;  // this person ended the call; it stays off until they start it
  let isCallKept = false;  // it was on before the party, and doesn't depend on it
  let aloneSince = 0;

  const call = new Call({
    tokenUrl: `${API_BASE}/api/livekit/token`,
    loadKit: async () => {
      if (!window.LivekitClient) await loadScript("https://cdn.jsdelivr.net/npm/livekit-client@2.22.0/dist/livekit-client.umd.min.js");
      return window.LivekitClient;
    },
    isApple: IS_IOS,
    isMobile: IS_IOS || IS_ANDROID,
    onAppSound: (sound) => handleAppSound(sound),
  });
  setCallWishes(false, true);

  /** Mic and camera for the next time the call starts. */
  function setCallWishes(isMicOn, isCamOn) {
    call.show({ isMicOn, isCamOn });
  }

  const isMicOn = () => call.read().isMicOn;
  const isCamOn = () => call.read().isCamOn;
  const isCalling = () => !["off", "elsewhere"].includes(call.read().status);

  let lastCallState = call.read();
  call.subscribe(() => {
    const now = call.read(), last = lastCallState;
    lastCallState = now;
    if (now.isMicOn !== last.isMicOn || now.isCamOn !== last.isCamOn) {
      saveParty();
      announce();
    }
    // Trouble with the connection stands in the window
    if (now.problem && now.problem !== last.problem && now.status === "on") {
      showNotice(now.problem);
      call.dismissProblem();
    }
    renderPanel();
  });

  // ── when to be in the call ─────────────────────────────────────────────────
  function updateCall() {
    if (isCallOff) return;
    const isAlone = !otherMembers().length && !call.read().people.length;
    if (!isAlone) aloneSince = 0;
    else {
      aloneSince = aloneSince || Date.now();
      if (isCalling() && Date.now() - aloneSince > (isCallKept ? HANG_UP_KEPT_MS : HANG_UP_WHEN_ALONE_MS)) {
        isCallKept = false;
        hangUp();
      }
      if (!isCallKept) return;
    }
    if (call.read().status === "off") startCall();
  }

  function startCall() {
    call.join({ partyId, myId, name: myName || myKind }, { isMicOn: isMicOn(), isCamOn: isCamOn() });
  }

  function endCall() {
    isCallOff = true;
    isCallKept = false;
    hangUp();
    saveParty();
  }

  function restartCall() {
    isCallOff = false;
    isCallKept = !otherMembers().length; // somebody may be on the home page
    aloneSince = 0;
    saveParty();
    startCall();
  }

  /** For leaving the party: the next one starts with the call on again. */
  function stopCall() {
    hangUp();
    isCallOff = isCallKept = false;
    setCallWishes(false, true);
  }

  function hangUp() {
    aloneSince = 0;
    call.leave();
    setCallWishes(false, isCamOn());
  }

  /** How the call is, for the address of another site. */
  function callForAddress() {
    return { mic: isCalling() && isMicOn() ? "1" : "0", cam: isCamOn() ? "1" : "0" };
  }
