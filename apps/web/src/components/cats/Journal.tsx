"use client";

import { useEffect, useRef, useState } from "react";
import { COATS } from "@/game/animal/coats";
import type { PlayState } from "@/game/play/quests";
import type { ScreenState, Shared } from "@/game/play/stage";
import { pairWishMark, pairWishOf, presentOf, wishMark, wishesOf } from "@/game/rules/daily";
import { DATE_PARTS, countDates, dateMark, wholeDateMark } from "@/game/rules/date";
import { FISH_KINDS } from "@/game/rules/pastimes";
import { readRecord } from "@/game/rules/records";
import { OUTFITS, findOutfit, howToGet, ownedOutfits } from "@/game/rules/outfits";
import { FISH_COUNT, YARN_COUNT, countHearts, countMarks, friendshipOf } from "@/game/rules/progress";
import { SEA_FINDS, SEA_FLOATS } from "@/game/rules/sea-finds";
import { landAt, type LandId } from "@/game/rules/terrain";
import { BELLS, HIDDEN_PLACES } from "@/game/rules/treasures";
import { VILLAGERS, favourState, hasMet, landOf } from "@/game/rules/villagers";
import { AnimalPicker } from "./AnimalPicker";
import { aboveDock, beside, besidePanel } from "./beside";
import { Photos, Us } from "./JournalForTwo";
import { Kitchen } from "./JournalKitchen";
import { Story } from "./JournalStory";
import type { MyLook } from "./saved";

export type JournalPage = "today" | "story" | "finds" | "friends" | "kitchen" | "us" | "photos" | "wardrobe";

const PAGES: { id: JournalPage; name: string; icon: string }[] = [
  { id: "today", name: "Today", icon: "☀️" },
  { id: "story", name: "Story", icon: "💌" },
  { id: "finds", name: "Finds", icon: "🧶" },
  { id: "friends", name: "Friends", icon: "🐾" },
  { id: "kitchen", name: "Food", icon: "🍲" },
  { id: "us", name: "Us", icon: "💛" },
  { id: "photos", name: "Photos", icon: "📸" },
  { id: "wardrobe", name: "Wardrobe", icon: "🧣" },
];

const COLLARS = ["#c8323c", "#e0a03c", "#4f9a55", "#3a7bd5", "#8a5fc0", "#ef8fb0", "#2b2a30", "#f4ecdc"];

export interface JournalProps {
  page: JournalPage;
  onPage: (page: JournalPage) => void;
  state: PlayState;
  look: MyLook;
  onLook: (look: MyLook) => void;
  /** Shows a look on your animal without keeping it. Null ends that. */
  onTry: (look: MyLook | null) => void;
  screen: ScreenState;
  shared: Shared;
  myName: string;
  today: Date;
  volume: number;
  onVolume: (volume: number) => void;
  /** Null without a call. */
  callVolume: number | null;
  onCallVolume: (volume: number) => void;
  isTouch: boolean;
  onClose: () => void;
}

