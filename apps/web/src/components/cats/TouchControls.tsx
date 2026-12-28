"use client";

import { useEffect, useRef, useState } from "react";
import type { Input } from "@/game/input";
import type { ScreenState } from "@/game/play/stage";

const REACH = 0.325; // how far the stick moves from its middle, as a share of its width

/** A stick on the left and buttons on the right. The rest of the screen looks around. */
export function TouchControls({ input, action, flying, onMoves }: { input: Input; action: string | null; flying: ScreenState["flying"]; onMoves: () => void }) {
  return (
    <>
      <Stick input={input} />
      <div className="pointer-events-none absolute bottom-[max(1.75rem,env(safe-area-inset-bottom))] right-[max(1.75rem,env(safe-area-inset-right))] flex items-end gap-4 phone:bottom-[max(1.25rem,env(safe-area-inset-bottom))] phone:gap-3">
        <div className="flex flex-col items-center gap-4 phone:gap-3 phone:flex-row-reverse phone:items-end">
          {action && <RoundButton label={action} icon="🐾" isBig isBright onPress={() => input.use()} />}
          <RoundButton label="Moves" icon="💫" onPress={onMoves} />
        </div>
        {flying?.isPilot ? <Climb input={input} isUp={flying.isUp} /> : <RoundButton label={flying?.isUp ? "Petals" : "Jump"} icon={flying?.isUp ? "🌸" : "⬆️"} isBig onPress={() => input.jump()} />}
      </div>
    </>
  );
}

/** Up and down in the balloon, for as long as a finger rests on them. */
function Climb({ input, isUp }: { input: Input; isUp: boolean }) {
  useEffect(() => () => input.climb(0), [input]);
  // The button for down is gone after a landing, perhaps with the finger still on it
  useEffect(() => { if (!isUp) input.climb(0); }, [input, isUp]);
  return (
    <div className="flex flex-col items-center gap-4 phone:gap-3 phone:flex-row-reverse">
      <RoundButton label="Up" icon="🔥" isBig onPress={() => input.climb(1)} onLetGo={() => input.climb(0)} />
      {isUp && <RoundButton label="Down" icon="⬇️" isBig onPress={() => input.climb(-1)} onLetGo={() => input.climb(0)} />}
    </div>
  );
}

function RoundButton({ label, icon, isBig, isBright, onPress, onLetGo }: { label: string; icon: string; isBig?: boolean; isBright?: boolean; onPress: () => void; onLetGo?: () => void }) {
  return (
    <button
      type="button"
      // At the first touch, not when the finger lifts: a jump can't wait
      onPointerDown={(e) => { e.preventDefault(); onPress(); }}
      onPointerUp={onLetGo}
      onPointerCancel={onLetGo}
      onContextMenu={(e) => e.preventDefault()}
      className={`pointer-events-auto flex touch-none select-none flex-col items-center justify-center rounded-full border-2 font-semibold text-white shadow-lg backdrop-blur-sm active:scale-95 ${isBig ? "h-24 w-24 phone:h-[4.5rem] phone:w-[4.5rem]" : "h-[4.5rem] w-[4.5rem] phone:h-[3.25rem] phone:w-[3.25rem]"} ${isBright ? "border-amber-200 bg-amber-500/80" : "border-white/45 bg-slate-900/45 active:bg-slate-900/70"}`}
    >
      <span aria-hidden="true" className={isBig ? "text-3xl leading-none phone:text-2xl" : "text-2xl leading-none phone:text-lg phone:leading-none"}>{icon}</span>
      <span className="mt-1 max-w-[5rem] text-center text-xs leading-tight phone:mt-0.5 phone:line-clamp-2 phone:max-w-[3.9rem] phone:text-[10px]">{label}</span>
    </button>
  );
}

function Stick({ input }: { input: Input }) {
  const finger = useRef<number | null>(null);
  const middle = useRef({ x: 0, y: 0, reach: 52 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const follow = (e: React.PointerEvent) => {
    const dx = e.clientX - middle.current.x, dy = e.clientY - middle.current.y;
    const { reach } = middle.current;
    const length = Math.hypot(dx, dy);
    const held = Math.min(1, reach / (length || 1));
    setKnob({ x: dx * held, y: dy * held });
    const push = length < 8 ? 0 : Math.min(1, length / reach) / (length || 1);
    input.steer(dx * push, -dy * push);
  };
  const letGo = (e: React.PointerEvent) => {
    if (e.pointerId !== finger.current) return;
    finger.current = null;
    setKnob({ x: 0, y: 0 });
    input.steer(0, 0);
  };

  return (
    <div
      aria-label="Walk"
      // Well away from the left edge, where a swipe goes back a page on an iPad
      className="absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-[max(2.25rem,env(safe-area-inset-left))] grid h-40 w-40 touch-none select-none place-items-center rounded-full border-2 border-white/35 bg-slate-900/30 backdrop-blur-sm phone:left-[max(1.75rem,env(safe-area-inset-left))] phone:h-28 phone:w-28"
      onPointerDown={(e) => {
        e.preventDefault();
        finger.current = e.pointerId;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
        const box = e.currentTarget.getBoundingClientRect();
        middle.current = { x: box.left + box.width / 2, y: box.top + box.height / 2, reach: box.width * REACH };
        follow(e);
      }}
      onPointerMove={(e) => { if (e.pointerId === finger.current) follow(e); }}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="h-[4.5rem] w-[4.5rem] phone:h-12 phone:w-12 rounded-full border-2 border-white/60 bg-white/40 shadow-lg" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}
