"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ServiceButtons } from "@/components/ServiceButtons";
import {
  askExtension,
  isInsideApp,
  isPhoneOrTablet,
  loadSettings,
  openSite,
  readPartyId,
  saveSettings,
  serviceUrl,
} from "@/lib/party";

type Device = "checking" | "ready" | "phone" | "needs-extension";

const mainButton =
  "w-full min-h-[48px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-base font-semibold text-white transition-colors flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300";

export default function JoinPage({ params }: { params: { roomId: string } }) {
  const partyId = readPartyId(params?.roomId);
  const [device, setDevice] = useState<Device>("checking");
  const [name, setName] = useState("");
  const [isDone, setIsDone] = useState(false);
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    setName(loadSettings().name);
    if (isInsideApp()) {
      setDevice("ready");
      return;
    }
    const check = () =>
      askExtension().then((settings) => {
        if (settings) {
          setName((current) => current || settings.name);
          setDevice("ready");
        } else {
          setDevice(isPhoneOrTablet() ? "phone" : "needs-extension");
        }
      });
    check();
    // Back from the downloads page with the extension installed
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, []);

  const setUp = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings({ partyId, name: name.trim() });
    setIsDone(true);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setIsCopied(true);
    } catch {}
  };

  let title = "Watch together";
  let body: React.ReactNode = null;

  if (!partyId) {
    title = "This link doesn't work";
    body = <p>It is old or incomplete. Ask for a new one, and copy the whole link.</p>;
  } else if (isDone) {
    title = "You're set up";
    body = (
      <>
        <p>Open a movie and tap <strong className="text-white">Watch together</strong>, or <strong className="text-white">Join</strong> if someone has already started.</p>
        <ServiceButtons onOpen={(url) => openSite(serviceUrl(url, { partyId, name: name.trim() }))} />
      </>
    );
  } else if (device === "ready") {
    body = (
      <form onSubmit={setUp} className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="name" className="block text-sm font-semibold text-slate-300">Your name</label>
          <input
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 30))}
            autoComplete="off"
            className="w-full h-12 px-4 rounded-xl bg-black/40 border border-white/20 text-white text-base focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        <button className={mainButton}>Set up this device</button>
      </form>
    );
  } else if (device === "phone") {
    body = (
      <>
        <p>Copy this link, open the JustUS app, tap <strong className="text-white">I have a link</strong> and paste it there.</p>
        <button className={mainButton} onClick={copyLink}>{isCopied ? "Copied" : "Copy link"}</button>
        <Link href="/downloads" className="block text-center text-sm underline">Get the app</Link>
      </>
    );
  } else if (device === "needs-extension") {
    body = (
      <>
        <p>This computer needs the JustUS extension for Chrome first. Install it, then open this link again.</p>
        <Link href="/downloads" className={mainButton}>Get the extension</Link>
      </>
    );
  }

  return (
    <main className="min-h-screen bg-[#090A0F] text-slate-300 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-[#12141F] border border-white/15 rounded-2xl p-7 space-y-5 text-base leading-relaxed">
        <img src="/logo.png" alt="JustUS" className="w-14 h-14 rounded-2xl object-cover border border-white/15" />
        <h1 className="text-2xl font-bold text-white">{title}</h1>
        {body}
      </div>
    </main>
  );
}
