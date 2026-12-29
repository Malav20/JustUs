"use client";

import { Navigation2 } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Drive } from "@/drive/engine";

const FROM = -130, TO = 130; // degrees of the dial, 0 is up
const TOP_RPM = 8000;
const angleOf = (rpm: number) => FROM + ((TO - FROM) * Math.min(rpm, TOP_RPM)) / TOP_RPM;
const at = (degrees: number, radius: number) => [100 + Math.sin((degrees * Math.PI) / 180) * radius, 100 - Math.cos((degrees * Math.PI) / 180) * radius];
const arc = (from: number, to: number, radius: number) => {
  const [x0, y0] = at(from, radius), [x1, y1] = at(to, radius);
  return `M${x0} ${y0}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`;
};
const gearName = (gear: number, speed: number) => (gear < 0 ? "R" : gear === 0 ? "N" : speed < 0 ? "R" : String(gear));

/** Speed, revs and gear. It changes in every frame, so it writes past React. */
export function Dashboard({ drive, isTouch }: { drive: Drive; isTouch: boolean }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const find = <T extends Element>(name: string) => root.current!.querySelector<T>(`[data-${name}]`);
    const speed = find("speed")!, gear = find("gear")!, needle = find<SVGElement>("needle"), bar = find<HTMLElement>("bar"), friend = find<HTMLElement>("friend")!, arrow = find<HTMLElement>("arrow")!, away = find("away")!;
    const lamps = ["abs", "traction", "stability"].map((name) => [name, find<HTMLElement>(name)] as const);
    const write = (element: Element, text: string) => { if (element.textContent !== text) element.textContent = text; };
    const litUntil: Record<string, number> = {};
    let frame = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const { dash } = drive, isHigh = dash.rpm > dash.redline - 350;
      write(speed, String(Math.round(dash.speed)));
      write(gear, gearName(dash.gear, 0));
      gear.classList.toggle("text-red-400", isHigh);
      needle?.setAttribute("transform", `rotate(${angleOf(dash.rpm)} 100 100)`);
      if (bar) {
        bar.style.transform = `scaleX(${Math.min(1, dash.rpm / dash.redline)})`;
        bar.style.backgroundColor = isHigh ? "#f87171" : "#ffffff";
      }
      for (const [name, lamp] of lamps) {
        // Each stays on for a moment, or it would only flicker
        if (dash[name as "abs"]) litUntil[name] = now + 180;
        if (lamp) lamp.style.opacity = (litUntil[name] ?? 0) > now ? "1" : "0.18";
      }
      friend.hidden = !dash.friend;
      if (dash.friend) {
        arrow.style.transform = `rotate(${dash.friend.side}rad)`;
        write(away, `${dash.friend.name} ${dash.friend.distance < 1000 ? `${Math.round(dash.friend.distance)} m` : `${(dash.friend.distance / 1000).toFixed(1)} km`}`);
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [drive, isTouch]);

  const lamps = [["abs", "ABS"], ["traction", "TC"], ["stability", "ESC"]].map(([key, text]) => <span key={key} {...{ [`data-${key}`]: "" }} className="text-xs font-bold text-amber-300">{text}</span>);
  const friend = (
    <p data-friend hidden className="absolute left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-950/55 px-3 py-1 text-sm font-semibold text-white backdrop-blur-sm phone:text-xs">
      <span data-arrow aria-hidden="true" className="mr-2 inline-block align-[-3px]"><Navigation2 size={17} fill="currentColor" /></span><span data-away />
    </p>
  );

  if (isTouch) {
    return (
      <div ref={root} className="pointer-events-none absolute inset-0 text-white">
        {friend}
        <div aria-hidden="true" className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 w-44 -translate-x-1/2 rounded-2xl bg-slate-950/50 px-3 pb-2.5 pt-1 backdrop-blur-sm phone:w-36 phone:pb-2">
          <p className="flex items-baseline justify-between">
            <span data-gear className="w-7 text-2xl font-black tabular-nums phone:text-xl" />
            <span><span data-speed className="text-4xl font-black tabular-nums phone:text-3xl" /> <span className="text-xs text-slate-300">km/h</span></span>
          </p>
          <div className="my-1 h-1.5 overflow-hidden rounded-full bg-white/20"><div data-bar className="h-full origin-left bg-white" /></div>
          <p className="flex justify-between leading-none">{lamps}</p>
        </div>
      </div>
    );
  }
  const { redline } = drive.dash;
  return (
    <div ref={root} className="pointer-events-none absolute inset-0 text-white">
      {friend}
      <div aria-hidden="true" className="absolute bottom-5 right-5 h-56 w-56">
        <svg viewBox="0 0 200 200" className="h-full w-full drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)]">
          <circle cx="100" cy="100" r="96" fill="rgba(8,10,15,0.66)" />
          <path d={arc(FROM, TO, 88)} stroke="rgba(255,255,255,0.25)" strokeWidth="2" fill="none" />
          <path d={arc(angleOf(redline), TO, 86)} stroke="#ef4444" strokeWidth="6" fill="none" />
          {Array.from({ length: 17 }, (_, i) => {
            const isWhole = i % 2 === 0, a = angleOf(i * 500), [x0, y0] = at(a, 88), [x1, y1] = at(a, isWhole ? 78 : 83), [x, y] = at(a, 68);
            return (
              <g key={i}>
                <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="#fff" strokeWidth={isWhole ? 2.5 : 1.2} />
                {isWhole && <text x={x} y={y + 4.5} textAnchor="middle" fontSize="13" fontWeight="600" fill={i * 500 > redline ? "#f87171" : "#fff"}>{i / 2}</text>}
              </g>
            );
          })}
          <g data-needle><path d="M98.4 58L100 15L101.6 58Z" fill="#ff5a36" /></g>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
          <span data-gear className="text-2xl font-black leading-none" />
          <span data-speed className="text-[2.9rem] font-black tabular-nums leading-none" />
          <span className="text-xs text-slate-300">km/h</span>
        </div>
        <p className="absolute inset-x-0 bottom-4 flex justify-center gap-3">{lamps}</p>
      </div>
    </div>
  );
}
