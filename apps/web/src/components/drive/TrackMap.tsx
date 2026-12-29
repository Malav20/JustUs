"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Drive } from "@/drive/engine";
import type { City } from "@/drive/rules/city";
import type { Road } from "@/drive/rules/roads";
import { SEA, inlandAt } from "@/drive/rules/coast";
import { useEachFrame } from "./frames";

const REACH = 235; // metres from you to the edge of the small map, and more when you are fast
/** Where the names of the roads stand on the large map: the share of the road, and metres beside it. */
const NAMES = [{ id: "highway", text: "Highway", share: 0.3, x: 190, z: 0 }, { id: "coast", text: "Ocean Beach", share: 0.55, x: 0, z: 130 }, { id: "pass", text: "Mountain", share: 0.45, x: -190, z: 0 }];
const ME = "#19d3f3", FRIEND = "#ff9f1c", GHOST = "#b9c6ff", BOT = "#f4f6fa";

/** The line of a road, seen from above: x to the east, z to the south. */
function pathOf(road: Road): Path2D {
  const path = new Path2D();
  for (let i = 0; i < road.count; i += 2) path.lineTo(road.x[i], road.z[i]);
  if (road.isClosed) path.closePath();
  return path;
}

/** Streets, the roundabout, and the green of the park. */
function pathsOf(city: City) {
  const streets = new Path2D(), avenues = new Path2D(), park = new Path2D(), { circle } = city.plan;
  for (const { from, to, isAvenue } of city.segments) {
    const path = isAvenue ? avenues : streets;
    path.moveTo(from.x, from.z);
    path.lineTo(to.x, to.z);
  }
  avenues.moveTo(circle.x + circle.radius - 9, circle.z);
  avenues.arc(circle.x, circle.z, circle.radius - 9, 0, Math.PI * 2);
  for (const { use, x, z } of city.blocks) if (use === "park") park.rect(x[0], z[0], x[1] - x[0], z[1] - z[0]);
  return { streets, avenues, park, ring: pathOf(city.ring) };
}

/** The sea, as a picture that lies under the roads: water, a bright line of surf, and sand. */
const COAST = { x: -1100, z: -2500, step: 10, wide: 380, deep: 150 };
function seaPicture(): HTMLCanvasElement {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d")!, { x, z, step, wide, deep } = COAST;
  canvas.width = wide;
  canvas.height = deep;
  const picture = g.createImageData(wide, deep);
  for (let i = 0; i < deep; i++) for (let j = 0; j < wide; j++) {
    const inland = inlandAt(x + (j + 0.5) * step, z + (i + 0.5) * step), at = (i * wide + j) * 4;
    // Soft from one to the next, or the coast would have steps
    const water = Math.max(0, Math.min(1, 0.5 - inland / 14)), mix = (a: number, b: number) => a + (b - a) * water;
    if (inland < 24) picture.data.set([mix(226, 38), mix(206, 118), mix(160, 168), mix(Math.max(0, 200 - Math.max(0, inland) * 8.4), Math.min(235, 180 - inland))], at);
  }
  // Its rim fades out
  for (let i = 0; i < deep; i++) for (let j = 0; j < wide; j++) picture.data[(i * wide + j) * 4 + 3] *= Math.min(1, i / 14, j / 14, (wide - 1 - j) / 14);
  g.putImageData(picture, 0, 0);
  return canvas;
}

