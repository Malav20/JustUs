  // ─────────────────────────────────────────────────────────────────
  // PARTY RULES
  // Plain functions without page or network access: the room ID, which movie a page shows,
  // who picks the movie, and who sets the time. Tested in apps/web/tests, and also loaded on
  // its own by the extension's popup.
  //
  // A member is { id, name, kind, since, url, ready }:
  //   since  when that device entered the party (ms)
  //   url    the movie page it is on, or ""; see withTitle() for episodes
  //   ready  whether a movie is open in its player
  //   chose  which choice its movie belongs to, see movie-choice.js
  //   seen   the last choice it went along with
  //   synced whether its player is where the party is
  // ─────────────────────────────────────────────────────────────────

  // The ID is all it takes to join the camera call, so it is long and random.
  // Mirrored in apps/web/src/lib/party.ts.
  const PARTY_ID_LENGTH = 20;
  const PARTY_ID_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";

  function makePartyId() {
    const bytes = crypto.getRandomValues(new Uint8Array(PARTY_ID_LENGTH));
    return Array.from(bytes, (b) => PARTY_ID_CHARS[b % PARTY_ID_CHARS.length]).join("");
  }

  /** The party ID in a pasted link, an address, or the bare ID. Null if there is none. */
  function readPartyId(text) {
    const match = String(text || "").trim().match(/(?:^|\/join\/|[#&]justus=)([a-z0-9]{20})(?![a-z0-9])/i);
    return match ? match[1].toLowerCase() : null;
  }

  // Our names for each other, and who each one watches with. Shown with their emoji everywhere.
  // Mirrored in apps/web/src/lib/party.ts.
  const OUR_NAMES = [
    { name: "Lion", emoji: "🦁", partner: "Strawberry" },
    { name: "Strawberry", emoji: "🍓", partner: "Lion" },
    { name: "Mango", emoji: "🥭", partner: "Cheetah" },
    { name: "Cheetah", emoji: "🐆", partner: "Mango" },
  ];

  function findOurName(name) {
    const wanted = String(name || "").trim().toLowerCase();
    return OUR_NAMES.find((n) => n.name.toLowerCase() === wanted);
  }

  /** "Lion" becomes "🦁 Lion". Any other name stays as it is. */
  function withEmoji(name) {
    const ours = findOurName(name);
    return ours ? `${ours.emoji} ${ours.name}` : name || "";
  }

  /** Who to expect in the party, such as "🍓 Strawberry" for Lion, or "" for any other name. */
  function partnerOf(name) {
    return withEmoji(findOurName(name)?.partner);
  }

  /** Which movie a page address is for, such as "netflix:8001", or null for home and browse pages. */
  function videoKey(rawUrl) {
    let url;
    try { url = new URL(rawUrl); } catch { return null; }
    const host = url.hostname;
    const path = url.pathname;
    if (/(^|\.)netflix\./.test(host)) {
      const id = path.match(/\/watch\/(\d+)/);
      return id && `netflix:${id[1]}`;
    }
    if (/(^|\.)(primevideo|amazon)\./.test(host)) {
      const id = path.match(/\/detail\/([^/]+)/);
      return id && `prime:${id[1]}`;
    }
    if (/(^|\.)youtube\./.test(host)) {
      const id = path === "/watch" ? url.searchParams.get("v") : path.match(/^\/(?:live|shorts)\/([^/]+)/)?.[1];
      return id ? `youtube:${id}` : null;
    }
    if (host === "youtu.be") return path.length > 1 ? `youtube:${path.split("/")[1]}` : null;
    return null;
  }

  // Prime has one address for a whole season. The episode that is playing goes behind it.
  function withTitle(url, title) {
    return url.split("#")[0] + (title ? `#title=${title}` : "");
  }

  function titleOf(url) {
    return String(url || "").match(/#title=([\w.-]+)/)?.[1] || "";
  }

  /** The address that opens exactly this movie or episode, as a URL. */
  function addressOf(url) {
    const address = new URL(url);
    const title = titleOf(url);
    address.hash = "";
    if (title) address.pathname = address.pathname.replace(/\/detail\/.*/, `/detail/${title}`);
    return address;
  }

  // Tracking parameters differ between viewers, so whole addresses are only compared
  // where there is no movie ID.
  function isSameVideo(url1, url2) {
    const title1 = titleOf(url1);
    const title2 = titleOf(url2);
    if (title1 && title2) return title1 === title2;
    const key1 = videoKey(url1);
    const key2 = videoKey(url2);
    if ((title1 && key2 === `prime:${title1}`) || (title2 && key1 === `prime:${title2}`)) return true;
    if (key1 || key2) return key1 === key2;
    const page = (url) => String(url || "").split(/[?#]/)[0];
    return page(url1) === page(url2);
  }

  function byArrival(a, b) {
    return a.since - b.since || (a.id < b.id ? -1 : 1);
  }

  /** Devices with an earlier version don't number their choices. */
  function choiceOf(member) {
    return member.chose ?? (videoKey(member.url) ? 1 : 0);
  }

  /** Whoever has the movie that was opened last. Of several, the first to arrive. */
  function pickMovieChooser(members) {
    const onMovie = members.filter((m) => videoKey(m.url) && choiceOf(m) > 0);
    return onMovie.sort((a, b) => choiceOf(b) - choiceOf(a) || byArrival(a, b))[0] || null;
  }

  /** Sets the time for everyone: the first to arrive who has the party's movie in the player. */
  function pickLeader(members) {
    const ready = members.filter((m) => m.ready).sort(byArrival);
    const chooser = pickMovieChooser(members);
    return (chooser && ready.find((m) => isSameVideo(m.url, chooser.url))) || ready[0] || null;
  }

  /**
   * The movie this device should open, or null. `me` is { id, since, url, chose, seen }, where
   * `seen` is the last choice it went along with.
   */
  function movieToFollow(others, me) {
    const chooser = pickMovieChooser(others);
    if (!chooser || isSameVideo(chooser.url, me.url)) return null;
    if (choiceOf(chooser) > me.seen) return chooser.url;
    // Two people opened a movie at the same moment: the one who was here first wins
    const isTie = me.chose > 0 && me.chose === choiceOf(chooser);
    return isTie && byArrival(chooser, me) < 0 ? chooser.url : null;
  }

  /** Whether another device knows where the party is in this movie. */
  function isSomeoneInPlace(members, myId, myUrl) {
    return members.some((m) => m.id !== myId && m.ready && m.synced !== false && isSameVideo(m.url, myUrl));
  }

  /** Whether someone who came earlier has this movie's page open, so the time is theirs to set. */
  function isSomeoneAhead(members, myId, myUrl) {
    const me = members.find((m) => m.id === myId);
    return Boolean(me) && members.some((m) => byArrival(m, me) < 0 && isSameVideo(m.url, myUrl));
  }

  /** Device clocks differ, so a newcomer always counts as later than everyone already there. */
  function arrivalTime(members, now) {
    return Math.max(now, ...members.map((m) => m.since + 1));
  }

  /** Map of id to a name that tells people apart: "Alex", or "Alex (iPad)" when two share a name. */
  function labelMembers(members) {
    const nameOf = (m) => withEmoji(m.name) || m.kind || "Someone";
    const countBy = (key) => members.reduce((map, m) => map.set(key(m), (map.get(key(m)) || 0) + 1), new Map());
    const withKind = (m) => `${nameOf(m)} (${m.kind || "device"})`;
    const names = countBy(nameOf);
    const kinds = countBy(withKind);
    const seen = new Map();
    const labels = new Map();
    for (const m of [...members].sort(byArrival)) {
      if (names.get(nameOf(m)) === 1) {
        labels.set(m.id, nameOf(m));
        continue;
      }
      const key = withKind(m);
      const nth = (seen.get(key) || 0) + 1;
      seen.set(key, nth);
      labels.set(m.id, kinds.get(key) === 1 ? key : `${nameOf(m)} (${m.kind || "device"} ${nth})`);
    }
    return labels;
  }

  /** Columns, rows and pixel size of the video area for this many people. */
  function tileLayout(count) {
    if (count <= 1) return { columns: 1, rows: 1, width: 264, height: 198 };
    if (count === 2) return { columns: 2, rows: 1, width: 330, height: 165 };
    const columns = count <= 4 ? 2 : 3;
    const rows = Math.ceil(count / columns);
    return { columns, rows, width: 330, height: rows * (columns === 2 ? 124 : 96) };
  }
