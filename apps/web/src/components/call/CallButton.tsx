"use client";

import { useEffect, useRef, useState } from "react";
import { useMyCall } from "@/call/my-call";
import { lastParty } from "@/components/cats/saved";
import { askExtension, loadSettings, saveSettings, type PartySettings } from "@/lib/party";
import { useWhoWaits, whoIs } from "./CallCard";
import { CallDialog } from "./CallDialog";

const look = "px-6 py-3 text-white font-bold text-sm rounded-xl transition-all flex items-center gap-2";
const green = `${look} bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-lg shadow-emerald-600/20`;

/** On the first page: opens the window to connect the devices and to call. During the call it ends it. */
export function CallButton() {
  const { call, state, isOn } = useMyCall();
  const [settings, setSettings] = useState<PartySettings | null>(null);
  const latest = useRef(settings); // a code is looked up for a moment, and the name may change meanwhile
  latest.current = settings;
  const [isOpen, setIsOpen] = useState(false);
  const names = useWhoWaits(settings?.partyId ?? null, isOn);
  const isTogether = isOn && state.people.length > 0;
  useEffect(() => {
    const saved = loadSettings();
    // On a computer, the party can be known to the extension only
    if (saved.partyId) setSettings(saved);
    else askExtension().then((known) => setSettings(known?.partyId ? known : { ...lastParty(), ...(saved.name && { name: saved.name }) }));
  }, []);
  useEffect(() => { if (isTogether) setIsOpen(false); }, [isTogether]);

  const change = (changes: Partial<PartySettings>) => {
    const next = { partyId: null, name: "", ...latest.current, ...changes };
    latest.current = next;
    setSettings(next);
    saveSettings(next);
  };

  return (
    <>
      {isOn ? (
        <>
          <button type="button" onClick={() => call!.leave()} className={green}><span>📞</span><span>End the Call</span></button>
          {!isTogether && settings?.partyId && (
            <button type="button" onClick={() => setIsOpen(true)} className={`${look} border border-emerald-400/40 bg-emerald-500/10 hover:bg-emerald-500/20`}><span>🔢</span><span>Show a Code</span></button>
          )}
        </>
      ) : (
        <button type="button" onClick={() => setIsOpen(true)} className={green}>
          <span>📞</span><span>{names.length ? `${whoIs(names)} on the call. Join` : "Call Each Other"}</span>
        </button>
      )}
      {isOpen && <CallDialog key={settings ? "known" : "looking"} settings={settings} names={names} isOn={isOn} onChange={change} onClose={() => setIsOpen(false)} />}
    </>
  );
}
