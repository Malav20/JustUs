// Runs on the JustUS website: lets its home and setup pages read and save this extension's
// settings. The page's side is in apps/web/src/lib/party.ts.
window.addEventListener("message", async (event) => {
  if (event.source !== window || event.origin !== location.origin) return;

  if (event.data?.type === "justus-hello") {
    const { partyId, name } = await chrome.storage.local.get({ partyId: "", name: "" });
    window.postMessage({ type: "justus-extension", partyId, name }, location.origin);
  }

  if (event.data?.type === "justus-save") {
    const settings = { name: String(event.data.name || "").slice(0, 30) };
    if (/^[a-z0-9]{20}$/.test(event.data.partyId)) settings.partyId = event.data.partyId;
    await chrome.storage.local.set(settings);
  }
});
