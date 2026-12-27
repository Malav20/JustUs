"use client";

import { useRef } from "react";
import { COATS, findCoat, type Coat } from "@/game/animal/coats";

const KINDS: { name: string; icon: string; coats: Coat[] }[] = [
  { name: "Cat", icon: "🐱", coats: COATS.filter((coat) => coat.build === "cat") },
  { name: "Lion", icon: "🦁", coats: [findCoat("lion")] },
  { name: "Cheetah", icon: "🐆", coats: [findCoat("cheetah")] },
  { name: "Dog", icon: "🐶", coats: COATS.filter((coat) => coat.species === "dog") },
];

/** Cat, lion, cheetah or dog, and below that the colour of the fur. */
export function AnimalPicker({ coat, onCoat, isOnPaper }: { coat: string; onCoat: (coat: string) => void; isOnPaper?: boolean }) {
  const kind = KINDS.find(({ coats }) => coats.some(({ id }) => id === coat)) ?? KINDS[0];
  const last = useRef(new Map<string, string>()); // back to the same cat after trying a dog
  last.current.set(kind.name, coat);
  const [chosen, other] = isOnPaper
    ? ["bg-[#c9762b] text-white", "bg-[#f3e2bd] hover:bg-[#ebd5a5]"]
    : ["bg-amber-400 text-slate-900", "bg-white/10 text-white hover:bg-white/20"];
  return (
    <div className="space-y-2.5">
      <div role="group" aria-label="Your animal" className="grid grid-cols-4 gap-2">
        {KINDS.map(({ name, icon, coats }) => (
          <button
            key={name} type="button" aria-pressed={name === kind.name} onClick={() => onCoat(last.current.get(name) ?? coats[0].id)}
            className={`flex min-h-[72px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[15px] font-bold ${name === kind.name ? chosen : other}`}
          >
            <span aria-hidden="true" className="text-3xl leading-none">{icon}</span>
            {name}
          </button>
        ))}
      </div>
      {kind.coats.length > 1 && (
        <div role="group" aria-label="Fur" className="flex flex-wrap gap-2">
          {kind.coats.map(({ id, name, base, mark }) => (
            <button
              key={id} type="button" aria-pressed={id === coat} onClick={() => onCoat(id)}
              className={`flex min-h-[44px] items-center gap-2 rounded-full pl-2 pr-3.5 text-sm font-semibold ${id === coat ? chosen : other}`}
            >
              <span aria-hidden="true" className="h-7 w-7 rounded-full border-2 border-white/80" style={{ background: `linear-gradient(135deg, ${base} 50%, ${mark} 50%)` }} />
              {name.replace(" retriever", "")}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
