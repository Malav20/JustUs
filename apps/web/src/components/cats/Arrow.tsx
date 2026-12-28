"use client";

import { useEffect, useRef } from "react";
import type { Compass } from "@/game/play/quests";

/** Turns with the camera, many times a second, without redrawing the page. */
export function Arrow({ compass, color = "fill-amber-300" }: { compass: { current: Compass | null }; color?: string }) {
  const arrow = useRef<HTMLSpanElement>(null);
  const metres = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      const { current } = compass;
      if (!box.current || !arrow.current || !metres.current) return;
      box.current.style.display = current ? "" : "none";
      if (!current) return;
      arrow.current.style.transform = `rotate(${current.turn}rad)`;
      const text = current.metres < 3 ? "here" : `${Math.round(current.metres)} m`;
      if (metres.current.textContent !== text) metres.current.textContent = text;
    }, 50);
    return () => clearInterval(timer);
  }, [compass]);
  return (
    <span ref={box} className="flex w-11 phone:w-7 shrink-0 flex-col items-center" aria-hidden="true">
      <span ref={arrow} className="block h-7 w-7 phone:h-4 phone:w-4">
        <svg viewBox="0 0 24 24" className={`h-full w-full ${color}`}><path d="M12 2 20 21 12 16.5 4 21z" /></svg>
      </span>
      <span ref={metres} className="mt-0.5 whitespace-nowrap text-xs phone:mt-0 phone:text-[10px] font-semibold text-amber-200" />
    </span>
  );
}
