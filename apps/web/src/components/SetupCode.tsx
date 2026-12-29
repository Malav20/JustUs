"use client";

import { useCallback, useEffect, useState } from "react";
import { findParty, requestCode } from "@/lib/party";

export const primaryButton =
  "min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300";
export const secondaryButton =
  "min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-semibold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300";

/** A code for this device's party, to type on another device. onClose: with a button to close it. */
export function ShowCode({ partyId, onClose }: { partyId: string; onClose?: () => void }) {
  const [code, setCode] = useState("");
  const [worksUntil, setWorksUntil] = useState(0);
  const [isExpired, setIsExpired] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setCode("");
    setError("");
    setIsExpired(false);
    try {
      const fresh = await requestCode(partyId);
      setCode(fresh.code);
      setWorksUntil(Date.now() + fresh.lifetime * 1000);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [partyId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!worksUntil) return;
    const timer = setInterval(() => setIsExpired(Date.now() > worksUntil), 1000);
    return () => clearInterval(timer);
  }, [worksUntil]);

  const until = new Date(worksUntil).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const isUsable = Boolean(code) && !isExpired;

  return (
    <div className="space-y-4">
      {!error && !isExpired && (
        <>
          <p className="text-sm text-slate-300">
            On the other device, open JustUS and tap <strong className="text-white">Enter a code</strong>. On the website it is under <strong className="text-white">Call Each Other</strong>. Then type:
          </p>
          <p
            role="status"
            aria-label={code ? `Your code is ${code.split("").join(" ")}` : "Getting a code"}
            className="py-3 text-center text-4xl font-bold tracking-[0.15em] tabular-nums text-white bg-black/40 border border-white/15 rounded-xl"
          >
            {code ? `${code.slice(0, 3)} ${code.slice(3)}` : "··· ···"}
          </p>
          {code && <p className="text-sm text-slate-300">It works until {until}, also for several devices.</p>}
        </>
      )}
      {(error || isExpired) && (
        <p role="alert" className="text-sm text-amber-100">{error || "This code has expired."}</p>
      )}
      <div className="flex gap-2 empty:hidden">
        {!isUsable && (error || isExpired) && <button className={primaryButton} onClick={load}>New code</button>}
        {onClose && <button className={isUsable ? primaryButton : secondaryButton} onClick={onClose}>Done</button>}
      </div>
    </div>
  );
}

/** Takes the code from another device and passes on the party it stands for. */
export function EnterCode({ onFound, onCancel }: { onFound: (partyId: string) => void; onCancel: () => void }) {
  const [code, setCode] = useState("");
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState("");

  const connect = async (digits: string) => {
    if (isChecking) return;
    if (digits.length !== 6) {
      setError("The code has six digits.");
      return;
    }
    setIsChecking(true);
    setError("");
    try {
      onFound(await findParty(digits));
    } catch (err) {
      setError((err as Error).message);
      setIsChecking(false);
    }
  };

  const type = (text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    setError("");
    if (digits.length === 6 && digits !== code) connect(digits);
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        connect(code);
      }}
    >
      <label htmlFor="code" className="block text-sm text-slate-300">
        Type the code from the other device
      </label>
      <input
        id="code"
        value={code}
        onChange={(e) => type(e.target.value)}
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        className="w-full h-14 px-4 rounded-xl bg-black/40 border border-white/20 text-center text-3xl font-bold tracking-[0.2em] tabular-nums text-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
      />
      <p role="alert" className="text-sm text-amber-100 empty:hidden">{error}</p>
      <div className="flex gap-2">
        <button className={primaryButton} disabled={isChecking}>{isChecking ? "Connecting…" : "Connect"}</button>
        <button type="button" className={secondaryButton} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
