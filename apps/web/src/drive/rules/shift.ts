// Shifting by hand in a drag race. How well you meet the moment decides how the next gear pulls.

import type { CarSpec } from "./cars.ts";

export type ShiftKind = "early" | "perfect" | "late";

/** How far below the redline a shift is already perfect. The low gears are over quickly, so they give more room. */
const ROOM = [1150, 800, 560, 430, 350, 300, 280];

/** seconds: without drive while it shifts. Afterwards the engine gives only this share, for so long. */
export const SHIFTS: Record<ShiftKind, { seconds: number; share: number; lasts: number }> = {
  // Below its best the turbos have to build up their pressure once more
  early: { seconds: 0.2, share: 0.62, lasts: 1.1 },
  // As quick as the real gearbox, and at full power at once
  perfect: { seconds: 0.05, share: 1, lasts: 0 },
  // In the limiter the engine is cut, and the gear has to wait until it has slowed down
  late: { seconds: 0.42, share: 0.8, lasts: 0.6 },
};

/** The engine speeds between which a shift up is perfect, or null in the top gear. */
export function shiftZone(spec: CarSpec, gear: number): { from: number; to: number } | null {
  if (gear < 1 || gear >= spec.gears.length) return null;
  const { redline } = spec.engine;
  return { from: redline - (ROOM[gear - 1] ?? 280), to: redline };
}

export function judgeShift(spec: CarSpec, gear: number, rpm: number): ShiftKind | null {
  const zone = shiftZone(spec, gear);
  if (!zone) return null;
  return rpm < zone.from ? "early" : rpm > zone.to ? "late" : "perfect";
}
