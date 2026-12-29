"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { startCall, useMyCall } from "@/call/my-call";
import { lastParty } from "@/components/cats/saved";
import { askExtension, loadSettings, type PartySettings } from "@/lib/party";
import { useWhoWaits, whoIs } from "./CallCard";

const look = "px-6 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-emerald-600/20 transition-all flex items-center gap-2";

/** On the first page: starts the call right there, or leads to the code that connects two devices. */
export function CallButton() {
  const { call, isOn } = useMyCall();
  const [settings, setSettings] = useState<PartySettings>({ partyId: null, name: "" });
  const names = useWhoWaits(settings.partyId, isOn);
  useEffect(() => {
    const saved = loadSettings();
    // On a computer, the party can be known to the extension only
    if (saved.partyId) setSettings(saved);
    else askExtension().then((known) => setSettings(known?.partyId ? known : { ...lastParty(), ...(saved.name && { name: saved.name }) }));
  }, []);

  if (!settings.partyId) return <Link href="/mobile" className={look}><span>📞</span><span>Call Each Other</span></Link>;
  if (isOn) return <button type="button" onClick={() => call!.leave()} className={look}><span>📞</span><span>End the Call</span></button>;
  return (
    <button type="button" onClick={() => startCall(settings, { isMicOn: true, isCamOn: true })} className={look}>
      <span>📞</span><span>{names.length ? `${whoIs(names)} on the call. Join` : "Call Each Other"}</span>
    </button>
  );
}
