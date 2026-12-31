// Things you can bump into and stand on: walls, crates, roofs, trunks. Everything is either an
// upright box, turned any way and perhaps with a pitched top, or an upright post.

export interface Solid {
  x: number;
  z: number;
  bottom: number;
  /** The highest point, or for a pitched roof the height of its eaves. */
  top: number;
  /** For a box: half its width and depth, and which way it is turned. */
  halfWidth: number;
  halfDepth: number;
  yaw: number;
  /** For a pitched roof: how far the ridge, which runs along the width, is above the eaves. */
  rise: number;
  /** For a post; 0 for a box. */
  radius: number;
}

/** What animals walk up without a jump. */
export const STEP_UP = 0.36;
const CELL = 8;
const EDGE = 0.07; // how far paws may stand over an edge

export const box = (x: number, z: number, width: number, depth: number, bottom: number, top: number, yaw = 0, rise = 0): Solid =>
  ({ x, z, bottom, top, halfWidth: width / 2, halfDepth: depth / 2, yaw, rise, radius: 0 });

export const post = (x: number, z: number, radius: number, bottom: number, top: number): Solid =>
  ({ x, z, bottom, top, halfWidth: radius, halfDepth: radius, yaw: 0, rise: 0, radius });

/** Things that move by themselves, see physics/physics.ts. */
export interface LooseThings {
  floorAt(x: number, z: number, y: number): number;
  /** How much of its speed an animal keeps while it pushes something, and how far that pushes back. */
  meet(key: string, heading: number): { ease: number; x: number; z: number };
  readonly snow: number;
}

export class Solids {
  /** Null while nothing on the island is loose. */
  loose: LooseThings | null = null;
  private readonly cells = new Map<number, Solid[]>();
  readonly all: Solid[] = [];

  add(solid: Solid) {
    this.all.push(solid);
    const reach = Math.hypot(solid.halfWidth, solid.halfDepth) + 0.6;
    for (let i = this.cell(solid.x - reach); i <= this.cell(solid.x + reach); i++) {
      for (let j = this.cell(solid.z - reach); j <= this.cell(solid.z + reach); j++) {
        const key = this.key(i, j);
        const list = this.cells.get(key);
        if (list) list.push(solid);
        else this.cells.set(key, [solid]);
      }
    }
  }

  remove(solid: Solid) {
    const at = this.all.indexOf(solid);
    if (at < 0) return;
    this.all.splice(at, 1);
    this.cells.forEach((list, key) => {
      if (list.includes(solid)) this.cells.set(key, list.filter((other) => other !== solid));
    });
  }

  private cell(v: number): number {
    return Math.floor(v / CELL);
  }

  private key(i: number, j: number): number {
    return (i + 512) * 1024 + (j + 512);
  }

  private near(x: number, z: number): Solid[] {
    return this.cells.get(this.key(this.cell(x), this.cell(z))) || [];
  }

  /** Everything within reach of here, for something much bigger than an animal. */
  around(x: number, z: number, reach: number): Solid[] {
    const found = new Set<Solid>();
    for (let i = this.cell(x - reach); i <= this.cell(x + reach); i++) {
      for (let j = this.cell(z - reach); j <= this.cell(z + reach); j++) this.cells.get(this.key(i, j))?.forEach((solid) => found.add(solid));
    }
    return [...found];
  }

  /** The highest surface here that something at height y can stand on, or -Infinity. */
  floorAt(x: number, z: number, y: number): number {
    let floor = this.loose?.floorAt(x, z, y) ?? -Infinity;
    for (const solid of this.near(x, z)) {
      const [lx, lz] = toLocal(solid, x, z);
      const isOver = solid.radius
        ? Math.hypot(lx, lz) <= solid.radius + EDGE
        : Math.abs(lx) <= solid.halfWidth + EDGE && Math.abs(lz) <= solid.halfDepth + EDGE;
      if (!isOver) continue;
      const surface = surfaceAt(solid, lz);
      if (surface <= y + STEP_UP && surface > floor) floor = surface;
    }
    return floor;
  }

