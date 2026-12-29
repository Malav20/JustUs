"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { resumeCall, useMyCall } from "@/call/my-call";
import { CallWindow } from "./CallWindow";

/** These have a place of their own for the call. */
const WITH_CALL = /^\/(mobile|cats|drive)(\/|$)/;

/** On every page: brings the call back after a page load, and shows it where the page itself doesn't. */
export function CallKeeper() {
  const path = usePathname();
  const { call, state } = useMyCall();
  useEffect(() => {
    if (!window.location.hash.includes("talk=")) resumeCall(); // or the movie says how it was: see MobileWatchParty
  }, []);
  if (!call || state.status === "off" || WITH_CALL.test(path)) return null;
  return <div className="pointer-events-none fixed inset-0 z-40 [&>*]:pointer-events-auto"><CallWindow call={call} icon="🍓" onEnd={() => call.leave()} /></div>;
}
