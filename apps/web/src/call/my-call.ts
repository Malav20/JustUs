// This device's call. There is one for the whole website, outside of the pages: so it goes on without
// a break when you go from the home page into a game and back. A page that is loaded anew, or the
// controls on a streaming site, join again by themselves with the same microphone and camera.

import { useEffect, useState, useSyncExternalStore } from "react";
import { isInsideApp, isPhoneOrTablet, loadSettings, makePartyId, type PartySettings } from "@/lib/party";
import { Call, type CallState } from "./call.ts";
import { Store } from "./store.ts";

const KEY = "justus_call";
const VOLUME = "justus_island_call_volume"; // from when only the island had one
const RESUME_WITHIN_MS = 2 * 60 * 1000;
const ALONE_LIMIT_MS = 30 * 60 * 1000;

interface Kept { party: PartySettings; isMicOn: boolean; isCamOn: boolean; at: number }

let call: Call | null = null;
let party: PartySettings | null = null;
let tabs: BroadcastChannel | null = null;

const isApple = () => isPhoneOrTablet() && !/Android/.test(navigator.userAgent);

/** In development, ?call=local calls another tab or frame of this browser, without a server. */
const isLocal = () => process.env.NODE_ENV === "development" && new URLSearchParams(window.location.search).has("call");

export function myCall(): Call {
  if (call) return call;
  const local = isLocal();
  call = new Call({
    tokenUrl: "/api/livekit/token",
    isLocal: local,
    loadKit: () => (process.env.NODE_ENV === "development" && local ? import("./local-kit.ts").then(({ localKit }) => localKit) : import("livekit-client")),
    isApple: isApple(),
    isMobile: isPhoneOrTablet(),
  });
  call.aloneLimitMs = ALONE_LIMIT_MS;
  call.voices.setLevel(callVolume());
  call.subscribe(keep);
  window.addEventListener("pagehide", keep);
  setInterval(keep, 20000);
  if (!local && "BroadcastChannel" in window) {
    // Two tabs in one call would hear each other
    tabs = new BroadcastChannel(KEY);
    tabs.onmessage = () => call?.giveAway();
  }
  return call;
}

export const isCalling = (status = call?.read().status) => status !== undefined && status !== "off" && status !== "elsewhere";

/** Starts it, or lets it go on as it is. */
export function startCall(settings: PartySettings, wants: { isMicOn: boolean; isCamOn: boolean }): Call {
  const line = myCall();
  if (!settings.partyId) return line;
  party = settings;
  if (!isCalling()) tabs?.postMessage("taken");
  // Frames of one page share their session, so for tests each gets an ID of its own
  line.join({ partyId: settings.partyId, myId: callerId(), name: settings.name.trim() }, wants);
  return line;
}

/** Takes it back from another tab. */
export function takeCallBack() {
  tabs?.postMessage("taken");
  call?.joinAgain();
}

/** One for each tab, because two tabs are two players. */
let myId = "";
export function callerId(): string {
  if (myId) return myId;
  myId = makePartyId().slice(0, 10);
  if (isLocal()) return myId;
  try {
    const saved = sessionStorage.getItem("justus_tab");
    if (saved) myId = saved;
    else sessionStorage.setItem("justus_tab", myId);
  } catch {}
  return myId;
}

export function callVolume(): number {
  try {
    const saved = JSON.parse(localStorage.getItem(VOLUME) || "1");
    return typeof saved === "number" && saved >= 0 && saved <= 1 ? saved : 1;
  } catch {
    return 1;
  }
}

export function setCallVolume(volume: number) {
  try { localStorage.setItem(VOLUME, JSON.stringify(volume)); } catch {}
  call?.voices.setLevel(volume);
}

const OFF: CallState = { status: "off", people: [], myVideo: null, isMicOn: true, isCamOn: true, needsTap: false, problem: null, hasGivenUp: false };
const nothing = () => () => {};
const off = () => OFF;

/** The call and how it is. There is none while the page is still being put together. */
export function useMyCall(): { call: Call | null; state: CallState; isOn: boolean } {
  const [mine, setMine] = useState<Call | null>(null);
  useEffect(() => setMine(myCall()), []);
  const state = useSyncExternalStore(mine?.subscribe ?? nothing, mine?.read ?? off, off);
  return { call: mine, state, isOn: isCalling(state.status) };
}

// ── keeping it over a page load ─────────────────────────────────────────────
function keep() {
  try {
    if (!party || !call || !isCalling()) return sessionStorage.removeItem(KEY);
    const { isMicOn, isCamOn } = call.read();
    sessionStorage.setItem(KEY, JSON.stringify({ party, isMicOn, isCamOn, at: Date.now() } satisfies Kept));
  } catch {}
}

/** After a page load: joins again if there was a call just before. */
export function resumeCall() {
  if (isCalling()) return;
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) || "null") as Kept | null;
    if (!kept?.party?.partyId || Date.now() - kept.at > RESUME_WITHIN_MS) return;
    const { name } = loadSettings(); // it may have been changed for this page load
    startCall({ ...kept.party, name: name || kept.party.name }, { isMicOn: Boolean(kept.isMicOn), isCamOn: Boolean(kept.isCamOn) });
  } catch {}
}

/** The movie has ended it: a page that comes later must not bring it back. */
export function forgetCall() {
  try { sessionStorage.removeItem(KEY); } catch {}
}

/** What the controls on a streaming site need to go on with the call: part of the address. */
export function callForAddress(): Record<string, string> {
  if (!call || !isCalling()) return {};
  const { isMicOn, isCamOn } = call.read();
  return { talk: "1", mic: isMicOn ? "1" : "0", cam: isCamOn ? "1" : "0" };
}

const STREAMING = /(^|\.)(primevideo|netflix|youtube|amazon)\.[a-z.]+$/;

/**
 * Back from a movie, with the call in the address. Only from there, or where this tab has been in the
 * call before: a link on some other page must never switch on a camera.
 */
export function callFromAddress(hash: URLSearchParams): { isMicOn: boolean; isCamOn: boolean } | null {
  if (hash.get("talk") !== "1") return null;
  let isFromMovie = false;
  try { isFromMovie = sessionStorage.getItem(KEY) !== null || STREAMING.test(new URL(document.referrer).hostname); } catch {}
  return isFromMovie || isInsideApp() ? { isMicOn: hash.get("mic") === "1", isCamOn: hash.get("cam") === "1" } : null;
}

// ── who else is on the call ─────────────────────────────────────────────────
/** The names of those who wait in the call, while this device isn't in it. */
export const waiting = new Store<{ names: string[] }>({ names: [] });

export async function lookWhoWaits(partyId: string) {
  if (isLocal()) return;
  try {
    const answer = await fetch("/api/livekit/people", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ roomName: partyId }) });
    const names = answer.ok ? (await answer.json()).names : [];
    waiting.show({ names: Array.isArray(names) ? names.map(String) : [] });
  } catch {}
}
