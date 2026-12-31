"use client";

import { useState, type ReactNode } from "react";
import type { Drive } from "@/drive/engine";
import type { GhostChoice, PlayState, Result } from "@/drive/play/play";
import { findCar } from "@/drive/rules/cars";
import { gapTime, lapTime } from "@/drive/rules/laps";
import { BOTS, LAPS, STRENGTHS, placeName, type RaceSetup, type Strength } from "@/drive/rules/race";

const main = "min-h-[48px] w-full rounded-xl bg-white px-4 text-[16px] font-bold text-slate-950 hover:bg-slate-200 disabled:opacity-40";
const second = "min-h-[48px] w-full rounded-xl bg-white/10 px-4 text-[15px] font-semibold hover:bg-white/20 disabled:opacity-40";
const STRENGTH_NAMES: Record<Strength, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };
const botsOf = (count: number) => `${count} computer driver${count === 1 ? "" : "s"}`;
const nameOf = ({ kind, laps, bots }: RaceSetup) => (kind === "drag" ? "a drag race" : `a race over ${laps === 1 ? "one lap" : `${laps} laps`}${bots ? `, with ${botsOf(bots)}` : ""}`);

/** What you can do on the circuit. */
export function EventsPanel({ drive, state, friends, onClose }: { drive: Drive; state: PlayState; friends: string[]; onClose: () => void }) {
  const [{ laps, bots, strength }, setSetup] = useState(state.setup);
  const drag: RaceSetup = { kind: "drag", laps: 1, bots: 0, strength }, race: RaceSetup = { kind: "circuit", laps, bots, strength };
  const { events } = drive, [friend] = friends;
  const mine = events.find("lap", "mine"), theirs = events.find("lap", "friend");
  const start = (go: () => void) => { onClose(); go(); };
  const ghosts: [GhostChoice, string][] = [["mine", "Your best"], ["friend", "Your friend's"], ["none", "None"]];
  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-black/35 p-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-label="Races" className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b0d12]/[0.92] text-white shadow-2xl backdrop-blur-md">
        <header className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-2.5 phone:px-3 phone:py-1.5">
          <h2 className="text-xl font-black">Races</h2>
          <div className="flex gap-2">
            {state.mode !== "free" && <button type="button" onClick={() => start(() => events.quit())} className="min-h-[44px] rounded-xl bg-white/10 px-4 text-[15px] font-semibold hover:bg-white/20">End this one</button>}
            <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl bg-white px-5 text-[15px] font-bold text-slate-950 hover:bg-slate-200">Drive on</button>
          </div>
        </header>
        <div data-scrolls className="min-h-0 overflow-y-auto overscroll-contain p-5 phone:p-3">
          <div className="grid gap-6 sm:grid-cols-3 phone:gap-4">
            <Event title="Time trial" text="Lap after lap for your best time. The clock starts at the line.">
              <Choice label="Ghost to race" value={state.ghost} options={ghosts} onPick={(ghost) => events.chooseGhost(ghost)} />
              <p className="min-h-[1.25rem] text-sm text-slate-300">{ghostWords(state.ghost, mine?.seconds, theirs)}</p>
              <button type="button" className={main} onClick={() => start(() => events.startTrial())}>Start time trial</button>
            </Event>
            <Event title="Race" text="From the grid, with a countdown. Against the computer, your friend, or both.">
              <Choice label="Laps" value={laps} options={LAPS.map((count) => [count, String(count)])} onPick={(next) => setSetup({ laps: next, bots, strength })} />
              <Choice label="Computer drivers" value={bots} options={BOTS.map((count) => [count, count ? String(count) : "None"])} onPick={(next) => setSetup({ laps, bots: next, strength })} />
              {bots > 0 && <Choice label="How good they are" value={strength} options={STRENGTHS.map((one) => [one, STRENGTH_NAMES[one]])} onPick={(next) => setSetup({ laps, bots, strength: next })} />}
              {friend && <button type="button" className={main} onClick={() => start(() => events.startRace(race))}>Ask {friend} to race</button>}
              <button type="button" disabled={!bots} className={friend ? second : main} onClick={() => start(() => events.startRace(race, true))}>{!bots ? "Pick a computer driver first" : friend ? "Without your friend" : "Start race"}</button>
            </Event>
            <Event title="Drag race" text="A quarter of a mile, straight on. You shift by hand: a perfect shift keeps all the power, too early or too late costs speed.">
              {friend && <button type="button" className={main} onClick={() => start(() => events.startRace(drag))}>Ask {friend} to race</button>}
              <button type="button" className={friend ? second : main} onClick={() => start(() => events.startRace(drag, true))}>{state.ghost !== "none" && events.find("drag", state.ghost) ? "Alone, against the ghost" : "Alone, for a time"}</button>
            </Event>
          </div>
          <BestTimes state={state} />
        </div>
      </div>
    </div>
  );
}

