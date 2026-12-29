"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { CarChoice } from "@/drive/engine";
import { PLACES, type PlaceId } from "@/drive/rules/starts";
import type { Help } from "@/drive/physics/car";
import type { ViewId } from "@/drive/view/cameras";
import { CarPicker } from "./CarPicker";
import { Credits } from "./Credits";
import type { MySettings, Steering } from "./saved";

interface MenuProps {
  settings: MySettings;
  onSettings: (settings: MySettings) => void;
  choice: CarChoice;
  onChoice: (choice: CarChoice) => void;
  isTouch: boolean;
  callVolume: number | null;
  onCallVolume: (volume: number) => void;
  onPlace: (place: PlaceId) => void;
  onReset: () => void;
  onClose: () => void;
}

const HELPS: Record<Help, string> = {
  easy: "The systems keep the car straight. Good for getting to know it.",
  sport: "The car may slide a little before the systems step in.",
  off: "No ABS, no stability control. All up to you.",
};

export function Menu({ settings, onSettings, choice, onChoice, isTouch, callVolume, onCallVolume, onPlace, onReset, onClose }: MenuProps) {
  const set = (changes: Partial<MySettings>) => onSettings({ ...settings, ...changes });
  return (
    <div className="absolute inset-0 grid place-items-center bg-black/35 p-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-label="Menu" className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b0d12]/[0.92] text-white shadow-2xl backdrop-blur-md">
        <header className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-2.5 phone:px-3 phone:py-1.5">
          <h2 className="text-xl font-black">Menu</h2>
          <div className="flex gap-2">
            <Link href="/mobile" onClick={() => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }} className="grid min-h-[44px] place-items-center rounded-xl bg-white/10 px-4 text-[15px] font-semibold hover:bg-white/20">Home</Link>
            <button type="button" onClick={onReset} className="min-h-[44px] rounded-xl bg-white/10 px-4 text-[15px] font-semibold hover:bg-white/20">Back to the road</button>
            <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl bg-white px-5 text-[15px] font-bold text-slate-950 hover:bg-slate-200">Drive on</button>
          </div>
        </header>
        <div data-scrolls className="grid min-h-0 gap-x-8 gap-y-5 overflow-y-auto overscroll-contain p-5 sm:grid-cols-2 phone:p-3">
          <div className="space-y-4">
            <div role="group" aria-label="Go to">
              <p className="mb-1.5 text-sm text-slate-300">Go to</p>
              <div className="grid grid-cols-2 gap-2">
                {PLACES.map(([id, text]) => <button key={id} type="button" onClick={() => onPlace(id)} className="min-h-[44px] flex-1 rounded-xl bg-white/10 px-2 text-[15px] font-semibold hover:bg-white/20">{text}</button>)}
              </div>
              <p className="mt-1.5 text-sm text-slate-400">Or drive there: roads join them all.</p>
            </div>
            <Pick label="Help" value={settings.help} options={[["easy", "Easy"], ["sport", "Sport"], ["off", "Off"]]} onPick={(help) => set({ help })} note={HELPS[settings.help]} />
            <Pick label="Gears" value={settings.isManual ? "manual" : "auto"} options={[["auto", "Automatic"], ["manual", "Manual"]]} onPick={(gears) => set({ isManual: gears === "manual" })} />
            {isTouch && <Pick<Steering> label="Steering" value={settings.steering} options={[["thumb", "Wheel"], ["tilt", "Tilt"]]} onPick={(steering) => set({ steering })} note={settings.steering === "tilt" ? "Hold it the way you like before you drive on: that is straight ahead." : undefined} />}
            <Pick<ViewId> label="View" value={settings.view} options={[["behind", "Behind"], ["near", "Near"], ["bonnet", "Bonnet"], ["inside", "Inside"]]} onPick={(view) => set({ view })} />
            <Volume label="Sound of the cars" value={settings.volume} onChange={(volume) => set({ volume })} />
            {callVolume !== null && <Volume label="Voices in the call" value={callVolume} onChange={onCallVolume} />}
          </div>
          <div className="space-y-5">
            <CarPicker choice={choice} onChoice={onChoice} />
            {!isTouch && <Keys />}
            <Credits />
          </div>
        </div>
      </div>
    </div>
  );
}

function Pick<T extends string>({ label, value, options, onPick, note }: { label: string; value: T; options: [T, string][]; onPick: (value: T) => void; note?: string }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-sm text-slate-300">{label}</p>
      <div className="flex rounded-xl bg-white/10 p-1">
        {options.map(([id, text]) => (
          <button key={id} type="button" aria-pressed={id === value} onClick={() => onPick(id)} className={`min-h-[44px] flex-1 rounded-lg px-2 text-[15px] font-semibold ${id === value ? "bg-white text-slate-950" : "text-slate-200 hover:bg-white/10"}`}>{text}</button>
        ))}
      </div>
      {note && <p className="mt-1.5 text-sm text-slate-400">{note}</p>}
    </div>
  );
}

const Volume = ({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }): ReactNode => (
  <label className="block text-sm text-slate-300">{label}
    <input type="range" min={0} max={1} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 block h-8 w-full accent-white" />
  </label>
);

const KEYS = [["↑ ↓ ← → or W A S D", "Drive"], ["Space", "Handbrake"], ["Q / E", "Gear down / up"], ["C", "Next view"], ["B", "Look back"], ["R", "Back to the road"], ["L", "Mouse pointer: hide / show"], ["T", "Races"], ["M", "Map"], ["H", "Horn"], ["F", "Full screen"]];

export const Keys = () => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
    {KEYS.map(([key, what]) => (
      <div key={key} className="contents"><dt className="font-semibold">{key}</dt><dd className="text-slate-300">{what}</dd></div>
    ))}
  </dl>
);
