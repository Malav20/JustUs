// The photos and models that the world is made of. They come from models/world and are
// loaded once, before the island is built.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SKIN_COUNT } from "./land";
import { readProps } from "./props";
import { readShapes } from "./shapes";

const FROM = "/models/world";

export interface RealWorld {
  spring: THREE.BufferGeometry | null;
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
  /** What props.py baked for benches, barrels and the like. Their shapes are among the others. Not on phones. */
  props: THREE.Texture | null;
  /** The photos of the ground and of walls, for shaders. */
  skins: { uSkins: { value: THREE.DataArrayTexture }; uBumps: { value: THREE.DataArrayTexture } };
}

const picture = async (name: string): Promise<THREE.Texture> => {
  const texture = await new THREE.TextureLoader().loadAsync(`${FROM}/${name}.webp`);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
};

/**
 * A picture of squares below each other, as layers that each repeat on their own. What traits.webp knows
 * goes into the channels that are free: how rough a photo is behind its colours, and behind its bumps
 * what is hollow (0) or stands out (1).
 */
async function layers(name: string, isColor: boolean, traits: Promise<THREE.Texture>): Promise<THREE.DataArrayTexture> {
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
  const pixels = new Uint8Array(paper.getImageData(0, 0, width, canvas.height).data.buffer);
  paper.drawImage((await traits).image as HTMLImageElement, 0, 0, width, canvas.height);
  const known = paper.getImageData(0, 0, width, canvas.height).data;
  const ownHeights = width * height * 4; // paving and strand come without
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i + 3] = known[isColor ? i : i + 1];
    if (!isColor && i >= ownHeights) pixels[i + 2] = known[i + 2];
  }
  const texture = new THREE.DataArrayTexture(pixels, width, side, SKIN_COUNT + 2);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.needsUpdate = true;
  canvas.width = 0; // lets go of its memory
  return texture;
}

/** What finish.py baked in Cycles: oak, bronze, plaster and stone. Each layer covers one square metre. */
async function relief(name: string): Promise<THREE.DataArrayTexture> {
  const source = await picture(name), image = source.image as HTMLImageElement;
  const { width, height } = image;
  if (height !== width * 4) throw new Error("Invalid bake dimensions " + name);
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const paper = canvas.getContext("2d", { willReadFrequently: true })!;
  paper.drawImage(image, 0, 0);
  source.dispose();
  const tex = new THREE.DataArrayTexture(new Uint8Array(paper.getImageData(0, 0, width, height).data.buffer), width, width, 4);
  canvas.width = 0; // lets go of its memory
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
  const traits = picture(`traits${end}`);
  const [sky, meadow, plants, rocks, rockBumps, boat, plantShapes, boatShapes, uSkins, uBumps, spring, daylight, grain, wear, props] = await Promise.all([
    picture(`sky${end}`), picture(`meadow${end}`), picture(`plants${end}`), picture(`rocks${end}`), picture(`rock-bumps${end}`), picture("boat"),
    shapesFrom("plants"), shapesFrom("boat"),
    layers(`skins${end}`, true, traits), layers(`bumps${end}`, false, traits),
    new GLTFLoader().loadAsync(FROM + "/spring.glb").then(({ scene }) => {
      const mesh = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      mesh.material.dispose();
      return mesh.geometry;
    }).catch(() => null),
    new THREE.TextureLoader().loadAsync(isLight ? "/drive/sky/day-small.webp" : "/drive/sky/day-middle.webp").catch(() => null),
    isLight ? null : relief("grain").catch(() => null),
    isLight ? null : relief("wear").catch(() => null),
    isLight ? null : Promise.all([picture("props"), new GLTFLoader().loadAsync(FROM + "/props.glb").then(readProps)]).catch(() => null),
  ]);
  void traits.then((texture) => texture.dispose());
  if (daylight) daylight.wrapS = THREE.RepeatWrapping;
  sky.wrapS = THREE.RepeatWrapping;
  sky.minFilter = THREE.LinearMipmapLinearFilter;
  uSkins.anisotropy = isLight ? 4 : 8;
  uBumps.anisotropy = isLight ? 2 : 4;
  for (const texture of [meadow, plants, rocks, boat]) texture.colorSpace = THREE.SRGBColorSpace;
  if (props) Object.assign(props[0], { flipY: false, anisotropy: 4 });
  for (const texture of [plants, rocks, rockBumps, boat]) texture.flipY = false; // their shapes count from the top
  for (const texture of [meadow, plants, rocks]) texture.anisotropy = 4;
  return { grain, wear, daylight, spring, sky, meadow, plants, rocks, rockBumps, boat, props: props && props[0], shapes: new Map([...plantShapes, ...boatShapes, ...(props?.[1] ?? [])]), skins: { uSkins: { value: uSkins }, uBumps: { value: uBumps } } };
}

export function freeRealWorld({ grain, wear, daylight, spring, sky, meadow, plants, rocks, rockBumps, boat, props, shapes, skins }: RealWorld) {
  [sky, meadow, plants, rocks, rockBumps, boat, ...shapes.values()].forEach((part) => part.dispose());
  props?.dispose();
  grain?.dispose();
  wear?.dispose();
  daylight?.dispose();
  spring?.dispose();
  skins.uSkins.value.dispose();
  skins.uBumps.value.dispose();
}
