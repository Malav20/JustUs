// What the picture public/drive/wild/shore.png covers, and what its colours mean (models/drive/wild/shore.mjs makes it).

export const SHORE = {
  /** Its corner in the north-west, and metres for each pixel. */
  x: -1500, z: -3000, step: 4,
  wide: 1100, deep: 500,
  /** Red: metres from the water, negative in it. Green: how sandy. Blue: how high the ground is. From and to, for 0 and 255. */
  inland: [-64, 64] as [number, number],
  high: [-44, 84] as [number, number],
};
