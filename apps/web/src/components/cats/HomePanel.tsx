"use client";

import { aboveDock, beside, besidePanel } from "./beside";
import type { Home } from "@/game/play/home";
import type { ScreenState } from "@/game/play/stage";
import { FURNITURE } from "@/game/rules/pastimes";
import type { Marks } from "@/game/rules/progress";
import { readRecord } from "@/game/rules/records";

const pill = "min-h-[48px] rounded-full px-5 text-[15px] font-bold shadow-lg backdrop-blur-md";

interface HomePanelProps {
  home: Home;
  screen: ScreenState;
  marks: Marks;
  isTouch: boolean;
  /** The list of furniture. */
  isOpen: boolean;
  onOpen: (isOpen: boolean) => void;
}

/** Shown inside your cottage: what you own, and buttons for the piece you are moving. */
export function HomePanel({ home, screen, marks, isTouch, isOpen, onOpen }: HomePanelProps) {
  const key = (name: string) => !isTouch && <kbd className="ml-1.5 text-xs font-semibold opacity-70">{name}</kbd>;
  const { placing, records } = screen;
  if (placing) {
    return (
      <div className={`absolute left-1/2 flex -translate-x-1/2 items-center gap-2 phone:whitespace-nowrap phone:[zoom:0.8] ${isTouch ? "bottom-[13rem] phone:bottom-5" : "bottom-[5.6rem]"}`}>
        <span className="hidden rounded-full bg-slate-900/60 px-4 py-3 text-[15px] font-semibold text-white sm:inline">{placing.name}</span>
        <button type="button" onClick={() => home.turn()} className={`${pill} bg-white text-slate-900`}>↻ Turn{key("R")}</button>
        <button type="button" onClick={() => home.putDown()} className={`${pill} bg-amber-400 text-slate-900`}>Put it here{key("E")}</button>
        <button type="button" onClick={() => home.putAway()} className={`${pill} bg-slate-900/70 text-white`}>Put away{key("X")}</button>
      </div>
    );
  }
  const owned = FURNITURE.filter((item) => item.isOwned(marks));
  return (
    <>
      <button type="button" onClick={() => onOpen(!isOpen)} className={`absolute left-1/2 -translate-x-1/2 ${pill} bg-slate-900/65 text-white phone:[zoom:0.8] ${isTouch ? "bottom-8 phone:bottom-5 phone:left-[47%]" : "bottom-[5.6rem]"}`}>
        🛋️ Furnish <span className="text-amber-200">{owned.length} of {FURNITURE.length}</span>{key("B")}
      </button>
      {isOpen && (
        <div className={`${beside} ${isTouch ? "" : aboveDock}`}>
          <div role="dialog" aria-label="Furniture" className={`${besidePanel} overflow-y-auto rounded-3xl bg-[#fffaf0] p-5 phone:p-4 text-slate-800 shadow-2xl`}>
            <h2 className="text-lg font-bold text-[#8a4f1d]">Furnish your cottage</h2>
            <p className="mt-1 text-base phone:text-sm">Pick something, walk to its place, and put it down. You both see the same room.</p>
            <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 phone:grid-cols-3">
              {FURNITURE.map((item) => {
                const isOwned = item.isOwned(marks);
                const isStanding = isOwned && (records.has(`home-${item.id}`) ? readRecord(records, "home", item.id) !== null : item.id === "rug" || item.id === "bed");
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={!isOwned}
                      onClick={() => { home.pickUp(item.id); onOpen(false); }}
                      className={`flex h-full min-h-[7.5rem] w-full flex-col items-center justify-center gap-1 rounded-2xl p-3 text-center text-sm font-semibold ${isOwned ? "bg-[#f3e2bd] hover:bg-[#ebd5a5]" : "bg-[#f9f1df] text-slate-500"}`}
                    >
                      <span aria-hidden="true" className={`text-3xl ${isOwned ? "" : "opacity-30 grayscale"}`}>{item.icon}</span>
                      {item.name}
                      <span className="text-xs font-normal">{isOwned ? (isStanding ? "In the room" : "Ready to place") : item.how}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
