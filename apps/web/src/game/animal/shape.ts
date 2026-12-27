// The bodies as distance functions: rounded volumes along the bones, blended into one smooth
// skin. body.ts turns them into meshes.

import { SKELETONS, TAIL_BONES, mirror, type Skeleton, type Vec } from "./skeleton";
import { carve, egg, join, limb, type Distance } from "./solids";

interface Part {
  bone: number;
  /** How softly this part melts into the ones before it. */
  blend: number;
  distance: Distance;
}

type Add = (bone: string, blend: number, distance: Distance) => void;

/** House cats have pointed ears, the cubs round ones. */
export type Build = "cat" | "cub" | "dog";

export interface Shape {
  skeleton: Skeleton;
  distance: Distance;
  /** The four bones that move this point, and how much each does. */
  boneWeights: (x: number, y: number, z: number) => { bones: number[]; weights: number[] };
  min: Vec;
  max: Vec;
}

const SIDES = [["L", 1], ["R", -1]] as const;

function catEar(side: number, isCub: boolean): Distance {
  const base: Vec = [0.092 * side, 0.725, 0.412];
  const tip: Vec = isCub ? [0.122 * side, 0.785, 0.405] : [0.124 * side, 0.838, 0.4];
  const shell = isCub ? limb(base, tip, 0.05, 0.047) : limb(base, tip, 0.063, 0.008);
  const hollow = isCub ? limb(base, tip, 0.036, 0.034) : limb(base, tip, 0.045, 0.002);
  const flat = 2.1; // ears are thin from front to back
  return (x, y, z) => {
    const pz = (z - base[2]) * flat + base[2];
    return carve(shell(x, y, pz) / 1.5, hollow(x, y, pz - 0.052) / 1.5, 0.008);
  };
}

/** Hangs down beside the head, thin from side to side. */
function dogEar(side: number): Distance {
  const top: Vec = [0.108 * side, 0.835, 0.425];
  const middle: Vec = [0.142 * side, 0.765, 0.44];
  const tip: Vec = [0.15 * side, 0.685, 0.455];
  const upper = limb(top, middle, 0.04, 0.056);
  const lower = limb(middle, tip, 0.056, 0.03);
  const flat = 2.3;
  return (x, y, z) => {
    // Thin across the ear, which leans outwards as it hangs
    const lean = (0.12 + (0.835 - y) * 0.28) * side;
    const px = (x - lean) * flat + lean;
    return join(upper(px, y, z), lower(px, y, z), 0.02) / 1.6;
  };
}

function addLegs(add: Add, { at, measures: m }: Skeleton, thickness: number) {
  const t = thickness;
  for (const [name, side] of SIDES) {
    const [fx, , fz] = m.frontFoot;
    const [hx, , hz] = m.hindFoot;
    add(`front${name}Upper`, 0.045, limb(at(`front${name}Upper`), at(`front${name}Lower`), 0.064 * t, 0.045 * t));
    add(`front${name}Lower`, 0.02, limb(at(`front${name}Lower`), at(`front${name}Paw`), 0.045 * t, 0.036 * t));
    add(`front${name}Paw`, 0.02, egg([fx * side, 0.036, fz + 0.001], [0.047 * t, 0.037, 0.058 * t]));
    const hip = mirror(m.hindUpper, side);
    add(`hind${name}Upper`, 0.045, limb([hip[0] * 0.94, hip[1], hip[2] - 0.005], at(`hind${name}Lower`), 0.092 * t, 0.056 * t));
    add(`hind${name}Lower`, 0.02, limb(at(`hind${name}Lower`), at(`hind${name}Paw`), 0.054 * t, 0.035 * t));
    add(`hind${name}Paw`, 0.02, limb(at(`hind${name}Paw`), [hx * side, 0.036, hz - 0.02], 0.034 * t, 0.034 * t));
    add(`hind${name}Paw`, 0.02, egg([hx * side, 0.034, hz + 0.005], [0.045 * t, 0.035, 0.058 * t]));
  }
}

function addTail(add: Add, { at, measures: m }: Skeleton, from: number, to: number) {
  for (let i = 0; i < TAIL_BONES; i++) {
    const start = at(`tail${i}`);
    const thickness = (n: number) => from + ((to - from) * n) / TAIL_BONES;
    add(`tail${i}`, i ? 0.012 : 0.04, limb(start, [0, start[1], start[2] - m.tailStep], thickness(i), thickness(i + 1)));
  }
}

