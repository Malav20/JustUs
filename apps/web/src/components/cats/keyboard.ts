"use client";

import { useEffect } from "react";

/** Tells the panels how much of the screen the keyboard of a phone covers, see beside.ts. */
export function useKeyboardRoom() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement;
    let covered = 0;
    const fit = () => {
      const before = covered;
      const below = window.innerHeight - view.height - view.offsetTop;
      covered = below > 80 ? Math.round(below) : 0;
      if (covered !== before) root.style.setProperty("--keyboard", `${covered}px`);
      // Safari pushes the page up for the keyboard, and may leave it there
      if (before && !covered) window.scrollTo(0, 0);
    };
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
      root.style.removeProperty("--keyboard");
    };
  }, []);
}
