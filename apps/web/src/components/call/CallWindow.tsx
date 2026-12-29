"use client";

import { PhoneOff } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Call } from "@/call/call";
import { takeCallBack } from "@/call/my-call";
import { withEmoji } from "@/lib/party";

/** The others' faces, your own small one, and the buttons for mic and camera. Can be dragged.
 * On a phone it is only the face, and a tap makes it bigger and shows the buttons.
 * onEnd: with a button to hang up. The games leave it out, because they talk over the call. */
export function CallWindow({ call, icon = "🐾", onEnd }: { call: Call; icon?: string; onEnd?: () => void }) {
  const state = useSyncExternalStore(call.subscribe, call.read);
  const [place, setPlace] = useState({ x: 0, y: 0 });
  const [isSmall, setIsSmall] = useState(false);
  const [isBig, setIsBig] = useState(false); // only on a phone
  const drag = useRef<{ x: number; y: number; hasMoved: boolean } | null>(null);
  // After turning the screen, its old place may be outside
  useEffect(() => {
    const turned = window.matchMedia("(orientation: portrait)");
    const goBack = () => setPlace({ x: 0, y: 0 });
    turned.addEventListener("change", goBack);
    return () => turned.removeEventListener("change", goBack);
  }, []);
  const { status, people, myVideo, isMicOn, isCamOn, needsTap, problem } = state;
  if (status === "off") return null;

  const words = {
    connecting: "Connecting…", retrying: "Looking for the call…", on: people.length ? "" : "Waiting for your partner…",
    elsewhere: "You're in the call in another tab",
  }[status];
  const button = "grid h-11 w-11 place-items-center rounded-full text-lg phone:h-10 phone:w-10";

  return (
    <div
      className={`absolute right-[max(1rem,env(safe-area-inset-right))] top-[calc(max(1rem,env(safe-area-inset-top))+4rem)] w-[min(15rem,42vw)] overflow-hidden rounded-2xl bg-slate-900/80 text-white shadow-xl backdrop-blur-md phone:top-[calc(max(0.5rem,env(safe-area-inset-top))+2.75rem)] ${isBig ? "z-10 phone:w-52" : "phone:w-24"}`}
      style={{ transform: `translate(${place.x}px, ${place.y}px)` }}
    >
      <div
        className="relative cursor-move touch-none"
        onPointerDown={(e) => { drag.current = { x: e.clientX - place.x, y: e.clientY - place.y, hasMoved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const x = e.clientX - drag.current.x, y = e.clientY - drag.current.y;
          if (!drag.current.hasMoved && Math.hypot(x - place.x, y - place.y) < 6) return; // a finger is never quite still
          drag.current.hasMoved = true;
          setPlace({ x, y });
        }}
        onPointerUp={() => {
          if (drag.current && !drag.current.hasMoved) setIsBig(!isBig);
          drag.current = null;
        }}
        onPointerCancel={() => { drag.current = null; }}
      >
        {!isSmall && people.map((person) => (
          <div key={person.id} className={`relative aspect-[4/3] border-2 ${person.isSpeaking ? "border-emerald-400" : "border-transparent"}`}>
            {person.video ? <Face call={call} id={person.id} stream={person.video} /> : <p className="grid h-full place-items-center bg-slate-800 text-4xl" aria-hidden="true">{withEmoji(person.name).match(/\p{Emoji_Presentation}/u)?.[0] ?? icon}</p>}
            {person.isFrozen && person.video && <p role="status" className="absolute left-2 top-1.5 rounded-full bg-slate-900/70 px-2 py-0.5 text-xs font-semibold">Picture is coming back…</p>}
            <p className="absolute bottom-1 left-2 text-sm font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] phone:text-[10px]">{withEmoji(person.name)}</p>
          </div>
        ))}
        {words && <p className="px-3 py-3 text-sm font-semibold phone:px-2 phone:py-2 phone:text-xs">{words}</p>}
        {!isSmall && myVideo && isCamOn && (
          <div className={`absolute bottom-1.5 right-1.5 h-14 w-[4.7rem] overflow-hidden rounded-lg border border-white/50 ${isBig ? "" : "phone:bottom-0.5 phone:right-0.5 phone:h-7 phone:w-9"}`}>
            <Face call={call} id={null} stream={myVideo} />
          </div>
        )}
        {!isBig && !isMicOn && <span aria-label="Your microphone is off" className="absolute right-1 top-1 hidden rounded-full bg-rose-600 px-1 text-xs phone:block">🔇</span>}
      </div>
      {needsTap && <button type="button" onClick={() => call.allowSound()} className="min-h-[44px] w-full bg-amber-400 px-3 text-sm font-bold text-slate-900">Tap to hear each other</button>}
      {status === "elsewhere" && <button type="button" onClick={takeCallBack} className="min-h-[44px] w-full bg-amber-400 px-3 text-sm font-bold text-slate-900">Use this one instead</button>}
      {problem && (
        <p className="flex items-start gap-2 bg-rose-900/70 px-3 py-2 text-sm">
          <span className="flex-1">{problem}</span>
          <button type="button" aria-label="Close" onClick={() => call.dismissProblem()} className="-m-1 p-1 font-bold">×</button>
        </p>
      )}
      <div className={`flex items-center justify-between gap-1 p-1.5 ${isBig ? "" : "phone:hidden"}`}>
        <button type="button" aria-pressed={isMicOn} aria-label={isMicOn ? "Turn the microphone off" : "Turn the microphone on"} onClick={() => call.toggleMic()} className={`${button} ${isMicOn ? "bg-white/15" : "bg-rose-600"}`}>{isMicOn ? "🎙️" : "🔇"}</button>
        <button type="button" aria-pressed={isCamOn} aria-label={isCamOn ? "Turn the camera off" : "Turn the camera on"} onClick={() => call.toggleCamera()} className={`${button} ${isCamOn ? "bg-white/15" : "bg-rose-600"}`}>{isCamOn ? "📷" : "🚫"}</button>
        <button type="button" aria-label={isSmall ? "Show the faces" : "Hide the faces"} onClick={() => setIsSmall(!isSmall)} className={`${button} bg-white/15`}>{isSmall ? "🔼" : "🔽"}</button>
        {onEnd && <button type="button" aria-label="End the call" onClick={onEnd} className={`${button} bg-rose-600`}><PhoneOff size={20} aria-hidden="true" /></button>}
      </div>
    </div>
  );
}

/** id: whose picture it is, or null for mine. */
export function Face({ call, id, stream }: { call: Call; id: string | null; stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!video.current) return;
    video.current.srcObject = stream;
    video.current.play().catch(() => {}); // starts with the next tap
  }, [stream]);
  useEffect(() => (video.current ? call.mountPicture(id, video.current) : undefined), [call, id]);
  // Sound comes separately, so the picture is always silent
  return <video ref={video} muted playsInline autoPlay disablePictureInPicture className={`h-full w-full object-cover ${id === null ? "-scale-x-100" : ""}`} />;
}
