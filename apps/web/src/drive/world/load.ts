// Fetches what the place needs: the ground's photos and the sky.

import * as THREE from "three";
import type { GroundName, GroundSet } from "./ground-look";

const FOLDER = "/drive";

export async function loadPictures({ isSmall, sharpness }: { isSmall: boolean; sharpness: number }, onProgress: (share: number) => void): Promise<{ ground: GroundSet; sky: THREE.Texture }> {
  const loader = new THREE.TextureLoader();
  let done = 0;
  const names: GroundName[] = ["asphalt", "grass", "gravel", "concrete"];
  const all = names.length * 2 + 1;
  const load = async (file: string, isColor: boolean) => {
    const picture = await loader.loadAsync(`${FOLDER}/${file}`);
    onProgress(++done / all);
    picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
    picture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    picture.anisotropy = sharpness;
    return picture;
  };
  const [sky, ...pairs] = await Promise.all([
    load(`sky/${isSmall ? "day-small" : "day"}.webp`, false),
    ...names.map(async (name) => {
      const [color, shape] = await Promise.all([load(`ground/${name}.webp`, true), load(`ground/${name}-shape.jpg`, false)]);
      return [name, { color, shape }] as const;
    }),
  ]);
  return { ground: Object.fromEntries(pairs) as GroundSet, sky };
}
