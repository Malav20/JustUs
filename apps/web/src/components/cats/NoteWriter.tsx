"use client";

import { useState } from "react";
import { aboveDock, beside, besidePanel } from "./beside";
import { NOTE_LENGTH, type NoteValue } from "@/game/rules/records";

const KINDS: { kind: NoteValue["kind"]; icon: string; name: string }[] = [
  { kind: "letter", icon: "💌", name: "Letter" },
  { kind: "rose", icon: "🌹", name: "Rose" },
  { kind: "tulip", icon: "🌷", name: "Tulip" },
  { kind: "heart", icon: "❤️", name: "Heart" },
];

/** Writes a note that stays on the island, right where you stand. */
export function NoteWriter({ isTouch, onLeave, onClose }: { isTouch: boolean; onLeave: (kind: NoteValue["kind"], text: string) => void; onClose: () => void }) {
  const [kind, setKind] = useState<NoteValue["kind"]>("letter");
  const [text, setText] = useState("");
  const isReady = kind !== "letter" || text.trim().length > 0;
  return (
    <div className={`${beside} ${isTouch ? "" : aboveDock}`}>
      <form
        role="dialog"
        aria-label="Leave a note"
        onSubmit={(e) => { e.preventDefault(); if (isReady) onLeave(kind, text); }}
        className={`${besidePanel} flex flex-col overflow-hidden rounded-2xl bg-[#fbf1da] text-[#4a3826] shadow-2xl`}
      >
        <div className="min-h-0 space-y-4 overflow-y-auto p-6 pb-2 phone:space-y-2.5 phone:p-4 phone:pb-2">
        <h2 className="text-xl font-bold phone:hidden">Leave something here</h2>
        <div role="group" aria-label="What to leave" className="grid grid-cols-4 gap-2">
          {KINDS.map((k) => (
            <button key={k.kind} type="button" aria-pressed={kind === k.kind} onClick={() => setKind(k.kind)} className={`min-h-[4.5rem] rounded-xl text-sm phone:min-h-[2.75rem] font-semibold ${kind === k.kind ? "bg-[#c9762b] text-white" : "bg-[#f0dfba]"}`}>
              <span aria-hidden="true" className="block text-2xl phone:mr-1 phone:inline phone:text-lg">{k.icon}</span>
              {k.name}
            </button>
          ))}
        </div>
        <label className="block text-sm font-semibold">
          {kind === "letter" ? "Your words" : "A few words, if you like"}
          <textarea
            autoFocus={!isTouch} // the keyboard would cover the choice above
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, NOTE_LENGTH))}
            onKeyDown={(e) => e.stopPropagation()}
            rows={4}
            className="mt-1 w-full select-text rounded-xl border border-[#dcc38e] bg-white/70 p-3 font-serif text-[17px] font-normal leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#c9762b]"
          />
        </label>
        </div>
        <div className="flex items-center justify-between px-6 pb-6 pt-2 phone:px-4 phone:pb-4">
          <span className="text-sm">{NOTE_LENGTH - text.length} left</span>
          <span className="flex gap-2">
            <button type="button" onClick={onClose} className="min-h-[48px] rounded-full bg-[#ecd9b0] px-5 font-bold">Not now</button>
            <button type="submit" disabled={!isReady} className="min-h-[48px] rounded-full bg-[#8a5a34] px-6 font-bold text-white disabled:opacity-40">Leave it here</button>
          </span>
        </div>
      </form>
    </div>
  );
}
