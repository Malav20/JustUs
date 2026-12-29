"use client";

import { useEffect, useRef, useState } from "react";
import type { Drive } from "@/drive/engine";
import type { PlayState } from "@/drive/play/play";
import { gapTime, lapTime } from "@/drive/rules/laps";
import { placeName } from "@/drive/rules/race";
import { useEachFrame, write } from "./frames";

const short = (seconds: number) => lapTime(seconds).slice(0, -2); // tenths are enough while it runs

/** Laps, times, the countdown, and who is ahead. */
export function RaceInfo({ drive, state }: { drive: Drive; state: PlayState }) {
  const root = useRef<HTMLDivElement>(null);
  const { mode, phase, laps } = state;

  useEachFrame(() => {
    const find = (name: string) => root.current?.querySelector<HTMLElement>(`[data-${name}]`) ?? null;
    const { play, speed } = drive.dash;
    const show = (name: string, text: string | null) => {
      const cell = find(name);
      if (!cell) return;
      cell.hidden = text === null;
      if (text !== null) write(cell.lastElementChild, text);
    };
    const isDrag = mode === "drag";
    find("strip")!.hidden = phase === "done" || (play.clock === null && phase === "free");
    show("place", play.place === null ? null : play.field > 2 ? `${placeName(play.place)} of ${play.field}` : placeName(play.place));
    show("lap", isDrag || !(play.lap || laps) ? null : laps ? `${Math.max(1, Math.min(laps, play.lap))}/${laps}` : String(play.lap));
    show("clock", play.clock === null ? "0:00.0" : isDrag ? play.clock.toFixed(2) : short(play.clock));
    const clock = find("clock")!.lastElementChild!;
    clock.classList.toggle("line-through", !isDrag && play.lap > 0 && !play.isClean && !laps);
    clock.classList.toggle("opacity-60", !isDrag && play.lap > 0 && !play.isClean && !laps);
    const between = play.gap ?? play.delta;
    show("gap", between === null || phase === "countdown" ? null : gapTime(between));
    if (between !== null) {
      find("gap")!.lastElementChild!.className = between > 0 ? "text-rose-300" : "text-emerald-300";
      write(find("gap")!.firstElementChild!, between > 0 ? "Behind" : "Ahead");
    }
    show("last", isDrag || play.last === null ? null : lapTime(play.last));
    show("best", isDrag || play.best === null ? null : lapTime(play.best));
    show("togo", play.toGo === null ? null : `${Math.round(play.toGo)} m`);

    const count = find("count")!, words = play.count === null ? "" : play.count <= 0 ? "GO" : play.count <= 3 ? String(Math.ceil(play.count)) : "Get ready";
    if (count.textContent !== words) {
      count.textContent = words;
      count.classList.toggle("text-emerald-400", words === "GO");
      count.classList.toggle("text-5xl", words === "Get ready");
      if (words) count.animate([{ transform: "scale(1.5)", opacity: 0 }, { transform: "scale(1)", opacity: 1, offset: 0.2 }, { transform: "scale(0.96)", opacity: words === "Get ready" ? 1 : 0.75 }], { duration: 950, easing: "ease-out" });
    }
    find("wrong")!.hidden = !play.isWrongWay || speed < 8;
  });

  const cell = (name: string, label: string, extra = "") => (
    <p {...{ [`data-${name}`]: "" }} hidden className={`leading-tight ${extra}`}>
      <span className="block text-[11px] font-semibold text-slate-300 phone:text-[9px]">{label}</span>
      <span className="font-bold tabular-nums" />
    </p>
  );
  return (
    <div ref={root} className="pointer-events-none absolute inset-0 text-white">
      <div data-strip hidden className="absolute right-[max(1rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))] [&:not([hidden])]:flex items-center gap-5 rounded-xl bg-slate-950/60 px-4 py-1.5 text-lg backdrop-blur-sm phone:right-[max(0.5rem,env(safe-area-inset-right))] phone:top-[max(0.5rem,env(safe-area-inset-top))] phone:gap-3 phone:px-2.5 phone:py-1 phone:text-[13px]">
        {cell("place", "Place", "text-amber-300")}
        {cell("lap", "Lap")}
        {cell("clock", "Time", "min-w-[4.6rem] phone:min-w-[3.2rem]")}
        {cell("gap", "Gap")}
        {cell("togo", "To go", "min-w-[3.2rem]")}
        {cell("last", "Last", "phone:hidden")}
        {cell("best", "Best lap", "phone:hidden")}
      </div>
      <p data-count role="status" className="absolute inset-x-0 top-[22%] text-center text-[9rem] font-black leading-none tabular-nums [text-shadow:0_4px_24px_rgba(0,0,0,0.55)] phone:top-[16%] phone:text-[5.5rem]" />
      <p data-wrong hidden className="absolute inset-x-0 top-[24%] mx-auto w-fit rounded-xl bg-red-600 px-6 py-2 text-3xl font-black phone:text-xl">Wrong way</p>
    </div>
  );
}

