  // ─────────────────────────────────────────────────────────────────
  // WHICH MOVIE: whoever opens one takes everyone along
  //
  // Every movie somebody opens during the party gets the next number, its "choice". Each device
  // goes along with a new choice once. So people on a home page or on the last movie follow, and
  // someone who leaves the movie to look for the next one isn't pulled back.
  // ─────────────────────────────────────────────────────────────────
  const NEXT_EPISODE_WITHIN_MS = 6000;     // the next one often starts by itself on every device
  const NEAR_THE_END = { part: 0.15, seconds: 10 * 60 };
  const ARRIVES_WITHIN_MS = 60 * 1000;     // a sign-in page may come in between

  let seenChoice = 0;        // the last choice this device went along with; null = whatever is on now
  let myChoice = 0;          // the choice this device's movie belongs to; 0 = none
  let myChoiceUrl = "";
  let isStartingHere = false; // "Watch together" was just tapped on this movie's page
  let waitingSince = 0;
  let strayFrom = "";

  // Prime answers some titles at another address than the one that was opened, and a season page
  // plays any of its episodes. What this device was sent to is kept in "justus_followed":
  //   url     the party's movie
  //   landed  the page it led to
  //   played  the first title that started there
  function readFollowed() {
    const sent = readSession("justus_followed");
    return sent && sent.landed && sent.landed === videoKey(location.href) ? sent : null;
  }

  /** Whether this device has only just followed someone here, who knows where the party is. */
  function hasJustFollowed() {
    const sent = readFollowed();
    return Boolean(sent) && Date.now() - sent.at < ARRIVES_WITHIN_MS;
  }

  function noteArrival() {
    const sent = readSession("justus_followed");
    const here = videoKey(location.href);
    if (!sent || !here) return;
    const landed = sent.landed || (Date.now() - sent.at < ARRIVES_WITHIN_MS ? here : null);
    const played = sent.played || (landed === here && getPrimeTitle()) || null;
    if (landed !== sent.landed || played !== (sent.played || null)) saveSession("justus_followed", { ...sent, landed, played });
  }

  /** Prime can have the same movie under two IDs. If this page doesn't know the other one, it's that. */
  function isSameUnderOtherId(sent) {
    const wanted = titleOf(sent.url);
    if (!wanted || sent.played !== getPrimeTitle()) return false;
    return ![...document.scripts].some((s) => s.textContent.includes(`"gti":"${wanted}"`));
  }

  /** This device's movie, with the episode where the address doesn't say it. "" when there is none. */
  function movieUrl() {
    if (!videoKey(location.href)) return "";
    const title = getPrimeTitle();
    const sent = readFollowed();
    if (sent && (!title || !titleOf(sent.url) || title === titleOf(sent.url) || isSameUnderOtherId(sent))) {
      return titleOf(sent.url) || !title ? sent.url : withTitle(sent.url, title);
    }
    const url = new URL(location.href);
    const youtubeId = url.searchParams.get("v");
    return withTitle(url.origin + url.pathname.replace(/\/ref=.*$/, "") + (youtubeId ? `?v=${youtubeId}` : ""), title);
  }

  /** Prime started another episode than the one this device was sent to: nobody chose that. */
  function isStray() {
    const sent = readFollowed();
    const wanted = sent && titleOf(sent.url);
    const title = getPrimeTitle();
    return Boolean(wanted && title && title !== wanted && title === sent.played);
  }

  const partyMovie = () => pickMovieChooser(otherMembers());

  /** Notices what this device is watching, and opens the party's movie if it should. True when leaving the page. */
  function checkMovie() {
    noteArrival();
    const mine = movieUrl();
    const party = partyMovie();
    if (seenChoice === null) seenChoice = party ? choiceOf(party) : 0;
    if (myChoiceUrl && mine && !isSameVideo(myChoiceUrl, mine)) {
      isSynced = false; // another movie or the next episode: partyTick sees whether anyone is ahead
      stateAsks = 0;
    }
    if (myChoice && !isSameVideo(myChoiceUrl, mine)) myChoice = 0;

    if (mine && party && isSameVideo(party.url, mine)) {
      setMyChoice(Math.max(choiceOf(party), myChoice), mine);
      return false;
    }
    const me = { id: myId, since: partySince, url: mine, seen: seenChoice, chose: myChoice };
    if (movieToFollow(otherMembers(), me)) return follow(party);
    waitingSince = 0;

    if (isStray()) {
      if (strayFrom !== mine && party) showNotice(`${labelOf(party.id)} is watching another episode. Choose it here to watch together`);
      strayFrom = mine;
      return false;
    }
    if (myChoice) setMyChoice(myChoice, mine);
    else if (mine && (isWatching() || isStartingHere)) {
      // Also counting what the others have seen: perhaps nobody is on the last movie any more
      const numbers = otherMembers().flatMap((m) => [choiceOf(m), m.seen || 0]);
      setMyChoice(Math.max(seenChoice, ...numbers) + 1, mine);
    }
    return false;
  }

  function setMyChoice(number, url) {
    isStartingHere = false;
    waitingSince = 0;
    myChoice = number;
    myChoiceUrl = url;
    seenChoice = Math.max(seenChoice, number);
  }

  function isNearTheEnd() {
    const v = findVideoElement();
    if (!v || !isWatching()) return false;
    return v.ended || getCurrentVideoTime() > v.duration - Math.min(NEAR_THE_END.seconds, v.duration * NEAR_THE_END.part);
  }

  function follow(party) {
    if (isNearTheEnd()) {
      if (!waitingSince) {
        waitingSince = Date.now();
        setTimeout(partyTick, NEXT_EPISODE_WITHIN_MS + 50);
      }
      if (Date.now() - waitingSince < NEXT_EPISODE_WITHIN_MS) return false;
    }
    seenChoice = choiceOf(party);
    myChoice = 0;
    openPartyMovie(party);
    return true;
  }

  /** The way back for someone who left the movie. */
  function goToPartyMovie() {
    const party = partyMovie();
    if (!party) return;
    seenChoice = choiceOf(party);
    myChoice = 0;
    openPartyMovie(party);
  }

  function openPartyMovie(party) {
    saveSession("justus_followed", { url: party.url, landed: null, at: Date.now() });
    showNotice(`Opening ${labelOf(party.id)}'s movie`);

    const next = addressOf(party.url);
    if (IS_YOUTUBE_SITE && /(^|\.)youtube\./.test(next.hostname)) next.hostname = location.hostname;
    if (videoKey(party.url).startsWith("prime:")) next.searchParams.set("autoplay", "1"); // open Prime's player
    // Only the part after "#" would change, and the page would stay as it is
    if (next.host + next.pathname + next.search === location.host + location.pathname + location.search) {
      next.searchParams.set("justus", String(Date.now() % 1e6));
    }
    next.hash = partyHash(party.url);
    saveParty();
    openPage(next.toString());
  }
