// The land: hills, with the roads laid into them. Every place has one height and one surface, the same
// for the picture and for the wheels.

import { Road, runOff, type RoadPlan, type RoadSpot } from "./roads.ts";
import { SURFACES, type Surface } from "./surfaces.ts";

/** A flat paved area. */
export interface Pad { x: number; z: number; wide: number; deep: number; y: number }

export interface Place {
  id: string;
  name: string;
  roads: RoadPlan[];
  pads: Pad[];
  /** Half the width of the land in both directions. */
  reach: number;
  /** Where the roads are, and the land needs more detail: from and to. */
  fine: { x: [number, number]; z: [number, number] };
  hills(x: number, z: number): number;
  /** Areas without trees. */
  clearings?: { x: number; z: number; wide: number; deep: number }[];
  /** Walls instead of rails: pieces of 4 metres. Their front is to the left of the way from here to there. */
  walls?: { from: [x: number, z: number]; to: [x: number, z: number]; model: string }[];
  /** Single things: a model, its place, which way its front turns. solid: metres wide, high and deep, and how far its middle is behind its place. */
  things?: { model: string; x: number; z: number; heading: number; solid?: { wide: number; high: number; deep: number; behind: number } }[];
  /** What spans the main road, and where along it. */
  over?: { model: string; along: number }[];
  /** Where cars start, one after the other. */
  starts: { x: number; z: number; heading: number }[];
}

const BESIDE = 7; // the land goes on as flat as the road for this far
const FADE = 9; // metres in which the lean of a road fades out beside it
const UNDER = 0.16; // how much lower the land is under a road and the level ground beside it
const SLOPE = 30; // and then needs this far to become a hill again
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

export class Ground {
  readonly place: Place;
  readonly roads: Road[];
  private readonly flats = new Map<Road, { x: number; z: number; wide: number }[]>();

  constructor(place: Place) {
    this.place = place;
    this.roads = place.roads.map((plan) => new Road(plan));
    for (const road of this.roads) {
      const list: { x: number; z: number; wide: number }[] = [], every = Math.max(1, Math.round(6 / road.spacing));
      for (let i = 0; i < road.count; i += every) for (const side of [0, 1] as const) {
        const gravel = road.gravel[side][i], wide = (BESIDE + 14 * gravel) / 2;
        if (gravel > 0.1) list.push({ ...road.at(i * road.spacing, (side ? 1 : -1) * (road.half[i] + wide)), wide: wide + 0.6 });
      }
      this.flats.set(road, list);
    }
  }

  /** How far outside the pad a place is. Negative inside. */
  private static outside({ x, z, wide, deep }: Pad, px: number, pz: number): number {
    const dx = Math.abs(px - x) - wide / 2, dz = Math.abs(pz - z) - deep / 2;
    return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
  }

  heightAt(x: number, z: number): number {
    let height = this.place.hills(x, z);
    for (const pad of this.place.pads) {
      const out = Ground.outside(pad, x, z);
      if (out < SLOPE + 3) height += (pad.y - height) * (1 - smooth((out - 3) / SLOPE));
    }
    // Where two roads are close, the nearer one counts more
    let sum = 0, all = 0, most = 0;
    for (const road of this.roads) {
      const spot = road.find(x, z);
      if (!spot) continue;
      const out = Math.abs(spot.across) - spot.half;
      let share = 1 - smooth((out - BESIDE) / SLOPE);
      // Beside gravel the land stays flat up to the barrier, or a car would jump over it. As these are round
      // areas, there are no steps where the nearest part of the road changes.
      if (share < 1) for (const flat of this.flats.get(road)!) {
        const away = Math.abs(flat.x - x) + Math.abs(flat.z - z) > 60 ? 60 : Math.hypot(flat.x - x, flat.z - z);
        share = Math.max(share, 1 - smooth((away - flat.wide) / (SLOPE + 4)));
      }
      if (share <= 0) continue;
      // Beside the road its lean goes on and fades out little by little. Without that, the outside of a bend would
      // be a crest that throws a car into the air
      const beside = Math.max(0, out), level = Math.sign(spot.across) * (Math.min(Math.abs(spot.across), spot.half) + FADE * (1 - Math.exp(-beside / FADE)));
      const bank = spot.across ? (spot.height - road.at(spot.along).y) / spot.across : 0;
      const weight = share / Math.max(0.5, out + 1) ** 2;
      const exact = road.at(spot.along).y + bank * level;
      const isAway = smooth((out - runOff(road, road.step(Math.round(spot.along / road.spacing), 0), spot.across > 0 ? 1 : 0)) / 11);
      sum += (isAway ? exact + (road.heightAround(x, z) - exact) * isAway : exact) * weight;
      all += weight;
      most = Math.max(most, share);
    }
    return all ? height + (sum / all - height) * most : height;
  }

  /** The land as it is drawn and driven on. It lies lower under the roads and under the level ground beside them
   * (see runOffShape), so that no grass or earth comes through where the land has fewer corners than they have.
   * What a wheel or a tuft of grass stands on is heightAt. */
  landAt(x: number, z: number): number {
    const height = this.heightAt(x, z), road = this.nearest(x, z);
    if (!road || this.outsidePads(x, z) < 5) return height;
    const out = Math.abs(road.across) - road.half, i = road.road.step(Math.round(road.along / road.road.spacing), 0);
    return height - UNDER * (1 - smooth((out - runOff(road.road, i, road.across > 0 ? 1 : 0) + 4) / 3.5));
  }

  surfaceAt(x: number, z: number): Surface {
    let isGravel = false;
    for (const road of this.roads) {
      const spot = road.find(x, z);
      const cover = spot && road.coverAt(spot);
      if (cover === "road") return SURFACES.asphalt;
      if (cover === "kerb") return SURFACES.kerb;
      if (cover === "gravel") isGravel = true;
    }
    if (this.isPaved(x, z)) return SURFACES.asphalt;
    return isGravel ? SURFACES.gravel : SURFACES.grass;
  }

  isPaved(x: number, z: number): boolean {
    return this.place.pads.some((pad) => Ground.outside(pad, x, z) <= 0);
  }

  outsidePads(x: number, z: number): number {
    return Math.min(Infinity, ...this.place.pads.map((pad) => Ground.outside(pad, x, z)));
  }

  /** The nearest road, measured from its edge. */
  nearest(x: number, z: number, except?: Road): RoadSpot | null {
    let best: RoadSpot | null = null;
    for (const road of this.roads) {
      const spot = road === except ? null : road.find(x, z);
      if (spot && (!best || Math.abs(spot.across) - spot.half < Math.abs(best.across) - best.half)) best = spot;
    }
    return best;
  }
}
