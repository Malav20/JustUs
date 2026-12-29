// The houses of the city, in metres: how wide their front is, how deep and how high they are. Blender builds them to
// these sizes (models/drive/city/buildings.py). A house stands with the middle of its front at its place.

export interface BuildingSize {
  wide: number;
  deep: number;
  high: number;
  /** "row": houses wall to wall along a street. "corner": where two streets meet, with a second front to its left (+x).
   * "office" and "tower" stand free. */
  kind: "row" | "corner" | "office" | "tower";
  /** The colours that its walls come in. */
  tints: string[];
}

const PLASTER = ["#efe3c8", "#e8cfae", "#dcb894", "#d9d4c8", "#c9d2cf", "#e6c3ae", "#cfc7a6", "#f0ece2"], BRICK = ["#ffffff", "#e9d9cf", "#d8c6bb", "#f4e2cf"], STONE = ["#ffffff", "#f3eadb", "#e6e2da"], PLAIN = ["#ffffff"];

export const BUILDINGS: Record<string, BuildingSize> = {
  "row-plaster": { wide: 14, deep: 14, high: 19.6, kind: "row", tints: PLASTER },
  "row-brick": { wide: 18, deep: 14, high: 15.4, kind: "row", tints: BRICK },
  "row-stone": { wide: 16, deep: 14, high: 21.5, kind: "row", tints: STONE },
  "row-loft": { wide: 22, deep: 14, high: 18.8, kind: "row", tints: BRICK },
  "row-cafe": { wide: 12, deep: 14, high: 14.6, kind: "row", tints: PLASTER },
  "row-modern": { wide: 20, deep: 14, high: 23.2, kind: "row", tints: ["#f2f0ea", "#dfe1e0", "#cfc4b2"] },
  "corner-stone": { wide: 18, deep: 18, high: 22.5, kind: "corner", tints: STONE },
  "corner-brick": { wide: 18, deep: 18, high: 17.2, kind: "corner", tints: BRICK },
  "corner-modern": { wide: 18, deep: 18, high: 25.4, kind: "corner", tints: ["#f2f0ea", "#d7d3c9"] },
  "office-bands": { wide: 40, deep: 22, high: 33.5, kind: "office", tints: ["#ffffff", "#e2ddd3"] },
  "office-grid": { wide: 32, deep: 24, high: 40.5, kind: "office", tints: ["#f1f3f5", "#ddd8ce"] },
  "tower-glass": { wide: 32, deep: 32, high: 118, kind: "tower", tints: PLAIN },
  "tower-stone": { wide: 34, deep: 30, high: 84, kind: "tower", tints: ["#eceef0", "#ddd2c2"] },
  "tower-steps": { wide: 36, deep: 28, high: 142, kind: "tower", tints: ["#ffffff"] },
};