export function Journal(props: JournalProps) {
  const { page, onPage, state, onClose, volume, onVolume, callVolume, onCallVolume, screen } = props;
  // On a phone the row of pages is wider than the screen
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => { tabs.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [page]);
  return (
    <div className={`${beside} ${props.isTouch ? "" : aboveDock}`}>
      <div role="dialog" aria-label="Journal" className={`${besidePanel} flex flex-col overflow-hidden rounded-3xl bg-[#fffaf0] text-slate-800 shadow-2xl`}>
        <div className="flex items-center gap-0.5 bg-[#ecd3a4] p-1.5 phone:p-1">
          <div ref={tabs} className="flex min-w-0 flex-1 gap-0.5 phone:overflow-x-auto phone:[scrollbar-width:none] phone:[&::-webkit-scrollbar]:hidden">
          {PAGES.map(({ id, name, icon }) => (
            <button
              key={id}
              type="button"
              aria-current={page === id ? "page" : undefined}
              onClick={() => onPage(id)}
              className={`flex min-h-[52px] min-w-0 flex-1 flex-col phone:min-h-[48px] phone:w-[3.9rem] phone:flex-none items-center justify-center rounded-2xl text-xs font-bold ${page === id ? "bg-[#fffaf0] text-[#8a4f1d]" : "text-[#6f4a24] hover:bg-white/40"}`}
            >
              <span aria-hidden="true" className="text-xl leading-tight">{icon}</span>
              {name}
            </button>
          ))}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="h-12 w-10 shrink-0 rounded-2xl text-2xl font-bold text-[#6f4a24] hover:bg-white/40">×</button>
        </div>
        <div key={page} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 phone:p-4">
          {page === "today" && <Today state={state} screen={screen} />}
          {page === "story" && <Story state={state} />}
          {page === "finds" && <Finds state={state} screen={screen} />}
          {page === "friends" && <Friends state={state} />}
          {page === "kitchen" && <Kitchen marks={state.marks} screen={screen} />}
          {page === "us" && <Us {...props} />}
          {page === "photos" && <Photos count={screen.photos} />}
          {page === "wardrobe" && <Wardrobe {...props} />}
        </div>
        <div className={`flex flex-wrap gap-x-8 border-t border-[#ecd9b4] px-6 py-2 text-sm font-semibold text-[#6f4a24] phone:justify-between phone:gap-x-3 phone:px-4 phone:py-1 ${page === "today" ? "" : "phone:hidden"}`}>
          <Slider name="Game sound" value={volume} onChange={onVolume} />
          {callVolume !== null && <Slider name="Voices" value={callVolume} onChange={onCallVolume} />}
        </div>
      </div>
    </div>
  );
}

