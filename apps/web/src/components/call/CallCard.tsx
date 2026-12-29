"use client";

import { Camera, CameraOff, Mic, MicOff, Phone, PhoneOff, SwitchCamera, Video } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { callVolume, lookWhoWaits, setCallVolume, startCall, takeCallBack, useMyCall, waiting } from "@/call/my-call";
import { isPhoneOrTablet, withEmoji, type PartySettings } from "@/lib/party";
import { Face } from "./CallWindow";

const LOOK_EVERY_MS = 10000;
const round = "grid h-14 w-14 place-items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300";

/** While this device isn't in the call: the names of those who are. */
export function useWhoWaits(partyId: string | null, isOn: boolean): string[] {
  const { names } = useSyncExternalStore(waiting.subscribe, waiting.read, waiting.read);
  useEffect(() => {
    if (!partyId || isOn) return waiting.show({ names: [] });
    const look = () => { if (!document.hidden) lookWhoWaits(partyId); };
    look();
    const timer = setInterval(look, LOOK_EVERY_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [partyId, isOn]);
  return names;
}

/** "🦁 Lion is" or "🦁 Lion and 🍓 Strawberry are" */
export function whoIs(names: string[]): string {
  const all = [...new Set(names.map(withEmoji))];
  return `${all.join(" and ")} ${all.length > 1 ? "are" : "is"}`;
}

/** To start the call, or to join those who are on it. */
export function StartButtons({ isJoin, onStart }: { isJoin: boolean; onStart: (isCamOn: boolean) => void }) {
  return (
    <div className="flex gap-2">
      <button type="button" onClick={() => onStart(true)} className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-base font-bold text-white transition-colors hover:bg-emerald-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-200">
        <Video size={22} aria-hidden="true" />{isJoin ? "Join" : "Video call"}
      </button>
      <button type="button" onClick={() => onStart(false)} className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 text-base font-semibold text-white transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300">
        <Phone size={20} aria-hidden="true" />{isJoin ? "Join by voice" : "Voice only"}
      </button>
    </div>
  );
}

/** The call on the home page. It goes on when you open a movie or a game. */
export function CallCard({ settings }: { settings: PartySettings }) {
  const { call, state, isOn } = useMyCall();
  const { status, people, myVideo, isMicOn, isCamOn, needsTap, problem } = state;
  const names = useWhoWaits(settings.partyId, isOn);
  const [volume, setVolume] = useState(1);
  const [canFlip, setCanFlip] = useState(false);
  useEffect(() => {
    setVolume(callVolume());
    setCanFlip(isPhoneOrTablet());
  }, []);
  if (!settings.partyId) return null;

  const start = (isCamOn: boolean) => startCall(settings, { isMicOn: true, isCamOn });
  const card = "overflow-hidden rounded-2xl border bg-[#12141F]";
  if (!isOn) {
    const isElsewhere = status === "elsewhere";
    return (
      <section aria-label="Call" className={`${card} space-y-3 p-5 ${names.length ? "border-emerald-400/60" : "border-white/15"}`}>
        <div role="status">
          <h2 className="text-lg font-bold text-white">{isElsewhere ? "You're in the call in another tab" : names.length ? `${whoIs(names)} on the call` : "Call each other"}</h2>
          <p className="text-sm text-slate-300">
            {state.hasGivenUp && !names.length ? "Nobody came for half an hour, so the call has ended." : "Stay on as long as you like. The call goes with you into movies and games."}
          </p>
        </div>
        {isElsewhere ? (
          <button type="button" onClick={takeCallBack} className="min-h-[52px] w-full rounded-xl bg-emerald-600 px-4 text-base font-bold text-white hover:bg-emerald-500">Use this one instead</button>
        ) : (
          <StartButtons isJoin={names.length > 0} onStart={start} />
        )}
      </section>
    );
  }

  const isAlone = !people.length;
  const words = status === "connecting" ? "Connecting…" : status === "retrying" ? "Looking for the call…" : isAlone ? "You're on the call. Waiting for the other device…" : "";
  return (
    <section aria-label="Call" className={`${card} border-emerald-400/60`}>
      <div className={`relative grid bg-black/40 ${people.length > 1 ? "grid-cols-2" : ""}`}>
        {people.map((person) => (
          <div key={person.id} className={`relative aspect-[4/3] border-2 ${person.isSpeaking ? "border-emerald-400" : "border-transparent"}`}>
            {person.video ? <Face call={call!} id={person.id} stream={person.video} /> : <p className="grid h-full place-items-center bg-slate-800 text-6xl" aria-hidden="true">{withEmoji(person.name).match(/\p{Emoji_Presentation}/u)?.[0] ?? "🙂"}</p>}
            {person.isFrozen && person.video && <p role="status" className="absolute left-2 top-2 rounded-full bg-slate-900/70 px-2.5 py-1 text-xs font-semibold">Picture is coming back…</p>}
            <p className="absolute bottom-2 left-3 text-base font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">{withEmoji(person.name)}</p>
          </div>
        ))}
        {myVideo && isCamOn && (
          <div className={isAlone ? "aspect-[4/3]" : "absolute bottom-2 right-2 h-20 w-[6.7rem] overflow-hidden rounded-lg border border-white/50"}>
            <Face call={call!} id={null} stream={myVideo} />
          </div>
        )}
        {words && <p role="status" className={`p-4 text-center text-base font-semibold text-white ${isAlone && myVideo && isCamOn ? "absolute inset-x-0 bottom-0 bg-black/55 p-3" : ""}`}>{words}</p>}
      </div>
      {needsTap && <button type="button" onClick={() => call!.allowSound()} className="min-h-[48px] w-full bg-amber-400 px-3 text-base font-bold text-slate-900">Tap to hear each other</button>}
      {problem && (
        <p className="flex items-start gap-2 bg-rose-900/70 px-4 py-2 text-sm text-white">
          <span className="flex-1">{problem}</span>
          <button type="button" aria-label="Close" onClick={() => call!.dismissProblem()} className="-m-1 p-1 font-bold">×</button>
        </p>
      )}
      <div className="flex items-center justify-center gap-3 px-4 pt-4">
        <button type="button" aria-label={isMicOn ? "Turn the microphone off" : "Turn the microphone on"} onClick={() => call!.toggleMic()} className={`${round} ${isMicOn ? "bg-white/15 hover:bg-white/25" : "bg-white text-slate-900"}`}>{isMicOn ? <Mic /> : <MicOff />}</button>
        <button type="button" aria-label={isCamOn ? "Turn the camera off" : "Turn the camera on"} onClick={() => call!.toggleCamera()} className={`${round} ${isCamOn ? "bg-white/15 hover:bg-white/25" : "bg-white text-slate-900"}`}>{isCamOn ? <Camera /> : <CameraOff />}</button>
        {canFlip && isCamOn && <button type="button" aria-label="Use the other camera" onClick={() => call!.flipCamera()} className={`${round} bg-white/15 hover:bg-white/25`}><SwitchCamera /></button>}
        <button type="button" aria-label="End the call" onClick={() => call!.leave()} className={`${round} bg-rose-600 text-white hover:bg-rose-500`}><PhoneOff /></button>
      </div>
      <label className="flex items-center gap-3 px-5 pb-4 pt-2 text-sm text-slate-300">
        Volume
        <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => { setVolume(Number(e.target.value)); setCallVolume(Number(e.target.value)); }} className="h-9 w-full accent-emerald-500" />
      </label>
    </section>
  );
}