/** For a drag race: when to shift, how well you did, and the lever. */
export function Shifter({ drive, state, isTouch }: { drive: Drive; state: PlayState; isTouch: boolean }) {
  const root = useRef<HTMLDivElement>(null), knob = useRef<HTMLSpanElement>(null);
  const [word, setWord] = useState<PlayState["shift"]>(null);
  const { shift } = state;
  useEffect(() => {
    setWord(shift);
    if (!shift) return;
    knob.current?.animate([{ transform: "translateY(0)" }, { transform: "translateY(2.6rem)", offset: 0.3 }, { transform: "translateY(0)" }], { duration: 260, easing: "ease-out" });
    const timer = setTimeout(() => setWord(null), 1100);
    return () => clearTimeout(timer);
  }, [shift]);

  const { redline } = drive.dash, most = redline + 350, least = 2500;
  const share = (rpm: number) => Math.max(0, Math.min(1, (rpm - least) / (most - least)));
  useEachFrame(() => {
    const find = (name: string) => root.current?.querySelector<HTMLElement>(`[data-${name}]`) ?? null;
    const { rpm, gear, play: { zone } } = drive.dash;
    find("needle")!.style.left = `${share(rpm) * 100}%`;
    const good = find("good")!, late = find("late")!;
    good.hidden = late.hidden = !zone;
    if (zone) {
      good.style.left = `${share(zone.from) * 100}%`;
      good.style.width = `${(share(zone.to) - share(zone.from)) * 100}%`;
      late.style.left = `${share(zone.to) * 100}%`;
    }
    const isNow = zone && rpm >= zone.from && rpm <= zone.to, isLate = zone && rpm > zone.to;
    const lamp = find("lamp")!;
    lamp.style.backgroundColor = isNow ? "#22c55e" : isLate ? "#ef4444" : "rgba(255,255,255,0.12)";
    lamp.style.boxShadow = isNow ? "0 0 26px 6px rgba(34,197,94,0.75)" : "none";
    write(knob.current, String(Math.max(1, gear)));
  });

  const words = { early: ["Too early", "text-amber-300"], perfect: ["Perfect shift", "text-emerald-400"], late: ["Too late", "text-red-400"] } as const;
  return (
    <div ref={root} className="pointer-events-none absolute inset-0 text-white">
      <div className={`absolute left-1/2 w-[min(34rem,44vw)] -translate-x-1/2 phone:w-[min(20rem,38vw)] ${isTouch ? "bottom-[7.5rem] phone:bottom-[6.2rem]" : "bottom-10 max-[1250px]:bottom-[15.5rem] max-[1250px]:w-[min(34rem,80vw)]"}`}>
        <p role="status" className={`h-12 text-center text-4xl font-black [text-shadow:0_2px_14px_rgba(0,0,0,0.7)] phone:h-8 phone:text-2xl ${word ? words[word.kind][1] : ""}`}>{word && words[word.kind][0]}</p>
        <div className="flex items-center gap-3">
          <div className="relative h-7 flex-1 overflow-hidden rounded-lg bg-slate-950/70 phone:h-5">
            <span className="absolute inset-y-0 left-0 w-full bg-amber-400/25" />
            <span data-good className="absolute inset-y-0 bg-emerald-500" />
            <span data-late className="absolute inset-y-0 right-0 bg-red-600" />
            <span data-needle className="absolute inset-y-0 w-1.5 -translate-x-1/2 bg-white shadow-[0_0_6px_rgba(0,0,0,0.8)]" />
          </div>
          <span data-lamp aria-hidden="true" className="h-8 w-8 rounded-full border border-white/30 phone:h-6 phone:w-6" />
        </div>
        {!isTouch && <p className="mt-2 text-center text-sm font-semibold [text-shadow:0_1px_4px_rgba(0,0,0,0.8)]">Shift with <strong>Space</strong> or <strong>E</strong> while the needle is in the green</p>}
      </div>
      {/* The lever: pull it back for the next gear. The press counts, not the way it moves */}
      <button
        type="button" aria-label="Shift up"
        onPointerDown={(e) => { e.preventDefault(); drive.input.onPress("shift"); }}
        className={`pointer-events-auto absolute touch-none rounded-3xl border border-white/25 bg-slate-950/60 ${isTouch ? "bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1.25rem,env(safe-area-inset-left))] h-52 w-36 phone:h-40 phone:w-28" : "bottom-6 right-[16.5rem] h-48 w-24"}`}
      >
        <span className="absolute bottom-6 left-1/2 top-6 w-3 -translate-x-1/2 rounded-full bg-black shadow-[inset_0_2px_6px_rgba(0,0,0,1)]" />
        <span className="absolute inset-x-0 bottom-2 text-xs font-semibold text-slate-300">Next gear</span>
        <span ref={knob} className="absolute left-1/2 top-[16%] -ml-8 grid h-16 w-16 place-items-center rounded-full bg-[radial-gradient(circle_at_35%_28%,#f4f6f8,#a7adb5_38%,#4a5058_72%,#23272d)] text-3xl font-black text-slate-950 shadow-[0_8px_16px_rgba(0,0,0,0.6)]" />
      </button>
    </div>
  );
}
