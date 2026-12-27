// The skin of an animal as plain numbers: where every point is, which bones move it, and how long
// the hair is there. Without three.js, so that a worker can do it in the background.

import { furLength, ramp, type FurStyle, type Spot } from "./fur";
import { makeShape, type Build } from "./shape";
import { TAIL_BONES } from "./skeleton";
import { meshSurface } from "./surface";

const CELL = 0.0125;

export interface Skin {
  positions: Float32Array;
  normals: Float32Array;
  index: Uint32Array;
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
  /** Head, leg, along the tail, inside: each from 0 to 1. */
  region: Float32Array;
  lengths: Float32Array;
}

/** The insides that are coloured differently: a cat's ears, a dog's mouth. */
function innerShare(build: Build, s: Spot, ear: number, jaw: number): number {
  if (build !== "dog") return ear * ramp(0.35, 0.75, s.nz) * ramp(0.735, 0.76, s.y);
  if (s.z < 0.5 || Math.abs(s.x) > 0.05) return 0;
  return jaw > 0.5 ? ramp(0.35, 0.65, s.ny) : ramp(-0.6, -0.85, s.ny) * ramp(0.72, 0.715, s.y) * ramp(0.68, 0.67, s.z);
}

/** Works out the skin of one kind of animal. Slow: a second or more on some devices. */
export function measureSkin(build: Build, style: FurStyle): Skin {
  const shape = makeShape(build);
  const { skeleton } = shape;
  const { positions, normals, index } = meshSurface(shape.distance, shape.min, shape.max, CELL);
  const count = positions.length / 3;
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  const region = new Float32Array(count * 4);
  const lengths = new Float32Array(count);

  const { bones: list, measures } = skeleton;
  for (let v = 0; v < count; v++) {
    const [x, y, z] = positions.subarray(v * 3, v * 3 + 3);
    const [nx, ny, nz] = normals.subarray(v * 3, v * 3 + 3);
    const { bones, weights } = shape.boneWeights(x, y, z);
    skinIndex.set(bones, v * 4);
    skinWeight.set(weights, v * 4);
    const share = (test: RegExp) => bones.reduce((sum, b, i) => sum + (test.test(list[b].name) ? weights[i] : 0), 0);
    const spot: Spot = {
      x, y, z, nx, ny, nz,
      head: share(/^(head|jaw|ear)/),
      leg: share(/^(front|hind)/),
      tail: share(/^tail/) > 0.5 ? Math.min(1, Math.max(0.001, (measures.tail[2] - z) / (TAIL_BONES * measures.tailStep))) : 0,
      inner: 0,
    };
    spot.inner = innerShare(build, spot, share(/^ear/), share(/^jaw/));
    region.set([spot.head, spot.leg, spot.tail, spot.inner], v * 4);
    lengths[v] = furLength(style, spot, skeleton);
  }
  return { positions, normals, index, skinIndex, skinWeight, region, lengths };
}
