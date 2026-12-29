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
  /** Four numbers for each bone but those of the tail, frame by frame, from the bone it hangs on. */
  turns: Float32Array;
  /** Where the hips go, from where they are at rest. */
  hips: Float32Array;
  /** How far one round of steps gets it. */
  stride: number;
  /** For each leg: when in a round its paw lands, and for how much of it the paw stays down. */
  steps?: Record<string, [lands: number, down: number]>;
}

export interface RealModel {
  species: Species;
  levels: THREE.BufferGeometry[];
  /** The hairs, with many layers, fewer, and few. */
  furs: THREE.BufferGeometry[];
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  joints: { name: string; parent: number; at: Vec }[];
  /** How many bones the moves turn: all but the tail. */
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
  kind: Species; rate: number; stored: number; levels: number[]; joints: RealModel["joints"];
  moves: Record<string, { frames: number; turns: number; hips: number; stride?: number; steps?: Move["steps"] }>;
  eyes: Vec[]; eyeSize: number; lids: [number, number][];
  fit: Pick<Fit, "crown" | "eye" | "lens" | "neck" | "neckDepth" | "neckTilt" | "neckOutline"> & { neckSides: number };
}

/** Real heads are smaller than drawn ones. */
const HAT_SIZE = { cat: 0.72, dog: 0.95 };
const FOLDER = "/models/paws/";
const models = new Map<Species, RealModel>();
let coming: Promise<void> | null = null;
let isWanted = false;
let coatSize = "";

function floats(attribute: THREE.BufferAttribute): Float32Array {
  const { count, itemSize } = attribute;
  const out = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++) for (let k = 0; k < itemSize; k++) out[i * itemSize + k] = attribute.getComponent(i, k);
  return out;
}

async function load(kind: Species): Promise<RealModel> {
  const [{ parser }, hair] = await Promise.all([new GLTFLoader().loadAsync(`${FOLDER}${kind}.glb`), fetch(`${FOLDER}${kind}-fur.bin`).then((answer) => {
    if (!answer.ok) throw new Error(`No fur for the ${kind}`);
    return answer.arrayBuffer();
  })]);
  const extras = parser.json.extras as Extras;
  const accessor = (index: number) => parser.getDependency("accessor", index) as Promise<THREE.BufferAttribute>;
  const mesh = (await parser.getDependency("mesh", 0)) as THREE.Mesh;
  const material = mesh.material as THREE.MeshStandardMaterial;
  const levels = await Promise.all(extras.levels.map(async (index) => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(await accessor(index));
    return geometry;
  }));
  const moves = Object.fromEntries(await Promise.all(Object.entries(extras.moves).map(async ([name, { frames, turns, hips, stride, steps }]) =>
    [name, { frames, stride: stride ?? 0, steps, turns: floats(await accessor(turns)), hips: floats(await accessor(hips)) }] as const)));
  const normalMap = material.normalMap!, roughnessMap = material.roughnessMap!;
  normalMap.anisotropy = 4;
  return { species: extras.kind, levels, furs: growFur(kind, levels, new Int8Array(hair)), normalMap, roughnessMap, joints: extras.joints, moved: extras.stored, rate: extras.rate, moves: moves as RealModel["moves"], eyes: extras.eyes, eyeSize: extras.eyeSize, lids: extras.lids, fit: { ...extras.fit, neckRadius: extras.fit.neckSides, hatSize: HAT_SIZE[extras.kind] } };
}

/** Fetches both animals; isLight is for phones, with smaller pictures. When that fails, the ones that are drawn by code take their place. */
export function loadRealAnimals(isLight = false): Promise<void> {
  isWanted = true;
  coatSize = isLight ? "-small" : "";
  coming ??= Promise.all((["cat", "dog"] as const).map(async (kind) => {
    const model = await load(kind);
    if (isWanted) models.set(kind, model);
  })).then(() => {}, (trouble) => {
    console.warn("The real animals could not be loaded", trouble);
    freeRealAnimals();
  });
  return coming;
}

export const realModel = (species: Species): RealModel | null => models.get(species) ?? null;

// Each coat is a picture of its own, fetched when somebody wears it
const coats = new Map<string, { map: THREE.Texture; users: number }>();

export function takeCoat(id: string): THREE.Texture {
  let coat = coats.get(id);
  if (!coat) {
    const map = new THREE.TextureLoader().load(`${FOLDER}${id}${coatSize}.webp`);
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

export function freeRealAnimals() {
  isWanted = false;
  coming = null;
  models.forEach(({ levels, furs, normalMap, roughnessMap }) => { [...levels, ...furs, normalMap, roughnessMap].forEach((thing) => thing.dispose()); });
  models.clear();
}
