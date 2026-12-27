import { OUR_NAMES, findOurName } from "@/lib/party";

type NamePickerProps = { name: string; onChange: (name: string) => void };

/** Our four names to tap, or any other name to type. */
export function NamePicker({ name, onChange }: NamePickerProps) {
  const picked = findOurName(name);
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Who's watching?" className="grid grid-cols-4 gap-2">
        {OUR_NAMES.map((ours) => (
          <button
            key={ours.name}
            type="button"
            aria-pressed={ours === picked}
            onClick={() => onChange(ours.name)}
            className={`min-h-[68px] rounded-xl border text-[11px] min-[360px]:text-xs font-semibold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300 ${
              ours === picked
                ? "bg-indigo-500/30 border-indigo-400"
                : "bg-[#12141F] hover:bg-[#1A1D2C] border-white/15"
            }`}
          >
            <span aria-hidden="true" className="block text-2xl leading-tight">{ours.emoji}</span>
            {ours.name}
          </button>
        ))}
      </div>
      <label htmlFor="name" className="block pt-1 text-sm font-semibold text-slate-300">
        Your name
      </label>
      <input
        id="name"
        value={name}
        onChange={(e) => onChange(e.target.value.slice(0, 30))}
        autoComplete="off"
        className="w-full h-12 px-4 rounded-xl bg-black/30 border border-white/20 text-white text-base focus:outline-none focus:ring-2 focus:ring-indigo-400"
      />
    </div>
  );
}
