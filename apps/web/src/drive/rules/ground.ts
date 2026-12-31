// The land: hills, with the roads laid into them. Every place has one height and one surface, the same
// for the picture and for the wheels.

import { City, type CityPlan } from "./city.ts";
import { fillCity, type CityThing, type CityTree } from "./city-fill.ts";
import { Road, runOff, type RoadPlan, type RoadSpot } from "./roads.ts";
import { SURFACES, type Surface } from "./surfaces.ts";
import { TUBE, inTunnel, trenchAt, type Tunnel } from "./tunnel.ts";

/** A flat paved area. */
export interface Pad { x: number; z: number; wide: number; deep: number; y: number }

/** A square piece of the land, drawn with its own pictures of light and shade. */
export interface Land {
  /** Its middle, and half its width. */
  x: number;
  z: number;
  reach: number;
  /** Where the roads are, and the land needs more detail: from and to. */
  fine: { x: [number, number]; z: [number, number] };
}

/** For each point two numbers: how high it is, and 1 where the land is dug out behind the mouth of a tunnel, so that no
 * grass hangs in the air there. */
export interface HeightMap { heights: Float32Array; wide: number; deep: number }

export interface Place {
  id: string;
  name: string;
  roads: RoadPlan[];
  pads: Pad[];
  /** Side by side. */
  lands: Land[];
  city?: CityPlan;
  hills(x: number, z: number): number;
  /** The height of the sea, and what lies where it isn't grass: sand at the beach, bare rock at the cliffs. */
  sea?: number;
  cover?(x: number, z: number): "sand" | "rock" | null;
  /** How much of a wood is there, or null where the usual rule holds. */
  wood?(x: number, z: number): number | null;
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
  /** And at other places of the same world, by name. */
  more?: Record<string, { x: number; z: number; heading: number }[]>;
}

const BESIDE = 7; // the land goes on as flat as the road for this far
const FADE = 9; // metres in which the lean of a road fades out beside it
const UNDER = 0.16; // how much lower the land is under a road and the level ground beside it
const SLOPE = 30; // and then needs this far to become a hill again
const STEEP = 9, NARROW = 3; // the same two where a road goes into a tunnel: a narrow cutting
const DECK = 1.6; // how far a bridge goes on beside its road
const YARDS = 20; // level ground behind the last houses of the city
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

export class Ground {
  readonly place: Place;
  readonly roads: Road[];
  readonly city: City | null;
  readonly tunnels: Tunnel[];
  readonly bridges: Road[];
  readonly streetThings: CityThing[];
  readonly streetTrees: CityTree[];
  private readonly flats = new Map<Road, { x: number; z: number; wide: number }[]>();

