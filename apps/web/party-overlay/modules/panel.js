  // ─────────────────────────────────────────────────────────────────
  // THE BUTTON AND THE WINDOW
  //
  // #justus-party-overlay-root      covers the screen, lets taps through
  //   floating (shadow)             the button and short messages
  //   panel                         the movable window, while in a party
  //     stage                       everyone's video
  //     controls (shadow)           call buttons, volume, Home / Hide / Leave, and chat
  //
  // Streaming sites' CSS can't reach into the shadow parts. The videos stay outside them,
  // with inline styles: iOS WKWebView doesn't play video inline inside a shadow root.
  // ─────────────────────────────────────────────────────────────────
  const HIDE_CONTROLS_AFTER_MS = 6000;
  const REACTIONS = ["❤️", "😂", "🍿", "🔥", "😮", ...OUR_NAMES.map((n) => n.emoji), "👏"];

  function makeElement(tag, css, parent) {
    const el = document.createElement(tag);
    el.style.cssText = css;
    parent?.appendChild(el);
    return el;
  }

  function makeVideo(css, parent) {
    const video = makeElement("video", css, parent);
    video.muted = true; // the sound comes separately, see src/call/voices.ts
    video.playsInline = true;
    for (const [name, value] of [["playsinline", ""], ["webkit-playsinline", ""], ["x-webkit-airplay", "deny"], ["disablepictureinpicture", ""], ["controlslist", "nodownload nofullscreen noremoteplayback"]]) {
      video.setAttribute(name, value);
    }
    return video;
  }

  const root = makeElement("div", "all:initial;position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;display:block;overflow:visible;background:transparent;z-index:2147483647;pointer-events:none;");
  root.id = "justus-party-overlay-root";

  // ── the button and short messages ─────────────────────────────────────────
  const floatingHost = makeElement("div", "position:absolute;inset:0;display:block;pointer-events:none;", root);
  const floating = floatingHost.attachShadow({ mode: "open" });
  setHtml(floating, `
    <style>${FLOATING_CSS}</style>
    <div class="pill" id="pill" hidden>
      <button id="pill-home" aria-label="Home">${ICONS.home}</button>
      <button id="pill-go"><span id="pill-text"></span><b class="badge" id="pill-badge" hidden></b></button>
    </div>
    <div class="notice" id="notice" role="status"></div>
  `);
  const pill = floating.getElementById("pill");

  let noticeTimer = null;
  let steadyNotice = "";
  function showNotice(text) {
    const notice = floating.getElementById("notice");
    notice.textContent = text;
    notice.classList.add("on");
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(showSteadyNotice, Math.min(8000, 2500 + text.length * 40));
  }

  /** Stays on screen until it is replaced by "", and comes back after short messages. */
  function setSteadyNotice(text) {
    if (text === steadyNotice) return;
    steadyNotice = text;
    clearTimeout(noticeTimer);
    showSteadyNotice();
  }
  function showSteadyNotice() {
    const notice = floating.getElementById("notice");
    if (steadyNotice) notice.textContent = steadyNotice;
    notice.classList.toggle("on", Boolean(steadyNotice));
  }

  // ── the window ────────────────────────────────────────────────────────────
  const panel = makeElement("div", `position:absolute;display:none;width:264px;box-sizing:border-box;background:#12141F;border:1px solid rgba(255,255,255,0.2);border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,0.7);overflow:hidden;pointer-events:auto;cursor:default;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;font-family:${FONT};`, root);
  panel.id = "justus-panel";
  const stage = makeElement("div", "position:relative;width:100%;background:#090A14;cursor:grab;touch-action:none;", panel);
  const tiles = makeElement("div", "position:absolute;inset:0;display:grid;gap:2px;", stage);
  const stageText = makeElement("div", "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:0 20px;color:#CBD5E1;font-size:13px;font-weight:600;line-height:1.4;text-align:center;box-sizing:border-box;", stage);
  const ownVideo = makeVideo("position:absolute;top:8px;left:8px;width:64px;height:48px;object-fit:cover;border-radius:8px;border:1.5px solid rgba(255,255,255,0.55);background:#1A1C2A;box-sizing:border-box;display:none;", stage);

  const controlsHost = makeElement("div", "display:block;", panel);
  const controls = controlsHost.attachShadow({ mode: "open" });
  setHtml(controls, `
    <style>${CONTROLS_CSS}</style>
    <div id="main">
      <button class="wide" id="hear" hidden>Tap to hear the call</button>
      <button class="wide" id="start-call" hidden>Start call</button>
      <button class="wide" id="to-movie" hidden></button>
      <div class="bar">
        <button class="round" id="mic"></button>
        <button class="round" id="cam"></button>
        <button class="round" id="flip" aria-label="Switch camera">${ICONS.flip}</button>
        <button class="round" id="open-chat" aria-label="Chat">${ICONS.chat}<b class="badge" id="chat-badge" hidden></b></button>
        <button class="round red" id="end" aria-label="End call">${ICONS.end}</button>
      </div>
      <label class="row"><span>Movie</span><input type="range" id="video" min="0" max="100" aria-label="Movie volume"><output id="video-value"></output></label>
      <label class="row"><span>Call</span><input type="range" id="call" min="0" max="100" aria-label="Call volume"><output id="call-value"></output></label>
      <p class="hint" id="locked-hint" hidden>Use the volume buttons for the movie. Update the app to get this slider.</p>
      <div class="foot"><button id="home">Home</button><button id="hide">Hide</button><button id="leave">Leave</button></div>
    </div>
    <div id="chat-page" hidden>
      <div class="head"><button id="close-chat">${ICONS.back}Back</button></div>
      <div id="messages" role="log" aria-label="Chat"></div>
      <div class="reactions">${REACTIONS.map((r) => `<button data-reaction="${r}" aria-label="Send ${r}">${r}</button>`).join("")}</div>
      <form><input id="chat-input" maxlength="${MAX_CHAT_LENGTH}" placeholder="Message" aria-label="Message" autocomplete="off" enterkeyhint="send"><button>Send</button></form>
    </div>
  `);
  const control = (id) => controls.getElementById(id);

  let isPanelOpen = false;
  let areControlsOpen = false;
  let isDraggingSlider = false;
  let lastTouchedAt = 0;     // the window
  let lastActivityAt = 0;    // anywhere on the page
  const tileNodes = new Map(); // id → { box, video, note, label, track, unmount }

  const isChatVisible = () => isPanelOpen && !control("chat-page").hidden;

  function showPanel(open) {
    isPanelOpen = open;
    panel.style.display = open ? "block" : "none";
    if (!open) { control("chat-page").hidden = true; control("main").hidden = false; }
    if (open) { openControls(); playTiles(); }
    renderPanel();
  }

  function openControls() {
    lastTouchedAt = Date.now();
    if (areControlsOpen) return;
    areControlsOpen = true;
    renderPanel();
  }

  function openChat(open) {
    control("chat-page").hidden = !open;
    control("main").hidden = open;
    if (open) { unreadCount = 0; renderChat(); }
    lastTouchedAt = Date.now();
    renderPanel();
  }

  setInterval(() => {
    if (!areControlsOpen || !isPanelOpen || isDraggingSlider || isChatVisible()) return;
    if (Date.now() - lastTouchedAt < HIDE_CONTROLS_AFTER_MS) return;
    areControlsOpen = false;
    renderPanel();
  }, 1000);

  // ── drawing ───────────────────────────────────────────────────────────────
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }
  function setIcon(el, icon) {
    if (el.dataset.icon === icon) return;
    el.dataset.icon = icon;
    setHtml(el, ICONS[icon]);
  }
  function setBadge(el, count) {
    el.hidden = !count;
    setText(el, count > 99 ? "99+" : String(count));
  }

  function renderPanel() {
    renderPill();
    if (!isPanelOpen) return;
    renderStage();
    controlsHost.style.display = areControlsOpen ? "block" : "none";

    const canCall = isCalling();
    const isElsewhereInCall = call.read().status === "elsewhere";
    control("hear").hidden = !canCall || !call.read().needsTap;
    control("start-call").hidden = canCall || !(isCallOff || isElsewhereInCall);
    const party = partyMovie();
    const isElsewhere = Boolean(party) && !isSameVideo(party.url, movieUrl());
    control("to-movie").hidden = !isElsewhere;
    if (isElsewhere) setText(control("to-movie"), `Go to ${labelOf(party.id)}'s movie`);
    setIcon(control("mic"), isMicOn() ? "mic" : "micOff");
    control("mic").setAttribute("aria-label", isMicOn() ? "Turn mic off" : "Turn mic on");
    control("mic").classList.toggle("off", !isMicOn());
    setIcon(control("cam"), isCamOn() ? "cam" : "camOff");
    control("cam").setAttribute("aria-label", isCamOn() ? "Turn camera off" : "Turn camera on");
    control("cam").classList.toggle("off", !isCamOn());
    control("mic").hidden = control("cam").hidden = control("end").hidden = !canCall;
    control("flip").hidden = !canCall || !(IS_IOS || IS_ANDROID);
    setBadge(control("chat-badge"), unreadCount);
    renderVolumes();
    placePanel();
  }

  function renderPill() {
    const others = otherMembers();
    let text;
    if (!partyId) text = "Set up JustUS";
    else if (isInParty()) text = `JustUS · ${others.length + 1}`;
    else if (others.length) text = `Join ${labelOf(others[0].id)}${others.length > 1 ? ` + ${others.length - 1}` : ""}`;
    else text = "Watch together";
    setText(floating.getElementById("pill-text"), text);
    setBadge(floating.getElementById("pill-badge"), isInParty() ? unreadCount : 0);
    const canJoin = !isInParty() && others.length > 0;
    pill.classList.toggle("live", canJoin);
    pill.classList.toggle("quiet", !canJoin && isVideoPlaying() && Date.now() - lastActivityAt > 4000);
    // On a computer, stay out of the way until there is a movie or a party
    const isUseful = IS_IOS || IS_ANDROID || others.length > 0 || isInParty() || isWatching() || videoKey(location.href);
    pill.hidden = isPanelOpen || !isUseful;
    floating.getElementById("pill-home").hidden = !(IS_IOS || IS_ANDROID);
  }

  function stageMessage() {
    if (isCallOff) return "You left the call";
    if (!isConnected) return isUnreachable ? "Can't reach JustUS. Trying again…" : "Connecting…";
    const { status } = call.read();
    if (status === "elsewhere") return "You're in the call in another tab";
    if (status === "retrying") return "The call didn't connect. Trying again…";
    if (!otherMembers().length) return `Waiting for ${partnerOf(myName) || "others"} to join`;
    return status === "on" ? "Waiting for others in the call" : "Connecting the call…";
  }

  function renderStage() {
    const { people } = call.read();
    for (const [id, node] of tileNodes) {
      if (people.some((person) => person.id === id)) continue;
      node.unmount();
      node.video.srcObject = null;
      node.box.remove();
      tileNodes.delete(id);
    }
    for (const person of people) {
      const { id } = person;
      const track = person.video?.getVideoTracks()[0] || null;
      const node = tileNodes.get(id) || makeTile(id);
      const member = members.find((m) => m.id === id);
      setText(node.label, member ? labelOf(id) : withEmoji(person.name));
      if (node.track !== track) {
        node.track = track;
        if (track) setVideoSrc(node.video, new MediaStream([track]));
        else node.video.srcObject = null;
      }
      const hasPicture = Boolean(track) && member?.cam !== false;
      node.video.style.visibility = hasPicture ? "visible" : "hidden";
      node.note.style.display = hasPicture ? "none" : "flex";
      setText(node.note, member?.cam ? "Starting camera…" : "Camera off");
    }

    const count = people.length;
    const layout = tileLayout(count);
    const width = Math.min(layout.width, window.innerWidth - 24);
    panel.style.width = `${width}px`;
    stage.style.height = count ? `${Math.round((layout.height * width) / layout.width)}px` : "88px";
    tiles.style.gridTemplateColumns = `repeat(${layout.columns}, 1fr)`;
    tiles.style.gridTemplateRows = `repeat(${layout.rows}, 1fr)`;
    stageText.style.display = count ? "none" : "flex";
    if (!count) setText(stageText, stageMessage());
    renderOwnCamera();
  }

  function makeTile(id) {
    const box = makeElement("div", "position:relative;overflow:hidden;background:#0D0F1A;min-width:0;min-height:0;", tiles);
    const video = makeVideo("position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;background:#0D0F1A;", box);
    const note = makeElement("div", "position:absolute;inset:0;display:none;align-items:center;justify-content:center;color:#A3B0C2;font-size:12px;font-weight:600;", box);
    const label = makeElement("div", "position:absolute;right:6px;bottom:6px;max-width:calc(100% - 12px);box-sizing:border-box;padding:2px 8px;border-radius:8px;background:rgba(9,10,20,0.72);color:#F1F5F9;font-size:12px;font-weight:600;line-height:1.5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", box);
    const node = { box, video, note, label, track: null, unmount: call.mountPicture(id, video) };
    tileNodes.set(id, node);
    return node;
  }

  function renderOwnCamera() {
    const { myVideo } = call.read();
    const track = isCamOn() ? myVideo?.getVideoTracks()[0] : null;
    if (track?.readyState !== "live") {
      ownVideo.style.display = "none";
      if (!myVideo) ownVideo.srcObject = null;
      return;
    }
    if (ownVideo.srcObject?.getVideoTracks()[0] !== track) setVideoSrc(ownVideo, new MediaStream([track]));
    else if (ownVideo.paused) ownVideo.play().catch(() => {});
    ownVideo.style.display = "block";
  }

  // Mirrors LiveKit's own Safari workaround in Track.ts:
  //   - No `autoplay` attribute (iOS low-power mode shows pause overlay)
  //   - srcObject assigned twice with setTimeout(0) to force WebKit repaint
  //   - play() called exactly once, inside the timeout
  function setVideoSrc(videoEl, stream) {
    videoEl.srcObject = stream;
    setTimeout(() => {
      if (videoEl.srcObject !== stream) return;
      videoEl.srcObject = stream;
      videoEl.play().catch((err) => {
        // AbortError = a second play() raced us; ignore.
        if (err?.name !== "AbortError") console.warn("[JustUS] play():", err);
      });
    }, 0);
  }

  /** Browsers pause these when the window moves, hides or comes back from the background. */
  function playTiles() {
    for (const video of [ownVideo, ...[...tileNodes.values()].map((n) => n.video)]) {
      if (video.srcObject && video.paused) video.play().catch(() => {});
    }
  }

  function renderVolumes() {
    const canSetVideo = canSetVideoVolume();
    const video = Math.round(getVideoVolume() * 100);
    const call = Math.round(getCallVolume() * 100);
    control("video").value = video;
    control("video").disabled = !canSetVideo;
    setText(control("video-value"), canSetVideo ? `${video}%` : "–");
    control("call").value = call;
    setText(control("call-value"), `${call}%`);
    control("locked-hint").hidden = canSetVideo;
  }

  function renderChat() {
    const list = control("messages");
    list.textContent = "";
    if (!chatMessages.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "No messages yet";
      list.appendChild(empty);
    }
    for (const message of chatMessages) {
      const line = document.createElement("p");
      const name = document.createElement("b");
      name.textContent = message.name;
      if (message.isMine) line.className = "mine";
      line.append(name, message.text); // as text, never as HTML
      list.appendChild(line);
    }
    list.scrollTop = list.scrollHeight;
  }

  // ── position ──────────────────────────────────────────────────────────────
  // Kept as distances from the bottom right corner, so the window grows up and to the left.
  let place = { right: 16, bottom: 96 };
  try { place = { ...place, ...JSON.parse(readSetting("justus_window") || "{}") }; } catch {}

  function placePanel() {
    const { offsetWidth: width, offsetHeight: height } = panel;
    const view = window.visualViewport;
    const keyboard = view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0;
    const fit = (value, size, space) => Math.max(4, Math.min(space - size - 4, value));
    const bottom = Math.max(place.bottom, keyboard > 80 ? keyboard + 8 : 0);
    panel.style.right = `${fit(place.right, width, window.innerWidth)}px`;
    panel.style.bottom = `${fit(bottom, height, window.innerHeight)}px`;
  }
  window.addEventListener("resize", () => { if (isPanelOpen) renderPanel(); });
  window.visualViewport?.addEventListener("resize", () => { if (isPanelOpen) placePanel(); });

  (function makeWindowMovable() {
    let drag = null;
    const start = (x, y) => {
      const box = panel.getBoundingClientRect();
      drag = { x, y, right: window.innerWidth - box.right, bottom: window.innerHeight - box.bottom, moved: false };
    };
    const move = (x, y) => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 8) return;
      drag.moved = true;
      place = { right: drag.right - (x - drag.x), bottom: drag.bottom - (y - drag.y) };
      placePanel();
    };
    const end = () => {
      if (!drag) return;
      const { moved } = drag;
      drag = null;
      if (!moved) return false;
      place = { right: parseFloat(panel.style.right), bottom: parseFloat(panel.style.bottom) };
      saveSetting("justus_window", JSON.stringify(place));
      return true;
    };
    const toggleControls = () => {
      if (!areControlsOpen) { openControls(); return; }
      if (isChatVisible()) return;
      areControlsOpen = false;
      renderPanel();
    };

    // Touch events on touch screens: pointer events get cancelled there by YouTube's gestures
    stage.addEventListener("touchstart", (e) => { e.preventDefault(); start(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
    stage.addEventListener("touchmove", (e) => { e.preventDefault(); move(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
    stage.addEventListener("touchend", (e) => { e.preventDefault(); if (end() === false) toggleControls(); }, { passive: false });
    stage.addEventListener("touchcancel", () => { drag = null; });

    stage.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch" || e.button !== 0) return;
      try { stage.setPointerCapture(e.pointerId); } catch {}
      start(e.clientX, e.clientY);
    });
    stage.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") move(e.clientX, e.clientY); });
    stage.addEventListener("pointerup", (e) => { if (e.pointerType !== "touch") end(); });
    // With a mouse, pointing at the window is enough to open its controls
    panel.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") openControls(); });
  })();

  // ── buttons ───────────────────────────────────────────────────────────────
  const onTap = (id, handler) =>
    bindOverlayTap(control(id), () => { lastTouchedAt = Date.now(); call.voices.unlock(); handler(); });
  onTap("hear", () => call.allowSound());
  onTap("start-call", restartCall);
  onTap("to-movie", goToPartyMovie);
  onTap("mic", () => call.toggleMic());
  onTap("cam", () => call.toggleCamera());
  onTap("flip", () => call.flipCamera());
  onTap("end", endCall);
  onTap("open-chat", () => openChat(true));
  onTap("close-chat", () => openChat(false));
  onTap("home", goHome);
  onTap("hide", () => showPanel(false));
  onTap("leave", leaveParty);
  controls.querySelectorAll("[data-reaction]").forEach((btn) => bindOverlayTap(btn, () => sendChat(btn.dataset.reaction)));

  bindOverlayTap(floating.getElementById("pill-home"), goHome);
  bindOverlayTap(floating.getElementById("pill-go"), () => {
    call.voices.unlock();
    if (!partyId) openPage(HOME_URL);
    else if (isInParty()) showPanel(true);
    else enterParty();
  });

  control("video").addEventListener("input", (e) => { lastTouchedAt = Date.now(); setVideoVolume(e.target.value / 100); });
  control("call").addEventListener("input", (e) => { lastTouchedAt = Date.now(); setCallVolume(e.target.value / 100); });
  ["video", "call"].forEach((id) => {
    control(id).addEventListener("pointerdown", () => { isDraggingSlider = true; });
    ["pointerup", "pointercancel", "change"].forEach((type) =>
      control(id).addEventListener(type, () => { isDraggingSlider = false; lastTouchedAt = Date.now(); })
    );
  });
  controls.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (sendChat(control("chat-input").value)) control("chat-input").value = "";
  });

  // ── living inside someone else's page ─────────────────────────────────────
  // Taps and keys meant for us must not reach the site (on YouTube, "m" mutes and "k" pauses)
  ["click", "dblclick", "mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "touchmove", "touchend", "wheel", "contextmenu", "submit"].forEach((type) =>
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  );
  ["keydown", "keyup", "keypress"].forEach((type) =>
    window.addEventListener(type, (e) => { if (root.contains(e.target)) e.stopImmediatePropagation(); }, true)
  );
  ["pointermove", "pointerdown", "touchstart", "keydown"].forEach((type) =>
    window.addEventListener(type, () => {
      lastActivityAt = Date.now();
      if (pill.classList.contains("quiet")) pill.classList.remove("quiet");
    }, { capture: true, passive: true })
  );

  // In full screen, Chrome only shows and only lets people use what is inside that element
  function mountPoint() {
    const full = document.fullscreenElement;
    if (full && !["VIDEO", "IFRAME", "HTML", "BODY"].includes(full.tagName)) return full;
    return document.body || document.documentElement;
  }

  function ensureMounted() {
    const parent = mountPoint();
    if (!parent || root.parentElement === parent) return;
    try {
      parent.moveBefore(root, null); // newer browsers: keeps the videos playing
    } catch {
      parent.appendChild(root);
    }
    playTiles();
  }
  document.addEventListener("fullscreenchange", ensureMounted);