function Slider({ name, value, onChange }: { name: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="flex items-center gap-3 phone:gap-2 phone:text-xs">
      {name}
      <input type="range" min={0} max={1} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-9 w-36 accent-[#c9762b] phone:w-24" />
    </label>
  );
}

function Tick({ isDone }: { isDone: boolean }) {
  return (
    <span aria-label={isDone ? "Done" : "Not yet"} className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${isDone ? "bg-rose-500 text-white" : "border-2 border-[#dcc79d] text-transparent"}`}>
      ♥
    </span>
  );
}

export const heading = "text-lg font-bold text-[#8a4f1d]";
const small = "mt-4 text-sm font-bold text-[#6f4a24]";

const IN_THE_SEA = [...SEA_FLOATS, ...SEA_FINDS];

/** The island you are on comes first. */
const byLand = (here: LandId): { land: LandId; name: string }[] => {
  const lands: { land: LandId; name: string }[] = [{ land: "home", name: "On your island" }, { land: "shore", name: "On Bramble's island" }];
  return here === "home" ? lands : lands.reverse();
};

function Today({ state, screen }: { state: PlayState; screen: ScreenState }) {
  const { marks, day, land } = state;
  const pairWish = pairWishOf(day);
  const present = presentOf(day);
  const { level, into, span } = friendshipOf(countHearts(marks));
  return (
    <div className="space-y-6">
      {screen.celebrations.map((celebration) => (
        <section key={celebration.id} className="flex items-center gap-4 rounded-2xl bg-amber-200/70 px-4 py-3">
          <span aria-hidden="true" className="text-4xl">{celebration.icon}</span>
          <span><strong className="block text-lg">{celebration.title}</strong>{celebration.text}</span>
        </section>
      ))}
      <section>
        <h2 className={heading}>Friendship level {level}</h2>
        <div className="mt-2 h-4 overflow-hidden rounded-full bg-[#f0e0c0]">
          <div className="h-full rounded-full bg-rose-400" style={{ width: `${(into / span) * 100}%` }} />
        </div>
        <p className="mt-1.5 text-sm text-slate-600">{span - into} more hearts to level {level + 1}. Everything either of you does counts for both.</p>
      </section>
      <section>
        <h2 className={heading}>Today&apos;s wishes</h2>
        {byLand(land).map((place) => (
          <div key={place.land}>
            <h3 className={small}>{place.name}</h3>
            <ul className="mt-2 space-y-2">
              {wishesOf(day, place.land).map((wish) => (
                <li key={wish.id} className="flex items-center gap-3 rounded-2xl bg-[#f8ecd2] px-4 py-3 text-base">
                  <span aria-hidden="true" className="text-2xl">{wish.icon}</span>
                  <span className="flex-1">{wish.text}</span>
                  <Tick isDone={marks.has(wishMark(day, wish))} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <section>
        <h2 className={heading}>A wish for the two of you</h2>
        <p className="mt-2 flex items-center gap-3 rounded-2xl bg-rose-100 px-4 py-3 text-base">
          <span aria-hidden="true" className="text-2xl">{pairWish.icon}</span>
          <span className="flex-1">{pairWish.text}</span>
          <Tick isDone={marks.has(pairWishMark(day))} />
        </p>
      </section>
      <section>
        <h2 className={heading}>A date night {countDates(marks) > 0 && <span className="font-semibold text-slate-500">{countDates(marks)} so far</span>}</h2>
        <div className="mt-2 rounded-2xl bg-gradient-to-br from-indigo-900 to-rose-900 p-4 text-white">
          <ul className="space-y-3">
            {DATE_PARTS.map(({ id, icon, text, hint }) => {
              const isDone = marks.has(dateMark(day, id));
              return (
                <li key={id} className="flex items-center gap-3 text-base">
                  <span aria-hidden="true" className="text-2xl">{icon}</span>
                  <span className="flex-1"><strong className="block font-bold">{text}</strong>{!isDone && <span className="block text-sm text-indigo-100/85">{hint}</span>}</span>
                  <Tick isDone={isDone} />
                </li>
              );
            })}
          </ul>
          <p className="mt-3 border-t border-white/20 pt-3 text-sm font-semibold text-amber-200">{marks.has(wholeDateMark(day)) ? "What an evening. This one belongs to the two of you." : "All three on one day make a date night, with a surprise at the end."}</p>
        </div>
      </section>
      <section>
        <h2 className={heading}>Today&apos;s present</h2>
        <p className="mt-2 flex items-center gap-3 rounded-2xl bg-[#f8ecd2] px-4 py-3 text-base">
          <span aria-hidden="true" className="text-2xl">🎁</span>
          <span className="flex-1">{marks.has(present.mark) ? "You found it! Tomorrow there will be another one." : `Somebody hid it ${present.near}.`}</span>
          <Tick isDone={marks.has(present.mark)} />
        </p>
      </section>
    </div>
  );
}

function Finds({ state: { marks, land }, screen }: { state: PlayState; screen: ScreenState }) {
  const best = (id: string) => readRecord(screen.records, "best", id);
  const [race, rally, dance] = [best("race"), best("rally"), best("dance")];
  const row = (icon: string, name: string, start: string, total: number) => (
    <li className="flex items-center gap-3 rounded-2xl bg-[#f8ecd2] px-4 py-3">
      <span aria-hidden="true" className="text-2xl">{icon}</span>
      <span className="flex-1 text-base font-bold">{name}</span>
      <span className="text-base font-bold text-[#8a4f1d]">{countMarks(marks, start)} of {total}</span>
    </li>
  );
  return (
    <div className="space-y-6">
      <ul className="space-y-2">
        {row("🧶", "Yarn balls", "yarn-", YARN_COUNT)}
        {row("🐟", "Golden fish", "fish-", FISH_COUNT)}
        {row("🔔", "Little bells on Bramble's island", "bell-", BELLS.length)}
      </ul>
      <section>
        <h2 className={heading}>What you caught <span className="font-semibold text-slate-500">{countMarks(marks, "catch-")} of {FISH_KINDS.length}</span></h2>
        <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {FISH_KINDS.map((fish) => {
            const isCaught = marks.has(`catch-${fish.id}`);
            const biggest = best(`fish-${fish.id}`);
            return (
              <li key={fish.id} className="flex min-h-[7rem] flex-col items-center justify-center gap-1 rounded-2xl bg-[#f8ecd2] p-2 text-center text-sm">
                <span aria-hidden="true" className={`text-3xl ${isCaught ? "" : "opacity-20 brightness-0"}`}>{fish.icon}</span>
                {isCaught ? fish.name : fish.water === "sea" ? "In the sea" : "In the pond"}
                {biggest && <span className="text-xs text-slate-600">{biggest.score} cm, {biggest.who}</span>}
              </li>
            );
          })}
        </ul>
        {(race || rally || dance) && (
          <p className="mt-3 rounded-2xl bg-[#f8ecd2] px-4 py-3 text-base">
            {race && <span className="block">🏁 Fastest race: <strong>{race.score.toFixed(1)} s</strong>, {race.who}</span>}
            {dance && <span className="block">💃 Best dance: <strong>{dance.score}</strong> times in step</span>}
            {rally && <span className="block">🧶 Longest rally: <strong>{rally.score}</strong> times back and forth</span>}
          </p>
        )}
      </section>
      <section>
        <h2 className={heading}>Secret places</h2>
        {byLand(land).map((side) => (
          <div key={side.land}>
            <h3 className={small}>{side.name}</h3>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {HIDDEN_PLACES.filter((place) => landAt(place.z) === side.land).map((place) => (
                <li key={place.id} className="flex items-center gap-3 rounded-2xl bg-[#f8ecd2] px-4 py-3 text-base">
                  <span className="flex-1">{marks.has(place.id) ? place.name : "Not found yet"}</span>
                  <Tick isDone={marks.has(place.id)} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <section>
        <h2 className={heading}>From the sea <span className="font-semibold text-slate-500">{IN_THE_SEA.filter((find) => marks.has(find.id)).length} of {IN_THE_SEA.length}</span></h2>
        <p className="mt-1 text-sm">Between the two islands. Some of it floats on the waves, the rest is down on the reef.</p>
        <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {IN_THE_SEA.map((find) => {
            const isFound = marks.has(find.id);
            return (
              <li key={find.id} className="flex min-h-[6.5rem] flex-col items-center justify-center gap-1 rounded-2xl bg-[#e3f0ee] p-2 text-center text-sm">
                <span aria-hidden="true" className={`text-3xl ${isFound ? "" : "opacity-20 grayscale"}`}>{find.icon}</span>
                {isFound ? find.name : "?"}
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <h2 className={heading}>Keepsakes from friends</h2>
        <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {VILLAGERS.flatMap((villager) => villager.keepsakes).map((keepsake) => {
            const isOwned = marks.has(`keep-${keepsake.id}`);
            return (
              <li key={keepsake.id} className="flex min-h-[6.5rem] flex-col items-center justify-center gap-1 rounded-2xl bg-[#f8ecd2] p-3 text-center text-sm">
                <span aria-hidden="true" className={`text-3xl ${isOwned ? "" : "opacity-20 grayscale"}`}>{keepsake.icon}</span>
                {isOwned ? keepsake.name : "?"}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function Friends({ state: { marks, land } }: { state: PlayState }) {
  return (
    <div className="space-y-6">
      {byLand(land).map((side) => (
        <section key={side.land}>
          <h2 className={heading}>{side.name}</h2>
          <ul className="mt-2 space-y-2">
            {VILLAGERS.filter((villager) => landOf(villager) === side.land).map((villager) => {
              const state = favourState(villager, marks);
              const isKnown = hasMet(villager.id, marks);
              const news = { none: "Stop by for a chat. Someone may need your help.", busy: villager.favour.goal, ready: "Is waiting to thank you!", done: "Is glad to have friends like you." }[state];
              return (
                <li key={villager.id} className="flex items-center gap-4 rounded-2xl bg-[#f8ecd2] px-4 py-3">
                  <span aria-hidden="true" className={`text-3xl ${isKnown ? "" : "opacity-30 grayscale"}`}>{COATS.find((coat) => coat.id === villager.coat)!.species === "dog" ? "🐶" : "🐱"}</span>
                  <span className="flex-1">
                    <span className="block text-base font-bold">{isKnown ? villager.name : "Someone you haven't met"}</span>
                    {isKnown && <span className="block text-sm text-slate-600">{news}</span>}
                  </span>
                  {isKnown && <Tick isDone={state === "done"} />}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Wardrobe({ state, look, onLook, onTry }: JournalProps) {
  const [trying, setTrying] = useState<string | null>(null);
  const isTrying = useRef(false);
  isTrying.current = trying !== null;
  useEffect(() => () => { if (isTrying.current) onTry(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const keep = (next: MyLook) => {
    setTrying(null);
    onLook(next);
  };
  const tryOn = (id: string) => {
    const isOn = id !== trying;
    setTrying(isOn ? id : null);
    onTry(isOn ? { ...look, outfits: putOn(look.outfits, id) } : null);
  };
  const owned = ownedOutfits(state.marks);
  const choice = "min-h-[44px] rounded-full px-4 text-[15px] font-semibold";
  const isWorn = (id: string) => look.outfits.includes(id);
  const wear = (id: string) => keep({ ...look, outfits: isWorn(id) ? look.outfits.filter((other) => other !== id) : putOn(look.outfits, id) });
  return (
    <div className="space-y-6">
      <section>
        <h2 className={`${heading} mb-2`}>Your animal</h2>
        <AnimalPicker isOnPaper coat={look.coat} onCoat={(coat) => keep({ ...look, coat })} />
      </section>
      <section>
        <h2 className={heading}>Collar</h2>
        <div className="mt-2 flex flex-wrap gap-2.5">
          <button type="button" aria-pressed={!look.collar} onClick={() => keep({ ...look, collar: null })} className={`${choice} ${look.collar ? "bg-[#f3e2bd] hover:bg-[#ebd5a5]" : "bg-[#c9762b] text-white"}`}>None</button>
          {COLLARS.map((color) => (
            <button key={color} type="button" aria-label={`Collar ${color}`} aria-pressed={look.collar === color} onClick={() => keep({ ...look, collar: color })} className={`h-11 w-11 rounded-full border-4 ${look.collar === color ? "border-[#c9762b]" : "border-white shadow"}`} style={{ background: color }} />
          ))}
        </div>
      </section>
      <section>
        <h2 className={heading}>Things to wear <span className="font-semibold text-slate-500">{owned.size} of {OUTFITS.length}</span></h2>
        <p className="mt-1 text-sm">Tap anything to see it on you. The pale ones aren't yours yet, but you can try them on.</p>
        <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {OUTFITS.map((outfit) => (
            <li key={outfit.id}>
              <button
                type="button"
                aria-pressed={isWorn(outfit.id) || trying === outfit.id}
                onClick={() => (owned.has(outfit.id) ? wear(outfit.id) : tryOn(outfit.id))}
                className={`flex h-full min-h-[7.5rem] w-full flex-col items-center justify-center gap-1 rounded-2xl p-3 text-center text-sm font-semibold ${isWorn(outfit.id) ? "bg-[#c9762b] text-white" : owned.has(outfit.id) ? "bg-[#f3e2bd] hover:bg-[#ebd5a5]" : `bg-[#f9f1df] text-slate-500 hover:bg-[#f3e8cf] ${trying === outfit.id ? "ring-[3px] ring-inset ring-[#c9762b]" : ""}`}`}
              >
                <span aria-hidden="true" className={`text-3xl ${owned.has(outfit.id) || trying === outfit.id ? "" : "opacity-30 grayscale"}`}>{outfit.icon}</span>
                {outfit.name}
                {!owned.has(outfit.id) && <span className="text-xs font-normal">{trying === outfit.id && <b className="block text-[#8a4f1d]">Trying it on</b>}{howToGet(outfit.id)}</span>}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** One thing for each place to wear it: a new hat takes the old one off. */
export function putOn(outfits: string[], id: string): string[] {
  const slot = findOutfit(id)?.slot;
  return [...outfits.filter((other) => findOutfit(other)?.slot !== slot), id];
}
