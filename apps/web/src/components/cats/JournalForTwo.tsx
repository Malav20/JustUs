"use client";

import { useEffect, useState } from "react";
import { listPhotos, throwAway, type Photo } from "@/game/album";
import { whereIs } from "@/game/rules/places";
import { listRecords } from "@/game/rules/records";
import { nextOwnDay } from "@/game/rules/seasons";
import { MOST_SKIES, STARS, colorOf, readLines, type Line } from "@/game/rules/stars";
import { heading, type JournalProps } from "./Journal";
import { TwoPaths } from "./JournalPaths";

const NOTE_ICONS = { letter: "💌", rose: "🌹", tulip: "🌷", heart: "❤️" };
const DAY_ICONS = ["🎂", "💍", "💕", "✈️", "🎓", "🏡"];
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2028, i, 1).toLocaleDateString(undefined, { month: "long" }));

/** Notes for each other, days that belong to you, and your own constellations. */
export function Us(props: JournalProps) {
  const { screen, shared, myName, today } = props;
  const notes = listRecords(screen.records, "note").sort((a, b) => b[1].written - a[1].written);
  const waiting = notes.filter(([, note]) => note.from !== myName && !note.isRead);
  const days = listRecords(screen.records, "day").sort((a, b) => a[1].month - b[1].month || a[1].date - b[1].date);
  const next = nextOwnDay(today, days);
  const skies = listRecords(screen.records, "sky").sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return (
    <div className="space-y-7">
      <TwoPaths {...props} />
      <section>
        <h2 className={heading}>Notes on the island</h2>
        {waiting.length > 0 && <p className="mt-2 rounded-2xl bg-rose-100 px-4 py-3 text-base font-semibold">{waiting.length === 1 ? "A note is waiting for you!" : `${waiting.length} notes are waiting for you!`}</p>}
        {notes.length === 0 && <p className="mt-2 text-base">Leave a letter, a flower or a heart anywhere on the island, and your partner will find it there. Open the moves menu and pick <strong>Leave a note</strong>.</p>}
        <ul className="mt-2 space-y-2">
          {notes.map(([id, note]) => (
            <li key={id} className="flex items-center gap-3 rounded-2xl bg-[#f8ecd2] px-4 py-3 text-base">
              <span aria-hidden="true" className="text-2xl">{NOTE_ICONS[note.kind]}</span>
              <span className="flex-1">
                {note.from === myName ? "From you" : `From ${note.from}`}, {whereIs(note.x, note.y, note.z)}
                <span className="block text-sm text-slate-600">{note.from === myName ? (note.isRead ? "Has been read" : "Not read yet") : note.isRead ? "You have read it" : "Go and find it!"}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className={heading}>Your own days</h2>
        <p className="mt-1 text-base">Birthdays, your anniversary, the day you met: the village celebrates with cake, balloons and fireworks.</p>
        {next && <p className="mt-2 rounded-2xl bg-amber-200/70 px-4 py-3 text-base font-semibold">{next.day.icon} {next.day.name} {next.inDays === 0 ? "is today!" : next.inDays === 1 ? "is tomorrow!" : `is in ${next.inDays} days`}</p>}
        <ul className="mt-2 space-y-2">
          {days.map(([id, day]) => (
            <li key={id} className="flex items-center gap-3 rounded-2xl bg-[#f8ecd2] px-4 py-2 text-base">
              <span aria-hidden="true" className="text-2xl">{day.icon}</span>
              <span className="flex-1"><strong>{day.name}</strong>, {day.date} {MONTHS[day.month - 1]}</span>
              <button type="button" onClick={() => shared.change("day", id, null)} className="min-h-[44px] rounded-full px-3 text-sm font-semibold text-[#8a4f1d] underline">Remove</button>
            </li>
          ))}
        </ul>
        <AddDay onAdd={(day) => shared.change("day", `${Date.now().toString(36)}`, day)} />
      </section>
      <section>
        <h2 className={heading}>Your constellations{skies.length > 0 && <span className="font-semibold text-slate-500"> {skies.length} of {MOST_SKIES}</span>}</h2>
        <p className="mt-1 text-base">{skies.length ? "They shine every night in the south, over both islands." : "Sit down on the blanket on the hill, or on Bramble's headland, and join up the stars. What you draw and name together shines every night."}</p>
        <ul className="mt-2 grid grid-cols-2 gap-2">
          {skies.map(([id, { name, lines }]) => (
            <li key={id} className="overflow-hidden rounded-2xl bg-[#f8ecd2] text-center">
              <Constellation lines={readLines(lines)} color={colorOf(id)} name={name} />
              <span className="block break-words px-3 pt-2 text-base font-bold leading-tight">{name}</span>
              <button type="button" onClick={() => shared.change("sky", id, null)} className="min-h-[44px] px-3 text-sm font-semibold text-[#8a4f1d] underline">Remove</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** A small picture of some stars and the lines between them. */
function Constellation({ lines, color, name }: { lines: Line[]; color: string; name: string }) {
  const used = [...new Set(lines.flat())];
  // East is on the left when you look south
  const at = (n: number) => ({ x: -STARS[n].side * Math.cos((STARS[n].up * Math.PI) / 180), y: -STARS[n].up });
  const points = used.map(at);
  const [left, right] = [Math.min(...points.map(({ x }) => x)), Math.max(...points.map(({ x }) => x))];
  const [top, bottom] = [Math.min(...points.map(({ y }) => y)), Math.max(...points.map(({ y }) => y))];
  const size = Math.max(right - left, (bottom - top) * 1.6, 8) * 1.3;
  const box = [(left + right - size) / 2, (top + bottom - size / 1.6) / 2, size, size / 1.6];
  return (
    <svg role="img" aria-label={`The constellation ${name}`} viewBox={box.join(" ")} className="block aspect-[8/5] w-full bg-gradient-to-b from-[#131b45] to-[#2a3a70]">
      {lines.map(([a, b]) => <line key={`${a} ${b}`} x1={at(a).x} y1={at(a).y} x2={at(b).x} y2={at(b).y} stroke={color} strokeOpacity={0.75} strokeWidth={size * 0.009} />)}
      {used.map((n) => <circle key={n} cx={at(n).x} cy={at(n).y} r={size * (0.012 + 0.012 * STARS[n].bright)} fill={STARS[n].color} />)}
    </svg>
  );
}

function AddDay({ onAdd }: { onAdd: (day: { name: string; month: number; date: number; icon: string }) => void }) {
  const [name, setName] = useState("");
  const [month, setMonth] = useState(1);
  const [date, setDate] = useState(1);
  const [icon, setIcon] = useState(DAY_ICONS[0]);
  const longest = new Date(2028, month, 0).getDate(); // 2028 has a 29 February
  const field = "h-12 rounded-xl border border-[#dcc38e] bg-white/80 px-3 text-base focus:outline-none focus:ring-2 focus:ring-[#c9762b]";
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd({ name: name.trim(), month, date: Math.min(date, longest), icon });
    setName("");
  };
  return (
    <form onSubmit={add} onKeyDown={(e) => e.stopPropagation()} className="mt-3 flex flex-wrap items-end gap-2 rounded-2xl border-2 border-dashed border-[#e4d0a4] p-3">
      <label className="min-w-[11rem] flex-1 text-sm font-semibold">Name of the day<input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} className={`mt-1 block w-full select-text ${field}`} /></label>
      <label className="text-sm font-semibold">Day<select value={Math.min(date, longest)} onChange={(e) => setDate(Number(e.target.value))} className={`mt-1 block ${field}`}>{Array.from({ length: longest }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
      <label className="text-sm font-semibold">Month<select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={`mt-1 block ${field}`}>{MONTHS.map((words, i) => <option key={words} value={i + 1}>{words}</option>)}</select></label>
      <label className="text-sm font-semibold">Picture<select value={icon} onChange={(e) => setIcon(e.target.value)} className={`mt-1 block ${field}`}>{DAY_ICONS.map((picture) => <option key={picture}>{picture}</option>)}</select></label>
      <button type="submit" disabled={!name.trim()} className="h-12 rounded-full bg-[#c9762b] px-6 text-base font-bold text-white disabled:opacity-40">Add</button>
    </form>
  );
}

/** The album. It is read again whenever a photo is taken or arrives. */
export function Photos({ count }: { count: number }) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    let isGone = false;
    listPhotos().then((found) => { if (!isGone) setPhotos(found); });
    return () => { isGone = true; };
  }, [count]);
  if (!photos) return null;
  const shown = photos.find((photo) => photo.id === open);
  const dateOf = (photo: Photo) => new Date(photo.at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  if (shown) {
    return (
      <div>
        <img src={shown.data} alt={`Photo of ${dateOf(shown)}`} className="w-full rounded-2xl" />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="flex-1 text-base font-semibold">{dateOf(shown)}</span>
          <a href={shown.data} download={`paw-island-${new Date(shown.at).toISOString().slice(0, 10)}.jpg`} className="grid min-h-[44px] place-items-center rounded-full bg-[#c9762b] px-5 text-[15px] font-bold text-white">Download</a>
          <button type="button" onClick={() => throwAway(shown.id).then(() => { setPhotos(photos.filter((photo) => photo !== shown)); setOpen(null); })} className="min-h-[44px] rounded-full bg-[#f3e2bd] px-5 text-[15px] font-bold">Delete</button>
          <button type="button" onClick={() => setOpen(null)} className="min-h-[44px] rounded-full bg-[#f3e2bd] px-5 text-[15px] font-bold">Back</button>
        </div>
      </div>
    );
  }
  return (
    <div>
      <h2 className={heading}>Your album</h2>
      {photos.length === 0 && <p className="mt-2 text-base">No photos yet. The 📸 button takes one of whatever you see, and your partner gets it, too.</p>}
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((photo) => (
          <li key={photo.id}>
            <button type="button" onClick={() => setOpen(photo.id)} className="block w-full bg-white p-2 pb-3 text-center text-sm font-semibold shadow-md">
              <img src={photo.data} alt="" className="mb-2 aspect-[8/5] w-full object-cover" />
              {dateOf(photo)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
