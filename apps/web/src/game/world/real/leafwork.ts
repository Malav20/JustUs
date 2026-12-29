// Puts sprigs of leaves from the photos of plants together: crowns of trees, creepers on walls,
// and small plants that stand in the fields. Drawn with leafMaterial from trees.ts.

import * as THREE from "three";
import { randomFrom } from "../../rules/random";
import { realLook } from "./mode";

type Random = () => number;
const UP = new THREE.Vector3(0, 1, 0);

/**
 * What a point is, for the shader: 0 is bark and 0.3 pale bark. Leaves are 1, and up to 2 the deeper
 * they lie in the shade of others. Blossoms are the same from 3 to 4.
 */
const LEAF = 1, BLOOM = 3, PALE = 0.3;

export class LeafWork {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly leaf: number[] = [];

  private add(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, kind: number) {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.leaf.push(kind);
  }

  /** One card: its foot is near p and it grows along; n is how light falls on it. row 0 has loose sprigs, row 1 dense ones. */
  sprig(p: THREE.Vector3, along: THREE.Vector3, across: THREE.Vector3, n: THREE.Vector3, size: number, cell: number, row: 0 | 1, shade: number, isBloom = false) {
    const kind = (isBloom ? BLOOM : LEAF) + Math.min(0.99, Math.max(0, shade));
    for (const [u, v] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 0], [0.5, 1], [-0.5, 1]]) {
      const q = p.clone().addScaledVector(across, u * size).addScaledVector(along, (v - 0.35) * size);
      this.add(q, n, (512 + 256 * cell + 3 + (u + 0.5) * 250) / 2048, (1024 + 256 * row + 3 + (1 - v) * 250) / 2048, kind);
    }
  }

  /** A lobe of a crown: sprigs all round, the inner ones in the shade. loose is the share of those you can see through. */
  ball(center: THREE.Vector3, radius: number, count: number, size: number, random: Random, squash = 0.82, loose = 0) {
    const heart = center.clone().addScaledVector(UP, -radius * 0.45);
    for (let i = 0; i < count; i++) {
      const up = 1 - (2 * (i + 0.5)) / count, turn = i * 2.39996 + random(), flat = Math.sqrt(1 - up * up);
      const out = new THREE.Vector3(Math.cos(turn) * flat, up, Math.sin(turn) * flat);
      const deep = random() ** 1.6 * 0.55, p = center.clone().addScaledVector(out.clone().multiply(new THREE.Vector3(1, squash, 1)), radius * (1.02 - deep) * (0.86 + random() * 0.28));
      const along = out.clone().addScaledVector(UP, 0.35).add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.5)).normalize();
      const across = new THREE.Vector3().crossVectors(along, out).addScaledVector(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5), 0.6).normalize();
      const n = p.clone().sub(heart).normalize().addScaledVector(along, 0.25).normalize();
      this.sprig(p, along, across, n, size * (0.75 + random() * 0.5), Math.floor(random() * 4), random() < loose ? 0 : 1, deep * 1.3 + 0.28 * Math.max(0, -up));
    }
  }

  limb(from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, sides = 9, isPale = false, roots = 0) {
    const way = to.clone().sub(from), rows = roots ? 5 : 2;
    const turn = new THREE.Quaternion().setFromUnitVectors(UP, way.clone().normalize());
    const at = (i: number, j: number) => {
      const t = j / rows, a = (i / sides) * Math.PI * 2;
      const swell = 1 + roots * Math.max(0, 1 - t * 3) ** 2 * (0.8 + 0.5 * Math.sin(a * 5 + 1));
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).applyQuaternion(turn);
      return { p: from.clone().addScaledVector(way, t).addScaledVector(out, (r0 + (r1 - r0) * t) * swell), n: out, u: 0.01 + 0.22 * Math.abs(((i / sides) * 2) % 2 - 1), v: 0.76 + 0.23 * t };
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      for (const { p, n, u, v } of [a, c, b, a, d, c]) this.add(p, n, u, v, isPale ? PALE : 0);
    }
  }

  /** Cards from meadow.webp that stand round one root: cells are counted from its top left. */
  field(cells: number[], wide: number, high: number, lean: number, random: Random) {
    cells.forEach((cell, i) => {
      const a = (i / cells.length) * Math.PI + random() * 0.4, across = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const out = new THREE.Vector3(-across.z, 0, across.x).multiplyScalar(i % 2 ? -1 : 1), flip = random() < 0.5 ? -1 : 1;
      for (const [u, v] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 0], [0.5, 1], [-0.5, 1]]) {
        const p = across.clone().multiplyScalar(u * wide).addScaledVector(out, 0.1 * wide + lean * v * v).setY(v * high - 0.02);
        this.add(p, new THREE.Vector3(out.x * 0.25, 1, out.z * 0.25).normalize(), ((cell % 4) + 0.5 + flip * u * 0.97) / 4, (3 - Math.floor(cell / 4) + 0.012 + v * 0.97) / 4, LEAF);
      }
    });
  }

  finish(): THREE.BufferGeometry {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    shape.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    shape.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    shape.setAttribute("normalLeaf", new THREE.Float32BufferAttribute(this.leaf, 1));
    return shape;
  }
}

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A tree with many small lobes round a few limbs, with gaps where the sky shows. */
function broadleaf(isNear: boolean, isSlim: boolean): THREE.BufferGeometry {
  const work = new LeafWork(), random = randomFrom(isSlim ? 23 : 17);
  const foot = at(0, -0.25, 0), fork = isSlim ? at(0.12, 2.6, 0.06) : at(0.14, 1.75, 0.05), count = isSlim ? 15 : 19;
  work.limb(foot, fork, isSlim ? 0.17 : 0.3, isSlim ? 0.12 : 0.22, isNear ? 12 : 6, isSlim, isNear ? 1 : 0);
  const middle = isSlim ? at(0.15, 4.7, 0) : at(0.1, 3.9, 0), wide = isSlim ? at(0.85, 1.95, 0.85) : at(1.85, 1.45, 1.75);
  if (isSlim) work.limb(fork, at(0.1, 6.1, 0.05), 0.12, 0.03, isNear ? 8 : 4, true);
  for (let i = 0; i < count; i++) {
    const up = 1 - (1.75 * (i + 0.5)) / count, turn = i * 2.39996 + random() * 0.7, flat = Math.sqrt(Math.max(0, 1 - up * up));
    const p = at(Math.cos(turn) * flat, up, Math.sin(turn) * flat).multiply(wide).multiplyScalar(0.72 + random() * 0.42).add(middle);
    const radius = (isSlim ? 0.42 : 0.62) * (0.75 + random() * 0.6);
    if (isNear || i % 4 === 0) {
      const start = fork.clone().lerp(at(0.1, isSlim ? 5.6 : 2.6, 0.02), isSlim ? Math.max(0, (p.y - 3.2) / 3) : random() * 0.6);
      const bend = start.clone().lerp(p, 0.55).add(at(random() - 0.5, -0.25 * random(), random() - 0.5).multiplyScalar(0.5));
      work.limb(start, bend, isSlim ? 0.045 : 0.11, isSlim ? 0.03 : 0.065, isNear ? 6 : 3, isSlim);
      if (isNear) work.limb(bend, p, isSlim ? 0.03 : 0.065, 0.015, 4, isSlim);
    }
    work.ball(p, radius, isNear ? Math.round(30 + 75 * radius * radius) : realLook.isLight ? 8 : 20, isNear ? 0.42 : realLook.isLight ? 0.85 : 0.58, random, 0.72, 0.45);
  }
  return work.finish();
}