function addCat(add: Add, skeleton: Skeleton, isCub: boolean) {
  const { at } = skeleton;
  add("hips", 0.05, limb([0, 0.352, -0.275], at("spine1"), 0.122, 0.123));
  add("spine1", 0.05, limb(at("spine1"), at("spine2"), 0.123, 0.121));
  add("spine2", 0.05, limb(at("spine2"), at("chest"), 0.121, 0.12));
  add("chest", 0.05, limb([0, 0.365, 0.2], [0, 0.42, 0.265], 0.118, 0.1));
  add("neck", 0.06, limb([0, 0.44, 0.28], [0, 0.55, 0.36], 0.095, 0.1));
  addLegs(add, skeleton, 1);
  addTail(add, skeleton, 0.037, 0.027);

  add("head", 0.05, egg([0, 0.632, 0.43], [0.16, 0.14, 0.14]));
  for (const [, side] of SIDES) {
    add("head", 0.05, egg(mirror([0.078, 0.592, 0.462], side), [0.078, 0.062, 0.07]));
    add("head", 0.02, egg(mirror([0.024, 0.574, 0.558], side), [0.036, 0.029, 0.035]));
  }
  add("head", 0.04, limb([0, 0.655, 0.54], [0, 0.605, 0.575], 0.026, 0.017));
  add("head", 0.02, egg([0, 0.548, 0.542], [0.028, 0.021, 0.028]));
  for (const [name, side] of SIDES) add(`ear${name}`, 0.025, catEar(side, isCub));
}

function addDog(add: Add, skeleton: Skeleton) {
  const { at } = skeleton;
  add("hips", 0.05, limb([0, 0.45, -0.3], at("spine1"), 0.12, 0.115));
  add("spine1", 0.05, limb(at("spine1"), [0, 0.468, 0.09], 0.115, 0.13));
  add("spine2", 0.05, limb([0, 0.468, 0.09], [0, 0.45, 0.2], 0.13, 0.138));
  add("chest", 0.05, limb([0, 0.44, 0.2], [0, 0.505, 0.285], 0.138, 0.118));
  add("neck", 0.06, limb([0, 0.54, 0.29], [0, 0.7, 0.4], 0.106, 0.1));
  addLegs(add, skeleton, 1.12);
  addTail(add, skeleton, 0.038, 0.024);

  // Skull, brow and cheeks
  add("head", 0.05, egg([0, 0.788, 0.445], [0.132, 0.118, 0.135]));
  for (const [, side] of SIDES) {
    add("head", 0.04, egg(mirror([0.045, 0.825, 0.51], side), [0.05, 0.036, 0.05]));
    add("head", 0.05, egg(mirror([0.068, 0.742, 0.475], side), [0.06, 0.06, 0.075]));
    // The soft lips on both sides of the muzzle
    add("head", 0.025, egg(mirror([0.03, 0.736, 0.638], side), [0.036, 0.034, 0.05]));
  }
  add("head", 0.045, limb([0, 0.765, 0.52], [0, 0.752, 0.655], 0.066, 0.046));
  // Lower jaw, a little open at rest so that there is an inside to show
  add("jaw", 0.012, limb([0, 0.7, 0.51], [0, 0.668, 0.635], 0.04, 0.029));
  for (const [name, side] of SIDES) add(`ear${name}`, 0.012, dogEar(side));
}

export function makeShape(build: Build): Shape {
  const skeleton = SKELETONS[build === "dog" ? "dog" : "cat"];
  const parts: Part[] = [];
  const add: Add = (bone, blend, distance) => parts.push({ bone: skeleton.index(bone), blend, distance });
  if (build === "dog") addDog(add, skeleton);
  else addCat(add, skeleton, build === "cub");

  const { eye, eyeRadius } = skeleton.measures;
  const sockets = [1, -1].map((side) =>
    egg([eye[0] * side, eye[1], eye[2] + eyeRadius * 0.27], [eyeRadius * 1.045, eyeRadius * 1.045, eyeRadius * 1.045]));

  const distance: Distance = (x, y, z) => {
    let d = parts[0].distance(x, y, z);
    for (let i = 1; i < parts.length; i++) d = join(d, parts[i].distance(x, y, z), parts[i].blend);
    for (const socket of sockets) d = carve(d, socket(x, y, z), 0.012);
    return d;
  };

  const boneWeights = (x: number, y: number, z: number) => {
    const nearest = new Float64Array(skeleton.bones.length).fill(Infinity);
    for (const part of parts) nearest[part.bone] = Math.min(nearest[part.bone], part.distance(x, y, z));
    const closest = Math.min(...nearest);
    const ranked = Array.from(nearest, (d, bone) => ({ bone, weight: Math.exp((closest - d) / 0.016) }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 4)
      .map((entry) => (entry.weight < 0.03 ? { bone: 0, weight: 0 } : entry));
    const total = ranked.reduce((sum, entry) => sum + entry.weight, 0);
    return { bones: ranked.map((entry) => entry.bone), weights: ranked.map((entry) => entry.weight / total) };
  };

  return build === "dog"
    ? { skeleton, distance, boneWeights, min: [-0.26, -0.03, -1.0], max: [0.26, 0.96, 0.76] }
    : { skeleton, distance, boneWeights, min: [-0.24, -0.03, -1.02], max: [0.24, 0.92, 0.66] };
}
