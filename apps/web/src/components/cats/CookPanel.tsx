"use client";

import { useEffect, useRef } from "react";
import type { Meals } from "@/game/play/meals";
import { countOf } from "@/game/play/pantry";
import type { ScreenState } from "@/game/play/stage";
import { DISHES, EFFECTS, FOODS, GOLDEN, donenessAt, findDish, findFood, missingFor, needsOf, type Dish } from "@/game/rules/food";
import type { Marks } from "@/game/rules/progress";
import { aboveDock, beside, besidePanel } from "./beside";

interface CookPanelProps {
  meals: Meals;
  screen: ScreenState;
  marks: Marks;
  isTouch: boolean;
  onClose: () => void;
}

/** Shown at a fire: what you have, and what you can cook with it. */
export function CookPanel({ meals, screen, marks, isTouch, onClose }: CookPanelProps) {
  const { records, cooking } = screen;
  if (cooking) return <Pot dish={findDish(cooking.dish)!} since={cooking.since} isTouch={isTouch} onTake={() => meals.takeOff()} />;
  const count = (id: Parameters<typeof countOf>[1]) => countOf(records, id);
  const isReady = (dish: Dish) => missingFor(dish, count).length === 0;
  const dishes = [...DISHES].sort((a, b) => Number(isReady(b)) - Number(isReady(a)));
  return (
    <div className={`${beside} ${isTouch ? "" : aboveDock}`}>
      <div role="dialog" aria-label="Cook something" className={`${besidePanel} flex flex-col overflow-hidden rounded-3xl bg-[#fffaf0] text-slate-800 shadow-2xl`}>
        <div className="flex items-center justify-between bg-[#ecd3a4] py-1.5 pl-5 pr-2 phone:py-0">
          <h2 className="text-lg font-bold text-[#8a4f1d]">What shall we cook?</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="h-12 w-12 rounded-2xl text-2xl font-bold text-[#6f4a24] hover:bg-white/40">×</button>
        </div>
        <Shelf count={count} />
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 pb-4 pt-1 phone:px-3">
          {dishes.map((dish) => {
            const isPossible = isReady(dish);
            const isKnown = marks.has(`dish-${dish.id}`);
            return (
              <li key={dish.id} className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 phone:px-3 phone:py-2 ${isPossible ? "bg-[#f6e3b8]" : "bg-[#f9f1df]"}`}>
                <span aria-hidden="true" className={`text-4xl ${isPossible ? "" : "opacity-45"}`}>{dish.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold">{dish.name}{!isKnown && <span className="ml-2 rounded-full bg-rose-500 px-2 py-0.5 text-xs font-bold text-white">New</span>}</span>
                  <Needs dish={dish} count={count} />
                  <span className="mt-0.5 block text-sm text-slate-600"><span aria-hidden="true">{EFFECTS[dish.effect].icon}</span> {EFFECTS[dish.effect].text}</span>
                </span>
                <button type="button" disabled={!isPossible} onClick={() => meals.cook(dish.id)} className="min-h-[48px] rounded-full bg-[#c9762b] px-5 phone:px-4 text-base font-bold text-white hover:bg-[#b4671f] disabled:bg-[#e3d3b2] disabled:text-[#8b7856]">Cook</button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** Everything in the pantry, in one row. */
export function Shelf({ count }: { count: (id: Parameters<typeof countOf>[1]) => number }) {
  return (
    <ul aria-label="In the pantry" className="flex flex-wrap gap-1.5 px-4 py-3 phone:gap-1 phone:px-3 phone:py-2 phone:shrink-0 phone:flex-nowrap phone:overflow-x-auto phone:[scrollbar-width:none] phone:[&::-webkit-scrollbar]:hidden">
      {FOODS.map((food) => {
        const n = count(food.id);
        return (
          <li key={food.id} title={`${food.name}. ${food.where}`} className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-bold phone:px-2 phone:py-0.5 phone:shrink-0 ${n ? "bg-[#f3e2bd]" : "bg-[#f9f1df] text-slate-400"}`}>
            <span aria-hidden="true" className={`text-lg leading-none ${n ? "" : "opacity-35 grayscale"}`}>{food.icon}</span>
            <span className="sr-only">{food.name}</span>{n}
          </li>
        );
      })}
    </ul>
  );
}

/** What a dish takes. What is missing stands out. */
export function Needs({ dish, count }: { dish: Dish; count: (id: Parameters<typeof countOf>[1]) => number }) {
  return (
    <span className="mt-0.5 flex flex-wrap gap-x-2.5 text-sm font-semibold">
      {needsOf(dish).map(([id, n]) => (
        <span key={id} className={count(id) < n ? "text-[#b3402e]" : "text-[#5b7a3a]"}>
          <span aria-hidden="true">{findFood(id)!.icon}</span> {Math.min(count(id), n)}/{n}<span className="sr-only"> {findFood(id)!.name}</span>
        </span>
      ))}
    </span>
  );
}

/** Take it off when it is golden. The hand moves by itself, without redrawing the page. */
function Pot({ dish, since, isTouch, onTake }: { dish: Dish; since: number; isTouch: boolean; onTake: () => void }) {
  const hand = useRef<HTMLSpanElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const move = () => {
      const done = donenessAt((performance.now() - since) / 1000);
      if (hand.current) hand.current.style.left = `${done * 100}%`;
      const text = done < 0.35 ? "Still raw…" : done < GOLDEN[0] ? "Nearly…" : done <= GOLDEN[1] ? "NOW!" : done < 0.95 ? "Quick, it's getting dark!" : "Smoke!";
      if (word.current && word.current.textContent !== text) word.current.textContent = text;
      frame = requestAnimationFrame(move);
    };
    move();
    return () => cancelAnimationFrame(frame);
  }, [since]);
  return (
    <div className={`absolute left-1/2 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 rounded-3xl bg-slate-900/85 p-5 text-center text-white shadow-2xl backdrop-blur-md phone:p-3 phone:[zoom:0.8] ${isTouch ? "bottom-[max(1rem,env(safe-area-inset-bottom))]" : "bottom-24"}`}>
      <p className="text-lg font-bold"><span aria-hidden="true" className="mr-1.5 inline-block animate-bounce text-3xl">{dish.icon}</span> {dish.name}</p>
      <div className="relative mt-3 h-7 overflow-visible rounded-full" style={{ background: `linear-gradient(90deg, #f6d9d2 0%, #f3c98a ${GOLDEN[0] * 100 - 8}%, #ffc933 ${GOLDEN[0] * 100}%, #ffc933 ${GOLDEN[1] * 100}%, #8a5a2c ${GOLDEN[1] * 100 + 8}%, #2b211b 100%)` }}>
        <span aria-hidden="true" className="absolute inset-y-0 rounded border-x-[3px] border-white" style={{ left: `${GOLDEN[0] * 100}%`, right: `${100 - GOLDEN[1] * 100}%` }} />
        <span ref={hand} aria-hidden="true" className="absolute -inset-y-1.5 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_0_2px_rgba(15,23,42,0.8)]" />
      </div>
      <p className="mt-2.5 min-h-[1.75rem] text-lg font-black text-amber-200"><span ref={word} /></p>
      <button type="button" onPointerDown={(e) => { e.preventDefault(); onTake(); }} className="mt-1 min-h-[56px] w-full rounded-full bg-amber-400 text-lg font-bold text-slate-900 hover:bg-amber-300">
        Take it off the fire!{!isTouch && <kbd className="ml-2 rounded bg-slate-900/20 px-1.5 text-sm">E</kbd>}
      </button>
    </div>
  );
}
