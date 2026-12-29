// Writes down where the water is, for the shaders of the sea and the land: how far each place is from the shore, how
// sandy it is there, and how high the ground is.
//
//     node shore.mjs <apps/web/public/drive/wild/shore.png>

import { spawnSync } from "node:child_process";
import { SEA, beachAt, inlandAt } from "../../../src/drive/rules/coast.ts";
import { CIRCUIT } from "../../../src/drive/rules/circuit.ts";
import { Ground } from "../../../src/drive/rules/ground.ts";
import { SHORE } from "../../../src/drive/rules/shore-map.ts";

const { x, z, step, wide, deep, inland, high } = SHORE, ground = new Ground(CIRCUIT), pixels = new Uint8Array(wide * deep * 3);
const code = (value, [from, to]) => Math.max(0, Math.min(255, Math.round(((value - from) / (to - from)) * 255)));
const { lands } = CIRCUIT, isLand = (px, pz) => lands.some((land) => Math.abs(px - land.x) <= land.reach && Math.abs(pz - land.z) <= land.reach);
for (let i = 0; i < deep; i++) for (let j = 0; j < wide; j++) {
  const px = x + (j + 0.5) * step, pz = z + (i + 0.5) * step, from = inlandAt(px, pz);
  // Out at sea no land is drawn, and nobody needs its height
  pixels.set([code(from, inland), code(beachAt(px), [0, 1]), code(from < -90 || !isLand(px, pz) ? SEA - 30 : ground.landAt(px, pz), high)], (i * wide + j) * 3);
}
const made = spawnSync("python", ["-P", "-c", "import sys; from PIL import Image; Image.frombytes('RGB', (int(sys.argv[1]), int(sys.argv[2])), sys.stdin.buffer.read()).save(sys.argv[3], optimize=True)", wide, deep, process.argv[2]].map(String), { input: pixels });
if (made.status) throw new Error(String(made.stderr));
console.log(wide, "x", deep);