/** The shapes that are made here and not in Blender. */
export function growShape(name: string): THREE.BufferGeometry {
  const work = new LeafWork(), random = randomFrom(name.length * 97);
  switch (name) {
    case "maple0": return broadleaf(true, false);
    case "maple1": return broadleaf(false, false);
    case "birch0": return broadleaf(true, true);
    case "birch1": return broadleaf(false, true);
    case "lavender": work.field([12, 13, 13, 12, 13], 0.82, 0.86, 0.22, random); break;
    case "lavender1": work.field([13, 12], 0.95, 0.86, 0.12, random); break;
    case "blossom": work.field([8, 9, 10, 11], 0.6, 0.7, 0.1, random); break;
    case "heather": work.field([13, 14, 12], 0.55, 0.5, 0.12, random); break;
    case "reed": work.field([3, 5, 6], 0.8, 1.25, 0.12, random); break;
    case "undergrowth": work.field([14, 14, 1], 0.9, 0.55, 0.25, random); break;
    default: throw new Error(`Nobody knows how a ${name} grows`);
  }
  return work.finish();
}

/** A creeper on walls. Every patch is a part of a wall: x to the right, y up, z away from it. */
export class Ivy {
  private readonly work = new LeafWork();
  constructor(private readonly random: Random) {}

  /** pick gives a place on the wall; blooms is the share of blossoms among the outer sprigs. */
  patch(wall: THREE.Matrix4, count: number, pick: () => [x: number, y: number], thick = 0.34, blooms = 0) {
    const { random } = this;
    const [right, up, out] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    wall.extractBasis(right, up, out);
    for (let k = 0; k < count; k++) {
      const [x, y] = pick(), deep = random() ** 1.3;
      const p = at(x, y, 0.05 + (1 - deep) * thick * (0.55 + 0.45 * Math.sin(x * 4.1 + y * 2.7) * Math.sin(y * 3.7))).applyMatrix4(wall);
      const spin = (random() - 0.5) * 2.6;
      const along = up.clone().multiplyScalar(Math.cos(spin)).addScaledVector(right, Math.sin(spin)).addScaledVector(out, 0.25 + random() * 0.8).normalize();
      const across = new THREE.Vector3().crossVectors(along, out).addScaledVector(out, (random() - 0.5) * 0.7).normalize();
      // Lit as a cushion of leaves, not as a flat wall
      const n = out.clone().addScaledVector(right, (random() - 0.5) * 1.3).addScaledVector(up, 0.25 + (random() - 0.35) * 0.9).normalize();
      const isBloom = deep < 0.45 && random() < blooms * (0.4 + 1.2 * Math.max(0, Math.sin(x * 2.3 + 1) * Math.sin(y * 1.9)));
      this.work.sprig(p, along, across, n, 0.34 + random() * 0.24, Math.floor(random() * 4), 1, deep * 0.85, isBloom);
    }
  }

  finish = () => this.work.finish();
}
