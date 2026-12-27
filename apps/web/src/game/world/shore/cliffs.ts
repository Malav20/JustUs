// Solid blocks in the steep faces of the cliffs. The ground alone would do for walking; these tell
// the camera where the rock is, so that it doesn't end up in there or jump to the top.

import { box, type Solids } from "../../rules/solids";
import { groundHeight } from "../../rules/terrain";

const CELL = 1;
const NEAR = 4; // cells
const HIGH = 2.2; // metres above the ground beside it

export function fillCliffs(solids: Solids, from: { x: number; z: number }, to: { x: number; z: number }) {
  const [wide, long] = [Math.ceil((to.x - from.x) / CELL), Math.ceil((to.z - from.z) / CELL)];
  const heights = Array.from({ length: (wide + 1) * (long + 1) }, (_, n) => groundHeight(from.x + (n % (wide + 1)) * CELL, from.z + Math.floor(n / (wide + 1)) * CELL));
  const at = (i: number, j: number) => heights[Math.max(0, Math.min(long, j)) * (wide + 1) + Math.max(0, Math.min(wide, i))];
  for (let j = 0; j < long; j++) {
    for (let i = 0; i < wide; i++) {
      const [x, z] = [from.x + (i + 0.5) * CELL, from.z + (j + 0.5) * CELL];
      const top = groundHeight(x, z) - 0.35;
      let low = Infinity;
      for (let dj = -NEAR; dj <= NEAR + 1; dj++) for (let di = -NEAR; di <= NEAR + 1; di++) low = Math.min(low, at(i + di, j + dj));
      if (top - low > HIGH) solids.add(box(x, z, CELL, CELL, low - 0.5, top));
    }
  }
}
