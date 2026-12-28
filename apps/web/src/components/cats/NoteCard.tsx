"use client";

import type { Compass } from "@/game/play/quests";
import type { NoteView } from "@/game/play/stage";
import { Arrow } from "./Arrow";

/** Your partner has left you something: what it is, and which way. */
export function NoteCard({ note, compass }: { note: NoteView; compass: { current: Compass | null } }) {
  return (
    <div role="status" className="rounded-2xl bg-slate-900/60 p-3.5 phone:rounded-lg phone:bg-slate-900/45 phone:px-2 phone:py-1 text-white shadow-lg backdrop-blur-md">
      <p className="text-xs font-semibold uppercase tracking-wide text-sky-200 phone:hidden"><span aria-hidden="true">{note.icon}</span> {note.title}</p>
      <div className="mt-1 flex items-center gap-3 phone:mt-0 phone:gap-2">
        <Arrow compass={compass} color="fill-sky-300" />
        <p className="text-[15px] font-semibold leading-snug phone:line-clamp-3 phone:text-xs phone:leading-tight">
          <span aria-hidden="true" className="hidden phone:inline">{note.icon} </span>
          {note.text}
          {note.more > 0 && <span className="ml-1.5 whitespace-nowrap text-sky-200">+{note.more} more</span>}
        </p>
      </div>
    </div>
  );
}
