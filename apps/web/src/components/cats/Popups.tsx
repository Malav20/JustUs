"use client";

import { useEffect, useRef, useState } from "react";
import { beside, besidePanel } from "./beside";
import { findCoat } from "@/game/animal/coats";
import type { Popup } from "@/game/play/quests";
import { NOTE_ICONS } from "@/game/rules/letters";
import { bookOf, findChapter } from "@/game/rules/story";
import { findOutfit } from "@/game/rules/outfits";

const mainButton = "min-h-[48px] rounded-full px-6 text-base font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300";

/** Enter, Space or E goes on, like a tap does. */
function useGoOn(goOn: () => void) {
  const latest = useRef(goOn);
  latest.current = goOn;
  useEffect(() => {
    const opened = performance.now();
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || !["Enter", "Space", "KeyE"].includes(e.code) || performance.now() - opened < 250) return;
      e.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export function Popups({ popup, onClose, onWear, onLine, onTakeDown }: { popup: Popup; onClose: () => void; onWear: (outfit: string) => void; onLine: () => void; onTakeDown: (noteId: string) => void }) {
  if (popup.kind === "talk") return <Talk popup={popup} onClose={onClose} onLine={onLine} />;
  if (popup.kind === "letter") return <Letter chapterId={popup.chapter.id} onClose={onClose} />;
  if (popup.kind === "note") return <Note popup={popup} onClose={onClose} onTakeDown={onTakeDown} />;
  return <Reward popup={popup} onClose={onClose} onWear={onWear} />;
}

function Talk({ popup, onClose, onLine }: { popup: Extract<Popup, { kind: "talk" }>; onClose: () => void; onLine: () => void }) {
  const [line, setLine] = useState(0);
  const { villager, lines } = popup;
  const isLast = line >= lines.length - 1;
  const goOn = () => {
    if (isLast) return onClose();
    setLine(line + 1);
    onLine();
  };
  useGoOn(goOn);
  return (
    <div className="absolute inset-0 flex items-end justify-center p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] phone:p-2 phone:pb-[max(0.5rem,env(safe-area-inset-bottom))]" onClick={goOn}>
      <div role="dialog" aria-label={villager.name} className="w-full max-w-2xl rounded-3xl border-4 border-[#e8c98f] bg-[#fffaf0] p-5 phone:max-w-[62vw] phone:p-3 phone:[zoom:0.8] text-slate-800 shadow-2xl">
        <p className="flex items-center gap-2 text-sm font-bold text-[#a5682a]">
          <span aria-hidden="true" className="text-xl">{findCoat(villager.coat).species === "dog" ? "🐶" : "🐱"}</span>
          {villager.name}
        </p>
        <p key={line} aria-live="polite" className="mt-2 min-h-[3.5rem] text-lg leading-relaxed phone:mt-1 phone:text-base phone:min-h-0">{lines[line]}</p>
        <p className="mt-1 text-right">
          <button type="button" className={`${mainButton} bg-[#c9762b] text-white hover:bg-[#b4671f]`}>{isLast ? "Bye!" : "Next"}</button>
        </p>
      </div>
    </div>
  );
}

export function LetterPaper({ chapterId }: { chapterId: string }) {
  const { letter } = findChapter(chapterId);
  return <p className="whitespace-pre-line font-serif text-[17px] leading-relaxed text-[#4a3826]">{letter.text}</p>;
}

/** A letter, or on Bramble's island a page from the diary. */
function Letter({ chapterId, onClose }: { chapterId: string; onClose: () => void }) {
  useGoOn(onClose);
  const isPage = bookOf(findChapter(chapterId))?.land === "shore";
  return (
    <div className={beside}>
      <div role="dialog" aria-label={isPage ? "A page from Bramble's diary" : "A letter"} className={`${besidePanel} flex flex-col overflow-hidden rounded-lg bg-[#fbf1da] shadow-2xl ring-1 ring-[#e0c793]`}>
        <div className="min-h-0 overflow-y-auto p-7 pb-2 phone:p-5 phone:pb-2">
        <p className={`text-center text-3xl ${isPage ? "" : "mb-4"}`} aria-hidden="true">{isPage ? "📖" : "💌"}</p>
        {isPage && <p className="mb-4 text-center text-sm font-bold text-[#8a5a34]">A page from Bramble&apos;s diary</p>}
        <LetterPaper chapterId={chapterId} />
        </div>
        <p className="flex flex-wrap justify-center gap-3 px-7 pb-7 pt-3 phone:px-5 phone:pb-5">
          <button type="button" onClick={onClose} className={`${mainButton} bg-[#8a5a34] text-white hover:bg-[#754a29]`}>{isPage ? "Keep the page" : "Keep the letter"}</button>
        </p>
      </div>
    </div>
  );
}

function Note({ popup, onClose, onTakeDown }: { popup: Extract<Popup, { kind: "note" }>; onClose: () => void; onTakeDown: (noteId: string) => void }) {
  useGoOn(onClose);
  const { note, isMine, id } = popup;
  return (
    <div className={beside}>
      <div role="dialog" aria-label="A note" className={`${besidePanel} flex flex-col overflow-hidden rounded-lg bg-[#fbf1da] text-[#4a3826] shadow-2xl ring-1 ring-[#e0c793]`}>
        <div className="min-h-0 overflow-y-auto p-7 pb-2 phone:p-5 phone:pb-2">
        <p className="mb-3 text-center text-5xl phone:text-4xl" aria-hidden="true">{NOTE_ICONS[note.kind]}</p>
        {note.text && <p className="select-text whitespace-pre-wrap break-words font-serif text-[19px] leading-relaxed phone:text-[17px]">{note.text}</p>}
        <p className="mt-4 text-right text-base font-semibold">{isMine ? (note.isRead ? "Has been read 💛" : "Not read yet") : `From ${note.from}`}</p>
        <p className="text-right text-sm">{new Date(note.written).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</p>
        </div>
        <p className="flex flex-wrap justify-center gap-3 px-7 pb-7 pt-3 phone:px-5 phone:pb-5">
          <button type="button" onClick={onClose} className={`${mainButton} bg-[#8a5a34] text-white hover:bg-[#754a29]`}>Leave it here</button>
          <button type="button" onClick={() => { onTakeDown(id); onClose(); }} className={`${mainButton} bg-[#ecd9b0] hover:bg-[#e2cb98]`}>Take it down</button>
        </p>
      </div>
    </div>
  );
}

function Reward({ popup, onClose, onWear }: { popup: Extract<Popup, { kind: "reward" }>; onClose: () => void; onWear: (outfit: string) => void }) {
  const outfit = findOutfit(popup.outfit)!;
  const wear = () => {
    onWear(outfit.id);
    onClose();
  };
  useGoOn(wear);
  return (
    <div className={beside}>
      <div role="dialog" aria-label={popup.title} className={`${besidePanel} overflow-y-auto rounded-3xl bg-slate-900/90 p-7 phone:p-5 text-center text-white shadow-2xl ring-2 ring-amber-300/70 backdrop-blur-md`}>
        <p className="text-sm font-bold uppercase tracking-wide text-amber-200">{popup.title}</p>
        <p className="my-4 animate-[pop_0.4s_ease-out] text-7xl leading-none phone:my-2 phone:text-5xl" aria-hidden="true">{outfit.icon}</p>
        <p className="text-xl font-bold">{outfit.name}</p>
        <p className="mt-2 text-base text-slate-200">{popup.text}</p>
        <div className="mt-6 flex justify-center gap-3 phone:mt-4">
          <button type="button" onClick={wear} className={`${mainButton} bg-amber-400 text-slate-900 hover:bg-amber-300`}>Put it on</button>
          <button type="button" onClick={onClose} className={`${mainButton} bg-white/15 hover:bg-white/25`}>Later</button>
        </div>
      </div>
    </div>
  );
}