  constructor(place: Place) {
    this.place = place;
    this.roads = place.roads.map((plan) => new Road(plan));
    this.city = place.city ? new City(place.city) : null;
    ({ things: this.streetThings, trees: this.streetTrees } = this.city ? fillCity(this.city) : { things: [], trees: [] });
    this.tunnels = this.roads.flatMap((road) => (road.tunnel ? [{ road, from: road.tunnel[0], to: road.tunnel[1] }] : []));
    this.bridges = this.roads.filter((road) => road.bridge);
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

  /** The hill over a tunnel, not the road in it: see floorAt. But a bridge, not the water under it. */
  heightAt(x: number, z: number): number {
    return this.deckAt(x, z) ?? this.hillAt(x, z);
  }

  /** How high the bridge is there, if there is one. */
  deckAt(x: number, z: number): number | null {
    for (const road of this.bridges) {
      const spot = road.find(x, z);
      if (spot && Ground.within(road.bridge, spot.along) > 0 && Math.abs(spot.across) < spot.half + DECK) return spot.height;
    }
    return null;
  }

  /** The ground without bridges. */
  private hillAt(x: number, z: number): number {
    const { city } = this, outside = city ? city.outside(x, z) : Infinity;
    if (outside <= 0) return city!.heightAt(x, z);
    let height = this.place.hills(x, z);
    if (outside < YARDS + SLOPE * 1.5) height += (city!.plan.y + 0.06 - height) * (1 - smooth((outside - YARDS) / (SLOPE * 1.5)));
    for (const pad of this.place.pads) {
      const out = Ground.outside(pad, x, z);
      if (out < SLOPE + 3) height += (pad.y - height) * (1 - smooth((out - 3) / SLOPE));
    }
    // Where two roads are close, the nearer one counts more
    let sum = 0, all = 0, most = 0;
    for (const road of this.roads) {
      const spot = road.find(x, z);
      if (!spot) continue;
      const out = Math.abs(spot.across) - spot.half, deep = Ground.depth(road, spot.along);
      if (deep > 0 || Ground.within(road.bridge, spot.along) > 0) continue; // under the hill, or over the water
      const open = smooth(-deep / 60);
      let share = 1 - smooth((out - NARROW - (BESIDE - NARROW) * open) / (STEEP + (SLOPE - STEEP) * open));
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

  /** How far a place on a road is inside its tunnel. Negative before it. */
  private static depth({ tunnel }: Road, along: number): number {
    return Ground.within(tunnel, along);
  }

  private static within(part: [number, number] | null, along: number): number {
    return part ? Math.min(along - part[0], part[1] - along) : -Infinity;
  }

  /** What is under something at this height: in a tunnel the road, not the hill above it. */
  floorAt(x: number, z: number, y: number): number {
    for (const tunnel of this.tunnels) {
      const spot = inTunnel(tunnel, x, z);
      if (spot && spot.deep > -1 && Math.abs(spot.across) < TUBE.half + 1 && y < spot.y + TUBE.high) return spot.y;
    }
    return this.heightAt(x, z);
  }

  /** How dark it is there, from 0 in the open to 1 deep in a tunnel. */
  shelterAt(x: number, z: number, y: number): number {
    let dark = 0;
    for (const tunnel of this.tunnels) {
      const spot = inTunnel(tunnel, x, z);
      if (spot && Math.abs(spot.across) < TUBE.half + 1 && y < spot.y + TUBE.high) dark = Math.max(dark, smooth((spot.deep + 3) / 26));
    }
    return dark;
  }

  /** The land as it is drawn and driven on. It lies lower under the roads and under the level ground beside them
   * (see runOffShape), so that no grass or earth comes through where the land has fewer corners than they have.
   * What a wheel or a tuft of grass stands on is heightAt. */
  landAt(x: number, z: number): number {
    for (const tunnel of this.tunnels) {
      const trench = trenchAt(tunnel, x, z);
      if (trench !== null) return trench;
    }
    if (this.city && this.city.outside(x, z) < 3) return this.city.plan.y - 0.35;
    const height = this.hillAt(x, z), road = this.nearest(x, z);
    if (!road || Ground.within(road.road.bridge, road.along) > 0 || this.outsidePads(x, z) < 5) return height;
    const out = Math.abs(road.across) - road.half, i = road.road.step(Math.round(road.along / road.road.spacing), 0);
    return height - UNDER * (1 - smooth((out - runOff(road.road, i, road.across > 0 ? 1 : 0) + 4) / 3.5));
  }

  /** The same at a height, as a tunnel has asphalt under a hill of grass. */
  surfaceUnder(x: number, z: number, y: number): Surface {
    return this.shelterAt(x, z, y) > 0 ? SURFACES.asphalt : this.surfaceAt(x, z);
  }

  surfaceAt(x: number, z: number): Surface {
    if (this.city && this.city.outside(x, z) < 3.5) {
      const cover = this.city.outside(x, z) < 0 ? this.city.coverAt(x, z) : "walk";
      return cover === "street" ? SURFACES.asphalt : cover === "walk" ? SURFACES.concrete : SURFACES.grass;
    }
    let isGravel = false;
    for (const road of this.roads) {
      const spot = road.find(x, z);
      const cover = spot && road.coverAt(spot);
      if (cover === "road") return SURFACES.asphalt;
      if (cover === "kerb") return SURFACES.kerb;
      if (cover === "gravel") isGravel = true;
    }
    if (this.isPaved(x, z)) return SURFACES.asphalt;
    if (this.deckAt(x, z) !== null) return SURFACES.concrete;
    const cover = this.place.cover?.(x, z);
    return isGravel || cover === "rock" ? SURFACES.gravel : cover === "sand" ? SURFACES.sand : SURFACES.grass;
  }

  isPaved(x: number, z: number): boolean {
    return this.place.pads.some((pad) => Ground.outside(pad, x, z) <= 0);
  }

  outsidePads(x: number, z: number): number {
    return Math.min(Infinity, ...this.place.pads.map((pad) => Ground.outside(pad, x, z)));
  }

  /** The nearest road, measured from its edge. A road in a tunnel doesn't count, as the hill goes on above it. */
  nearest(x: number, z: number, except?: Road): RoadSpot | null {
    let best: RoadSpot | null = null;
    for (const road of this.roads) {
      const spot = road === except ? null : road.find(x, z);
      if (spot && Ground.depth(road, spot.along) < 0 && (!best || Math.abs(spot.across) - spot.half < Math.abs(best.across) - best.half)) best = spot;
    }
    return best;
  }

  /** Where to put a car back on the road: the middle of the nearest one, or of a lane in the city and on the highway. */
  wayBack(x: number, z: number, heading: number): { x: number; z: number; heading: number } | null {
    if (this.city && this.city.outside(x, z) < 12) return this.city.laneAt(x, z, heading);
    let best: RoadSpot | null = null;
    for (const road of this.roads) {
      const spot = road.find(x, z);
      if (spot && (!best || Math.abs(spot.across) - spot.half < Math.abs(best.across) - best.half)) best = spot;
    }
    // Out at sea, say, no road is close: then the nearest of all, but not inside a tunnel
    let on = best ? { road: best.road, along: best.along } : null, least = Infinity;
    if (!on) for (const road of this.roads) for (let along = 0; along <= road.length; along += 8) {
      const at = road.at(along), away = (at.x - x) ** 2 + (at.z - z) ** 2;
      if (away < least && Ground.depth(road, along) < 0) [on, least] = [{ road, along }, away];
    }
    if (!on) return null;
    const { road, along } = on, middle = road.at(along), isBack = Math.cos(middle.heading - heading) < 0;
    // The middle of the highway is a barrier
    const at = road.kind === "highway" ? road.at(along, (isBack ? -0.5 : 0.5) * road.half[road.step(Math.round(along / road.spacing), 0)]) : middle;
    return { x: at.x, z: at.z, heading: middle.heading + (isBack ? Math.PI : 0) };
  }
}
