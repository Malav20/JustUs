// The dog and the cat that are made from photos, see models/paws: their shape in three levels of
// detail, their joints, and everything they can do as turns of the bones.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Species, Vec } from "../skeleton";
import type { Fit } from "../../play/outfit-shapes";
import { growFur } from "./fur";
import type { MoveName } from "./gaits";

export interface Move {
  frames: number;
  /** Four numbers for each keyed bone, frame by frame, from the bone it hangs on. */
  turns: Float32Array;
  /** Where the hips go, from where they are at rest. */
  hips: Float32Array;
  /** How far one round of steps gets it. */
  stride: number;
  /** For each leg: when in a round its paw lands, and for how much of it the paw stays down. */
  steps?: Record<string, [lands: number, down: number]>;
}

export type Rig = Species | "lion" | "cheetah";

export interface RealModel {
  rig: Rig;
  mane?: THREE.BufferGeometry[];
  wildHead?: THREE.BufferGeometry;
  distantHead?: THREE.BufferGeometry;
  nose?: Vec;
  species: Species;
  levels: THREE.BufferGeometry[];
  /** The hairs, with many layers, fewer, and few. */
  furs: THREE.BufferGeometry[];
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  joints: { name: string; parent: number; at: Vec }[];
  /** Number of keyed bones. Cub clips also drive the tail. */
  moved: number;
  rate: number;
  moves: Record<MoveName, Move>;
  eyes: Vec[];
  eyeSize: number;
  /** Where in the picture an eyelid looks like it should. */
  lids: [number, number][];
  fit: Fit;
}

interface Extras {
  mane?: Record<string, number>;
  wildHead?: Record<string, number>;
  kind: Species; rig?: Rig; nose?: Vec; rate: number; stored: number; levels: number[]; joints: RealModel["joints"];
  moves: Record<string, { frames: number; turns: number; hips: number; stride?: number; steps?: Move["steps"] }>;
  eyes: Vec[]; eyeSize: number; lids: [number, number][];
  fit: Pick<Fit, "crown" | "eye" | "lens" | "neck" | "neckDepth" | "neckTilt" | "neckOutline"> & { neckSides: number };
}

/** Real heads are smaller than drawn ones. */
const HAT_SIZE = { cat: 0.72, dog: 0.95 };
const FOLDER = "/models/paws/";
const models = new Map<Rig, RealModel>();
let coming: Promise<void> | null = null;
let isWanted = false;
let coatSize = "";

function floats(attribute: THREE.BufferAttribute): Float32Array {
  const { count, itemSize } = attribute;
  const out = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++) for (let k = 0; k < itemSize; k++) out[i * itemSize + k] = attribute.getComponent(i, k);
  return out;
}

