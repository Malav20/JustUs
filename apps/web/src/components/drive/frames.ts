import { useEffect, useRef } from "react";

/** Runs in every frame of the screen, past React. For what changes all the time. */
export function useEachFrame(draw: (now: number) => void) {
  const latest = useRef(draw);
  latest.current = draw;
  useEffect(() => {
    let frame = requestAnimationFrame(function next(now) {
      frame = requestAnimationFrame(next);
      latest.current(now);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
}

/** Writes only what changed, as every change makes the browser lay out the text again. */
export const write = (element: Element | null, text: string) => { if (element && element.textContent !== text) element.textContent = text; };
