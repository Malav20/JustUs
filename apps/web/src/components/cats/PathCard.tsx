"use client";

import type { Compass } from "@/game/play/quests";
import type { PathView } from "@/game/play/stage";
import { Arrow } from "./Arrow";

/** Your own path: what to do next, and how far each of you is. */
export function PathCard({ path, compass, onOpen }: { path: PathView; compass: { current: Compass | null }; onOpen: () => void }) {
  const { icon, title, text, count, mine, theirs, partner } = path;
  return (
    <button type="button" onClick={onOpen} className="pointer-events-auto block w-full rounded-2xl bg-slate-900/60 p-3.5 phone:rounded-lg phone:bg-slate-900/45 phone:px-2 phone:py-1 text-left text-white shadow-lg backdrop-blur-md hover:bg-slate-900/75">
      <span className="block text-xs font-semibold uppercase tracking-wide text-emerald-200 phone:hidden"><span aria-hidden="true">{icon}</span> {title}</span>
      <span className="mt-1 flex items-center gap-3 phone:mt-0 phone:gap-2">
        <Arrow compass={compass} color="fill-emerald-300" />
        <span className="text-[15px] font-semibold leading-snug phone:line-clamp-3 phone:text-xs phone:leading-tight">
          {text}
          {count && <span className="ml-1.5 text-emerald-200">{count}</span>}
        </span>
      </span>
      <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm phone:hidden">
        <Dots name="You" {...mine} />
        <Dots name={partner ?? "Your partner"} {...theirs} />
      </span>
    </button>
  );
}

function Dots({ name, done, all }: { name: string; done: number; all: number }) {
  return (
    <span className="flex items-center gap-1.5">
      {name}
      <span className="flex gap-1" aria-hidden="true">{Array.from({ length: all }, (_, i) => <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < done ? "bg-emerald-300" : "bg-white/25"}`} />)}</span>
      <span className="sr-only">{done} of {all}</span>
    </span>
  );
}
