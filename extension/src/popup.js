// makePartyId and readPartyId come from party-core.js, shared with the party controls.
const SITE = "https://just-us-web.vercel.app";
const $ = (id) => document.getElementById(id);
let partyId = "";

function render(message = "") {
  $("status").textContent = partyId
    ? "This computer is set up. Open a movie and click Watch together."
    : "Set up once: open the link from your other device, or make one here.";
  $("copy").hidden = !partyId;
  $("make").hidden = Boolean(partyId);
  $("message").textContent = message;
}

async function useParty(id, message) {
  partyId = id;
  await chrome.storage.local.set({ partyId });
  $("paste").hidden = true;
  render(message);
}

async function copyLink() {
  await navigator.clipboard.writeText(`${SITE}/join/${partyId}`);
  render("Link copied. Open it once on each of your other devices.");
}

$("name").addEventListener("input", () => chrome.storage.local.set({ name: $("name").value.trim() }));
$("copy").addEventListener("click", copyLink);
$("make").addEventListener("click", async () => {
  await useParty(makePartyId());
  await copyLink();
});
$("have").addEventListener("click", () => {
  $("paste").hidden = false;
  $("link").focus();
});
$("paste").addEventListener("submit", (event) => {
  event.preventDefault();
  const id = readPartyId($("link").value);
  $("link").value = "";
  if (id) useParty(id, "Done. This computer is set up.");
  else render("That isn't a JustUS link. Copy the whole link and paste it again.");
});
document.querySelectorAll("[data-url]").forEach((button) =>
  button.addEventListener("click", () => {
    chrome.tabs.create({ url: button.dataset.url });
    window.close();
  })
);

chrome.storage.local.get({ partyId: "", name: "" }).then((settings) => {
  partyId = settings.partyId;
  $("name").value = settings.name;
  render();
});
