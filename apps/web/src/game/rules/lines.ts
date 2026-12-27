// Finds the nearest of many lines quickly: they are sorted into squares first, so that only the
// few close by have to be measured.

export type Line = readonly (readonly [number, number])[];

const CELL = 8;

/** Metres to the nearest line, or Infinity when that is farther than one square of 8 metres. */
export function nearestLine(lines: readonly Line[]): (x: number, z: number) => number {
  const cells = new Map<number, [number, number, number, number][]>();
  const key = (i: number, j: number) => (i + 2048) * 4096 + j + 2048;
  for (const line of lines) {
    for (let k = 1; k < line.length; k++) {
      const [ax, az] = line[k - 1], [bx, bz] = line[k];
      const from = (a: number, b: number) => Math.floor(Math.min(a, b) / CELL) - 1, to = (a: number, b: number) => Math.floor(Math.max(a, b) / CELL) + 1;
      for (let i = from(ax, bx); i <= to(ax, bx); i++) {
        for (let j = from(az, bz); j <= to(az, bz); j++) {
          const at = key(i, j), list = cells.get(at);
          if (list) list.push([ax, az, bx, bz]);
          else cells.set(at, [[ax, az, bx, bz]]);
        }
      }
    }
  }
  return (x, z) => {
    const near = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    let nearest = Infinity;
    if (near) for (const [ax, az, bx, bz] of near) {
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      nearest = Math.min(nearest, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return nearest <= CELL ? nearest : Infinity;
  };
}
