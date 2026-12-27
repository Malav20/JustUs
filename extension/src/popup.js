// makePartyId and our names come from party-core.js, shared with the party controls.
const SITE = "https://justus.vedoralabs.com";
const $ = (id) => document.getElementById(id);
let partyId = "";

function render(message = "") {
  $("status").textContent = partyId
    ? "This computer is set up. Open a movie and click Watch together."
    : "Set up once: type the code from your other device, or show one here.";
  $("status").hidden = !($("shown-code").hidden && $("enter").hidden); // a popup can't get much taller
  $("message").textContent = message;
}

async function useParty(id) {
  partyId = id;
  await chrome.storage.local.set({ partyId });
}

/** Six digits stand for the party's ID for a few minutes. See apps/web/src/lib/setup-code.ts. */
async function askForCode(body) {
  const res = await fetch(`${SITE}/api/code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!res) throw new Error("Can't reach JustUS. Check your connection and try again.");
  const answer = await res.json().catch(() => null);
  if (res.ok && answer) return answer;
  if (res.status === 404 && answer) throw new Error("That code is wrong or has expired. Check it, or get a new one on the other device.");
  if (res.status === 429) throw new Error("That was too many tries. Wait ten minutes and try again.");
  throw new Error("Codes don't work right now. Try again in a moment.");
}

async function showCode() {
  $("enter").hidden = true;
  $("shown-code").hidden = true;
  render("Getting a code…");
  try {
    if (!partyId) await useParty(makePartyId());
    const { code, lifetime } = await askForCode({ partyId });
    $("shown-code").textContent = `${code.slice(0, 3)} ${code.slice(3)}`;
    $("shown-code").hidden = false;
    render(`On the other device, open JustUS, tap Enter a code and type this. It works for ${lifetime / 60} minutes.`);
  } catch (err) {
    render(err.message);
  }
}

let isConnecting = false;
async function connect() {
  const code = $("code").value;
  if (isConnecting) return;
  if (code.length !== 6) { render("The code has six digits."); return; }
  isConnecting = true;
  render("Connecting…");
  try {
    await useParty((await askForCode({ code })).partyId);
    $("enter").hidden = true;
    render("Done! This computer is ready for movie night 🍿");
  } catch (err) {
    render(err.message);
  }
  isConnecting = false;
}

const nameButtons = OUR_NAMES.map((ours) => {
  const button = document.createElement("button");
  const emoji = document.createElement("span");
  emoji.textContent = ours.emoji;
  emoji.setAttribute("aria-hidden", "true");
  button.append(emoji, ours.name);
  button.addEventListener("click", () => {
    $("name").value = ours.name;
    saveName();
  });
  return button;
});
$("names").append(...nameButtons);

function showPickedName() {
  const picked = findOurName($("name").value);
  nameButtons.forEach((button, i) => button.setAttribute("aria-pressed", String(OUR_NAMES[i] === picked)));
}

function saveName() {
  chrome.storage.local.set({ name: $("name").value.trim() });
  showPickedName();
}

$("name").addEventListener("input", saveName);
$("show").addEventListener("click", showCode);
$("have").addEventListener("click", () => {
  $("shown-code").hidden = true;
  $("enter").hidden = false;
  $("code").value = "";
  $("code").focus();
  render();
});
$("code").addEventListener("input", () => {
  $("code").value = $("code").value.replace(/\D/g, "").slice(0, 6);
  if ($("code").value.length === 6) connect();
});
$("enter").addEventListener("submit", (event) => {
  event.preventDefault();
  connect();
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
  showPickedName();
  render();
});
