// This device's party settings, and how the pages hand them to the apps and the extension.
// The ID rules and our names mirror party-overlay/modules/party-core.js; apps/web/tests checks that.

const PARTY_ID_LENGTH = 20;
const PARTY_ID_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";

/** The ID is all it takes to join the camera call, so it is long and random. */
export function makePartyId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(PARTY_ID_LENGTH));
  return Array.from(bytes, (b) => PARTY_ID_CHARS[b % PARTY_ID_CHARS.length]).join("");
}

/** The party ID in a pasted link, an address, or the bare ID. Null if there is none. */
export function readPartyId(text: string | null | undefined): string | null {
  const match = String(text || "").trim().match(/(?:^|\/join\/|[#&]justus=)([a-z0-9]{20})(?![a-z0-9])/i);
  return match ? match[1].toLowerCase() : null;
}

/** Our names for each other. Shown with their emoji everywhere. */
export const OUR_NAMES = [
  { name: "Lion", emoji: "🦁" },
  { name: "Strawberry", emoji: "🍓" },
  { name: "Mango", emoji: "🥭" },
  { name: "Cheetah", emoji: "🐆" },
];

export function findOurName(name: string) {
  const wanted = name.trim().toLowerCase();
  return OUR_NAMES.find((n) => n.name.toLowerCase() === wanted);
}

/** "Lion" becomes "🦁 Lion". Any other name stays as it is. */
export function withEmoji(name: string): string {
  const ours = findOurName(name);
  return ours ? `${ours.emoji} ${ours.name}` : name.trim();
}

export interface PartySettings {
  partyId: string | null;
  name: string;
}

export function loadSettings(): PartySettings {
  try {
    return {
      partyId: readPartyId(localStorage.getItem("justus_room")),
      // Earlier versions made up names such as "User_123"
      name: (localStorage.getItem("justus_username") || "").replace(/^(iPad_)?(User|Viewer)_\d+$/, ""),
    };
  } catch {
    return { partyId: null, name: "" };
  }
}

export function saveSettings({ partyId, name }: PartySettings) {
  try {
    if (partyId) localStorage.setItem("justus_room", partyId);
    localStorage.setItem("justus_username", name);
  } catch {}
  // The extension keeps its own copy, for the streaming sites
  window.postMessage({ type: "justus-save", partyId, name }, window.location.origin);
}

/** Resolves to the extension's settings, or null when it is not installed. */
export function askExtension(): Promise<PartySettings | null> {
  return new Promise((resolve) => {
    const finish = (settings: PartySettings | null) => {
      window.removeEventListener("message", onMessage);
      clearTimeout(timer);
      resolve(settings);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window || e.data?.type !== "justus-extension") return;
      finish({ partyId: readPartyId(e.data.partyId), name: String(e.data.name || "") });
    };
    const timer = setTimeout(() => finish(null), 800);
    window.addEventListener("message", onMessage);
    window.postMessage({ type: "justus-hello" }, window.location.origin);
  });
}

type NativeWindow = Window & {
  webkit?: { messageHandlers?: { streamAuth?: { postMessage(message: { url: string }): void } } };
  AndroidStreamAuth?: { loadUrl(url: string): void };
};

export function isInsideApp(): boolean {
  const w = window as NativeWindow;
  return Boolean(w.webkit?.messageHandlers?.streamAuth || w.AndroidStreamAuth?.loadUrl);
}

export function isPhoneOrTablet(): boolean {
  return /iPad|iPhone|iPod|Android/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Opens a streaming site; the apps do this through native code. */
export function openSite(url: string) {
  const w = window as NativeWindow;
  if (w.webkit?.messageHandlers?.streamAuth) w.webkit.messageHandlers.streamAuth.postMessage({ url });
  else if (w.AndroidStreamAuth?.loadUrl) w.AndroidStreamAuth.loadUrl(url);
  else window.location.href = url;
}

export const SERVICES = [
  { id: "prime", name: "Prime Video", url: "https://www.primevideo.com/", color: "#0578FF" },
  { id: "netflix", name: "Netflix", url: "https://www.netflix.com/browse", color: "#E50914" },
  { id: "youtube", name: "YouTube", url: "https://www.youtube.com/", color: "#FF0033" },
];

/** The controls on the streaming site read this from the address and then remove it. */
export function serviceUrl(url: string, { partyId, name }: PartySettings, since = 0): string {
  if (!partyId) return url;
  const hash = new URLSearchParams({ justus: partyId, name });
  if (since) {
    hash.set("join", "1");
    hash.set("since", String(since));
  }
  return `${url}#${hash}`;
}
