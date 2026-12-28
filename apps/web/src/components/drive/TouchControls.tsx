"use client";

import { ChevronLeft, ChevronRight, Megaphone } from "lucide-react";
import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import type { Drive } from "@/drive/engine";
import type { MySettings } from "./saved";

const FULL_PX = 84; // the thumb moves this far for all of the steering

/** Steering on the left, pedals on the right. With tilting, both thumbs are free for the pedals. */
export function TouchControls({ drive, settings }: { drive: Drive; settings: MySettings }) {
  const { touch } = drive.input;
  const isTilt = settings.steering === "tilt";
  useEffect(() => () => { Object.assign(touch, { steer: null, gas: 0, brake: 0, handbrake: 0, hasHorn: false }); }, [touch, isTilt]);

  const gas = <Pedal label="Gas" onPress={(share) => { touch.gas = share; }} className="h-40 w-20 phone:h-32 phone:w-[4.5rem]" />;
  const brake = <Pedal label="Brake" onPress={(share) => { touch.brake = share; }} className="h-28 w-20 phone:h-24 phone:w-[4.5rem]" />;
  return (
    <div className="pointer-events-none absolute inset-0 touch-none select-none text-white [-webkit-touch-callout:none]">
      {isTilt ? <div className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1.25rem,env(safe-area-inset-left))]">{brake}</div> : <Steer onSteer={(steer) => { touch.steer = steer; }} />}
      <div className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1.25rem,env(safe-area-inset-right))] flex items-end gap-3">
        <div className="flex flex-col items-center gap-3">
          <div className="flex gap-2">
            <Hold label="Horn" onHold={(isOn) => { touch.hasHorn = isOn; }}><Megaphone size={20} /></Hold>
            <Hold label="Handbrake" onHold={(isOn) => { touch.handbrake = isOn ? 1 : 0; }}><span className="text-base font-black">P</span></Hold>
          </div>
          {!isTilt && brake}
        </div>
        <div className="flex flex-col items-center gap-3">
          {settings.isManual && (
            <div className="flex gap-2">
              <Hold label="Gear down" onHold={(isOn) => { if (isOn) drive.input.onPress("gear-down"); }}><span className="text-2xl font-black leading-none">−</span></Hold>
              <Hold label="Gear up" onHold={(isOn) => { if (isOn) drive.input.onPress("gear-up"); }}><span className="text-2xl font-black leading-none">+</span></Hold>
            </div>
          )}
          {gas}
        </div>
      </div>
    </div>
  );
}

const grab = (e: PointerEvent<HTMLElement>) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} }; // the finger may be gone already

function Steer({ onSteer }: { onSteer: (steer: number | null) => void }) {
  const knob = useRef<HTMLDivElement>(null), rail = useRef<HTMLDivElement>(null);
  const from = useRef<{ id: number; x: number } | null>(null);
  const show = (px: number) => { if (knob.current) knob.current.style.transform = `translateX(${px}px)`; };
  const end = (e: PointerEvent) => {
    if (from.current?.id !== e.pointerId) return;
    from.current = null;
    rail.current!.style.transform = "";
    show(0);
    onSteer(null);
  };
  return (
    <div
      aria-label="Steer: put your thumb down and move it left or right" role="slider" aria-valuenow={0}
      className="pointer-events-auto absolute bottom-0 left-0 h-[68%] w-[42%] touch-none"
      onPointerDown={(e) => {
        if (from.current) return;
        grab(e);
        from.current = { id: e.pointerId, x: e.clientX };
        // The rail comes to the thumb, wherever that is
        const box = rail.current!.getBoundingClientRect();
        rail.current!.style.transform = `translate(${e.clientX - box.left - box.width / 2}px, ${e.clientY - box.top - box.height / 2}px)`;
        onSteer(0);
      }}
      onPointerMove={(e) => {
        if (from.current?.id !== e.pointerId) return;
        const px = Math.max(-FULL_PX, Math.min(FULL_PX, e.clientX - from.current.x)), share = Math.abs(px) / FULL_PX;
        show(px);
        onSteer(Math.sign(px) * share ** 1.35); // finer around the middle
      }}
      onPointerUp={end} onPointerCancel={end}
    >
      <div ref={rail} className="pointer-events-none absolute bottom-[max(1.75rem,env(safe-area-inset-bottom))] left-[max(1.5rem,env(safe-area-inset-left))] flex h-16 w-[232px] items-center justify-between rounded-full border border-white/25 bg-slate-950/35 px-2 text-white/70">
        <ChevronLeft size={26} /><ChevronRight size={26} />
        <div ref={knob} className="absolute left-1/2 top-1/2 -ml-7 -mt-7 h-14 w-14 rounded-full border-2 border-white/80 bg-white/25" />
      </div>
    </div>
  );
}

/** The higher the thumb is on it, the more it gives. */
function Pedal({ label, onPress, className }: { label: string; onPress: (share: number) => void; className: string }) {
  const level = useRef<HTMLSpanElement>(null), held = useRef<number | null>(null);
  const set = (share: number) => { onPress(share); if (level.current) level.current.style.transform = `scaleY(${share})`; };
  const read = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), up = (box.bottom - e.clientY) / box.height;
    set(Math.max(0.2, Math.min(1, 0.2 + up * 1.35)));
  };
  const end = (e: PointerEvent) => { if (held.current === e.pointerId) { held.current = null; set(0); } };
  return (
    <button
      type="button" aria-label={label}
      className={`pointer-events-auto relative touch-none overflow-hidden rounded-2xl border border-white/35 bg-slate-950/45 ${className}`}
      onPointerDown={(e) => { grab(e); held.current = e.pointerId; read(e); }}
      onPointerMove={(e) => { if (held.current === e.pointerId) read(e); }}
      onPointerUp={end} onPointerCancel={end} onContextMenu={(e) => e.preventDefault()}
    >
      <span ref={level} className="absolute inset-0 origin-bottom scale-y-0 bg-white/35" />
      <span className="absolute inset-x-0 bottom-3 text-sm font-bold">{label}</span>
    </button>
  );
}

function Hold({ label, onHold, children }: { label: string; onHold: (isOn: boolean) => void; children: ReactNode }) {
  return (
    <button
      type="button" aria-label={label} className="pointer-events-auto grid h-12 w-12 touch-none place-items-center rounded-full border border-white/35 bg-slate-950/45 active:bg-white/35"
      onPointerDown={(e) => { grab(e); onHold(true); }} onPointerUp={() => onHold(false)} onPointerCancel={() => onHold(false)} onContextMenu={(e) => e.preventDefault()}
    >{children}</button>
  );
}
