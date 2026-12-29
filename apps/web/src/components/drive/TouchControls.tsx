"use client";

import { Megaphone } from "lucide-react";
import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import type { Drive } from "@/drive/engine";
import type { CarId } from "@/drive/rules/cars";
import { turnWheel, type WheelTurn } from "@/drive/rules/wheel";
import type { MySettings } from "./saved";

/** Steering on the left, pedals on the right. With tilting, both thumbs are free for the pedals. A drag race
 * goes straight on, so there the lever takes the place of the wheel. */
export function TouchControls({ drive, settings, car, isDrag }: { drive: Drive; settings: MySettings; car: CarId; isDrag: boolean }) {
  const { touch } = drive.input;
  const isTilt = settings.steering === "tilt" && !isDrag;
  useEffect(() => () => { Object.assign(touch, { steer: null, gas: 0, brake: 0, handbrake: 0, hasHorn: false }); }, [touch, isTilt]);

  const gas = <Pedal label="Gas" onHold={(isOn) => { touch.gas = isOn ? 1 : 0; }} className="h-28 w-24 phone:h-24 phone:w-20" />;
  const brake = <Pedal label="Brake" onHold={(isOn) => { touch.brake = isOn ? 1 : 0; }} className="h-28 w-24 phone:h-24 phone:w-20" />;
  return (
    <div className="pointer-events-none absolute inset-0 touch-none select-none text-white [-webkit-touch-callout:none]">
      {isDrag ? null : isTilt ? <div className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1.25rem,env(safe-area-inset-left))]">{brake}</div> : <Wheel car={car} speedNow={() => drive.dash.speed / 3.6} onSteer={(steer) => { touch.steer = steer; }} />}
      <div className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1.25rem,env(safe-area-inset-right))] flex items-end gap-3">
        <div className="flex flex-col items-center gap-3">
          <div className="flex gap-2">
            <Hold label="Horn" onHold={(isOn) => { touch.hasHorn = isOn; }}><Megaphone size={20} /></Hold>
            <Hold label="Handbrake" onHold={(isOn) => { touch.handbrake = isOn ? 1 : 0; }}><span className="text-base font-black">P</span></Hold>
          </div>
          {!isTilt && brake}
        </div>
        <div className="flex flex-col items-center gap-3">
          {settings.isManual && !isDrag && (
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

/** The steering wheel of your own car. It turns with the thumb, wherever that holds it, and springs back. */
function Wheel({ car, speedNow, onSteer }: { car: CarId; speedNow: () => number; onSteer: (steer: number | null) => void }) {
  const area = useRef<HTMLDivElement>(null), wheel = useRef<HTMLImageElement>(null);
  const held = useRef<({ id: number; x: number; y: number } & WheelTurn) | null>(null);
  const show = ({ turn, steer }: WheelTurn) => {
    wheel.current!.style.transform = `rotate(${turn}deg)`;
    area.current!.setAttribute("aria-valuenow", String(Math.round(steer * 100)));
  };
  const end = (e: PointerEvent) => {
    if (held.current?.id !== e.pointerId) return;
    held.current = null;
    wheel.current!.style.transition = "transform 220ms ease-out";
    show({ turn: 0, steer: 0 });
    onSteer(null);
  };
  return (
    <div
      ref={area} aria-label="Steering wheel: hold it with your thumb and turn it" role="slider" aria-valuemin={-100} aria-valuemax={100} aria-valuenow={0}
      className="pointer-events-auto absolute bottom-0 left-0 h-[68%] w-[42%] touch-none"
      onPointerDown={(e) => {
        if (held.current) return;
        grab(e);
        held.current = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: 0, steer: 0 };
        wheel.current!.style.transition = "none";
        onSteer(0);
      }}
      onPointerMove={(e) => {
        const hold = held.current;
        if (hold?.id !== e.pointerId) return;
        // How far the thumb went round the middle. Close to the middle or far outside it counts as on the rim
        const { offsetWidth: size } = wheel.current!, box = wheel.current!.parentElement!.getBoundingClientRect();
        const x = hold.x - box.left - box.width / 2, y = hold.y - box.top - box.height / 2, away = Math.max(1, Math.hypot(x, y));
        const along = (x * (e.clientY - hold.y) - y * (e.clientX - hold.x)) / away;
        const by = ((along / Math.max(size * 0.3, Math.min(size * 0.55, away))) * 180) / Math.PI;
        const now = turnWheel(hold, by, speedNow());
        held.current = { id: hold.id, x: e.clientX, y: e.clientY, ...now };
        show(now);
        onSteer(Math.sign(now.steer) * Math.abs(now.steer) ** 1.1); // finer around the middle
      }}
      onPointerUp={end} onPointerCancel={end}
    >
      <div className="pointer-events-none absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] h-[min(46vh,15rem)] w-[min(46vh,15rem)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={wheel} src={`/drive/cars/${car}/wheel.webp`} alt="" draggable={false} className="h-full w-full opacity-95 drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)] will-change-transform" />
      </div>
    </div>
  );
}

/** On while a thumb is on it, also when that slips off the edge. */
function Pedal({ label, onHold, className }: { label: string; onHold: (isOn: boolean) => void; className: string }) {
  const held = useRef<number | null>(null);
  const set = (e: PointerEvent<HTMLElement>, isOn: boolean) => {
    held.current = isOn ? e.pointerId : null;
    e.currentTarget.toggleAttribute("data-held", isOn); // :active misses the second finger on some devices
    onHold(isOn);
  };
  const end = (e: PointerEvent<HTMLElement>) => { if (held.current === e.pointerId) set(e, false); };
  return (
    <button
      type="button" aria-label={label}
      className={`pointer-events-auto grid touch-none place-items-center rounded-2xl border border-white/35 bg-slate-950/45 text-base font-bold data-[held]:scale-95 data-[held]:bg-white/35 ${className}`}
      onPointerDown={(e) => { if (held.current === null) { grab(e); set(e, true); } }}
      onPointerUp={end} onPointerCancel={end} onContextMenu={(e) => e.preventDefault()}
    >{label}</button>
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
