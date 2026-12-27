"use client";

import { useState } from "react";
import type { PlayState } from "@/game/play/quests";
import { shoreAwakeOf } from "@/game/rules/shore-story";
import { BOOKS, BOTH_LIGHTS, BOTH_MARK, GLASS_COLORS, glassesFound, storyPlace, type Book, type Chapter } from "@/game/rules/story";
import type { Marks } from "@/game/rules/progress";
import { heading } from "./Journal";
import { LetterPaper } from "./Popups";

/** Both stories. The one of the island you are on comes first. */
export function Story({ state }: { state: PlayState }) {
  const { marks, land } = state;
  const books = land === "home" ? [BOOKS.home, BOOKS.shore] : [BOOKS.shore, BOOKS.home];
  return (
    <div className="space-y-9">
      {marks.has(BOTH_MARK) && (
        <ol className="space-y-2">
          <Entry chapter={BOTH_LIGHTS} title="Two lights" button="The letter" />
        </ol>
      )}
      {books.map((book, i) => <OneBook key={book.land} book={book} marks={marks} isHere={i === 0} />)}
    </div>
  );
}

function OneBook({ book, marks, isHere }: { book: Book; marks: Marks; isHere: boolean }) {
  const place = storyPlace(marks, book.land);
  const isHome = book.land === "home";
  return (
    <section>
      {!isHere && <p className="mb-1 text-sm font-bold text-[#6f4a24]">{isHome ? "On your island" : "On Bramble's island, across the sea"}</p>}
      <h2 className={heading}>{book.title}</h2>
      <p className="mt-1 text-base">{book.intro}</p>
      {isHome ? <Glasses marks={marks} /> : <Boat marks={marks} />}
      <ol className="mt-4 space-y-2">
        {book.chapters.map((chapter, i) => {
          const isDone = marks.has(`chapter-${chapter.id}`);
          const isNow = place?.chapter === chapter;
          if (!isDone && !isNow) return <li key={chapter.id} className="rounded-2xl border-2 border-dashed border-[#e4d0a4] px-4 py-3 text-base text-slate-500">Chapter {i + 1}</li>;
          return (
            <Entry
              key={chapter.id} chapter={chapter} title={`${i + 1}. ${chapter.title}`} goal={isNow ? place?.step?.goal ?? "Read what you found" : undefined}
              button={!isDone ? undefined : isHome ? `${chapter.letter.from}'s letter` : "Diary page"}
            />
          );
        })}
      </ol>
    </section>
  );
}

/** One chapter. button opens its letter, once you have it. */
function Entry({ chapter, title, goal, button }: { chapter: Chapter; title: string; goal?: string; button?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <li className="rounded-2xl bg-[#f8ecd2] px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex-1 text-base font-bold">{title}</span>
        {button && (
          <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className="min-h-[44px] rounded-full bg-[#c9762b] px-4 text-sm font-bold text-white hover:bg-[#b4671f]">
            {isOpen ? "Close" : button}
          </button>
        )}
      </div>
      {goal && <p className="mt-1 text-base text-slate-700">{goal}</p>}
      {isOpen && <div className="mt-3 rounded-lg bg-[#fbf1da] p-5 ring-1 ring-[#e0c793]"><LetterPaper chapterId={chapter.id} /></div>}
    </li>
  );
}

function Glasses({ marks }: { marks: Marks }) {
  const glasses = glassesFound(marks);
  return (
    <p className="mt-3 flex gap-2" aria-label={`${glasses.filter(Boolean).length} of 6 pieces of glass found`}>
      {GLASS_COLORS.map((color, i) => (
        <span key={color} className="h-9 w-7" style={{ clipPath: "polygon(50% 0, 100% 35%, 80% 100%, 20% 100%, 0 35%)", backgroundColor: glasses[i] ? color : "#e9d8b3" }} />
      ))}
    </p>
  );
}

const PIECES = [["🪵", "Planks"], ["🍯", "Wax"], ["⛵", "Sail"], ["🏮", "Lamp"]];

/** How far The Answer is. */
function Boat({ marks }: { marks: Marks }) {
  const { boat } = shoreAwakeOf(marks);
  return (
    <ul className="mt-3 flex gap-2" aria-label={`${boat} of ${PIECES.length} parts of the boat are ready`}>
      {PIECES.map(([icon, name], i) => (
        <li key={name} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${i < boat ? "bg-[#c9762b] text-white" : "bg-[#f3e6c8] text-slate-500"}`}>
          <span aria-hidden="true" className={i < boat ? "" : "opacity-40 grayscale"}>{icon}</span>
          {name}
        </li>
      ))}
    </ul>
  );
}
