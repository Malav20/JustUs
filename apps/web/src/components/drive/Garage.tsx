"use client";

import { Camera, CameraOff, Mic, MicOff } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NamePicker } from "@/components/NamePicker";
import type { CarChoice, Drive } from "@/drive/engine";
import { PLACES, type PlaceId } from "@/drive/rules/starts";
import { withEmoji } from "@/lib/party";
import { CarPicker } from "./CarPicker";
import { hasSeenHomeHint, rememberHomeHint } from "./saved";

interface GarageProps {
  drive: Drive;
  name: string;
  onName: (name: string) => void;
  choice: CarChoice;
  onChoice: (choice: CarChoice) => void;
  place: PlaceId;
  onPlace: (place: PlaceId) => void;
  hasParty: boolean;
  /** An iPhone fills the screen only from an icon on its Home Screen. */
  needsIcon: boolean;
  wants: { isMicOn: boolean; isCamOn: boolean };
  onWants: (wants: { isMicOn: boolean; isCamOn: boolean }) => void;
  /** The call is already on: it goes on, whatever you choose. */
  isCalling: boolean;
  onEnter: (withCall: boolean) => void;
}

const big = "min-h-[56px] w-full rounded-xl bg-white px-6 text-lg font-bold text-slate-950 hover:bg-slate-200 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white phone:min-h-[52px]";

/** Before you drive: who you are, your car and its colour, and whether the others see and hear you. */
export function Garage({ drive, name, onName, choice, onChoice, place, onPlace, hasParty, needsIcon, wants, onWants, isCalling, onEnter }: GarageProps) {
  const panel = useRef<HTMLDivElement>(null);
  const [isNaming, setIsNaming] = useState(!name.trim());
  const [hasHint, setHasHint] = useState(false);
  useEffect(() => setHasHint(needsIcon && !hasSeenHomeHint()), [needsIcon]);

  // The car stands in the middle of what the panel leaves free
  useEffect(() => {
    const element = panel.current!;
    const measure = () => {
      const { right, top, width } = element.getBoundingClientRect(), { innerWidth, innerHeight } = window;
      drive.makeRoom(width < innerWidth * 0.75 ? { x: -right / 2 / innerWidth, y: 0 } : { x: 0, y: (innerHeight - top) / 2 / innerHeight });
    };
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    window.addEventListener("resize", measure);
    return () => { watcher.disconnect(); window.removeEventListener("resize", measure); };
  }, [drive]);

  const toggle = (label: string, isOn: boolean, On: typeof Mic, Off: typeof Mic, change: () => void) => (
    <button type="button" aria-label={`${label} ${isOn ? "on" : "off"}`} aria-pressed={isOn} onClick={change} className={`flex min-h-[48px] min-w-[52px] flex-1 items-center justify-center gap-2 rounded-xl border px-3 text-[15px] font-semibold ${isOn ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-50" : "border-white/15 bg-white/5 text-slate-300"}`}>
      {isOn ? <On size={20} aria-hidden="true" /> : <Off size={20} aria-hidden="true" />}
      <span className="phone:hidden">{label} {isOn ? "on" : "off"}</span>
    </button>
  );

  return (
    <div className="pointer-events-none absolute inset-0 flex items-end justify-center p-3 landscape:items-center landscape:justify-start landscape:p-6 phone:p-2 phone:pl-[max(0.5rem,env(safe-area-inset-left))]">
      <div ref={panel} className="pointer-events-auto flex max-h-[62dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b0d12]/85 text-white shadow-2xl backdrop-blur-md landscape:max-h-full landscape:max-w-[25rem] phone:max-w-[50vw]">
        <div data-scrolls className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-5 pb-3 phone:p-3">
          <h1 className="text-2xl font-black tracking-tight phone:hidden">Choose your car</h1>
          {/* On a phone there is no room for both, and without a name nobody can call */}
          <div className="flex flex-col gap-4 phone:gap-3">
          <div className={isNaming ? "phone:order-2" : ""}><CarPicker choice={choice} onChoice={onChoice} isShort /></div>
          <div role="group" aria-label="Where to drive" className={`flex rounded-xl bg-white/10 p-1 ${isNaming ? "phone:order-1" : "phone:-order-1"}`}>
            {PLACES.map(([id, text]) => (
              <button key={id} type="button" aria-pressed={id === place} onClick={() => onPlace(id)} className={`min-h-[44px] flex-1 rounded-lg px-2 text-[15px] font-semibold ${id === place ? "bg-white text-slate-950" : "text-slate-200 hover:bg-white/10"}`}>{text}</button>
            ))}
          </div>
          {isNaming ? <NamePicker name={name} onChange={onName} /> : (
            <p className="flex items-center justify-between text-[15px]">
              <span className="text-slate-300">Driving as <strong className="text-white">{withEmoji(name)}</strong></span>
              <button type="button" onClick={() => setIsNaming(true)} className="min-h-[44px] px-2 font-semibold underline">Change</button>
            </p>
          )}
          </div>
          {hasHint && (
            <p className="flex items-start gap-2 rounded-xl bg-white/10 p-3 text-sm">
              <span className="flex-1">For the whole screen: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>, and open Drive from its icon. Enter your code there once more.</span>
              <button type="button" aria-label="Close" onClick={() => { rememberHomeHint(); setHasHint(false); }} className="-m-1 min-h-[32px] min-w-[32px] text-lg font-bold">×</button>
            </p>
          )}
        </div>
        <div className="space-y-2.5 border-t border-white/10 p-5 pt-3 phone:p-3">
          {hasParty ? (
            <div className="space-y-2.5 phone:flex phone:gap-2 phone:space-y-0">
              <div className="flex gap-2 phone:shrink-0">
                {toggle("Camera", wants.isCamOn, Camera, CameraOff, () => onWants({ ...wants, isCamOn: !wants.isCamOn }))}
                {toggle("Mic", wants.isMicOn, Mic, MicOff, () => onWants({ ...wants, isMicOn: !wants.isMicOn }))}
              </div>
              <button type="button" disabled={!name.trim()} onClick={() => onEnter(true)} className={big}>Drive</button>
            </div>
          ) : <button type="button" onClick={() => onEnter(false)} className={big}>Drive</button>}
          {hasParty ? (
            <button type="button" onClick={() => onEnter(false)} className="min-h-[44px] w-full text-[15px] font-semibold text-slate-300 underline phone:min-h-[36px] phone:text-sm">{isCalling ? "Drive alone, and stay on the call" : "Drive alone, without the call"}</button>
          ) : (
            <p className="text-center text-[15px] text-slate-300 phone:text-sm">To drive together, <Link href="/mobile" className="font-semibold text-white underline">connect your devices with a code</Link>.</p>
          )}
        </div>
      </div>
    </div>
  );
}
