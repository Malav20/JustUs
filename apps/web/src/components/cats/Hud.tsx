"use client";

import { useEffect, useRef } from "react";
import type { Compass, PlayState } from "@/game/play/quests";
import type { ScreenState } from "@/game/play/stage";
import { PAIR_NAMES } from "@/game/play/together";
import { countHearts, friendshipOf } from "@/game/rules/progress";

const panel = "rounded-2xl bg-slate-900/60 text-white shadow-lg backdrop-blur-md";

interface HudProps {
  state: PlayState;
  screen: ScreenState;
  compass: { current: Compass | null };
  friendCompass: { current: Compass | null };
  isTouch: boolean;
  onJournal: () => void;
  onAnswer: (isYes: boolean) => void;
}

/** The goal and which way it is, where your partner is, what the paw button does, and good news. */
export function Hud({ state, screen, compass, friendCompass, isTouch, onJournal, onAnswer }: HudProps) {
  const { goal, favours, action, toasts, popup } = state;
  const { partners, invite, asked, clock, cover, gauge } = screen;
  return (
    <>
      <div className="pointer-events-none absolute left-[max(1rem,env(safe-area-inset-left))] top-[max(1rem,env(safe-area-inset-top))] w-[min(20rem,calc(100vw-10.5rem))] space-y-2">
        <button type="button" onClick={onJournal} className={`pointer-events-auto block w-full p-3.5 text-left hover:bg-slate-900/75 ${panel}`}>
          <span className="block text-xs font-semibold uppercase tracking-wide text-amber-200">{goal.title}</span>
          <span className="mt-1 flex items-center gap-3">
            <Arrow compass={compass} />
            <span className="text-[15px] font-semibold leading-snug">
              {goal.text}
              {goal.count && <span className="ml-1.5 text-amber-200">{goal.count}</span>}
            </span>
          </span>
        </button>
        {partners.length > 0 && (
          <p className={`flex items-center gap-3 px-3.5 py-2 text-[15px] font-semibold ${panel}`}>
            <Arrow compass={friendCompass} color="fill-rose-300" />
            <span>{partners.map((partner) => `${partner.name}${partner.isAway ? " 💤" : ""}`).join(", ")}</span>
          </p>
        )}
        {favours.map((favour) => (
          <p key={favour.text} className={`px-3.5 py-2 text-sm leading-snug ${panel}`}>
            📌 {favour.text} {favour.count && <span className="text-amber-200">{favour.count}</span>}
          </p>
        ))}
      </div>

      {clock && !cover && (
        <p className={`pointer-events-none absolute left-1/2 top-[max(1rem,env(safe-area-inset-top))] flex -translate-x-1/2 items-center gap-3 px-5 py-2.5 text-lg font-bold tabular-nums ${panel}`}>
          <span aria-hidden="true">{clock.icon}</span>
          {clock.text}
          <span className="min-w-[3.2rem] text-right text-amber-200">{clock.seconds}</span>
        </p>
      )}
      {gauge && !cover && !clock && (
        <div className={`pointer-events-none absolute left-1/2 top-[max(1rem,env(safe-area-inset-top))] flex -translate-x-1/2 items-center gap-3 px-5 py-2.5 text-base font-bold ${panel}`}>
          <span aria-hidden="true" className="text-xl">{gauge.icon}</span>
          {gauge.text}
          <span className="h-2.5 w-24 overflow-hidden rounded-full bg-white/25"><span className="block h-full rounded-full bg-sky-300" style={{ width: `${Math.round(gauge.share * 100)}%` }} /></span>
        </div>
      )}
      {cover && (
        <div className="absolute inset-0 grid place-items-center bg-slate-950 text-center text-white">
          <div>
            <p className="text-7xl" aria-hidden="true">🙈</p>
            <p className="mt-5 text-3xl font-black">{cover.title}</p>
            <p className="mt-2 text-lg text-slate-300">{cover.text}</p>
            <p className="mt-6 text-7xl font-black tabular-nums text-amber-300">{cover.seconds}</p>
          </div>
        </div>
      )}
      {asked && <p role="status" className={`pointer-events-none absolute bottom-[27%] left-1/2 -translate-x-1/2 px-5 py-2.5 text-base font-semibold ${panel}`}>Waiting for {asked.name}…</p>}
      {invite && !popup && (
        <div role="dialog" aria-label="An invitation" className={`absolute bottom-[27%] left-1/2 flex w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 flex-col items-center gap-3 p-4 text-center ring-2 ring-rose-300/70 ${panel}`}>
          <p className="text-lg font-bold"><span aria-hidden="true">{PAIR_NAMES[invite.kind].icon}</span> {invite.name} wants to {PAIR_NAMES[invite.kind].ask}</p>
          <p className="flex gap-3">
            <button type="button" onClick={() => onAnswer(true)} className="min-h-[48px] rounded-full bg-rose-400 px-6 text-base font-bold text-slate-900 hover:bg-rose-300">Yes!{!isTouch && " (E)"}</button>
            <button type="button" onClick={() => onAnswer(false)} className="min-h-[48px] rounded-full bg-white/15 px-5 text-base font-semibold hover:bg-white/25">Not now{!isTouch && " (X)"}</button>
          </p>
        </div>
      )}

      <div role="status" className="pointer-events-none absolute inset-x-0 top-24 z-10 flex flex-col items-center gap-2 px-4">
        {toasts.map((toast) => (
          <p key={toast.id} className={`max-w-md animate-[toast_0.25s_ease-out] px-5 py-2.5 text-center text-base font-semibold ${panel}`}>
            <span aria-hidden="true" className="mr-2 text-xl">{toast.icon}</span>
            {toast.text}
          </p>
        ))}
      </div>

      {action && !popup && !isTouch && !invite && !(screen.fireside && ["Another question", "Cook something"].includes(action)) && !screen.cooking && (
        <p className={`pointer-events-none absolute ${screen.fireside ? "bottom-[42%]" : "bottom-[18%]"} left-1/2 -translate-x-1/2 whitespace-nowrap px-5 py-2.5 text-base font-semibold ${panel}`}>
          <kbd className="mr-2.5 rounded-md bg-amber-400 px-2 py-0.5 text-sm font-bold text-slate-900">E</kbd>
          {action}
        </p>
      )}
    </>
  );
}