function ghostWords(ghost: GhostChoice, mine: number | undefined, theirs: { name: string; seconds: number } | null): string {
  if (ghost === "mine") return mine ? lapTime(mine) : "Drive one clean lap first.";
  if (ghost === "friend") return theirs ? `${theirs.name}: ${lapTime(theirs.seconds)}` : "No lap of your friend yet.";
  return "Only you and the clock.";
}

const Event = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <section className="flex flex-col gap-3 phone:gap-2">
    <h3 className="text-lg font-bold">{title}</h3>
    <p className="flex-1 text-sm text-slate-300"><span className="phone:hidden">{text}</span></p>
    {children}
  </section>
);

function Choice<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="phone:flex phone:items-center phone:gap-2">
      <p className="mb-1.5 text-sm text-slate-300 phone:mb-0 phone:w-[4.4rem] phone:shrink-0 phone:text-xs">{label}</p>
      <div className="flex rounded-xl bg-white/10 p-1 phone:flex-1 phone:p-0.5">
        {options.map(([id, text]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => onPick(id)} className={`min-h-[44px] flex-1 rounded-lg px-1 text-sm font-semibold ${id === value ? "bg-white text-slate-950" : "text-slate-200 hover:bg-white/10"}`}>{text}</button>)}
      </div>
    </div>
  );
}

