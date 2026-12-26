import { CONFIG } from "../shared/constants";
import { inferServiceFromUrl, randomGuestName } from "../shared/room-utils";
import { ExtensionMessage, RoomSession } from "../shared/types";

const EMPTY_SESSION: RoomSession = {
  roomId: "",
  userName: "",
  isHost: false,
  service: "generic",
  status: "idle",
  createdAt: 0,
};

// State cache
let currentSession: RoomSession = EMPTY_SESSION;

// Chrome stops this worker when idle and starts it again for the next message, so
// everything that uses the session has to wait until it is loaded back.
const sessionLoaded = chrome.storage.local.get(["justus_session"]).then((result) => {
  if (result.justus_session) {
    currentSession = result.justus_session;
    updateBadge();
  }
});

function saveSession(session: RoomSession) {
  currentSession = session;
  chrome.storage.local.set({ justus_session: session });
  updateBadge();
}

function endSession(roomIdToDelete?: string) {
  if (roomIdToDelete) {
    fetch(`${CONFIG.WEB_API_URL}/api/rooms?id=${encodeURIComponent(roomIdToDelete)}`, {
      method: "DELETE",
    }).catch((err) => console.log("[JustUs SW] DB delete note:", err));
  }
  currentSession = EMPTY_SESSION;
  chrome.storage.local.remove(["justus_session"]);
  updateBadge();
}

function updateBadge() {
  if (currentSession.status === "connected") {
    chrome.action.setBadgeText({ text: "LIVE" });
    chrome.action.setBadgeBackgroundColor({ color: "#10B981" }); // Emerald
  } else if (currentSession.status === "connecting") {
    chrome.action.setBadgeText({ text: "..." });
    chrome.action.setBadgeBackgroundColor({ color: "#6366F1" }); // Indigo
  } else {
    chrome.action.setBadgeText({ text: "" });
  }
}

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function sendToTab(tabId: number, message: object) {
  // Fails while the page is loading; the content script then picks the session up itself
  chrome.tabs.sendMessage(tabId, message).catch(() => {});
}

// Runtime message listener
chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  if (message.type === "GET_STATUS") {
    sessionLoaded.then(() => sendResponse({ session: currentSession, tabId: sender.tab?.id }));
    return true;
  }

  if (message.type === "GET_LIVEKIT_TOKEN") {
    const { roomName, identity, isHost } = message.payload;
    fetch(`${CONFIG.WEB_API_URL}/api/livekit/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomName,
        identity,
        name: identity,
        isHost: Boolean(isHost),
      }),
    })
      .then((res) => res.json())
      .then((data) => {
        sendResponse({ success: true, token: data.token, wsUrl: data.wsUrl || CONFIG.LIVEKIT_WS_URL });
      })
      .catch((err) => {
        console.warn("[JustUs SW] Token API fetch failed:", err);
        sendResponse({ success: false, error: err.message });
      });
    return true; // Keep channel open for async response
  }

  if (message.type === "JOIN_ROOM") {
    sessionLoaded.then(async () => {
      // Sent by a page that already runs the party, or by the popup for the tab in front
      const tab = sender.tab ?? (await getActiveTab());
      const { roomId, userName, isHost, service, videoUrl } = message.payload;
      const isSameRoom = roomId === currentSession.roomId;
      saveSession({
        roomId,
        userName: userName || "User",
        isHost: Boolean(isHost),
        service: service || inferServiceFromUrl(videoUrl || tab?.url || ""),
        videoUrl: videoUrl || (isSameRoom ? currentSession.videoUrl : undefined),
        status: "connecting",
        createdAt: Date.now(),
        tabId: tab?.id,
      });

      // A guest's tab is about to open the host's video, and starts the party from there
      if (!sender.tab && isHost && tab?.id) {
        sendToTab(tab.id, { type: "START_PARTY", session: currentSession });
      }
      sendResponse({ success: true, session: currentSession });
    });
    return true;
  }

  if (message.type === "LEAVE_ROOM") {
    sessionLoaded.then(async () => {
      const { roomId, tabId } = currentSession;
      endSession(currentSession.isHost && roomId ? roomId : undefined);

      const partyTabId = tabId ?? (await getActiveTab())?.id;
      if (partyTabId) sendToTab(partyTabId, { type: "STOP_PARTY" });
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.type === "SET_STATUS") {
    sessionLoaded.then(() => {
      // A page that is shutting down reports in after the party has ended
      if (currentSession.roomId) saveSession({ ...currentSession, ...message.payload });
      sendResponse({ success: true, session: currentSession });
    });
    return true;
  }
});

// Auto-detect join navigation
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab.url?.includes("#tp=")) return;
  await sessionLoaded;
  const params = new URLSearchParams(new URL(tab.url).hash.replace(/^#/, ""));
  const roomId = params.get("tp");
  if (!roomId) return;
  saveSession({
    roomId,
    userName: params.get("user") || randomGuestName(),
    isHost: false,
    service: inferServiceFromUrl(tab.url),
    videoUrl: tab.url,
    status: "connecting",
    createdAt: Date.now(),
    tabId,
  });
});

// Closing the party's tab ends it, and the host's room with it
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await sessionLoaded;
  if (!currentSession.roomId || currentSession.tabId !== tabId) return;
  endSession(currentSession.isHost ? currentSession.roomId : undefined);
});

console.log("[JustUs Service Worker] Loaded and ready.");
