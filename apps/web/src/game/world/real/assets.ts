// The photos and models that the world is made of. They come from models/world and are
// loaded once, before the island is built.

import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SKIN_COUNT } from "./land";
import { readShapes } from "./shapes";

const FROM = "/models/world";

export interface RealWorld {
  spring: THREE.BufferGeometry | null;
  probe: THREE.DataTexture | null;
  grain: THREE.DataArrayTexture | null;
  wear: THREE.DataArrayTexture | null;
  sky: THREE.Texture;
  daylight: THREE.Texture | null;
  /** The plants of the meadow, sixteen in a square. */
  meadow: THREE.Texture;
  /** Trees, bushes and rocks: their shapes by name, and the pictures on them. */
  shapes: Map<string, THREE.BufferGeometry>;
  plants: THREE.Texture;
  rocks: THREE.Texture;
  rockBumps: THREE.Texture;
  boat: THREE.Texture;
  /** The photos of the ground and of walls, for shaders. */
  skins: { uSkins: { value: THREE.DataArrayTexture }; uBumps: { value: THREE.DataArrayTexture } };
}

const picture = async (name: string): Promise<THREE.Texture> => {
  const texture = await new THREE.TextureLoader().loadAsync(`${FROM}/${name}.webp`);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
};

/** A picture of squares below each other, as layers that each repeat on their own. */
async function layers(name: string, isColor: boolean): Promise<THREE.DataArrayTexture> {
  const suffix = (isColor ? "-diff" : "-nor_gl") + (name.endsWith("-small") ? "-small" : "");
  const [base, paving, strand] = await Promise.all([picture(name), picture("paving" + suffix), picture("strand" + suffix)]);
  const image = base.image as HTMLImageElement;
  const { width, height } = image;
  const side = height / SKIN_COUNT;
  const canvas = Object.assign(document.createElement("canvas"), { width, height: height + 2 * side });
  const paper = canvas.getContext("2d", { willReadFrequently: true })!;
  paper.drawImage(image, 0, 0);
  paper.drawImage(paving.image as HTMLImageElement, 0, height, width, side);
  paper.drawImage(strand.image as HTMLImageElement, 0, height + side, width, side);
  for (const source of [base, paving, strand]) source.dispose();
  const texture = new THREE.DataArrayTexture(new Uint8Array(paper.getImageData(0, 0, width, canvas.height).data.buffer), width, side, SKIN_COUNT + 2);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.needsUpdate = true;
  canvas.width = 0; // lets go of its memory
  return texture;
}

/** Cycles bakes, linear RGBA. Each layer covers one square metre. */
async function relief(name: string): Promise<THREE.DataArrayTexture> {
  const response = await fetch(`${FROM}/${name}.rgba`);
  if (!response.ok) throw new Error("Missing bake " + name);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== 512 * 512 * 8) throw new Error("Invalid bake dimensions " + name);
  const tex = new THREE.DataArrayTexture(bytes, 512, 512, 2);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const shapesFrom = async (name: string) => {
  const answer = await fetch(`${FROM}/${name}.bin`);
  if (!answer.ok) throw new Error(`${name}.bin is missing`);
  return readShapes(await answer.arrayBuffer());
};

/** isLight is for phones and tablets: smaller pictures and simpler shapes. */
export async function loadRealWorld(isLight: boolean): Promise<RealWorld> {
  const end = isLight ? "-small" : "";
  const [sky, meadow, plants, rocks, rockBumps, boat, plantShapes, boatShapes, uSkins, uBumps, spring, daylight, probe, grain, wear] = await Promise.all([
    picture(`sky${end}`), picture(`meadow${end}`), picture(`plants${end}`), picture(`rocks${end}`), picture(`rock-bumps${end}`), picture("boat"),
    shapesFrom("plants"), shapesFrom("boat"),
    layers(`skins${end}`, true), layers(`bumps${end}`, false),
    new GLTFLoader().loadAsync(FROM + "/spring.glb").then(({ scene }) => {
      const mesh = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      mesh.material.dispose();
      return mesh.geometry;
    }).catch(() => null),
    new THREE.TextureLoader().loadAsync(isLight ? "/drive/sky/day-small.webp" : "/drive/sky/day-middle.webp").catch(() => null),
    new HDRLoader().loadAsync(FROM + "/coastal.hdr").catch(() => null),
    isLight ? null : relief("grain").catch(() => null),
    isLight ? null : relief("wear").catch(() => null),
  ]);
  if (probe) probe.mapping = THREE.EquirectangularReflectionMapping;
  if (daylight) daylight.wrapS = THREE.RepeatWrapping;
  sky.wrapS = THREE.RepeatWrapping;
  sky.minFilter = THREE.LinearMipmapLinearFilter;
  uSkins.anisotropy = isLight ? 4 : 8;
  uBumps.anisotropy = isLight ? 2 : 4;
  for (const texture of [meadow, plants, rocks, boat]) texture.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [plants, rocks, rockBumps, boat]) texture.flipY = false; // their shapes count from the top
  for (const texture of [meadow, plants, rocks]) texture.anisotropy = 4;
  return { probe, grain, wear, daylight, spring, sky, meadow, plants, rocks, rockBumps, boat, shapes: new Map([...plantShapes, ...boatShapes]), skins: { uSkins: { value: uSkins }, uBumps: { value: uBumps } } };
}

export function freeRealWorld({ probe, grain, wear, daylight, spring, sky, meadow, plants, rocks, rockBumps, boat, shapes, skins }: RealWorld) {
  [sky, meadow, plants, rocks, rockBumps, boat, ...shapes.values()].forEach((part) => part.dispose());
  probe?.dispose();
  grain?.dispose();
  wear?.dispose();
  daylight?.dispose();
  spring?.dispose();
  skins.uSkins.value.dispose();
  skins.uBumps.value.dispose();
}
