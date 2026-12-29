// What things are made of. One table for everything that asks: how it slides, bounces, floats and
// takes the light, and how well paws hold on to it.

import { groundHeight, natureAt, steepness } from "./terrain.ts";

export type MaterialId =
  | "grass" | "gravel" | "sand" | "wetSand" | "rock" | "wetRock" | "snow"
  | "wood" | "metal" | "cloth" | "yarn" | "rubber" | "straw" | "fruit";

export interface Material {
  /** 0 is ice, 1 hardly slides at all. */
  friction: number;
  /** How much of its speed something keeps when it bounces. */
  bounce: number;
  /** Kilograms per cubic metre, for the whole thing with the air inside it. Below 1000 it floats. */
  density: number;
  /** How quickly paws gain and lose speed here, and how fast they get. 1 is grass. */
  grip: number;
  pace: number;
  /** How quickly something that rolls comes to rest here. */
  drag: number;
  /** For the light. */
  roughness: number;
  metalness: number;
}

const make = (friction: number, bounce: number, density: number, grip: number, pace: number, drag: number, roughness: number, metalness = 0): Material =>
  ({ friction, bounce, density, grip, pace, drag, roughness, metalness });

export const MATERIALS: Record<MaterialId, Material> = {
  //              friction bounce density grip  pace  drag  rough
  grass: make(      0.75,  0.25,  400,    1,    1,    1.1,  0.95),
  gravel: make(     0.7,   0.35,  1700,   0.88, 1,    0.8,  0.95),
  sand: make(       0.95,  0.06,  1600,   0.68, 0.9,  2.8,  1),
  wetSand: make(    0.85,  0.12,  1900,   0.85, 0.97, 1.7,  0.55),
  rock: make(       0.8,   0.45,  2600,   1,    1.02, 0.5,  0.85),
  wetRock: make(    0.35,  0.42,  2600,   0.5,  0.97, 0.5,  0.3),
  snow: make(       0.3,   0.05,  300,    0.5,  0.9,  2.0,  0.9),
  wood: make(       0.6,   0.3,   260,    0.95, 1,    0.45, 0.75),
  metal: make(      0.4,   0.35,  420,    0.6,  1,    0.3,  0.35, 0.9),
  cloth: make(      0.8,   0.1,   120,    1,    1,    1.5,  0.95),
  yarn: make(       0.85,  0.56,  45,     1,    1,    0.8,  0.95),
  rubber: make(     0.9,   0.78,  40,     1,    1,    0.35, 0.45),
  straw: make(      0.9,   0.12,  90,     0.9,  0.97, 1.6,  1),
  fruit: make(      0.6,   0.3,   720,    1,    1,    0.7,  0.4),
};

/** What the bare ground is made of. snow is how much of it lies there, from 0 to 1. */
export function groundAt(x: number, z: number, snow = 0): MaterialId {
  const height = groundHeight(x, z);
  const { sand, path } = natureAt(x, z);
  if (steepness(x, z) > 0.95) return height < 0.5 ? "wetRock" : "rock";
  if (sand > 0.45) return height < 0.3 ? "wetSand" : "sand";
  if (path > 0.5) return "gravel"; // swept, also in winter
  return snow > 0.5 ? "snow" : "grass";
}

/** What an animal has under its paws: the ground, or something that was built on it. */
export function underPaws(x: number, y: number, z: number, snow = 0): Material {
  return MATERIALS[y > groundHeight(x, z) + 0.12 ? "wood" : groundAt(x, z, snow)];
}

/** For two things that touch. */
export const between = (a: number, b: number) => Math.sqrt(a * b);
