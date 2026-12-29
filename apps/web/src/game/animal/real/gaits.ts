// Which movement goes with which speed and pose, for the animals that are made from photos.
// Plain numbers only, so that it can be tested without a browser.

import type { PoseName } from "../poses";
import type { Species } from "../skeleton";

export type Gait = "stand" | "amble" | "walk" | "trot" | "run";
export const GAITS: Gait[] = ["stand", "amble", "walk", "trot", "run"];
export type MoveName = Gait | "swim" | "sit" | "lie" | "nap" | "paw" | "eat" | "crouch" | "stretch" | "rise" | "fall";

const smooth = (t: number) => t * t * (3 - 2 * t);
const ramp = (from: number, to: number, x: number) => smooth(Math.max(0, Math.min(1, (x - from) / (to - from))));

// In body units per second: a dog is drawn bigger, and so are its steps
// An amble turns into a walk little by little: it is the same order of paws with shorter steps. Between a walk,
// a trot and a gallop the order changes, and so that goes quickly, at speeds that nobody keeps for long
type Range = [from: number, to: number];
const CHANGES: Record<Species, { amble: Range; walk: Range; trot: Range; run: Range }> = {
  cat: { amble: [0.02, 0.22], walk: [0.5, 1.25], trot: [1.6, 1.95], run: [2.7, 3.3] },
  dog: { amble: [0.02, 0.22], walk: [0.55, 1.35], trot: [1.65, 2.0], run: [2.6, 3.2] },
};
/** How fast each walks when it is in no hurry, over the ground. Any faster and it would have to trot. */
export const STROLL: Record<Species, number> = { cat: 1.4, dog: 1.8 };

/** How much of each gait there is at a speed. Together they are always 1. */
export function gaitMix(species: Species, speed: number, into: Record<Gait, number>): Record<Gait, number> {
  const { amble, walk, trot, run } = CHANGES[species];
  const [a, w, t, r] = [ramp(...amble, speed), Math.max(0, Math.min(1, (speed - walk[0]) / (walk[1] - walk[0]))), ramp(...trot, speed), ramp(...run, speed)];
  into.stand = 1 - a;
  into.amble = a * (1 - w);
  into.walk = a * w * (1 - t);
  into.trot = a * w * t * (1 - r);
  into.run = a * w * t * r;
  return into;
}

/** The movement for a pose. Null: it is standing, with something added by hand. */
export const MOVE_OF: Record<PoseName, MoveName | null> = {
  stand: null, shake: null, nuzzle: null, wash: null,
  sit: "sit", lie: "lie", nap: "nap", paw: "paw", stretch: "stretch", crouch: "crouch", eat: "eat",
};

/** The part of a movement that goes back and forth while the pose is held, in seconds. */
export const HOLD: Partial<Record<MoveName, [from: number, to: number]>> = { stretch: [0.55, 1.15] };

/** How long it takes to get there from any other pose, in seconds. */
export const TAKES: Partial<Record<MoveName, number>> = { sit: 0.6, paw: 0.6, lie: 0.95, nap: 1.1, stretch: 0.55, crouch: 0.3, eat: 0.5, swim: 0.4 };
export const GET_UP = 0.42;

/** Back and forth between two moments, slowly around each end. */
export function holdAt([from, to]: [number, number], time: number): number {
  return from + (to - from) * (0.5 - 0.5 * Math.cos((time * Math.PI) / (to - from) / 1.6));
}
