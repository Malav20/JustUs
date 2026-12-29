"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { callForAddress, callFromAddress, forgetCall, startCall } from "@/call/my-call";
import { CallCard } from "@/components/call/CallCard";
import { NamePicker } from "@/components/NamePicker";
import { ServiceButtons } from "@/components/ServiceButtons";
import { EnterCode, ShowCode, primaryButton, secondaryButton } from "@/components/SetupCode";
import {
  askExtension,
  isInsideApp,
  isPhoneOrTablet,
  loadSettings,
  makePartyId,
  openSite,
  saveSettings,
  serviceUrl,
  withEmoji,
  type PartySettings,
} from "@/lib/party";

const KEEP_PLACE_MS = 10 * 60 * 1000;

export function MobileWatchParty() {
  const [settings, setSettings] = useState<PartySettings>({ partyId: null, name: "" });
  const [missing, setMissing] = useState<"app" | "extension" | null>(null);
  const [step, setStep] = useState<"show" | "enter" | "reset" | null>(null);
  const [message, setMessage] = useState("");
  // Set by the Home button in the player, so the next service brings the others along
  const [place, setPlace] = useState<{ since: number; at: number } | null>(null);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const since = Number(hash.get("since")) || 0;
    if (since) setPlace({ since, at: Date.now() });
    // Back from a movie: the call goes on here, or stays off if it was ended there
    const talk = callFromAddress(hash);
    if (hash.has("talk")) forgetCall();
    if (since || hash.has("talk")) window.history.replaceState(null, "", window.location.pathname + window.location.search);

    const saved = loadSettings();
    setSettings(saved);
    if (talk && saved.partyId) startCall(saved, talk);
    if (isInsideApp()) return;
    askExtension().then((fromExtension) => {
      if (talk && !saved.partyId && fromExtension?.partyId) startCall(fromExtension, talk);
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

  const goTo = (next: typeof step) => {
    setMessage("");
    setStep(next);
  };

  const showCode = () => {
    if (!settings.partyId) update({ partyId: makePartyId() });
    goTo("show");
  };

  const joinParty = (partyId: string) => {
    update({ partyId });
    setPlace(null);
    setStep(null);
    setMessage("Done! This device is ready for movies, games and calls 🍿");
  };

  const startOver = () => {
    update({ partyId: makePartyId() });
    setPlace(null);
    goTo("show");
  };

  const openService = (url: string) => {
    const since = place && Date.now() - place.at < KEEP_PLACE_MS ? place.since : 0;
    openSite(serviceUrl(url, settings, since, callForAddress()));
  };

  return (
    <main className="min-h-screen bg-[#090A0F] text-slate-100 px-5 py-8 flex justify-center">
      <div className="w-full max-w-md space-y-6">
        <header className="flex items-center gap-3">
          <img src="/logo.png" alt="" className="w-12 h-12 rounded-xl object-cover border border-white/15" />
          <div>
            <h1 className="text-2xl font-bold text-white">JustUS</h1>
            <p className="text-sm text-slate-300">
              {settings.name.trim()
                ? `Hi ${withEmoji(settings.name)}, what are we doing today?`
                : "Movies, games and calls for 🍓 Strawberry & 🦁 Lion"}
            </p>
          </div>
        </header>

        {missing && (
          <p className="text-sm text-amber-100 bg-amber-500/10 border border-amber-400/30 rounded-xl p-4">
            {missing === "app"
              ? "Calls and games work right here. For movies, open JustUS from its app on this device."
              : "Calls and games work right here. For movies, this computer still needs the Chrome extension. "}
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

        <NamePicker name={settings.name} onChange={(name) => update({ name })} />

        <CallCard settings={settings} />

        <h2 className="pt-2 text-lg font-bold text-white">Watch together</h2>
        <ServiceButtons onOpen={openService} />

        <h2 className="pt-2 text-lg font-bold text-white">Play together</h2>

        {/* Runs in any browser, so it needs neither the extension nor the app */}
        <Link
          href="/cats"
          className="w-full min-h-[84px] flex items-center gap-4 px-5 rounded-2xl bg-gradient-to-r from-emerald-700 to-sky-700 hover:from-emerald-600 hover:to-sky-600 border border-white/15 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300"
        >
          <span aria-hidden="true" className="w-12 h-12 shrink-0 rounded-xl flex items-center justify-center bg-white/20 text-2xl">🐾</span>
          <span>
            <span className="block text-xl font-bold text-white">Paw Island</span>
            <span className="block text-sm text-emerald-50">Explore an island together, as cat or dog</span>
          </span>
        </Link>
        <Link
          href="/drive"
          className="w-full min-h-[84px] flex items-center gap-4 px-5 rounded-2xl bg-gradient-to-r from-slate-700 to-red-800 hover:from-slate-600 hover:to-red-700 border border-white/15 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300"
        >
          <span aria-hidden="true" className="w-12 h-12 shrink-0 rounded-xl flex items-center justify-center bg-white/20 text-2xl">🏁</span>
          <span>
            <span className="block text-xl font-bold text-white">Drive</span>
            <span className="block text-sm text-slate-100">Race each other in a 911 or an M4</span>
          </span>
        </Link>

        <section className="rounded-2xl bg-[#12141F] border border-white/15 p-5 space-y-4">
          <h2 className="text-base font-bold text-white">{settings.partyId ? "Other devices" : "Connect your devices once"}</h2>

          {step === "show" && settings.partyId ? (
            <ShowCode key={settings.partyId} partyId={settings.partyId} onClose={() => goTo(null)} />
          ) : step === "enter" ? (
            <EnterCode onFound={joinParty} onCancel={() => goTo(null)} />
          ) : step === "reset" ? (
            <>
              <p className="text-sm text-slate-300">
                The other devices can&apos;t join this one any more, until you type a new code on each of them.
              </p>
              <div className="flex flex-wrap gap-2">
                <button className={primaryButton} onClick={startOver}>Disconnect them</button>
                <button className={secondaryButton} onClick={() => goTo(null)}>Keep them</button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-300">
                {settings.partyId
                  ? "To add a device, show a code here and type it there. Each device needs this only once 🍓🦁"
                  : "Show a code on your first device, then type it on the others. After that you can call, watch and play together."}
              </p>
              <div className="flex flex-wrap gap-2">
                <button className={primaryButton} onClick={showCode}>Show a code</button>
                <button className={secondaryButton} onClick={() => goTo("enter")}>Enter a code</button>
                {settings.partyId && (
                  <button className={secondaryButton} onClick={() => goTo("reset")}>Disconnect others</button>
                )}
              </div>
            </>
          )}

          <p role="status" className="text-sm text-indigo-200 empty:hidden">{message}</p>
        </section>
      </div>
    </main>
  );
}
