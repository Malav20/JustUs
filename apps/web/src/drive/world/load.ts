// Fetches what the place needs: the ground's photos and the sky.

import * as THREE from "three";
import type { GroundName, GroundSet } from "./ground-look";
import type { LandPictures } from "./land-light";

const FOLDER = "/drive";

export async function loadPictures({ isSmall, isRich, hasGrass, sharpness }: { isSmall: boolean; isRich: boolean; hasGrass: boolean; sharpness: number }, onProgress: (share: number) => void): Promise<{ ground: GroundSet; sky: { picture: THREE.Texture; mountains: THREE.Texture }; /** For each piece of land. */ lands: LandPictures[]; smoke: THREE.Texture }> {
  const loader = new THREE.TextureLoader();
  let done = 0;
  const names: GroundName[] = ["asphalt", "grass", "gravel", "concrete", "paving"];
  const all = names.length * 2 + 8 + (hasGrass ? 2 : 0);
  const load = async (file: string, isColor: boolean) => {
    const picture = await loader.loadAsync(`${FOLDER}/${file}`);
    onProgress(++done / all);
    picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
    picture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    picture.anisotropy = sharpness;
    return picture;
  };
  /** Lies over the land once. */
  const once = async (file: string, isColor = false) => {
    const picture = await load(`ground/${file}.webp`, isColor);
    picture.wrapS = picture.wrapT = THREE.ClampToEdgeWrapping;
    return picture;
  };
  const [[sun, more, woods, grass, tufts, citySun, cityMore], picture, mountains, smoke, ...pairs] = await Promise.all([
    Promise.all([once("land-sun"), once("land-more"), load("ground/woods.webp", true), hasGrass ? once("land-grass") : null, hasGrass ? once("tufts", true) : null, once("city-sun"), once("city-more")]),
    load(`sky/${isSmall ? "day-small" : isRich ? "day" : "day-middle"}.webp`, false),
    load(`sky/${isRich ? "mountains" : "mountains-small"}.webp`, false),
    load("track/smoke.webp", false),
    ...names.map(async (name) => {
      const [color, shape] = await Promise.all([load(`ground/${name}.webp`, true), load(`ground/${name}-shape.jpg`, false)]);
      return [name, { color, shape }] as const;
    }),
  ]);
  return { ground: Object.fromEntries(pairs) as GroundSet, sky: { picture, mountains }, lands: [{ sun, more, woods, grass, tufts }, { sun: citySun, more: cityMore, woods, grass: null, tufts: null }], smoke };
}
