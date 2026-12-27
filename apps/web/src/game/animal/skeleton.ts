// The bones of a cat and of a dog, in their resting stance: standing, looking along +z, left side
// at +x. Both have the same bones in different places, so they share all of the movement code.
// No bone is rotated at rest, so a bone's rotation is simply how far it has turned from here.

export type Vec = [number, number, number];
export type Species = "cat" | "dog";

export const TAIL_BONES = 7;

interface Measures {
  hips: Vec; spine1: Vec; spine2: Vec; chest: Vec; neck: Vec; head: Vec; jaw: Vec; ear: Vec;
  frontUpper: Vec; frontLower: Vec; frontPaw: Vec; frontFoot: Vec;
  hindUpper: Vec; hindLower: Vec; hindPaw: Vec; hindFoot: Vec;
  tail: Vec; tailStep: number;
  eye: Vec; eyeRadius: number;
  /** Thickness of the body, for lying on the ground. */
  belly: number;
}

const CAT: Measures = {
  hips: [0, 0.36, -0.25], spine1: [0, 0.375, -0.09], spine2: [0, 0.375, 0.08], chest: [0, 0.37, 0.2],
  neck: [0, 0.44, 0.28], head: [0, 0.54, 0.345], jaw: [0, 0.57, 0.48], ear: [0.092, 0.735, 0.41],
  frontUpper: [0.082, 0.34, 0.2], frontLower: [0.088, 0.215, 0.135], frontPaw: [0.088, 0.075, 0.205], frontFoot: [0.088, 0, 0.225],
  hindUpper: [0.08, 0.32, -0.25], hindLower: [0.1, 0.205, -0.165], hindPaw: [0.095, 0.1, -0.3], hindFoot: [0.095, 0, -0.255],
  tail: [0, 0.41, -0.35], tailStep: 0.085,
  eye: [0.069, 0.637, 0.521], eyeRadius: 0.045,
  belly: 0.122,
};

const DOG: Measures = {
  hips: [0, 0.46, -0.28], spine1: [0, 0.475, -0.1], spine2: [0, 0.475, 0.09], chest: [0, 0.465, 0.22],
  neck: [0, 0.56, 0.3], head: [0, 0.685, 0.385], jaw: [0, 0.715, 0.505], ear: [0.098, 0.845, 0.425],
  frontUpper: [0.09, 0.42, 0.215], frontLower: [0.096, 0.265, 0.15], frontPaw: [0.096, 0.088, 0.225], frontFoot: [0.096, 0, 0.25],
  hindUpper: [0.088, 0.41, -0.28], hindLower: [0.112, 0.265, -0.185], hindPaw: [0.104, 0.125, -0.345], hindFoot: [0.104, 0, -0.292],
  tail: [0, 0.505, -0.375], tailStep: 0.078,
  eye: [0.06, 0.792, 0.55], eyeRadius: 0.034,
  belly: 0.128,
};

export interface Bone {
  name: string;
  parent: number;
  position: Vec;
}

export interface Skeleton {
  species: Species;
  measures: Measures;
  /** Parents always come before their children. */
  bones: Bone[];
  index(name: string): number;
  at(name: string): Vec;
  /** Where each foot touches the ground at rest. */
  feet: Record<Leg, Vec>;
}

export type Leg = "frontL" | "frontR" | "hindL" | "hindR";
export const LEGS: Leg[] = ["frontL", "frontR", "hindL", "hindR"];

export const mirror = (v: Vec, side: number): Vec => [v[0] * side, v[1], v[2]];

function makeSkeleton(species: Species, m: Measures): Skeleton {
  const layout: [name: string, parent: string | null, position: Vec][] = [
    ["hips", null, m.hips], ["spine1", "hips", m.spine1], ["spine2", "spine1", m.spine2], ["chest", "spine2", m.chest],
    ["neck", "chest", m.neck], ["head", "neck", m.head], ["jaw", "head", m.jaw],
  ];
  for (const [name, side] of [["L", 1], ["R", -1]] as const) {
    layout.push(
      [`ear${name}`, "head", mirror(m.ear, side)],
      [`front${name}Upper`, "chest", mirror(m.frontUpper, side)],
      [`front${name}Lower`, `front${name}Upper`, mirror(m.frontLower, side)],
      [`front${name}Paw`, `front${name}Lower`, mirror(m.frontPaw, side)],
      [`hind${name}Upper`, "hips", mirror(m.hindUpper, side)],
      [`hind${name}Lower`, `hind${name}Upper`, mirror(m.hindLower, side)],
      [`hind${name}Paw`, `hind${name}Lower`, mirror(m.hindPaw, side)],
    );
  }
  for (let i = 0; i < TAIL_BONES; i++) {
    layout.push([`tail${i}`, i ? `tail${i - 1}` : "hips", [0, m.tail[1], m.tail[2] - i * m.tailStep]]);
  }
  const index = (name: string) => {
    const found = layout.findIndex(([other]) => other === name);
    if (found < 0) throw new Error(`No bone called ${name}`);
    return found;
  };
  return {
    species,
    measures: m,
    bones: layout.map(([name, parent, position]) => ({ name, parent: parent ? index(parent) : -1, position })),
    index,
    at: (name) => layout[index(name)][2],
    feet: {
      frontL: m.frontFoot, frontR: mirror(m.frontFoot, -1),
      hindL: m.hindFoot, hindR: mirror(m.hindFoot, -1),
    },
  };
}

export const SKELETONS: Record<Species, Skeleton> = {
  cat: makeSkeleton("cat", CAT),
  dog: makeSkeleton("dog", DOG),
};