async function load(kind: Rig): Promise<RealModel> {
  const [{ parser }, hair] = await Promise.all([new GLTFLoader().loadAsync(`${FOLDER}${kind}.glb`), fetch(`${FOLDER}${kind}-fur.bin`).then((answer) => {
    if (!answer.ok) throw new Error(`No fur for the ${kind}`);
    return answer.arrayBuffer();
  })]);
  const extras = parser.json.extras as Extras;
  if ((extras.rig ?? extras.kind) !== kind) throw new Error("Wrong animal rig for " + kind);
  const accessor = (index: number) => parser.getDependency("accessor", index) as Promise<THREE.BufferAttribute>;
  const mesh = (await parser.getDependency("mesh", 0)) as THREE.Mesh;
  const material = mesh.material as THREE.MeshStandardMaterial;
  const levels = await Promise.all(extras.levels.map(async (index) => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(await accessor(index));
    return geometry;
  }));
  async function part(attributes: Record<string, number>) {
    const geometry = new THREE.BufferGeometry();
    for (const [key, id] of Object.entries(attributes)) {
      if (key === "index") geometry.setIndex(await accessor(id));
      else if (key !== "distant") geometry.setAttribute(key, await accessor(id));
    }
    return geometry;
  }
  const wildHead = extras.wildHead && await part(extras.wildHead);
  let distantHead: THREE.BufferGeometry | undefined;
  if (wildHead && extras.wildHead?.distant !== undefined) {
    distantHead = new THREE.BufferGeometry();
    for (const [name, data] of Object.entries(wildHead.attributes)) distantHead.setAttribute(name, data);
    distantHead.setIndex(await accessor(extras.wildHead.distant));
  }
  let mane: THREE.BufferGeometry[] | undefined;
  if (extras.mane) {
    const locks = await part(extras.mane);
    // Each lock has eight vertices ordered root to tip. Index prefixes keep the underlayer.
    const count = locks.getAttribute("position").count;
    const length = Uint8Array.from({ length: count }, (_, i) => Math.floor((i % 8) / 2) * 85);
    locks.setAttribute("along", new THREE.BufferAttribute(length, 1, true));
    mane = [1, 0.55, 0.275].map(share => {
      const geometry = new THREE.BufferGeometry();
      geometry.setIndex(locks.index);
      for (const [name, data] of Object.entries(locks.attributes)) geometry.setAttribute(name, data);
      geometry.setDrawRange(0, Math.floor(count / 8 * share) * 18);
      return geometry;
    });
  }
  const moves = Object.fromEntries(await Promise.all(Object.entries(extras.moves).map(async ([name, { frames, turns, hips, stride, steps }]) =>
    [name, { frames, stride: stride ?? 0, steps, turns: floats(await accessor(turns)), hips: floats(await accessor(hips)) }] as const)));
  const normalMap = material.normalMap!, roughnessMap = material.roughnessMap!;
  normalMap.anisotropy = 4;
  return { rig: kind, mane, wildHead, distantHead, nose: extras.nose, species: extras.kind, levels, furs: growFur(extras.kind, levels, new Int8Array(hair)), normalMap, roughnessMap, joints: extras.joints, moved: extras.stored, rate: extras.rate, moves: moves as RealModel["moves"], eyes: extras.eyes, eyeSize: extras.eyeSize, lids: extras.lids, fit: { ...extras.fit, neckRadius: extras.fit.neckSides, hatSize: HAT_SIZE[extras.kind] } };
}

/** Load the four rigs once. An unavailable cub can fall back to the cat without disabling the other rigs. */
export function loadRealAnimals(isLight = false): Promise<void> {
  isWanted = true;
  coatSize = isLight ? "-small" : "";
  coming ??= Promise.all((["cat", "dog", "lion", "cheetah"] as const).map(async (kind) => {
    try {
      const model = await load(kind);
      if (isWanted) models.set(kind, model);
      else disposeModel(model);
    } catch (error) {
      if (kind === "cat" || kind === "dog") throw error;
      console.warn("Could not load " + kind + " rig", error);
    }
  })).then(() => {}, (trouble) => {
    console.warn("The real animals could not be loaded", trouble);
    freeRealAnimals();
  });
  return coming;
}

export function realModel(species: Species, coat?: string): RealModel | null {
  const rig = coat === "lion" || coat === "cheetah" ? coat : species;
  return models.get(rig) ?? models.get(species) ?? null;
}

// Each coat is a picture of its own, fetched when somebody wears it
const coats = new Map<string, { map: THREE.Texture; users: number }>();

export function takeCoat(id: string): THREE.Texture {
  let coat = coats.get(id);
  if (!coat) {
    const map = new THREE.TextureLoader().load(id === "wild-faces" ? `${FOLDER}wild-faces.png` : `${FOLDER}${id}${coatSize}.webp`);
    map.colorSpace = THREE.SRGBColorSpace;
    map.flipY = false;
    map.anisotropy = 8;
    coats.set(id, (coat = { map, users: 0 }));
  }
  coat.users++;
  return coat.map;
}

export function leaveCoat(id: string) {
  const coat = coats.get(id);
  if (!coat || --coat.users > 0) return;
  coat.map.dispose();
  coats.delete(id);
}

function disposeModel({ levels, furs, wildHead, distantHead, mane = [], normalMap, roughnessMap }: RealModel) {
  wildHead?.dispose();
  distantHead?.dispose();
  [...levels, ...furs, ...mane, normalMap, roughnessMap].forEach((thing) => thing.dispose());
}

export function freeRealAnimals() {
  isWanted = false;
  coming = null;
  models.forEach(disposeModel);
  models.clear();
}
