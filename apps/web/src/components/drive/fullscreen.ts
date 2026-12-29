"use client";

// The game fills the screen of a phone or tablet by itself. Browsers allow that only from a tap, so the
// tap on "Drive" asks for it. If something else ends it, such as another app or a question about the
// camera, the next tap brings it back. If you end it on purpose, it stays off.

import { useCallback, useEffect, useRef, useState } from "react";

type Turnable = ScreenOrientation & { lock?: (to: "landscape") => Promise<void> };
type OldPage = HTMLElement & { webkitRequestFullscreen?: () => void };
type OldDocument = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };

const TOUCHED_MS = 900; // a swipe of the thumb can end it on an iPad
const SETTLING_MS = 20000; // questions about camera and microphone come at the start

const isFilled = () => Boolean(document.fullscreenElement ?? (document as OldDocument).webkitFullscreenElement);
const canFill = () => Boolean(document.fullscreenEnabled ?? (document as OldDocument).webkitFullscreenEnabled);
/** Opened from its icon on the Home Screen, there is no browser around it. */
const isAppAlready = () => window.matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || (navigator as { standalone?: boolean }).standalone === true;

async function fill() {
  const page = document.documentElement as OldPage;
  try {
    if (page.requestFullscreen) await page.requestFullscreen({ navigationUI: "hide" });
    else page.webkitRequestFullscreen?.();
    await (screen.orientation as Turnable | undefined)?.lock?.("landscape");
  } catch {} // an iPad fills the screen, but can't be turned from here
}

export interface FullScreen {
  isOn: boolean;
  /** This browser lets a page fill the screen. An iPhone's doesn't. */
  isPossible: boolean;
  /** No bars around it anyway. */
  isApp: boolean;
  /** Only from a tap or key. */
  start(): void;
  toggle(): void;
}

export function useFullScreen(isTouch: boolean): FullScreen {
  const [state, setState] = useState({ isOn: false, isPossible: false, isApp: false });
  const wants = useRef(false);
  const startedAt = useRef(0);

  useEffect(() => {
    const look = () => setState({ isOn: isFilled(), isPossible: canFill(), isApp: isAppAlready() });
    look();
    const listeners = new AbortController(), { signal } = listeners;
    let touchedAt = -Infinity, hiddenAt = -Infinity;
    const onChange = () => {
      look();
      if (isFilled()) return;
      const now = performance.now();
      const isByItself = document.hidden || !document.hasFocus() || now - hiddenAt < 1500 || now - touchedAt < TOUCHED_MS || now - startedAt.current < SETTLING_MS;
      if (!isByItself) wants.current = false;
    };
    document.addEventListener("fullscreenchange", onChange, { signal });
    document.addEventListener("webkitfullscreenchange", onChange, { signal });
    document.addEventListener("visibilitychange", () => { hiddenAt = performance.now(); }, { signal });
    for (const type of ["touchstart", "touchmove"]) window.addEventListener(type, () => { touchedAt = performance.now(); }, { signal, passive: true });
    // Only the end of a touch counts as a tap for the browser
    const onTap = () => {
      touchedAt = performance.now();
      if (isTouch && wants.current && !isFilled() && canFill()) fill();
    };
    window.addEventListener("touchend", onTap, { signal });
    window.addEventListener("click", onTap, { signal });
    return () => listeners.abort();
  }, [isTouch]);

  const start = useCallback(() => {
    if (!isTouch || !canFill() || isAppAlready()) return;
    wants.current = true;
    startedAt.current = performance.now();
    if (!isFilled()) fill();
  }, [isTouch]);

  const toggle = useCallback(() => {
    if (isFilled()) {
      wants.current = false;
      startedAt.current = -Infinity;
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else (document as OldDocument).webkitExitFullscreen?.();
      return;
    }
    wants.current = true;
    fill();
  }, []);

  return { ...state, start, toggle };
}
