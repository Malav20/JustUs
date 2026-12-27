  // ─────────────────────────────────────────────────────────────────
  // PARTY RULES
  // Plain functions without page or network access: the room ID, which movie a page shows,
  // who picks the movie, and who sets the time. Tested in apps/web/tests, and also loaded on
  // its own by the extension's popup.
  //
  // A member is { id, name, kind, since, url, ready }:
  //   since  when that device entered the party (ms)
  //   url    the page it is on
  //   ready  whether a movie is open in its player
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

  // Tracking parameters differ between viewers, so whole addresses are only compared
  // where there is no movie ID.
  function isSameVideo(url1, url2) {
    const key1 = videoKey(url1);
    const key2 = videoKey(url2);
    if (key1 || key2) return key1 === key2;
    const page = (url) => String(url || "").split(/[?#]/)[0];
    return page(url1) === page(url2);
  }

  function byArrival(a, b) {
    return a.since - b.since || (a.id < b.id ? -1 : 1);
  }

  /** The first to arrive picks the movie, among those who have a movie page open. */
  function pickMovieChooser(members) {
    return members.filter((m) => videoKey(m.url)).sort(byArrival)[0] || null;
  }

  /** Sets the time for everyone: the first to arrive who has the party's movie in the player. */
  function pickLeader(members) {
    const ready = members.filter((m) => m.ready).sort(byArrival);
    const chooser = pickMovieChooser(members);
    return (chooser && ready.find((m) => isSameVideo(m.url, chooser.url))) || ready[0] || null;
  }

  /**
   * The movie this device should open, or null. Nobody follows someone who came later, so
   * the first to arrive can browse for the next movie while the others are still on the last.
   */
  function movieToFollow(members, myId, myUrl) {
    const me = members.find((m) => m.id === myId);
    const chooser = pickMovieChooser(members);
    if (!me || !chooser || byArrival(chooser, me) >= 0) return null;
    return isSameVideo(chooser.url, myUrl) ? null : chooser.url;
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
