"use client";

import type { ScreenState } from "@/game/play/stage";
import { topBar } from "./Hud";

/** In the balloon: how high you are, and on a computer which keys steer it. */
export function FlightBar({ flying, isTouch }: { flying: NonNullable<ScreenState["flying"]>; isTouch: boolean }) {
  const { isPilot, isUp, metres } = flying;
  const keys: [string, string][] = !isPilot ? (isUp ? [["Space", "petals"]] : []) : isUp ? [["WASD", "steer"], ["Space", "up"], ["Shift", "down"], ["F", "petals"]] : [["Space", "up"], ["WASD", "climb out"]];
  return (
    <div className={`gap-4 px-5 py-2.5 text-base ${topBar}`}>
      <span className={`tabular-nums ${isTouch && isPilot && !isUp ? "phone:hidden" : ""}`}><span aria-hidden="true" className="mr-2 text-xl">🎈</span>{isUp ? `${metres} m up` : isPilot ? "You have the ropes" : "Ready to fly"}</span>
      {isTouch
        ? isPilot && <span className={`text-sm font-semibold text-slate-200 ${isUp ? "phone:hidden" : ""}`}>{isUp ? "The stick steers" : "Push the stick to climb out"}</span>
        : keys.map(([key, what]) => (
          <span key={key} className="text-sm font-semibold text-slate-200"><kbd className="mr-1.5 rounded bg-white/20 px-1.5 py-0.5 text-xs font-bold text-white">{key}</kbd>{what}</span>
        ))}
    </div>
  );
}
