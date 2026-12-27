"use client";

import { countOf } from "@/game/play/pantry";
import type { ScreenState } from "@/game/play/stage";
import { DISHES, EFFECTS, FOODS } from "@/game/rules/food";
import type { Marks } from "@/game/rules/progress";
import { Needs, Shelf } from "./CookPanel";

const heading = "text-lg font-bold text-[#8a4f1d]";

/** The journal's page about food: every dish, and what you have in the pantry. */
export function Kitchen({ marks, screen }: { marks: Marks; screen: ScreenState }) {
  const count = (id: Parameters<typeof countOf>[1]) => countOf(screen.records, id);
  const known = DISHES.filter((dish) => marks.has(`dish-${dish.id}`)).length;
  return (
    <div className="space-y-6">
      <section>
        <h2 className={heading}>In the pantry</h2>
        <div className="-mx-4"><Shelf count={count} /></div>
        <p className="text-base">It belongs to both of you. Light a fire with three pieces of driftwood, sit down, and cook.</p>
      </section>
      <section>
        <h2 className={heading}>Recipe book <span className="font-semibold text-slate-500">{known} of {DISHES.length} cooked</span></h2>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {DISHES.map((dish) => {
            const isKnown = marks.has(`dish-${dish.id}`);
            return (
              <li key={dish.id} className="flex items-center gap-3 rounded-2xl bg-[#f8ecd2] px-3.5 py-3">
                <span aria-hidden="true" className={`text-4xl ${isKnown ? "" : "opacity-30 grayscale"}`}>{dish.icon}</span>
                <span className="min-w-0">
                  <span className="block text-base font-bold leading-snug">{dish.name}</span>
                  <Needs dish={dish} count={count} />
                  {isKnown && <span className="mt-0.5 block text-sm leading-snug text-slate-600"><span aria-hidden="true">{EFFECTS[dish.effect].icon}</span> {EFFECTS[dish.effect].text}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <h2 className={heading}>Where to find it</h2>
        <ul className="mt-2 space-y-1.5 text-base">
          {FOODS.map((food) => (
            <li key={food.id} className="flex gap-2.5"><span aria-hidden="true">{food.icon}</span><span><strong>{food.name}:</strong> {food.where}</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
