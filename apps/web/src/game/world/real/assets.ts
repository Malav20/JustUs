// The photos and models that the world is made of. They come from models/world and are
// loaded once, before the island is built.

import * as THREE from "three";
import { SKIN_COUNT } from "./land";
import { readShapes } from "./shapes";

const FROM = "/models/world";

export interface RealWorld {
  sky: THREE.Texture;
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
  const { image } = await picture(name) as { image: HTMLImageElement };
  const { width, height } = image;
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const paper = canvas.getContext("2d", { willReadFrequently: true })!;
  paper.drawImage(image, 0, 0);
  const texture = new THREE.DataArrayTexture(new Uint8Array(paper.getImageData(0, 0, width, height).data.buffer), width, height / SKIN_COUNT, SKIN_COUNT);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.needsUpdate = true;
  canvas.width = 0; // lets go of its memory
  return texture;
}

const shapesFrom = async (name: string) => {
  const answer = await fetch(`${FROM}/${name}.bin`);
  if (!answer.ok) throw new Error(`${name}.bin is missing`);
  return readShapes(await answer.arrayBuffer());
};

/** isLight is for phones and tablets: smaller pictures and simpler shapes. */
export async function loadRealWorld(isLight: boolean): Promise<RealWorld> {
  const end = isLight ? "-small" : "";
  const [sky, meadow, plants, rocks, rockBumps, boat, plantShapes, boatShapes, uSkins, uBumps] = await Promise.all([
    picture(`sky${end}`), picture(`meadow${end}`), picture(`plants${end}`), picture(`rocks${end}`), picture(`rock-bumps${end}`), picture("boat"),
    shapesFrom("plants"), shapesFrom("boat"),
    layers(`skins${end}`, true), layers(`bumps${end}`, false),
  ]);
  sky.wrapS = THREE.RepeatWrapping;
  sky.minFilter = THREE.LinearMipmapLinearFilter;
  uSkins.anisotropy = isLight ? 4 : 8;
  uBumps.anisotropy = isLight ? 2 : 4;
  for (const texture of [meadow, plants, rocks, boat]) texture.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [plants, rocks, rockBumps, boat]) texture.flipY = false; // their shapes count from the top
  for (const texture of [meadow, plants, rocks]) texture.anisotropy = 4;
  return { sky, meadow, plants, rocks, rockBumps, boat, shapes: new Map([...plantShapes, ...boatShapes]), skins: { uSkins: { value: uSkins }, uBumps: { value: uBumps } } };
}

export function freeRealWorld({ sky, meadow, plants, rocks, rockBumps, boat, shapes, skins }: RealWorld) {
  [sky, meadow, plants, rocks, rockBumps, boat, ...shapes.values()].forEach((part) => part.dispose());
  skins.uSkins.value.dispose();
  skins.uBumps.value.dispose();
}