  /** The lowest underside above height y, for bumping your head. */
  ceilingAt(x: number, z: number, y: number, radius = 0): number {
    let ceiling = Infinity;
    for (const solid of this.near(x, z)) {
      const [lx, lz] = toLocal(solid, x, z);
      const isUnder = solid.radius ? Math.hypot(lx, lz) <= solid.radius + radius
        : Math.hypot(lx - clamp(lx, solid.halfWidth), lz - clamp(lz, solid.halfDepth)) <= radius;
      if (isUnder && solid.bottom >= y && solid.bottom < ceiling) ceiling = solid.bottom;
    }
    return ceiling;
  }

  /** Keep each advance shorter than the body's radius, retaining motion along a wall. */
  travel(x: number, z: number, dx: number, dz: number, y: number, radius: number, height: number, heading?: number): [number, number] {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / Math.max(0.01, radius * 0.75)));
    // Shoulder and haunch disks overlap the middle disk. A long body can pass
    // a narrow doorway head-on without letting the chest through a wall.
    const forward = heading === undefined ? 0 : radius * 0.9;
    const fx = forward * Math.sin(heading ?? 0), fz = forward * Math.cos(heading ?? 0);
    for (let i = 0; i < steps; i++) {
      [x, z] = this.pushOut(x + dx / steps, z + dz / steps, y, radius, height);
      if (forward) {
        for (let direction = 1; direction >= -1; direction -= 2) {
          const px = x + direction * fx, pz = z + direction * fz;
          const [sx, sz] = this.pushOut(px, pz, y, radius * 0.8, direction > 0 ? height : height * 0.78);
          x += sx - px;
          z += sz - pz;
        }
      }
    }
    return [x, z];
  }

  /** Moves an upright body out of everything it overlaps. Returns the new x and z. */
  pushOut(x: number, z: number, y: number, radius: number, height: number): [number, number] {
    for (let pass = 0; pass < 2; pass++) {
      for (const solid of this.near(x, z)) {
        if (y + height <= solid.bottom) continue;
        const [lx, lz] = toLocal(solid, x, z);
        const cx = clamp(lx, solid.halfWidth), cz = clamp(lz, solid.halfDepth);
        if (surfaceAt(solid, cz) <= y + STEP_UP) continue; // low enough to step on

        let dx: number, dz: number;
        if (solid.radius) {
          const distance = Math.hypot(lx, lz);
          const push = solid.radius + radius - distance;
          if (push <= 0) continue;
          [dx, dz] = distance === 0 ? [push, 0] : [(lx / distance) * push, (lz / distance) * push];
        } else if (cx === lx && cz === lz) {
          // Inside: out through the nearest side
          const outX = solid.halfWidth - Math.abs(lx) + radius, outZ = solid.halfDepth - Math.abs(lz) + radius;
          [dx, dz] = outX < outZ ? [Math.sign(lx || 1) * outX, 0] : [0, Math.sign(lz || 1) * outZ];
        } else {
          const distance = Math.hypot(lx - cx, lz - cz);
          const push = radius - distance;
          if (push <= 0) continue;
          [dx, dz] = [((lx - cx) / distance) * push, ((lz - cz) / distance) * push];
        }
        const cos = Math.cos(solid.yaw), sin = Math.sin(solid.yaw);
        x += dx * cos + dz * sin;
        z += -dx * sin + dz * cos;
      }
    }
    return [x, z];
  }

  /** Whether this point is inside something. */
  contains(x: number, y: number, z: number, margin = 0): boolean {
    return this.near(x, z).some((solid) => {
      if (y < solid.bottom - margin) return false;
      const [lx, lz] = toLocal(solid, x, z);
      const isWithin = solid.radius
        ? Math.hypot(lx, lz) < solid.radius + margin
        : Math.abs(lx) < solid.halfWidth + margin && Math.abs(lz) < solid.halfDepth + margin;
      return isWithin && y < surfaceAt(solid, clamp(lz, solid.halfDepth)) + margin;
    });
  }
}

const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));

/** Turned like a three.js object with this yaw. */
export function toLocal(solid: Solid, x: number, z: number): [number, number] {
  const dx = x - solid.x, dz = z - solid.z;
  if (solid.yaw === 0) return [dx, dz];
  const cos = Math.cos(solid.yaw), sin = Math.sin(solid.yaw);
  return [dx * cos - dz * sin, dx * sin + dz * cos];
}

/** How high its top is, so far from the ridge. */
export function surfaceAt(solid: Solid, lz: number): number {
  return solid.rise ? solid.top + solid.rise * Math.max(0, 1 - Math.abs(lz) / solid.halfDepth) : solid.top;
}
