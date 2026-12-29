import type { CarChoice } from "@/drive/engine";
import { CARS, CAR_IDS, PAINTS, findPaint } from "@/drive/rules/cars";

const LAYOUT = { porsche: "Engine in the rear", bmw: "Engine in front" };

/** Which car, and in which colour. isShort: without the figures on a phone, where the garage has little room. */
export function CarPicker({ choice, onChoice, isShort = false }: { choice: CarChoice; onChoice: (choice: CarChoice) => void; isShort?: boolean }) {
  const spec = CARS[choice.car], paint = findPaint(choice.car, choice.paint);
  const facts = [[`${spec.published.power}`, "hp"], [spec.published.to100.toFixed(1), "s to 100"], [`${spec.published.topSpeed}`, "km/h top"], [spec.mass.toLocaleString("en"), "kg"]];
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Car" className="grid grid-cols-2 gap-2">
        {CAR_IDS.map((id) => (
          <button
            key={id} type="button" aria-pressed={id === choice.car}
            onClick={() => { if (id !== choice.car) onChoice({ car: id, paint: PAINTS[id][id === "bmw" ? 1 : 2].id }); }}
            className={`min-h-[68px] rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${id === choice.car ? "border-white bg-white/15" : "border-white/15 bg-white/5 hover:bg-white/10"}`}
          >
            <span className="block text-xs font-medium text-slate-300">{CARS[id].maker}</span>
            <span className="block text-base font-bold leading-tight">{CARS[id].name}</span>
            <span className="block text-xs text-slate-400">{LAYOUT[id]}</span>
          </button>
        ))}
      </div>
      <dl className={`grid grid-cols-4 gap-1 ${isShort ? "phone:hidden" : ""}`}>
        {facts.map(([value, unit]) => (
          <div key={unit} className="flex flex-col-reverse">
            <dt className="text-xs text-slate-400">{unit}</dt>
            <dd className="text-lg font-bold tabular-nums leading-tight">{value}</dd>
          </div>
        ))}
      </dl>
      <div>
        <p className="mb-1.5 text-sm text-slate-300">Colour: <span className="font-semibold text-white">{paint.name}</span></p>
        <div role="group" aria-label="Colour" className="flex flex-wrap gap-2">
          {PAINTS[choice.car].map(({ id, name, color, metal }) => (
            <button
              key={id} type="button" aria-label={name} aria-pressed={id === paint.id} onClick={() => onChoice({ ...choice, paint: id })}
              className={`h-11 w-11 rounded-full border-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${id === paint.id ? "border-white ring-2 ring-white/40" : "border-white/25"}`}
              style={{ background: `radial-gradient(circle at 32% 26%, rgba(255,255,255,${metal ? 0.6 : 0.35}), transparent 46%), ${color}` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
