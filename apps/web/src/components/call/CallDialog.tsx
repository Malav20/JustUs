"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { startCall } from "@/call/my-call";
import { NamePicker } from "@/components/NamePicker";
import { EnterCode, ShowCode, primaryButton, secondaryButton } from "@/components/SetupCode";
import { makePartyId, type PartySettings } from "@/lib/party";
import { StartButtons, whoIs } from "./CallCard";

type CallDialogProps = {
  /** Null while this device still looks up what it knows. */
  settings: PartySettings | null;
  /** Those who are on the call already. */
  names: string[];
  isOn: boolean;
  onChange: (changes: Partial<PartySettings>) => void;
  onClose: () => void;
};

/** Before the call: connect the devices with a code, then start the call or join it. Opened during a call, it shows a code. */
export function CallDialog({ settings, names, isOn, onChange, onClose }: CallDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<"show" | "enter" | null>(isOn ? "show" : null);
  const [isConnected, setIsConnected] = useState(false);
  const [needsName] = useState(!settings?.name.trim());
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);

  const partyId = settings?.partyId;
  const showCode = () => {
    if (!partyId) onChange({ partyId: makePartyId() });
    setStep("show");
  };
  const start = (isCamOn: boolean) => {
    startCall(settings!, { isMicOn: true, isCamOn });
    if (step !== "show") onClose(); // else the code stays until the other device is here
  };
  const codeButtons = (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={partyId ? secondaryButton : primaryButton} onClick={showCode}>Show a code</button>
      <button type="button" className={secondaryButton} onClick={() => setStep("enter")}>Enter a code</button>
    </div>
  );

  return (
    <dialog
      ref={dialog}
      aria-labelledby="call-title"
      onClose={onClose}
      onClick={(e) => { if (e.target === dialog.current) onClose(); }}
      className="w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-white/15 bg-[#12141F] p-0 text-left text-slate-100 shadow-2xl backdrop:bg-black/70"
    >
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="call-title" className="text-lg font-bold text-white">{names.length ? `${whoIs(names)} on the call` : "Call each other"}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-m-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-300 hover:bg-white/10"><X size={20} aria-hidden="true" /></button>
        </div>

        {!settings ? (
          <p role="status" className="text-sm text-slate-300">One moment…</p>
        ) : step === "enter" ? (
          <EnterCode onFound={(found) => { onChange({ partyId: found }); setIsConnected(true); setStep(null); }} onCancel={() => setStep(null)} />
        ) : (
          <>
            {needsName && !isOn && <NamePicker name={settings.name} onChange={(name) => onChange({ name })} />}

            {step === "show" && partyId ? (
              <>
                <ShowCode partyId={partyId} />
                {isOn && <p role="status" className="text-sm text-emerald-200">You&apos;re on the call. This closes when the other device joins.</p>}
              </>
            ) : !partyId && (
              <>
                <p className="text-sm text-slate-300">First connect your devices: show a code on one and type it on the other. Each device needs this only once 🍓🦁</p>
                {codeButtons}
              </>
            )}

            {partyId && !isOn && (
              <>
                {isConnected && <p role="status" className="text-sm text-emerald-200">Connected! Now you can call each other.</p>}
                <StartButtons isJoin={names.length > 0} onStart={start} />
              </>
            )}

            {partyId && !isOn && step === null && !isConnected && (
              <div className="space-y-3 border-t border-white/10 pt-4">
                <p className="text-sm text-slate-300">Is the other device not connected yet? Show a code here and type it there, or the other way round.</p>
                {codeButtons}
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
