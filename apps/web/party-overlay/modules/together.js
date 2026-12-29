  // ─────────────────────────────────────────────────────────────────
  // THE PARTY: who is here, starting, joining, following and leaving
  //
  // A device that is set up listens to the party's channel while the page is open, so its
  // button can say "Join". Only those who tapped the button announce themselves (Realtime
  // presence), and only they send or obey playback events. There is no host: see party-core.js
  // for who picks the movie and who sets the time.
  // ─────────────────────────────────────────────────────────────────
  const HOME_URL = `${API_BASE}/mobile`;
  const REJOIN_WITHIN_MS = 2 * 60 * 1000;  // a page load counts as the same visit for this long
  const ANSWER_WITHIN_MS = 1500;           // how long to wait for "where are you in the movie?"
  const LEFT_NOTICE_AFTER_MS = 10 * 1000;  // people disappear for a moment when they change pages

  const myKind = IS_ANDROID
    ? "Android"
    : IS_IOS
    ? Math.min(screen.width, screen.height) < 500 ? "iPhone" : "iPad"
    : "Computer";
  // One ID per tab: it has to survive page loads, and two tabs are two members.
  const myId = readSession("justus_tab") || makePartyId().slice(0, 10);
  saveSession("justus_tab", myId);

  let partyId = readPartyId(readSetting("justus_room"));
  // Earlier versions made up names such as "iPad_User_123"
  let myName = (readSetting("justus_username") || "").replace(/^(iPad_)?(User|Viewer)_\d+$/, "");

  let partyChannel = null;
  let isConnected = false;
  let connectedAt = 0;
  let isPresenceKnown = false; // whether the list of members has arrived
  let connectStartedAt = 0;
  let isUnreachable = false; // the last try to connect failed
  let announced = "";       // what the others last heard about this device
  let hiddenSince = 0;

  let partySince = 0;       // when this device entered the party; 0 = only listening
  let isPlaceSettled = false; // false when it entered before knowing who was already there
  let suggestedSince = 0;   // place in the party brought along from another site
  let isSynced = false;     // whether this player is where the party is
  let stateAskedAt = 0;
  let stateAsks = 0;        // unanswered so far
  let members = [];
  let memberLabels = new Map();
  const knownMembers = new Map(); // id → label, for "joined" and "left" messages
  const memberNews = new Map();   // id → what that device last said about itself
  let hasIntroduced = false;      // to the others, since the last connection

  const isInParty = () => partySince > 0;
  const labelOf = (id) => memberLabels.get(id) || "Someone";
  const otherMembers = () => members.filter((m) => m.id !== myId);
  const isLeader = () => isInParty() && pickLeader(members)?.id === myId;

  // ── this device's movie ───────────────────────────────────────────────────

  function isWatching() {
    if (IS_PRIME_SITE) return isPlayerReady();
    return Boolean(videoKey(location.href)) && (findVideoElement()?.readyState || 0) >= 1;
  }

  function isSomeoneElseWatching() {
    const mine = movieUrl();
    return otherMembers().some((m) => m.ready && isSameVideo(m.url, mine));
  }

  /**
   * Whether this device may take its own place in the movie for the party's. If several have just
   * opened it, the first to arrive decides, even when the list says they haven't opened it yet:
   * it can be seconds behind, or lack someone whose entry is just being renewed.
   */
  function isNobodyToAsk() {
    const mine = movieUrl();
    if (hasJustFollowed()) return false;
    return members.some((m) => m.id === myId) && !isSomeoneInPlace(members, myId, mine) && !isSomeoneAhead(members, myId, mine);
  }

  // The apps open other sites through native code; elsewhere this is an ordinary link.
  function openPage(url) {
    const streamAuth = window.webkit?.messageHandlers?.streamAuth;
    if (new URL(url).host === location.host) location.href = url;
    else if (streamAuth) streamAuth.postMessage({ url });
    else if (window.AndroidStreamAuth?.loadUrl) window.AndroidStreamAuth.loadUrl(url);
    else location.href = url;
  }

  // ── keeping the party across page loads ───────────────────────────────────
  function saveParty() {
    saveSession("justus_party", isInParty()
      ? { id: partyId, since: partySince, at: Date.now(), seen: seenChoice, choice: myChoice, choiceUrl: myChoiceUrl, call: !isCallOff, talk: isCallKept, cam: isCamOn(), mic: isMicOn(), open: isPanelOpen }
      : null);
  }

  /** For pages on another site, which can't read this site's storage. */
  function partyHash(movie) {
    const hash = new URLSearchParams({ justus: partyId, name: myName, join: "1", since: String(partySince), seen: String(seenChoice), movie, ...callForAddress() });
    if (isCallOff) hash.set("call", "0");
    if (isCallKept) hash.set("talk", "1");
    return hash.toString();
  }

  function takePartyHash() {
    // The extension keeps a copy from before the site could change its address
    const raw = location.hash.includes("justus=") ? location.hash : readSession("justus_hash") || "";
    saveSession("justus_hash", null);
    const hash = new URLSearchParams(raw.replace(/^#/, ""));
    const id = readPartyId(hash.get("justus"));
    if (!id) return null;
    // Drop it from the address, or a reload would rejoin a party the user has left
    if (location.hash.includes("justus=")) {
      try { history.replaceState(history.state, "", location.pathname + location.search); } catch {}
    }
    return {
      id,
      name: hash.get("name"),
      join: hash.get("join") === "1",
      since: Number(hash.get("since")) || 0,
      // Someone who comes from the home page to open the next movie has seen what is on now
      seen: hash.has("seen") ? Number(hash.get("seen")) || 0 : null,
      movie: hash.get("movie") || "",
      call: hash.get("call") !== "0",
      cam: hash.get("cam") !== "0",
      mic: hash.get("mic") === "1",
      talk: hash.get("talk") === "1", // the call was on already
    };
  }

  function restoreParty() {
    const link = takePartyHash();
    if (link) {
      // A link must never put someone on camera with strangers. In Chrome, where any page can
      // link here, only the party chosen in the extension counts. In the apps a new ID comes
      // from the app's own home page, and joining it still takes a tap.
      const isNewParty = link.id !== partyId;
      if (isNewParty && readSetting("justus_extension")) return;
      if (link.name !== null) { myName = link.name; saveSetting("justus_username", myName); }
      suggestedSince = link.since;
      if (isNewParty) {
        partyId = link.id;
        saveSetting("justus_room", partyId);
        return;
      }
      if (link.movie && readSession("justus_followed")?.url !== link.movie) {
        saveSession("justus_followed", { url: link.movie, landed: null, at: Date.now() });
      }
      if (link.join) { enterParty(link); return; }
    }
    const saved = readSession("justus_party");
    if (saved && saved.id === partyId && Date.now() - saved.at < REJOIN_WITHIN_MS) enterParty(saved);
  }

  // ── entering and leaving ──────────────────────────────────────────────────
  function enterParty(saved) {
    if (!partyId || isInParty()) return;
    const keptSince = saved?.since || suggestedSince;
    partySince = keptSince || arrivalTime(members, Date.now());
    isPlaceSettled = Boolean(keptSince) || isPresenceKnown;
    suggestedSince = 0;
    isCallOff = saved?.call === false;
    isCallKept = saved?.talk === true && !isCallOff;
    setCallWishes(saved?.mic === true, saved?.cam !== false);
    isSynced = false; // partyTick decides whether there is anything to catch up with
    stateAsks = 0;
    seenChoice = saved ? saved.seen ?? null : 0;
    myChoice = saved?.choice || 0;
    myChoiceUrl = saved?.choiceUrl || "";
    isStartingHere = !saved && !partyMovie() && Boolean(movieUrl());
    otherMembers().forEach((m) => knownMembers.set(m.id, labelOf(m.id)));
    showPanel(saved?.open !== false);
    saveParty();
    connectParty();
    announce();
    if (isCallKept) updateCall(); // it doesn't have to wait for the party
    partyTick();
  }

  function leaveParty() {
    if (!isInParty()) return;
    partySince = 0;
    isSynced = false;
    resetAds();
    knownMembers.clear();
    saveParty();
    stopCall();
    clearChat();
    setPlaybackRate(1.0); // sync may have left it slightly fast or slow
    announced = "";
    if (isConnected) partyChannel.untrack().catch(() => {});
    memberNews.delete(myId);
    members = members.filter((m) => m.id !== myId);
    showPanel(false);
    renderPanel();
  }

  /**
   * Home keeps this device's place, so opening another service there brings everyone along. The call
   * goes on there as it is here.
   */
  function goHome() {
    const place = new URLSearchParams({ talk: isCalling() ? "1" : "0", ...callForAddress() });
    if (isInParty()) place.set("since", String(partySince));
    if (isInParty()) leaveParty();
    openPage(`${HOME_URL}#${place}`);
  }

  // ── connection ────────────────────────────────────────────────────────────
  async function connectParty() {
    if (!partyId || partyChannel || Date.now() - connectStartedAt < 5000) return;
    connectStartedAt = Date.now();
    const id = partyId;
    try {
      await loadSupabase();
    } catch (err) {
      console.warn("[JustUS] Sync service unavailable:", err);
      if (isInParty() && !isUnreachable) showNotice("Can't reach JustUS. Trying again…"); // once; the window keeps saying it
      isUnreachable = true;
      renderPanel();
      return;
    }
    if (partyChannel || id !== partyId) return;

    const channel = supabaseClient.channel(`party:${id}`, {
      config: { broadcast: { self: false }, presence: { key: myId } },
    });
    partyChannel = channel;
    const on = (event, handler) =>
      channel.on("broadcast", { event }, ({ payload }) => {
        if (channel === partyChannel && isInParty() && payload) handler(payload);
      });
    on("PLAY", handleRemotePlay);
    on("PAUSE", handleRemotePause);
    on("SEEK", handleRemoteSeek);
    on("SYNC_HEARTBEAT", handleRemoteHeartbeat);
    on("REQUEST_STATE", handleRequestState);
    on("STATE_RESPONSE", handleStateResponse);
    on("MEMBER", handleMemberNews);
    on("AD_START", handleAdStart);
    on("AD_END", handleAdEnd);
    on("CHAT", receiveChat);
    channel.on("presence", { event: "sync" }, () => {
      if (channel === partyChannel) updateMembers();
    });
    // Runs again after every reconnect
    channel.subscribe((status) => {
      if (channel !== partyChannel) return;
      isConnected = status === "SUBSCRIBED";
      if (isConnected) isUnreachable = false;
      if (isConnected) connectedAt = Date.now();
      hasIntroduced = false;
      announced = "";
      if (isConnected) announce();
      renderPanel();
    });
  }

  function disconnectParty() {
    const channel = partyChannel;
    partyChannel = null;
    isConnected = false;
    isPresenceKnown = false;
    announced = "";
    members = [];
    connectStartedAt = 0;
    if (channel) supabaseClient.removeChannel(channel).catch(() => {});
  }

  function sendToParty(event, payload = {}) {
    if (!isConnected || !isInParty()) return;
    partyChannel
      .send({ type: "broadcast", event, payload: { ...payload, from: myId, url: movieUrl(), sentAt: Date.now() } })
      .catch(() => {});
  }

  /** Tells the others who and where this device is, whenever that has changed. */
  function announce() {
    if (!isConnected || !isInParty()) return;
    if (!isPresenceKnown && Date.now() - connectedAt < 3000) return; // first learn who is here
    const me = { name: myName, kind: myKind, since: partySince, url: movieUrl(), ready: isWatching(), chose: myChoice, seen: seenChoice || 0, synced: isSynced, cam: isCamOn(), ad: isMyAd };
    const text = JSON.stringify(me);
    if (text === announced) return;
    announced = text;
    const news = { ...me, at: Date.now() };
    memberNews.set(myId, news);
    listMembers();
    partyChannel.track(news).catch(() => { announced = ""; });
    // The list of members can take seconds to pass this on. A newcomer also asks for the others' news
    sendToParty("MEMBER", { news, isNew: !hasIntroduced });
    hasIntroduced = true;
  }

  function handleMemberNews(payload) {
    if (!payload.news || !(payload.news.since > 0)) return;
    memberNews.set(payload.from, payload.news);
    if (payload.isNew && memberNews.has(myId)) sendToParty("MEMBER", { news: memberNews.get(myId) });
    if (isPresenceKnown) updateMembers();
  }

  function listMembers() {
    // After a page load, the old connection can linger next to the new one: use the newest
    members = Object.entries(partyChannel.presenceState())
      .map(([id, entries]) => ({ id, ...[...entries, memberNews.get(id) || {}].reduce((a, b) => ((b.at || 0) > (a.at || 0) ? b : a)) }))
      .filter((m) => m.since > 0);
    // This device doesn't have to wait until the list has it as well
    if (isInParty() && memberNews.has(myId) && !members.some((m) => m.id === myId)) {
      members.push({ id: myId, ...memberNews.get(myId) });
    }
    memberLabels = labelMembers(members);
  }

  function updateMembers() {
    listMembers();
    members.forEach((m) => noteAd(m.id, Boolean(m.ad), m.at || 0));
    const isFirstList = !isPresenceKnown;
    isPresenceKnown = true;

    if (isInParty()) {
      if (!isPlaceSettled) {
        isPlaceSettled = true;
        partySince = arrivalTime(otherMembers(), partySince);
      }
      if (isFirstList) otherMembers().forEach((m) => knownMembers.set(m.id, labelOf(m.id)));
      for (const m of otherMembers()) {
        const label = labelOf(m.id);
        if (!knownMembers.has(m.id) && ![...knownMembers.values()].includes(label)) showNotice(`${label} joined`);
        knownMembers.set(m.id, label);
      }
      for (const [id, label] of knownMembers) {
        if (members.some((m) => m.id === id)) continue;
        setTimeout(() => {
          if (!isInParty() || !knownMembers.has(id) || members.some((m) => m.id === id)) return;
          knownMembers.delete(id);
          if (!otherMembers().some((m) => labelOf(m.id) === label)) showNotice(`${label} left`);
        }, LEFT_NOTICE_AFTER_MS);
      }
      partyTick();
    }
    renderPanel();
  }

  // ── regular check ─────────────────────────────────────────────────────────
  function partyTick() {
    if (!partyId) return;
    if (!isInParty()) {
      // Don't keep a connection open for every tab in the background
      if (document.visibilityState === "visible") { hiddenSince = 0; connectParty(); }
      else if (!hiddenSince) hiddenSince = Date.now();
      else if (partyChannel && Date.now() - hiddenSince > 30000) disconnectParty();
      return;
    }
    if (partyChannel && partyChannel.state === "closed") disconnectParty();
    connectParty();
    saveParty();
    announce();
    if (!isConnected || !isPresenceKnown || !members.some((m) => m.id === myId)) return; // not sure who is here yet
    if (checkMovie()) return;
    announce();
    updateCall();
    if (!isSynced && isWatching()) {
      // Nobody to catch up with, or nobody who knows: all of them may just have opened the movie
      const isUnanswered = stateAsks > 0 && Date.now() - stateAskedAt >= ANSWER_WITHIN_MS;
      const isInPlace = isSomeoneInPlace(members, myId, movieUrl());
      const isUpToMe = isNobodyToAsk() || (isUnanswered && !isInPlace) || (stateAsks >= 3 && isLeader());
      if (isUpToMe && !isMyAd) isSynced = true;
      else if (Date.now() - stateAskedAt > 3000) requestPartyState();
    }
    if (isSynced) {
      stateAsks = 0;
      answerEarlyQuestions();
    }
    announce();
  }

  function requestPartyState() {
    stateAskedAt = Date.now();
    stateAsks++;
    sendToParty("REQUEST_STATE");
    setTimeout(partyTick, ANSWER_WITHIN_MS + 50);
  }

  // The extension reports a new name or party ID from its popup
  window.addEventListener("justus-settings", () => {
    const id = readPartyId(readSetting("justus_room"));
    const name = readSetting("justus_username") || "";
    if (id !== partyId) {
      leaveParty();
      disconnectParty();
      partyId = id;
    }
    myName = name;
    partyTick();
    renderPanel();
  });
