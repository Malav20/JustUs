// What the wheels stand on.

export interface Surface {
  id: "asphalt" | "kerb" | "concrete" | "grass" | "gravel" | "sand";
  /** The share of the tyre's grip, dry and in rain. */
  dry: number;
  wet: number;
  /** What it takes to roll through it: a share of the weight. */
  drag: number;
  /** How rough it is, for sound, dust and the shaking of the camera. */
  rough: number;
}

const make = (id: Surface["id"], dry: number, wet: number, drag: number, rough: number): Surface => ({ id, dry, wet, drag, rough });

export const SURFACES = {
  asphalt: make("asphalt", 1, 0.72, 0, 0),
  concrete: make("concrete", 0.96, 0.68, 0, 0.05),
  kerb: make("kerb", 0.92, 0.5, 0, 0.5),
  grass: make("grass", 0.52, 0.32, 0.055, 0.4),
  gravel: make("gravel", 0.5, 0.45, 0.24, 1),
  sand: make("sand", 0.52, 0.5, 0.14, 0.6),
} as const;
