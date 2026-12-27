// Two paths: each of you has tasks of your own, and at the end you meet in one place and do
// something together. Four adventures come first, see adventures.ts. After those every day brings
// a new pair of paths.

import { ADVENTURES, dayPaths } from "./adventures.ts";
import type { Marks } from "./progress.ts";
import { isStepDone, marksOf, type Spot, type Step } from "./story.ts";
import type { LandId } from "./terrain.ts";

/** Which path is yours: the one of Lion or the one of Strawberry. */
export type Role = "lion" | "berry";
export const ROLES: Role[] = ["lion", "berry"];
export const otherRole = (role: Role): Role => (role === "lion" ? "berry" : "lion");

/** What you do together once you have met. */
export type Activity = "picnic" | "treasure" | "song" | "lanterns";

export interface Adventure {
  id: string;
  icon: string;
  title: string;
  land: LandId;
  /** Said to both when it begins. */
  intro: string;
  paths: Record<Role, Step[]>;
  activity: Activity;
  meet: {
    x: number;
    z: number;
    /** After "Meet" and a name, such as "in the meadow". */
    place: string;
    /** Nobody knows the place before both paths are done. */
    isSecret?: boolean;
  };
  /** How the reward puts it. */
  end: string;
  outfits: Record<Role, string> | null;
  hearts: number;
  /** Left when both of you have finished it together. */
  mark: string;
}

const LIONS = ["lion", "cheetah"];
const BERRIES = ["strawberry", "mango"];

function roleByName(name: string, person: string): Role {
  const wanted = name.toLowerCase().replace(/[^a-z]/g, ""); // on the island names have their picture in front
  if (LIONS.includes(wanted)) return "lion";
  if (BERRIES.includes(wanted)) return "berry";
  return [...person].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 2 ? "lion" : "berry";
}

interface Player {
  name: string;
  /** Stays the same on a device. */
  person: string;
}

/** Both devices come to the same answer, each from its own side. */
export function roleOf(me: Player, partner: Player | null, isSwapped: boolean): Role {
  let role = roleByName(me.name, me.person);
  if (partner && roleByName(partner.name, partner.person) === role && me.person > partner.person) role = otherRole(role);
  return isSwapped ? otherRole(role) : role;
}

/** The adventure you are in, or null when today's paths are done as well. */
export function adventureNow(marks: Marks, day: string): Adventure | null {
  const next = ADVENTURES.find(({ mark }) => !marks.has(mark));
  if (next) return next;
  const today = dayPaths(day);
  return marks.has(today.mark) ? null : today;
}

export interface PathPlace {
  /** Null when the whole path is done. */
  step: Step | null;
  open: { mark: string; spot: Spot }[];
  /** Steps that are done, and all of them. */
  done: number;
  all: number;
  /** Such as 1/3, for steps with several parts. */
  count: string | null;
}

/** How far along one of the two paths is. */
export function pathPlace(adventure: Adventure, role: Role, marks: Marks): PathPlace {
  const steps = adventure.paths[role];
  const done = steps.findIndex((s) => !isStepDone(s, marks));
  if (done < 0) return { step: null, open: [], done: steps.length, all: steps.length, count: null };
  const step = steps[done];
  const parts = marksOf(step);
  const open = (step.spots ?? []).map((spot, i) => ({ mark: parts[i], spot })).filter(({ mark }) => !marks.has(mark));
  return { step, open, done, all: steps.length, count: parts.length > 1 ? `${parts.length - open.length}/${parts.length}` : null };
}

export const isPathDone = (adventure: Adventure, role: Role, marks: Marks) => pathPlace(adventure, role, marks).step === null;
export const areBothDone = (adventure: Adventure, marks: Marks) => ROLES.every((role) => isPathDone(adventure, role, marks));
