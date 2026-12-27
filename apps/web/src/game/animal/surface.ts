// Turns a distance function into a mesh ("surface nets"): one point in every grid cell that the
// surface passes through, moved onto the surface, and a square wherever a grid edge crosses it.

type Distance = (x: number, y: number, z: number) => number;

export interface Surface {
  positions: Float32Array;
  normals: Float32Array;
  index: Uint32Array;
}

const BLOCK = 4; // cells; whole blocks far from the surface are skipped

export function meshSurface(distance: Distance, min: number[], max: number[], cell: number): Surface {
  const size = min.map((low, axis) => Math.ceil((max[axis] - low) / cell / BLOCK) * BLOCK + 1);
  const [nx, ny, nz] = size;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const grid = new Float32Array(nx * ny * nz).fill(1);

  const reach = BLOCK * cell * 0.87 + 0.05; // from a block's middle to its corners, and some room for blending
  for (let bk = 0; bk < nz; bk += BLOCK) {
    for (let bj = 0; bj < ny; bj += BLOCK) {
      for (let bi = 0; bi < nx; bi += BLOCK) {
        const half = (BLOCK * cell) / 2;
        const middle = distance(min[0] + bi * cell + half, min[1] + bj * cell + half, min[2] + bk * cell + half);
        const isNear = Math.abs(middle) < reach;
        for (let k = bk; k < Math.min(bk + BLOCK, nz); k++) {
          for (let j = bj; j < Math.min(bj + BLOCK, ny); j++) {
            for (let i = bi; i < Math.min(bi + BLOCK, nx); i++) {
              grid[at(i, j, k)] = isNear ? distance(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell) : middle;
            }
          }
        }
      }
    }
  }

  const points: number[] = [];
  const pointOf = new Int32Array(grid.length).fill(-1);
  const corners = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          corners[c] = grid[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))];
          if (corners[c] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let x = 0, y = 0, z = 0, crossings = 0;
        for (let c = 0; c < 8; c++) {
          for (const bit of [1, 2, 4]) {
            const other = c | bit;
            if (other === c || corners[c] < 0 === corners[other] < 0) continue;
            const t = corners[c] / (corners[c] - corners[other]);
            x += (c & 1) + (bit === 1 ? t : 0);
            y += ((c >> 1) & 1) + (bit === 2 ? t : 0);
            z += (c >> 2) + (bit === 4 ? t : 0);
            crossings++;
          }
        }
        pointOf[at(i, j, k)] = points.length / 3;
        points.push(
          min[0] + (i + x / crossings) * cell,
          min[1] + (j + y / crossings) * cell,
          min[2] + (k + z / crossings) * cell,
        );
      }
    }
  }

  const index: number[] = [];
  const square = (cells: number[], isFlipped: boolean) => {
    const [a, b, c, d] = cells.map((cellIndex) => pointOf[cellIndex]);
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (isFlipped) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const isInside = grid[at(i, j, k)] < 0;
        if (isInside !== grid[at(i + 1, j, k)] < 0) {
          square([at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k)], !isInside);
        }
        if (isInside !== grid[at(i, j + 1, k)] < 0) {
          square([at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1)], !isInside);
        }
        if (isInside !== grid[at(i, j, k + 1)] < 0) {
          square([at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k)], !isInside);
        }
      }
    }
  }

  const positions = new Float32Array(points);
  const normals = new Float32Array(points.length);
  const e = cell * 0.5;
  for (let v = 0; v < positions.length; v += 3) {
    for (let pass = 0; pass < 2; pass++) {
      const x = positions[v], y = positions[v + 1], z = positions[v + 2];
      let gx = distance(x + e, y, z) - distance(x - e, y, z);
      let gy = distance(x, y + e, z) - distance(x, y - e, z);
      let gz = distance(x, y, z + e) - distance(x, y, z - e);
      const length = Math.hypot(gx, gy, gz) || 1;
      gx /= length; gy /= length; gz /= length;
      normals.set([gx, gy, gz], v);
      if (pass > 0) break;
      const off = Math.max(-cell, Math.min(cell, (distance(x, y, z) * 2 * e) / length));
      positions[v] -= gx * off;
      positions[v + 1] -= gy * off;
      positions[v + 2] -= gz * off;
    }
  }
  return { positions, normals, index: new Uint32Array(index) };
}
