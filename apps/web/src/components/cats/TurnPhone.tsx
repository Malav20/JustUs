"use client";

import { useEffect, useState } from "react";

type Turnable = ScreenOrientation & { lock?: (to: "landscape") => Promise<void> };

/** On a phone the games are played sideways. Held upright, this covers everything. */
export function TurnPhone({ icon = "🐾", game = "Paw Island" }: { icon?: string; game?: string }) {
  // Android can turn by itself, once the page fills the screen. An iPhone can't
  const [canTurn, setCanTurn] = useState(false);
  useEffect(() => setCanTurn(document.fullscreenEnabled && Boolean((screen.orientation as Turnable | undefined)?.lock)), []);
  const turn = async () => {
    try {
      await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      await (screen.orientation as Turnable).lock!("landscape");
    } catch {
      setCanTurn(false);
    }
  };
  return (
    <div role="alert" className="absolute inset-0 z-50 hidden place-items-center bg-[#12314a] p-8 text-center text-white upright:grid">
      <div>
        <p aria-hidden="true" className="mx-auto h-28 w-16 animate-[turn_2.8s_ease-in-out_infinite] rounded-2xl border-4 border-white/85 pt-7 text-3xl">{icon}</p>
        <p className="mt-9 text-2xl font-black">Turn your phone sideways</p>
        <p className="mt-2 text-base text-slate-200">{canTurn ? `${game} needs the wide screen.` : "Nothing happens? Switch off the rotation lock of your phone."}</p>
        {canTurn && <button type="button" onClick={turn} className="mt-6 min-h-[52px] rounded-full bg-amber-400 px-7 text-lg font-bold text-slate-900">Turn it for me</button>}
      </div>
    </div>
  );
}