export function Hearts({ state }: { state: PlayState }) {
  const hearts = countHearts(state.marks);
  const { level, into, span } = friendshipOf(hearts);
  return (
    <span className="flex items-center gap-2" title={`${span - into} more hearts to level ${level + 1}`}>
      <span className="whitespace-nowrap">❤ {level}</span>
      <span className="h-2 w-14 overflow-hidden rounded-full bg-white/25">
        <span className="block h-full rounded-full bg-rose-400 transition-[width] duration-500" style={{ width: `${(into / span) * 100}%` }} />
      </span>
    </span>
  );
}

/** Turns with the camera, many times a second, without redrawing the page. */
function Arrow({ compass, color = "fill-amber-300" }: { compass: { current: Compass | null }; color?: string }) {
  const arrow = useRef<HTMLSpanElement>(null);
  const metres = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      const { current } = compass;
      if (!box.current || !arrow.current || !metres.current) return;
      box.current.style.display = current ? "" : "none";
      if (!current) return;
      arrow.current.style.transform = `rotate(${current.turn}rad)`;
      const text = current.metres < 3 ? "here" : `${Math.round(current.metres)} m`;
      if (metres.current.textContent !== text) metres.current.textContent = text;
    }, 50);
    return () => clearInterval(timer);
  }, [compass]);
  return (
    <span ref={box} className="flex w-11 shrink-0 flex-col items-center" aria-hidden="true">
      <span ref={arrow} className="block h-7 w-7">
        <svg viewBox="0 0 24 24" className={`h-full w-full ${color}`}><path d="M12 2 20 21 12 16.5 4 21z" /></svg>
      </span>
      <span ref={metres} className="mt-0.5 whitespace-nowrap text-xs font-semibold text-amber-200" />
    </span>
  );
}
