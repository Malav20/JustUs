"use client";

import { useEffect, useState } from "react";
import type { ScreenState } from "@/game/play/stage";
import { EFFECTS, type EffectId } from "@/game/rules/food";

const panel = "bg-slate-900/70 text-white shadow-lg backdrop-blur-md";

interface FiresideProps {
  fireside: NonNullable<ScreenState["fireside"]>;
  isTouch: boolean;
  onCook: () => void;
  onNext: () => void;
}

/** While you sit by the fire: something to talk about, and the way to the pot. */
export function Fireside({ fireside, isTouch, onCook, onNext }: FiresideProps) {
  const key = (name: string) => !isTouch && <kbd className="ml-2 rounded bg-slate-900/20 px-1.5 text-xs font-bold">{name}</kbd>;
  const pill = "min-h-[48px] rounded-full px-5 text-[15px] font-bold";
  return (
    <div className={`absolute left-1/2 w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 text-center phone:[zoom:0.8] ${isTouch ? "bottom-[max(1rem,env(safe-area-inset-bottom))] landscape:w-[min(27rem,46vw)]" : "bottom-24"}`}>
      {fireside.question && (
        <p key={fireside.question} aria-live="polite" className={`mb-2.5 animate-[toast_0.5s_ease-out] rounded-3xl px-6 py-4 ${panel}`}>
          <span className="block text-sm font-semibold text-amber-200">Ask each other</span>
          <span className="mt-0.5 block text-xl font-bold leading-snug">{fireside.question}</span>
        </p>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        {fireside.question && <button type="button" onClick={(e) => { e.currentTarget.blur(); onNext(); }} className={`${pill} bg-white text-slate-900 hover:bg-amber-50`}>💬 Another question{key("E")}</button>}
        <button type="button" onClick={(e) => { e.currentTarget.blur(); onCook(); }} className={`${pill} bg-amber-400 text-slate-900 hover:bg-amber-300`}>🍳 Cook something{key("G")}</button>
      </div>
    </div>
  );
}

/** What the last meal does, and how long it still lasts. */
export function EffectBadge({ effect, isTouch }: { effect: NonNullable<ScreenState["effect"]>; isTouch: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);
  const what = EFFECTS[effect.id as EffectId];
  if (!what) return null;
  const minutes = Math.max(1, Math.ceil((effect.until - now) / 60_000));
  return (
    <p className={`pointer-events-none absolute left-[max(1rem,env(safe-area-inset-left))] flex items-center gap-2.5 rounded-full px-4 py-2 text-sm font-semibold phone:[zoom:0.8] ${isTouch ? "top-[45%]" : "bottom-4"} ${panel}`}>
      <span aria-hidden="true" className="text-xl leading-none">{what.icon}</span>
      <span>{what.text}</span>
      <span className="text-amber-200">{minutes} min</span>
    </p>
  );
}

/** The world gets dark at its edges while you sleep, with a few words in it. */
export function Dream({ words, isTouch }: { words: string | null; isTouch: boolean }) {
  const isAsleep = words !== null;
  return (
    <div
      aria-live="polite"
      className={`pointer-events-none absolute inset-0 transition-opacity ${isAsleep ? "opacity-100 duration-[4000ms]" : "opacity-0 duration-1000"}`}
      style={{ background: "radial-gradient(ellipse at 50% 55%, rgba(8,10,32,0.08) 0%, rgba(8,10,32,0.42) 45%, rgba(6,8,26,0.88) 100%)" }}
    >
      {isAsleep && (
        <p key={words} className={`absolute inset-x-6 top-[14%] mx-auto max-w-2xl animate-[toast_2.5s_ease-out] text-center font-serif text-2xl italic leading-relaxed text-indigo-100 ${isTouch ? "" : "sm:text-[1.7rem]"}`}>
          {words}
        </p>
      )}
    </div>
  );
}
