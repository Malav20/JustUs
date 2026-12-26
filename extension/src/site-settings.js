// Runs on the streaming sites before the page does. The party controls (party-overlay.js) run
// inside the page, where they can't reach the extension's storage, so this hands them the
// party ID and name through the site's own storage.

// Tells the controls to take the party from here only, never from a link on some page.
localStorage.setItem("justus_extension", "1");

// The site may rewrite its address before the controls start.
if (location.hash.includes("justus=")) {
  sessionStorage.setItem("justus_hash", JSON.stringify(location.hash));
}

async function handOver() {
  const { partyId, name } = await chrome.storage.local.get({ partyId: "", name: "" });
  const isSame = (localStorage.getItem("justus_room") || "") === partyId && (localStorage.getItem("justus_username") || "") === name;
  if (isSame) return;
  if (partyId) localStorage.setItem("justus_room", partyId);
  else localStorage.removeItem("justus_room");
  localStorage.setItem("justus_username", name);
  window.dispatchEvent(new Event("justus-settings"));
}

handOver();
chrome.storage.onChanged.addListener(handOver);
