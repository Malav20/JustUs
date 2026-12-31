// How large the photos of the ground and the walls are. Ground, houses and props all take it from
// here, so that no surface looks sharper than the one next to it.

/** Pixels along one side of a photo on computers (skins.webp, bumps.webp and traits.webp). */
export const PHOTO_PIXELS = 1024;

/** The photos in skins.webp from the top, then the two in files of their own, and the metres that each covers. */
export const PHOTO_METRES = {
  gravel: 2, stones: 2.2, grass: 1.9, cliff: 4, plaster: 2.2, roof: 4, paving: 2.4, strand: 2.4,
} as const;
export type Photo = keyof typeof PHOTO_METRES;

/** These are only ever seen from some way off, so that half as many pixels will do. */
export const SEEN_FROM_AFAR: readonly Photo[] = ["cliff", "roof"];

export const sharpnessOf = (photo: Photo) => PHOTO_PIXELS / PHOTO_METRES[photo];
