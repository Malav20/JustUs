// Fetches the cars. models/drive/car.py and car-pack.mjs made them, and say how they are built.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { CAR_IDS, type CarId } from "../rules/cars.ts";

export type Detail = "pc" | "tablet" | "phone";
type Spot = [x: number, y: number, z: number];

export interface CarModel {
  /** What to draw at each place: "body", "cabin", "steering", "turn-front", "still-rear" and so on. */
  parts: Map<string, { kind: string; geometry: THREE.BufferGeometry }[]>;
  pictures: Map<string, THREE.Texture>;
  /** Metres that the largest number in the shapes stands for. */
  scale: number;
  about: { hubs: Record<"front" | "rear", Spot>; radius: Record<"front" | "rear", number>; steering: { at: Spot; axis: Spot }; eyes: { x: number; y: number; z: number } };
}
export type CarModels = Record<CarId, CarModel>;

const FOLDER = "/drive/cars";
/** Pictures that say something. The rest gives a surface its grain, which only computers draw. */
const SIGNS: Record<CarId, string[]> = { porsche: ["tail"], bmw: ["roundel", "plate", "map", "dials", "signs1", "signs2", "signs3"] };
const GRAIN: Record<CarId, string[]> = {
  porsche: ["leather-slope", "perforated-slope", "seam-slope", "cloth-slope", "rug-slope", "belt-slope", "speaker", "speaker-slope", "carbon", "tyre-slope", "reflector", "reflector-slope", "lampgrid-slope"],
  bmw: ["carbon", "seat", "seat2", "disc", "taillight"],
};

async function loadCar(id: CarId, detail: Detail, sharpness: number, onStep: () => void): Promise<CarModel> {
  const names = [...SIGNS[id], ...(detail === "pc" ? GRAIN[id] : [])], pictures = new Map<string, THREE.Texture>();
  const loader = new THREE.TextureLoader(), shapes = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [{ scene }] = await Promise.all([
    shapes.loadAsync(`${FOLDER}/${id}/${detail}.glb`).then((file) => { onStep(); return file; }),
    ...names.map(async (name) => {
      const picture = await loader.loadAsync(`${FOLDER}/${id}/${name}.webp`);
      picture.flipY = false;
      picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
      picture.anisotropy = sharpness;
      picture.colorSpace = name.endsWith("-slope") || (id === "porsche" && name === "carbon") ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      pictures.set(name, picture);
    }),
  ]);
  const parts: CarModel["parts"] = new Map();
  let scale = 1;
  scene.traverse((thing) => {
    if (!(thing instanceof THREE.Mesh)) return;
    const [place, kind] = (thing.userData.name as string).split("/");
    if (!parts.has(place)) parts.set(place, []);
    parts.get(place)!.push({ kind, geometry: thing.geometry });
    scale = thing.scale.x;
  });
  return { parts, pictures, scale, about: scene.userData as CarModel["about"] };
}

export async function loadCars(detail: Detail, sharpness: number, onProgress: (share: number) => void): Promise<CarModels> {
  let done = 0;
  const cars = await Promise.all(CAR_IDS.map(async (id) => [id, await loadCar(id, detail, sharpness, () => onProgress(++done / CAR_IDS.length))] as const));
  return Object.fromEntries(cars) as CarModels;
}

export function disposeCars(cars: CarModels) {
  for (const { parts, pictures } of Object.values(cars)) {
    parts.forEach((list) => list.forEach(({ geometry }) => geometry.dispose()));
    pictures.forEach((picture) => picture.dispose());
  }
}
