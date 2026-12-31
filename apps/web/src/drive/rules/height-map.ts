// How high the land is, as a net of points where the roads are. Tufts of grass stand on it.

import type { Ground, HeightMap, Land } from "./ground.ts";
import { trenchAt } from "./tunnel.ts";

export const HEIGHT_STEP = 4; // metres, as in shapes.ts

export function heightMap(ground: Ground, { fine }: Land): HeightMap {
  const wide = Math.round((fine.x[1] - fine.x[0]) / HEIGHT_STEP) + 1, deep = Math.round((fine.z[1] - fine.z[0]) / HEIGHT_STEP) + 1, heights = new Float32Array(wide * deep * 2);
  for (let i = 0; i < deep; i++) for (let j = 0; j < wide; j++) {
    const x = fine.x[0] + j * HEIGHT_STEP, z = fine.z[0] + i * HEIGHT_STEP;
    heights[(i * wide + j) * 2] = ground.heightAt(x, z);
    if (!ground.tunnels.some((tunnel) => trenchAt(tunnel, x, z) !== null)) continue;
    // The four squares that this corner belongs to
    for (const [up, left] of [[0, 0], [0, 1], [1, 0], [1, 1]]) if (i >= up && j >= left) heights[((i - up) * wide + j - left) * 2 + 1] = 1;
  }
  return { heights, wide, deep };
}
