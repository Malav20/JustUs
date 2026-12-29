"use client";

import Link from "next/link";
import { NamePicker } from "@/components/NamePicker";
import { AnimalPicker } from "./AnimalPicker";
import { beside } from "./beside";

interface EnterProps {
  name: string;
  onName: (name: string) => void;
  coat: string;
  onCoat: (coat: string) => void;
  hasParty: boolean;
  isMicOn: boolean;
  isCamOn: boolean;
  onMic: (isOn: boolean) => void;
  onCam: (isOn: boolean) => void;
  onEnter: (withCall: boolean) => void;
}

const big = "min-h-[56px] phone:min-h-[48px] w-full rounded-full px-6 text-lg font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300";

/** Before you go in: who and which animal you are, and whether the others see and hear you. */
export function EnterScreen({ name, onName, coat, onCoat, hasParty, isMicOn, isCamOn, onMic, onCam, onEnter }: EnterProps) {
  const toggle = (label: string, icon: string, isOn: boolean, change: (isOn: boolean) => void) => (
    <button type="button" aria-label={`${label} ${isOn ? "on" : "off"}`} aria-pressed={isOn} onClick={() => change(!isOn)} className={`flex min-h-[52px] phone:min-h-[48px] phone:min-w-[48px] flex-1 items-center justify-center gap-2 rounded-2xl px-3 text-[15px] font-semibold ${isOn ? "bg-emerald-600 text-white" : "bg-white/10 text-slate-300"}`}>
      <span aria-hidden="true">{icon}</span>
      <span className="phone:hidden">{label} {isOn ? "on" : "off"}</span>
    </button>
  );
  return (
    <div className={`${beside} landscape:pl-[4.5rem] phone:pl-[max(0.75rem,env(safe-area-inset-left))]`}>
      <div className="pointer-events-auto flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-3xl bg-slate-900/85 text-white shadow-2xl backdrop-blur-md phone:max-w-[54vw] phone:[zoom:0.8]">
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-5 pb-3 phone:p-4 phone:pb-2">
        <header className="text-center phone:hidden">
          <h1 className="text-3xl font-black tracking-tight">Paw Island</h1>
        </header>
        <section className="phone:[&_button]:min-h-[3.25rem] phone:[&_input]:h-10">
          <h2 className="mb-1.5 text-[15px] font-bold">Who are you?</h2>
          <NamePicker name={name} onChange={onName} />
        </section>
        <section className="phone:[&_button]:min-h-[3.25rem] phone:[&_input]:h-10">
          <h2 className="mb-1.5 text-[15px] font-bold">Which animal do you want to be?</h2>
          <AnimalPicker coat={coat} onCoat={onCoat} />
        </section>
        </div>
        {/* Always in view, however little fits above it */}
        <div className="space-y-3 p-5 pt-2 phone:p-4 phone:pt-2 phone:flex phone:items-center phone:gap-2 phone:space-y-0">
        {hasParty ? (
          <>
            <div className="flex gap-3 phone:shrink-0 phone:gap-2">
              {toggle("Camera", "📷", isCamOn, onCam)}
              {toggle("Mic", "🎙️", isMicOn, onMic)}
            </div>
            <button type="button" disabled={!name.trim()} onClick={() => onEnter(true)} className={`${big} bg-amber-400 text-slate-900 hover:bg-amber-300 disabled:opacity-50`}>Enter the island</button>
            <button type="button" onClick={() => onEnter(false)} className="min-h-[44px] w-full text-[15px] font-semibold text-slate-300 underline phone:w-auto phone:shrink-0 phone:px-1 phone:text-sm">Play alone<span className="phone:hidden"> for now</span></button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => onEnter(false)} className={`${big} bg-amber-400 text-slate-900 hover:bg-amber-300`}>Play alone</button>
            <p className="text-center text-[15px] text-slate-300 phone:text-left phone:text-xs">
              To play together, connect your devices once: <Link href="/mobile" className="font-semibold text-white underline">show or enter a code</Link>
            </p>
          </>
        )}
        <p className="text-center phone:shrink-0"><Link href="/cats/credits" className="inline-flex min-h-[44px] items-center text-[15px] text-slate-300 underline phone:px-1 phone:text-xs">Credits</Link></p>
        </div>
      </div>
    </div>
  );
}
