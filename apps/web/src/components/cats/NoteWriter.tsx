"use client";

import { useState } from "react";
import { NOTE_LENGTH, type NoteValue } from "@/game/rules/records";

const KINDS: { kind: NoteValue["kind"]; icon: string; name: string }[] = [
  { kind: "letter", icon: "💌", name: "Letter" },
  { kind: "rose", icon: "🌹", name: "Rose" },
  { kind: "tulip", icon: "🌷", name: "Tulip" },
  { kind: "heart", icon: "❤️", name: "Heart" },
];

/** Writes a note that stays on the island, right where you stand. */
export function NoteWriter({ onLeave, onClose }: { onLeave: (kind: NoteValue["kind"], text: string) => void; onClose: () => void }) {
  const [kind, setKind] = useState<NoteValue["kind"]>("letter");
  const [text, setText] = useState("");
  const isReady = kind !== "letter" || text.trim().length > 0;
  return (
    <div className="absolute inset-0 grid place-items-center overflow-y-auto bg-slate-950/45 p-4" onPointerDown={onClose}>
      <form
        role="dialog"
        aria-label="Leave a note"
        onPointerDown={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); if (isReady) onLeave(kind, text); }}
        className="w-full max-w-lg space-y-4 rounded-2xl bg-[#fbf1da] p-6 text-[#4a3826] shadow-2xl"
      >
        <h2 className="text-xl font-bold">Leave something here</h2>
        <div role="group" aria-label="What to leave" className="grid grid-cols-4 gap-2">
          {KINDS.map((k) => (
            <button key={k.kind} type="button" aria-pressed={kind === k.kind} onClick={() => setKind(k.kind)} className={`min-h-[4.5rem] rounded-xl text-sm font-semibold ${kind === k.kind ? "bg-[#c9762b] text-white" : "bg-[#f0dfba]"}`}>
              <span aria-hidden="true" className="block text-2xl">{k.icon}</span>
              {k.name}
            </button>
          ))}
        </div>
        <label className="block text-sm font-semibold">
          {kind === "letter" ? "Your words" : "A few words, if you like"}
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, NOTE_LENGTH))}
            onKeyDown={(e) => e.stopPropagation()}
            rows={4}
            className="mt-1 w-full select-text rounded-xl border border-[#dcc38e] bg-white/70 p-3 font-serif text-[17px] font-normal leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#c9762b]"
          />
        </label>
        <div className="flex items-center justify-between">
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
