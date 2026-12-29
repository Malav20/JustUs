// Whether the island is shown as real as it gets, and what that does to colours. Everything that
// builds a shape or picks a colour may ask here; makeIsland sets it before anything is built.

import * as THREE from "three";

export const realLook = {
  isOn: false,
  /** On phones and tablets: the same things, with fewer corners. */
  isLight: false,
};

const hsl = { h: 0, s: 0, l: 0 };

/** What paint, cloth and wood look like after some summers by the sea. */
export function weathered(color: THREE.Color): THREE.Color {
  const { h, s, l } = color.getHSL(hsl, THREE.SRGBColorSpace);
  const isWood = h > 0.03 && h < 0.135 && s > 0.16 && s < 0.68 && l > 0.13 && l < 0.7;
  if (isWood) return color.setHSL(h + 0.008, s * 0.6, l * 0.88, THREE.SRGBColorSpace);
  // Blue-grey rocks would look out of place between warm cliffs
  if (s < 0.17 && l > 0.42 && l < 0.82) return color.setHSL(0.095, Math.max(s * 0.6, 0.07), l * 0.94, THREE.SRGBColorSpace);
  return color.setHSL(h, Math.min(0.52, s * 0.64), l > 0.5 ? 0.48 + (l - 0.5) * 0.84 : l * 0.92, THREE.SRGBColorSpace);
}

/** By day a window is dark; only at night it glows. */
export const PANE = "#232b31";
export function isPane(color: THREE.Color): boolean {
  const { h, s } = color.getHSL(hsl, THREE.SRGBColorSpace);
  return h > 0.45 && h < 0.65 && s > 0.2;
}
