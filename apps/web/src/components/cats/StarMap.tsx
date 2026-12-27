"use client";

import { useEffect, useRef, useState } from "react";
import type { Stars } from "@/game/play/stars";
import type { ScreenState } from "@/game/play/stage";
import { FEWEST_LINES, NAME_LENGTH, STARS, colorOf } from "@/game/rules/stars";

const pill = "min-h-[48px] rounded-full px-5 text-[15px] font-bold shadow-lg backdrop-blur-md disabled:opacity-40";
const panel = "bg-slate-900/65 text-white shadow-lg backdrop-blur-md";

/** Over the night sky while you sit on the blanket: every star can be tapped, and joined to the next. */
export function StarMap({ stars, screen, isTouch }: { stars: Stars; screen: ScreenState; isTouch: boolean }) {
  const { draft, last, theirs, with: partner, words, canWish } = screen.gazing!;
  const [isNaming, setIsNaming] = useState(false);
  const [name, setName] = useState("");
  const canFinish = draft.length >= FEWEST_LINES;
  const isOpen = isNaming && canFinish; // your partner may just have named it

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.repeat || e.ctrlKey || e.metaKey) return;
      if (e.code === "KeyE") stars.wish();
      if (e.code === "KeyZ" || e.code === "Backspace") stars.undo();
      if (e.code === "Escape") stars.getUp();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stars]);

  const keep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stars.keep(name)) return;
    setName("");
    setIsNaming(false);
  };
  const key = (letter: string) => !isTouch && <kbd className="ml-2 rounded bg-slate-900/20 px-1.5 text-xs font-bold">{letter}</kbd>;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <Sky stars={stars} names={screen.records} last={last} theirs={theirs} />

      <p key={words} aria-live="polite" className="absolute inset-x-0 top-[max(5.5rem,calc(env(safe-area-inset-top)+5rem))] mx-auto max-w-md animate-[toast_1.6s_ease-out] px-6 text-center font-serif text-xl italic leading-relaxed text-indigo-100/85 drop-shadow-[0_1px_6px_rgba(0,0,20,0.9)]">
        {words}
      </p>

      {/* Your two heads are in the middle at the bottom, so the buttons keep to the corners */}
      <div className="absolute inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] flex flex-col items-center gap-3 px-4">
        {canWish && (
          <button type="button" onClick={(e) => { e.currentTarget.blur(); stars.wish(); }} className={`${pill} pointer-events-auto min-h-[56px] animate-[pop_0.4s_ease-out] bg-amber-300 px-7 text-lg text-slate-900 hover:bg-amber-200 ${isOpen ? "" : "mb-[15vh]"}`}>
            🌠 Make a wish!{key("E")}
          </button>
        )}
        {!isOpen && !canWish && !draft.length && !words && (
          <p className="mb-[17vh] max-w-md text-center text-[15px] font-semibold text-indigo-100 drop-shadow-[0_1px_4px_rgba(0,0,20,0.9)]">
            {last === null ? "Tap a star, and then another one. Drag the sky to see more of it" : "Now tap another star"}
            {last === null && partner && `. ${partner} sees every line`}
          </p>
        )}
        {isOpen ? (
          <form onSubmit={keep} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") setIsNaming(false); }} className={`pointer-events-auto w-full max-w-md space-y-3 rounded-3xl p-4 ${panel}`}>
            <label className="block text-[15px] font-semibold">
              What do you see in it?
              <input
                autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, NAME_LENGTH))} placeholder="The Sleeping Cheetah" autoComplete="off"
                className="mt-1.5 block h-12 w-full select-text rounded-xl border border-white/25 bg-black/35 px-4 text-base text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-amber-300"
              />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setIsNaming(false)} className={`${pill} flex-1 bg-white/15 hover:bg-white/25`}>Draw on</button>
              <button type="submit" disabled={!name.trim()} className={`${pill} flex-1 bg-amber-300 text-slate-900 hover:bg-amber-200`}>Keep it in the sky</button>
            </div>
          </form>
        ) : (
          <div className="flex w-full items-end justify-between gap-2">
            <button type="button" onClick={(e) => { e.currentTarget.blur(); stars.getUp(); }} className={`${pill} ${panel} pointer-events-auto hover:bg-slate-900/85`}>Get up</button>
            <span className="pointer-events-auto flex flex-wrap justify-end gap-2">
              {(draft.length > 0 || last !== null) && <button type="button" onClick={(e) => { e.currentTarget.blur(); stars.undo(); }} className={`${pill} ${panel} hover:bg-slate-900/85`}>↩ Undo</button>}
              {canFinish && <button type="button" onClick={() => setIsNaming(true)} className={`${pill} bg-amber-300 text-slate-900 hover:bg-amber-200`}>✨ Name it</button>}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/** The places to tap, and the names. They follow the sky many times a second, without redrawing the page. */
function Sky({ stars, names, last, theirs }: { stars: Stars; names: ScreenState["records"]; last: number | null; theirs: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const [skies, setSkies] = useState<{ id: string; name: string }[]>([]);
  const known = useRef("");
  useEffect(() => {
    let frame = 0;
    const place = (element: Element | undefined, at: { x: number; y: number } | null) => {
      if (!(element instanceof HTMLElement)) return;
      element.style.visibility = at ? "visible" : "hidden";
      if (at) element.style.transform = `translate(${at.x * window.innerWidth}px, ${at.y * window.innerHeight}px)`;
    };
    const follow = () => {
      const now = stars.onScreen();
      now.stars.forEach((at, i) => place(box.current?.children[i], at));
      const all = now.names.map(({ id, name }) => `${id} ${name}`).join("\n");
      if (all !== known.current) {
        known.current = all;
        setSkies(now.names.map(({ id, name }) => ({ id, name })));
      } else now.names.forEach((at, i) => place(labels.current?.children[i], at));
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [stars, names]);

  return (
    <>
      <div ref={labels} className="absolute inset-0">
        {skies.map(({ id, name }) => (
          <span key={id} className="invisible absolute left-0 top-0">
            <span className="absolute -translate-x-1/2 whitespace-nowrap font-serif text-[15px] italic tracking-wide opacity-85 drop-shadow-[0_1px_4px_rgba(0,0,20,1)]" style={{ color: colorOf(id) }}>{name}</span>
          </span>
        ))}
      </div>
      <div ref={box} role="group" aria-label="Stars" className="absolute inset-0">
        {STARS.map((star, i) => (
          <span key={i} className="invisible absolute left-0 top-0">
            <button
              type="button" aria-label={`Star ${i + 1}`} aria-pressed={last === i} onClick={(e) => { e.currentTarget.blur(); stars.tap(i); }}
              className="group pointer-events-auto absolute -left-6 -top-6 grid h-12 w-12 touch-none place-items-center rounded-full"
            >
              <span
                aria-hidden="true"
                className={`rounded-full border-2 transition-all duration-200 ${
                  last === i ? "h-9 w-9 animate-pulse border-amber-200" : theirs === i ? "h-9 w-9 animate-pulse border-rose-300" : "h-4 w-4 border-white/0 group-hover:h-8 group-hover:w-8 group-hover:border-white/60 group-active:h-8 group-active:w-8 group-active:border-white/60"
                }`}
              />
            </button>
          </span>
        ))}
      </div>
    </>
  );
}
