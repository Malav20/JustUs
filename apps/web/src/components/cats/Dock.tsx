"use client";

export interface Tool {
  name: string;
  icon: string;
  /** The letter that does the same. */
  key: string;
  isOn: boolean;
  use: () => void;
}

/** With a keyboard: everything you can open, always in view, each with its key. */
export function Dock({ tools }: { tools: Tool[] }) {
  return (
    <div role="toolbar" aria-label="What you can do" className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1 rounded-2xl bg-slate-900/60 p-1.5 text-white shadow-lg backdrop-blur-md">
      {tools.map(({ name, icon, key, isOn, use }) => (
        <button
          key={key} type="button" aria-pressed={isOn} title={`${name} (${key})`}
          onClick={(e) => { e.currentTarget.blur(); use(); }} // or Space would press it again
          className={`relative flex h-14 w-12 flex-col items-center justify-center gap-0.5 rounded-xl sm:w-[4.6rem] ${isOn ? "bg-white/25" : "hover:bg-white/15"}`}
        >
          <span aria-hidden="true" className="text-2xl leading-none">{icon}</span>
          <span className="sr-only text-xs font-semibold sm:not-sr-only">{name}</span>
          <kbd className="absolute right-0.5 top-0.5 rounded bg-amber-400 px-1 text-[11px] font-bold leading-4 text-slate-900">{key}</kbd>
        </button>
      ))}
    </div>
  );
}
