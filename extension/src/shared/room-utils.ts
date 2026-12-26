import { StreamingService } from "./types";

export function inferServiceFromUrl(url: string): StreamingService {
  if (url.includes("netflix.com")) return "netflix";
  if (url.includes("primevideo.com") || url.includes("amazon.")) return "prime";
  if (url.includes("youtube.com") || url.includes("youtu.be")) return "youtube";
  return "generic";
}

/** Two people with one name kick each other out of the call, so unnamed guests get a number. */
export function randomGuestName(): string {
  return `Viewer_${Math.floor(Math.random() * 100000)}`;
}

export function isStreamingUrl(url: string): boolean {
  return (
    url.includes("netflix.com") ||
    url.includes("primevideo.com") ||
    url.includes("amazon.") ||
    url.includes("youtube.com") ||
    url.includes("youtu.be")
  );
}

export function buildPartyNavigateUrl(
  videoUrl: string,
  roomId: string,
  userName: string
): string {
  const base = (videoUrl || "").trim() || "https://www.netflix.com/browse";
  let cleanUrl = base.split("#")[0];
  try {
    const url = new URL(cleanUrl);
    if (url.pathname.includes("/detail/")) url.searchParams.set("autoplay", "1"); // open Prime's player
    cleanUrl = url.toString();
  } catch {}
  return `${cleanUrl}#tp=${encodeURIComponent(roomId)}&user=${encodeURIComponent(userName)}`;
}

export async function fetchRoomById(
  roomId: string,
  apiBase: string
): Promise<{ video_url?: string; service?: string; title?: string } | null> {
  try {
    const res = await fetch(`${apiBase}/api/rooms?id=${encodeURIComponent(roomId)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.room ?? null;
  } catch {
    return null;
  }
}

/** Whether the URL is a page for one title, as opposed to a home or browse page. */
export function isVideoPageUrl(url: string): boolean {
  return ["/watch", "/title/", "/video/", "/detail/"].some((part) => url.includes(part));
}

/**
 * Whether two URLs open the same title. Tracking parameters differ between viewers, so
 * comparing whole URLs reloads people who are already in the right place.
 * Mirrored by isSameVideoUrl in apps/web/party-overlay/modules/sync-channel.js.
 */
export function isSameVideo(urlA: string, urlB: string): boolean {
  const key = (raw: string) => {
    const url = new URL(raw);
    const youtubeId = url.searchParams.get("v");
    if (youtubeId) return `v=${youtubeId}`;
    const primeId = url.pathname.match(/\/detail\/([^/]+)/);
    if (primeId) return `detail=${primeId[1]}`;
    return url.pathname.replace(/\/ref=.*$/, "").replace(/\/$/, "");
  };
  try {
    return key(urlA) === key(urlB);
  } catch {
    return urlA.split("#")[0] === urlB.split("#")[0];
  }
}
