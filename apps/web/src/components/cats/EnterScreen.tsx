"use client";

import Link from "next/link";
import { NamePicker } from "@/components/NamePicker";

interface EnterProps {
  name: string;
  onName: (name: string) => void;
  hasParty: boolean;
  isMicOn: boolean;
  isCamOn: boolean;
  onMic: (isOn: boolean) => void;
  onCam: (isOn: boolean) => void;
  onEnter: (withCall: boolean) => void;
}

const big = "min-h-[56px] w-full rounded-full px-6 text-lg font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300";

/** Before you go in: who you are, and whether the others see and hear you. */
export function EnterScreen({ name, onName, hasParty, isMicOn, isCamOn, onMic, onCam, onEnter }: EnterProps) {
  const toggle = (label: string, icon: string, isOn: boolean, change: (isOn: boolean) => void) => (
    <button type="button" aria-pressed={isOn} onClick={() => change(!isOn)} className={`flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl px-3 text-[15px] font-semibold ${isOn ? "bg-emerald-600 text-white" : "bg-white/10 text-slate-300"}`}>
      <span aria-hidden="true">{icon}</span>
      {label} {isOn ? "on" : "off"}
    </button>
  );
  return (
    <div className="absolute inset-0 grid place-items-center overflow-y-auto bg-slate-950/35 p-4">
      <div className="w-full max-w-md space-y-5 rounded-3xl bg-slate-900/85 p-6 text-white shadow-2xl backdrop-blur-md">
        <header className="text-center">
          <h1 className="text-3xl font-black tracking-tight">Paw Island</h1>
          <p className="mt-1 text-base text-slate-300">A small island for the two of you</p>
        </header>
        <NamePicker name={name} onChange={onName} />
        {hasParty ? (
          <>
            <div className="flex gap-3">
              {toggle("Camera", "📷", isCamOn, onCam)}
              {toggle("Mic", "🎙️", isMicOn, onMic)}
            </div>
            <button type="button" disabled={!name.trim()} onClick={() => onEnter(true)} className={`${big} bg-amber-400 text-slate-900 hover:bg-amber-300 disabled:opacity-50`}>Enter the island</button>
            <button type="button" onClick={() => onEnter(false)} className="min-h-[44px] w-full text-[15px] font-semibold text-slate-300 underline">Play alone for now</button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => onEnter(false)} className={`${big} bg-amber-400 text-slate-900 hover:bg-amber-300`}>Play alone</button>
            <p className="text-center text-[15px] text-slate-300">
              To play together, connect your devices once: <Link href="/mobile" className="font-semibold text-white underline">show or enter a code</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