function BestTimes({ state: { bests } }: { state: PlayState }) {
  if (!bests.length) return null;
  const list = (["lap", "drag"] as const).map((kind) => [kind, bests.filter((best) => best.kind === kind).sort((a, b) => a.seconds - b.seconds)] as const).filter(([, times]) => times.length);
  return (
    <div className="mt-6 grid gap-6 border-t border-white/10 pt-4 sm:grid-cols-2">
      {list.map(([kind, times]) => (
        <table key={kind} className="h-fit w-full text-sm">
          <caption className="pb-1.5 text-left font-bold">{kind === "lap" ? "Best laps" : "Best drag races"}</caption>
          <tbody>
            {times.slice(0, 6).map((best) => (
              <tr key={best.person + best.car} className="border-t border-white/10"><td className="py-1.5 font-semibold">{best.name}</td><td className="text-slate-300">{findCar(best.car).name}</td><td className="text-right font-bold tabular-nums">{kind === "lap" ? lapTime(best.seconds) : `${best.seconds.toFixed(2)} s`}</td></tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}

/** Someone asks you, or you wait for an answer. */
export function Asking({ drive, state: { invite, asked }, isTouch }: { drive: Drive; state: PlayState; isTouch: boolean }) {
  if (!invite && !asked) return null;
  const small = "min-h-[44px] rounded-xl px-5 text-[15px] font-bold";
  return (
    <div role="alertdialog" aria-label="Race" className="absolute left-1/2 top-[max(3.5rem,env(safe-area-inset-top))] z-10 flex w-max max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-2xl bg-slate-950/85 py-2.5 pl-5 pr-2.5 text-white shadow-xl backdrop-blur-sm">
      <p className="text-[15px] font-semibold">{invite ? `${invite.name} asks you for ${nameOf(invite)}` : `Waiting for ${asked!.name}…`}</p>
      {invite && <button type="button" onClick={() => drive.events.answer(true)} className={`${small} whitespace-nowrap bg-emerald-500 text-slate-950`}>Race{isTouch ? "" : " (Y)"}</button>}
      <button type="button" onClick={() => (invite ? drive.events.answer(false) : drive.events.quit())} className={`${small} whitespace-nowrap bg-white/15`}>{invite ? `Not now${isTouch ? "" : " (N)"}` : "Cancel"}</button>
    </div>
  );
}

function titleOf({ mine, others, isRecord }: Result): string {
  if (!others.length) return isRecord ? "Your best time" : "Finished";
  const faster = others.filter(({ seconds }) => seconds !== null && seconds < mine.seconds!);
  if (!faster.length) return others.every(({ seconds, hasLeft }) => seconds !== null || hasLeft) ? "You win" : "You are first";
  return others.length === 1 ? `${faster[0].name} wins` : `You are ${placeName(faster.length + 1)}`;
}

/** Who won, and the times. */
export function Results({ drive, result, friends }: { drive: Drive; result: Result; friends: string[] }) {
  const { setup, hasFriend, mine, others, to100, shifts } = result, { kind, laps, bots, strength } = setup, isDrag = kind === "drag";
  const timeOf = (seconds: number) => (isDrag ? `${seconds.toFixed(3)} s` : lapTime(seconds));
  const rows = [mine, ...others].sort((a, b) => (a.seconds ?? (a.hasLeft ? 2e9 : 1e9)) - (b.seconds ?? (b.hasLeft ? 2e9 : 1e9)));
  const first = rows[0].seconds!;
  const shifted = ((["perfect", "early", "late"] as const).map((one) => [shifts.filter((shift) => shift === one).length, one] as const)).filter(([count]) => count).map(([count, one]) => `${count} ${one === "perfect" ? one : `too ${one}`}`).join(", ");
  return (
    <div role="dialog" aria-label="Result" className="absolute left-1/2 top-1/2 z-10 max-h-[96vh] w-[min(34rem,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-white/10 bg-[#0b0d12]/90 p-6 text-white shadow-2xl backdrop-blur-md phone:p-4">
      <h2 className="text-3xl font-black phone:text-2xl">{titleOf(result)}</h2>
      <p className="text-sm text-slate-300">{isDrag ? "Drag race, a quarter of a mile" : `${laps === 1 ? "One lap" : `${laps} laps`} of the circuit${bots ? `, ${botsOf(bots)}, ${STRENGTH_NAMES[strength].toLowerCase()}` : ""}`}</p>
      <table className="mt-4 w-full text-[15px] phone:mt-2">
        <thead className="text-left text-sm text-slate-300"><tr><th className="font-normal">Driver</th><th className="font-normal">Car</th><th className="text-right font-normal">Time</th><th className="text-right font-normal">{isDrag ? "Top speed" : "Best lap"}</th></tr></thead>
        <tbody>
          {rows.map((one, i) => (
            <tr key={one === mine ? "me" : one.name} className={`border-t border-white/10 ${one === mine && others.length ? "text-amber-300" : ""}`}>
              <td className="py-2 font-bold phone:py-1">{others.length > 1 && <span className="inline-block w-6 tabular-nums opacity-60">{i + 1}</span>}{one.name}</td><td>{findCar(one.car).name}</td>
              <td className="text-right font-bold tabular-nums">{one.seconds === null ? (one.hasLeft ? "Gave up" : "Still driving") : i ? gapTime(one.seconds - first) : timeOf(one.seconds)}</td>
              <td className="text-right tabular-nums">{one.seconds === null ? "" : isDrag ? `${Math.round(one.speed)} km/h` : one.best ? lapTime(one.best) : "None clean"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {to100 !== null && <p className="mt-2 text-sm text-slate-300">You were at 100 km/h after {to100.toFixed(2)} s.{shifted && ` Your shifts: ${shifted}.`}{result.isRecord && others.length ? " This is your best drag race." : ""}</p>}
      <div className="mt-5 flex gap-2.5 phone:mt-3">
        <button type="button" className={main} disabled={hasFriend && !friends.length} onClick={() => drive.events.startRace(setup, !hasFriend)}>{others.length ? "Race again" : "Try again"}</button>
        <button type="button" className={second} onClick={() => drive.events.quit()}>Drive freely</button>
      </div>
    </div>
  );
}
