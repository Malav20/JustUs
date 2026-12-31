"use client";

import { BookOpen, Camera, Cat, Keyboard, Mail, Mouse, PawPrint, Shirt } from "lucide-react";

const icons: Record<string, typeof Cat> = { M: Mouse, C: Cat, T: Shirt, J: BookOpen, Q: PawPrint, N: Mail, P: Camera, H: Keyboard };

export interface Tool {
  name: string;
  key: string;
  isOn: boolean;
  use: () => void;
}

export function Dock({ tools }: { tools: Tool[] }) {
  return (
    <div role="toolbar" aria-label="What you can do" className="absolute bottom-3 left-1/2 flex max-w-[98vw] -translate-x-1/2 gap-0.5 rounded-xl border border-white/15 bg-stone-950/65 p-1 text-stone-100 shadow-lg backdrop-blur-md">
      {tools.map(({ name, key, isOn, use }) => {
        const Icon = icons[key] ?? PawPrint;
        return (
          <button
            key={key} type="button" aria-pressed={isOn} title={name + " (" + key + ")"}
            onClick={(e) => { e.currentTarget.blur(); use(); }}
            className={"flex h-12 w-10 flex-col items-center justify-center gap-1 rounded-lg sm:w-[4.45rem] " + (isOn ? "bg-white/20" : "hover:bg-white/10")}
          >
            <Icon size={17} strokeWidth={1.6} aria-hidden="true" />
            <span className="flex items-center gap-1 text-[11px] font-medium leading-none">
              <span className="sr-only sm:not-sr-only">{name}</span>
              <kbd className="font-sans text-[10px] text-stone-300">{key}</kbd>
            </span>
          </button>
        );
      })}
    </div>
  );
}
