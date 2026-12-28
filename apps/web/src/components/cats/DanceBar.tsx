"use client";

import { useEffect } from "react";
import type { ScreenState } from "@/game/play/stage";
import type { Together } from "@/game/play/together";
import { DANCE_STEPS } from "@/game/rules/dancing";

/** While you dance: the steps to choose from, and how well you are in step. */
export function DanceBar({ together, screen, isTouch }: { together: Together; screen: ScreenState; isTouch: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || (e.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(e.target.tagName))) return;
      const step = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code);
      if (step >= 0) together.dance.choose(step);
      if (e.code === "KeyX") together.stop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [together]);
  const { dance } = screen;
  if (!dance) return null;
  const { song, mine, theirs, inStep, share, call, streak } = dance;
  const words = call !== null ? `The band calls: ${DANCE_STEPS[call].name}!` : streak > 1 ? `In step, ${streak} times in a row!` : streak === 1 ? "In step!" : "Dance the same step to be in step";
  return (
    <div className={`absolute left-1/2 w-[min(27rem,calc(100vw-2rem))] -translate-x-1/2 rounded-3xl bg-slate-900/75 p-3 text-center text-white shadow-2xl backdrop-blur-md phone:[zoom:0.8] ${isTouch ? "bottom-[13rem] landscape:bottom-[max(1rem,env(safe-area-inset-bottom))] landscape:w-[min(24rem,44vw)]" : "bottom-24"}`}>
      <div className="flex items-center gap-3 px-1 text-sm font-semibold">
        <span className="truncate text-amber-200">🎵 {song}</span>
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20"><span className="block h-full rounded-full bg-amber-300 transition-[width] duration-700" style={{ width: `${share * 100}%` }} /></span>
        <span className="tabular-nums" aria-label={`In step ${inStep} times`}>💞 {inStep}</span>
        <button type="button" aria-label="Stop dancing" title="Stop (X)" onClick={(e) => { e.currentTarget.blur(); together.stop(); }} className="-my-2 -mr-1 h-11 w-9 rounded-full text-xl font-bold hover:bg-white/15">×</button>
      </div>
      <p aria-live="polite" className={`mt-1 text-base font-bold ${call !== null ? "text-amber-300" : streak ? "text-rose-200" : "text-white/75"}`}>{words}</p>
      <div role="group" aria-label="Steps" className="mt-2 grid grid-cols-4 gap-2">
        {DANCE_STEPS.map(({ id, name, icon }, i) => (
          <button
            key={id} type="button" aria-pressed={i === mine}
            onClick={(e) => { e.currentTarget.blur(); together.dance.choose(i); }}
            className={`relative flex min-h-[64px] flex-col items-center justify-center gap-0.5 rounded-2xl text-sm font-bold ${i === mine ? "bg-amber-400 text-slate-900" : "bg-white/12 hover:bg-white/25"} ${i === call ? "ring-[3px] ring-amber-300" : ""}`}
          >
            <span aria-hidden="true" className="text-2xl leading-none">{icon}</span>
            {name}
            {!isTouch && <kbd className="absolute left-2 top-1 text-[11px] font-semibold opacity-60">{i + 1}</kbd>}
            {i === theirs && <span className="absolute -right-1 -top-1.5 text-lg" aria-label="Your partner dances this">💗</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
