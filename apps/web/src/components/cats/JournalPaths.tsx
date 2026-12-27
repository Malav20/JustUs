"use client";

import { SWAP } from "@/game/play/paths";
import { ADVENTURES, dayPaths } from "@/game/rules/adventures";
import { adventureNow, otherRole, pathPlace, type Adventure, type Role } from "@/game/rules/paths";
import { readRecord } from "@/game/rules/records";
import { heading, type JournalProps } from "./Journal";

/** The adventures with a path for each of you. */
export function TwoPaths({ state, screen, shared }: JournalProps) {
  const { marks, day } = state;
  const now = adventureNow(marks, day);
  const isGrand = now !== null && ADVENTURES.includes(now);
  const myRole = screen.path?.role ?? "lion";
  const partner = screen.path?.partner ?? "Your partner";
  return (
    <section>
      <h2 className={heading}>Two paths</h2>
      <p className="mt-1 text-base">Each of you has tasks of your own. Then you meet, and do something together. {ADVENTURES.every(({ mark }) => marks.has(mark)) ? "Every day brings new ones." : "After these four, every day brings new ones."}</p>
      <ul className="mt-2 space-y-2">
        {ADVENTURES.map((adventure) => {
          const isDone = marks.has(adventure.mark);
          return (
            <li key={adventure.id} className={`rounded-2xl px-4 py-3 text-base ${adventure === now ? "bg-emerald-100" : "bg-[#f8ecd2]"}`}>
              <span className="flex items-center gap-3">
                <span aria-hidden="true" className={`text-2xl ${isDone || adventure === now ? "" : "opacity-40 grayscale"}`}>{adventure.icon}</span>
                <strong className="flex-1">{adventure.title}</strong>
                <span className="text-sm text-slate-600">{isDone ? "Done together ✓" : adventure === now ? "" : "Comes later"}</span>
              </span>
              {adventure === now && <Both adventure={now} {...{ marks, myRole, partner }} />}
            </li>
          );
        })}
        {!isGrand && (
          <li className="rounded-2xl bg-emerald-100 px-4 py-3 text-base">
            <span className="flex items-center gap-3"><span aria-hidden="true" className="text-2xl">{dayPaths(day).icon}</span><strong className="flex-1">{dayPaths(day).title}</strong></span>
            {now ? <Both adventure={now} {...{ marks, myRole, partner }} /> : <p className="mt-1">Done for today ✓ New paths come tomorrow.</p>}
          </li>
        )}
      </ul>
      {now && (
        <button type="button" onClick={() => shared.change("state", SWAP, { n: ((readRecord(screen.records, "state", SWAP)?.n ?? 0) + 1) % 1000, text: "" })} className="mt-2 min-h-[44px] rounded-full bg-[#f3e2bd] px-5 text-[15px] font-bold">
          🔄 Swap paths with each other
        </button>
      )}
    </section>
  );
}

function Both({ adventure, marks, myRole, partner }: { adventure: Adventure; marks: ReadonlySet<string>; myRole: Role; partner: string }) {
  const theirs = pathPlace(adventure, otherRole(myRole), marks), mine = pathPlace(adventure, myRole, marks);
  const steps = adventure.paths[myRole], left = steps.length - mine.done - 1;
  return (
    <div className="mt-1 space-y-2">
      <p>{adventure.intro}</p>
      <ul className="space-y-1">
        {steps.slice(0, mine.done + 1).map((step, i) => (
          <li key={step.id} className={i < mine.done ? "text-slate-500 line-through" : "font-bold"}>{i < mine.done ? "✓" : "👣"} {step.goal}</li>
        ))}
        {left > 0 && <li className="text-slate-500">…and {left} more after that</li>}
        {!mine.step && <li className="font-bold">Your part is done!</li>}
      </ul>
      <p className="text-sm text-slate-600">{partner}: {theirs.done} of {theirs.all} done. {theirs.step ? "What they are up to is their secret." : "They are waiting for you!"}</p>
    </div>
  );
}
