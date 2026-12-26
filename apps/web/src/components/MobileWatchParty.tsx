"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ServiceButtons } from "@/components/ServiceButtons";
import {
  askExtension,
  isInsideApp,
  isPhoneOrTablet,
  loadSettings,
  makePartyId,
  openSite,
  readPartyId,
  saveSettings,
  serviceUrl,
  type PartySettings,
} from "@/lib/party";

const KEEP_PLACE_MS = 10 * 60 * 1000;
const secondaryButton =
  "min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-semibold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300";
const primaryButton =
  "min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300";

export function MobileWatchParty() {
  const [settings, setSettings] = useState<PartySettings>({ partyId: null, name: "" });
  const [isLoaded, setIsLoaded] = useState(false);
  const [missing, setMissing] = useState<"app" | "extension" | null>(null);
  const [isPasting, setIsPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const [isReplacing, setIsReplacing] = useState(false);
  const [message, setMessage] = useState("");
  const [showLink, setShowLink] = useState(false);
  // Set by the Home button in the player, so the next service brings the others along
  const [place, setPlace] = useState<{ since: number; at: number } | null>(null);

  useEffect(() => {
    const since = Number(new URLSearchParams(window.location.hash.slice(1)).get("since")) || 0;
    if (since) {
      setPlace({ since, at: Date.now() });
      window.history.replaceState(null, "", window.location.pathname);
    }

    setSettings(loadSettings());
    setIsLoaded(true);
    if (isInsideApp()) return;
    askExtension().then((fromExtension) => {
      if (!fromExtension) setMissing(isPhoneOrTablet() ? "app" : "extension");
      else if (fromExtension.partyId) setSettings(fromExtension);
      else saveSettings(loadSettings()); // installed after this browser was set up
    });
  }, []);

  const update = (changes: Partial<PartySettings>) => {
    const next = { ...settings, ...changes };
    setSettings(next);
    saveSettings(next);
  };

  const link = settings.partyId && isLoaded ? `${window.location.origin}/join/${settings.partyId}` : "";

  const shareLink = async (url: string) => {
    setShowLink(true);
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setMessage("Link copied. Send it to the other device and open it there.");
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") setMessage("Copy the link above and open it on the other device.");
    }
  };

  const createParty = () => {
    const partyId = makePartyId();
    update({ partyId });
    setIsReplacing(false);
    setPlace(null);
    setMessage("");
    setShowLink(true);
  };

  const usePastedLink = (e: React.FormEvent) => {
    e.preventDefault();
    const partyId = readPartyId(pasted);
    if (!partyId) {
      setMessage("That isn't a JustUS link. Copy the whole link and paste it again.");
      return;
    }
    update({ partyId });
    setIsPasting(false);
    setPasted("");
    setPlace(null);
    setShowLink(false);
    setMessage("Done. This device is set up.");
  };

  const openService = (url: string) => {
    const since = place && Date.now() - place.at < KEEP_PLACE_MS ? place.since : 0;
    openSite(serviceUrl(url, settings, since));
  };

  const pasteForm = (
    <form onSubmit={usePastedLink} className="space-y-3">
      <label htmlFor="link" className="block text-sm text-slate-300">
        Paste the link from the other device
      </label>
      <input
        id="link"
        value={pasted}
        onChange={(e) => setPasted(e.target.value)}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoFocus
        className="w-full h-12 px-4 rounded-xl bg-black/40 border border-white/20 text-white text-base focus:outline-none focus:ring-2 focus:ring-indigo-400"
      />
      <div className="flex gap-2">
        <button className={primaryButton}>Use this link</button>
        <button type="button" className={secondaryButton} onClick={() => { setIsPasting(false); setMessage(""); }}>
          Cancel
        </button>
      </div>
    </form>
  );

  return (
    <main className="min-h-screen bg-[#090A0F] text-slate-100 px-5 py-8 flex justify-center">
      <div className="w-full max-w-md space-y-6">
        <header className="flex items-center gap-3">
          <img src="/logo.png" alt="" className="w-12 h-12 rounded-xl object-cover border border-white/15" />
          <h1 className="text-2xl font-bold text-white">JustUS</h1>
        </header>

        {missing && (
          <p className="text-sm text-amber-100 bg-amber-500/10 border border-amber-400/30 rounded-xl p-4">
            {missing === "app"
              ? "Open JustUS from its app on this device. In the browser, you can't watch together."
              : "This computer still needs the Chrome extension. "}
            {missing === "extension" && (
              <Link href="/downloads" className="font-semibold underline">
                Get the extension
              </Link>
            )}
          </p>
        )}

        {place && (
          <p className="text-sm text-indigo-100 bg-indigo-500/15 border border-indigo-400/30 rounded-xl p-4">
            Open a movie and everyone comes along.
          </p>
        )}

        <div className="space-y-2">
          <label htmlFor="name" className="block text-sm font-semibold text-slate-300">
            Your name
          </label>
          <input
            id="name"
            value={settings.name}
            onChange={(e) => update({ name: e.target.value.slice(0, 30) })}
            autoComplete="off"
            className="w-full h-12 px-4 rounded-xl bg-[#12141F] border border-white/15 text-white text-base focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>

        <ServiceButtons onOpen={openService} />

        <section className="rounded-2xl bg-[#12141F] border border-white/15 p-5 space-y-4">
          <h2 className="text-base font-bold text-white">{settings.partyId ? "Other devices" : "Set up once"}</h2>

          {isPasting ? (
            pasteForm
          ) : isReplacing ? (
            <>
              <p className="text-sm text-slate-300">
                The old link stops working. You&apos;ll need to open the new one on every device again.
              </p>
              <div className="flex gap-2">
                <button className={primaryButton} onClick={createParty}>Make a new link</button>
                <button className={secondaryButton} onClick={() => setIsReplacing(false)}>Keep this one</button>
              </div>
            </>
          ) : settings.partyId ? (
            <>
              <p className="text-sm text-slate-300">
                Open your link once on each device. Anyone who has it can join you, so only share it with people you know.
              </p>
              {showLink && (
                <input
                  readOnly
                  value={link}
                  aria-label="Your link"
                  onFocus={(e) => e.target.select()}
                  className="w-full h-11 px-3 rounded-xl bg-black/40 border border-white/15 text-slate-200 text-sm"
                />
              )}
              <div className="flex flex-wrap gap-2">
                <button className={primaryButton} onClick={() => shareLink(link)}>Share link</button>
                <button className={secondaryButton} onClick={() => { setIsPasting(true); setMessage(""); }}>I have a link</button>
                <button className={secondaryButton} onClick={() => { setIsReplacing(true); setMessage(""); }}>New link</button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-300">
                Make a link on your first device, then open that link on the others.
              </p>
              <div className="flex flex-wrap gap-2">
                <button className={primaryButton} onClick={createParty}>Make a link</button>
                <button className={secondaryButton} onClick={() => { setIsPasting(true); setMessage(""); }}>I have a link</button>
              </div>
            </>
          )}

          <p role="status" className="text-sm text-indigo-200 empty:hidden">{message}</p>
        </section>
      </div>
    </main>
  );
}