/** Where you are. Small, it turns with you. Large, it shows the whole world. */
export function TrackMap({ drive, isTouch, isLarge, onTap }: { drive: Drive; isTouch: boolean; isLarge: boolean; onTap: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), away = useRef(REACH);
  const map = useMemo(() => {
    const { ground } = drive, { roads, city } = ground, [track] = roads, line = track.at(drive.events.line);
    const x = roads.flatMap((road) => [...road.x]).concat([...(city?.ring.x ?? [])]), z = roads.flatMap((road) => [...road.z]).concat([...(city?.ring.z ?? [])]);
    const [left, right, top, bottom] = [Math.min(...x), Math.max(...x), Math.min(...z), Math.max(...z)];
    return { track: pathOf(track), others: roads.slice(1).map((road) => ({ path: pathOf(road), share: road.kind === "highway" ? 0.95 : 0.6 })), sea: ground.place.sea === SEA ? seaPicture() : null, city: city && pathsOf(city), names: [{ text: "Circuit", x: track.x.reduce((a, b) => a + b) / track.count, z: track.z.reduce((a, b) => a + b) / track.count }, ...(city ? [{ text: "City", x: city.plan.circle.x, z: Math.min(...city.ring.z) - 45 }] : []), ...NAMES.flatMap(({ text, id, share, x, z }) => { const road = roads.find((road) => road.id === id), at = road?.at(road.length * share); return at ? [{ text, x: at.x + x, z: at.z + z }] : []; })], line, width: track.half[0] * 2, middle: { x: (left + right) / 2, z: (top + bottom) / 2 }, wide: right - left, deep: bottom - top };
  }, [drive]);

  useEffect(() => {
    const element = canvas.current!;
    const fit = () => {
      const share = Math.min(2, devicePixelRatio);
      element.width = element.clientWidth * share;
      element.height = element.clientHeight * share;
    };
    const watcher = new ResizeObserver(fit);
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [isLarge]);

  useEachFrame(() => {
    const element = canvas.current, g = element?.getContext("2d");
    if (!element || !g || !element.width) return;
    const { width, height } = element, { dash } = drive, pixel = width / element.clientWidth;
    away.current += (REACH * (1 + dash.speed / 420) - away.current) * 0.04;
    const scale = isLarge ? Math.min((width * 0.88) / map.wide, (height * 0.86) / map.deep) : width / 2 / away.current;
    const centre = isLarge ? map.middle : dash;
    // Up is where you drive to. On the large map, up is always the same
    const turn = isLarge ? Math.PI : dash.heading, cos = Math.cos(turn), sin = Math.sin(turn);
    const middle = { x: width / 2, y: isLarge ? height / 2 : height * 0.62 };
    const place = (x: number, z: number) => {
      const dx = x - centre.x, dz = z - centre.z;
      return { x: middle.x + (-cos * dx + sin * dz) * scale, y: middle.y + (-sin * dx - cos * dz) * scale };
    };
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, width, height);
    g.save();
    const corner = middle.x - (-cos * centre.x + sin * centre.z) * scale, side = middle.y - (-sin * centre.x - cos * centre.z) * scale;
    g.setTransform(-cos * scale, -sin * scale, sin * scale, -cos * scale, corner, side);
    g.lineJoin = g.lineCap = "round";
    const draw = (path: Path2D, pixels: number, color: string) => { g.lineWidth = (pixels * pixel) / scale; g.strokeStyle = color; g.stroke(path); };
    const thick = isLarge ? 5 : isTouch ? 6 : 8;
    if (map.sea) g.drawImage(map.sea, COAST.x, COAST.z, COAST.wide * COAST.step, COAST.deep * COAST.step);
    if (map.city) {
      g.fillStyle = "rgba(74,160,96,0.4)";
      g.fill(map.city.park);
      draw(map.city.streets, thick * 0.5, "rgba(255,255,255,0.4)");
      draw(map.city.avenues, thick * 0.8, "rgba(255,255,255,0.6)");
      draw(map.city.ring, thick * 0.8, "rgba(255,255,255,0.6)");
    }
    for (const { path, share } of map.others) draw(path, thick * share, share > 0.7 ? "rgba(255,214,120,0.75)" : "rgba(255,255,255,0.55)");
    draw(map.track, thick + 4, "rgba(5,8,14,0.85)");
    draw(map.track, thick, "#e8edf4");
    g.restore();

    // The start line, across the road
    const start = place(map.line.x, map.line.z), way = map.line.heading - turn, long = (thick * 0.5 + 4) * pixel;
    g.save();
    g.translate(start.x, start.y);
    g.rotate(-way);
    g.fillStyle = "#e11d2a";
    g.fillRect(-long, -1.8 * pixel, long * 2, 3.6 * pixel);
    g.restore();

    if (isLarge) for (const { text, x, z } of map.names) {
      const at = place(x, z);
      g.font = `800 ${15 * pixel}px system-ui, sans-serif`;
      g.textAlign = "center";
      g.fillStyle = "rgba(255,255,255,0.85)";
      g.fillText(text, at.x, at.y);
    }

    const arrow = (x: number, z: number, heading: number, color: string, size: number) => {
      const at = place(x, z);
      let angle = turn - heading;
      if (!isLarge) {
        // Too far away: at the rim, on the side where it is
        const dx = at.x - width / 2, dy = at.y - height / 2, far = Math.hypot(dx, dy), rim = width / 2 - 9 * pixel;
        if (far > rim) {
          Object.assign(at, { x: width / 2 + (dx / far) * rim, y: height / 2 + (dy / far) * rim });
          angle = Math.atan2(dx, -dy);
        }
      }
      g.save();
      g.translate(at.x, at.y);
      g.rotate(angle);
      g.scale(size * pixel, size * pixel);
      g.beginPath();
      g.moveTo(0, -1.25);
      g.lineTo(0.9, 0.95);
      g.lineTo(0, 0.5);
      g.lineTo(-0.9, 0.95);
      g.closePath();
      g.lineWidth = 0.42;
      g.strokeStyle = "#05080e";
      g.stroke();
      g.fillStyle = color;
      g.fill();
      g.restore();
    };
    const size = isTouch && !isLarge ? 7 : 9;
    for (const other of dash.others) arrow(other.x, other.z, other.heading, other.isGhost ? GHOST : other.isBot ? BOT : FRIEND, size * 0.92);
    arrow(dash.x, dash.z, dash.heading, ME, size * 1.1);
  });

  if (isLarge) {
    return (
      <button type="button" aria-label="Close the map" onClick={onTap} className="absolute inset-0 z-10 grid place-items-center bg-black/35 p-4">
        <span className="relative block h-[min(80vh,34vw)] w-[min(94vw,84rem)] rounded-3xl bg-[#0b0d12]/85 backdrop-blur-sm">
          <canvas ref={canvas} className="h-full w-full" />
          <span className="absolute left-5 top-3 text-lg font-black text-white phone:text-sm">Map</span>
        </span>
      </button>
    );
  }
  const place = isTouch
    ? "left-[max(0.75rem,env(safe-area-inset-left))] top-[calc(max(0.75rem,env(safe-area-inset-top))+3.75rem)] h-40 w-40 phone:h-[6.5rem] phone:w-[6.5rem] phone:top-[calc(max(0.75rem,env(safe-area-inset-top))+3.1rem)]"
    : "bottom-5 left-5 h-56 w-56";
  return (
    <button type="button" aria-label="Show the whole map" onClick={(e) => { onTap(); e.currentTarget.blur(); }} className={`absolute overflow-hidden rounded-full border-2 border-white/25 bg-[#0b0d12]/55 ${place}`}>
      <canvas ref={canvas} className="h-full w-full" />
    </button>
  );
}
