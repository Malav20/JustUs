// The houses of the villages. They are as large as those of world/village.ts, which still
// says what can be bumped into, so that cats walk over the same roofs on every device.

import * as THREE from "three";
import { randomFrom } from "../../rules/random";
import type { Sky } from "../sky";
import type { HouseStyle } from "../village";
import type { RealWorld } from "./assets";
import { Ivy } from "./leafwork";
import { STONE, chimney, gable, saddle, tone, wall, type Opening, type Paints } from "./masonry";
import { realLook, weathered } from "./mode";
import type { PropName } from "./props-list";
import { STUFF, Shell, shellMaterial } from "./shell";
import { leafMaterial, type Trees } from "./trees";

const OVERHANG = 0.55;
/** Metres from which a house is the simple one that phones always get. */
const SIMPLE_FROM = 60;
const turned = (x: number, z: number, yaw: number, y = 0.25) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);

export class Masons {
  private readonly material: THREE.MeshStandardMaterial;
  private readonly leaves: THREE.MeshLambertMaterial;
  private readonly meshes: THREE.Mesh[] = [];
  /** Houses that change to a simpler one further away. */
  private readonly changing: THREE.LOD[] = [];
  /** Where flowers and bushes belong; they can only be planted later. */
  private readonly greens: { at: THREE.Vector3; size: number }[] = [];
  private readonly rocks: THREE.Matrix4[] = [];
  private readonly props = new Map<PropName, { matrices: THREE.Matrix4[]; tints: THREE.Color[] }>();
  /** Whether there are baked benches, barrels and so on. */
  readonly hasProps: boolean;
  private count = 0;

  constructor(private readonly scene: THREE.Scene, sky: Sky, real: RealWorld) {
    this.hasProps = real.props !== null;
    this.material = shellMaterial(sky, real);
    this.leaves = leafMaterial(sky, real.plants);
  }

  house(place: THREE.Matrix4, style: HouseStyle) {
    const nth = this.count++, random = randomFrom(300 + nth * 17);
    const mesh = this.raise(place, style, random, true);
    if (realLook.isLight) mesh.applyMatrix4(place);
    else {
      realLook.isLight = true;
      const simple = this.raise(place, style, randomFrom(300 + nth * 17), false);
      realLook.isLight = false;
      const both = new THREE.LOD().addLevel(mesh, 0).addLevel(simple, SIMPLE_FROM, 0.05);
      both.applyMatrix4(place);
      this.changing.push(both);
      this.meshes.push(simple);
    }
    this.meshes.push(mesh);
    if (nth % 2 === 0) this.creep(place, style, nth, random);
  }

  /** Builds one. isFirst: it also says where its flowers belong. */
  private raise(place: THREE.Matrix4, { width: w, depth: d, height: h, rise, wall: paint, door, shutters }: HouseStyle, random: () => number, isFirst: boolean): THREE.Mesh {
    const s = new Shell();
    const paints: Paints = {
      wall: weathered(new THREE.Color(paint)).lerp(new THREE.Color("#f6ead4"), 0.3).multiplyScalar(1.42),
      shutters: weathered(new THREE.Color(shutters)).multiplyScalar(0.62), door: weathered(new THREE.Color(door)).multiplyScalar(0.6),
    };
    const side = w * 0.32, pane = { w: 0.94, h: 1.12 };
    const at = (x: number, y = 1.18): Opening => ({ x, y, ...pane });
    s.within(turned(0, d / 2, 0), () => wall(s, w, h, [{ x: 0, y: 0, w: 1.24, h: 2.3, isDoor: true }, at(-side), at(side)], random, paints));
    s.within(turned(0, -d / 2, Math.PI), () => wall(s, w, h, [at(0)], random, paints));
    for (const k of [-1, 1]) s.within(turned((k * w) / 2, 0, (k * Math.PI) / 2), () => {
      wall(s, d, h, [at(0)], random, paints);
      gable(s, d, h, rise, paints.wall);
      // A round hole under the roof, for air and for owls
      const ring = (r: number, z: number, a: number): [number, number, number] => [Math.cos(a) * r, h + rise * 0.34 + Math.sin(a) * r, z];
      for (let i = 0; i < 12; i++) {
        const [a, b] = [(i / 12) * Math.PI * 2, ((i + 1) / 12) * Math.PI * 2];
        s.face([[0, h + rise * 0.34, 0.015], ring(0.24, 0.015, a), ring(0.24, 0.015, b)], STUFF.paint, tone("#17140f"));
        s.face([ring(0.24, 0.02, a), ring(0.37, 0.04, a), ring(0.37, 0.04, b), ring(0.24, 0.02, b)], STUFF.cliff, tone("#e6dcc8", 1.2 + 0.3 * random()));
      }
    });
    saddle(s, w, d, 0.25 + h, rise, OVERHANG, tone("#fff0e4", 0.82 + random() * 0.2), random);
    chimney(s, w * 0.28, 0.25 + h + rise * 0.35, -d * 0.18, rise * 0.65 + 0.7, paints.wall);

    // Its foot of rough stones, larger ones at the corners, and a step before the door
    const rough = () => (random() - 0.5) * 0.03;
    for (const [length, away, yaw] of [[w, d, 0], [w, d, Math.PI], [d, w, Math.PI / 2], [d, w, -Math.PI / 2]]) {
      s.within(turned((Math.sin(yaw) * away) / 2, (Math.cos(yaw) * away) / 2, yaw, 0), () => {
        for (let x = -length / 2 - 0.15; x < length / 2 + 0.1;) {
          const wide = realLook.isLight ? length + 0.3 : Math.min(length / 2 + 0.18 - x, 0.45 + random() * 0.5), light = 1 + random() * 0.45;
          s.box(x + wide / 2, -0.28, 0.02, wide - 0.015, 1.04, 0.3, STUFF.cliff, new THREE.Color(light, light * 0.97, light * 0.92), rough);
          x += wide;
        }
      });
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0; k * 0.36 < h && !realLook.isLight; k++) {
      const long = k % 2 ? [0.52, 0.3] : [0.3, 0.52];
      s.box(sx * (w / 2 - long[0] / 2 + 0.035), 0.42 + k * 0.36, sz * (d / 2 - long[1] / 2 + 0.035), long[0], 0.33, long[1], STUFF.cliff, tone("#efe4d0", 1.1 + random() * 0.4), rough);
    }
    s.box(0, 0.1, d / 2 + 0.6, 1.9, 0.22, 0.95, STUFF.cliff, STONE, rough);
    // Boxes under the windows, where the old ones were
    for (const [x, z, yaw] of [[-side, d / 2, 0], [side, d / 2, 0], [w / 2, 0, Math.PI / 2]]) {
      s.within(turned(x, z, yaw, 1.35), () => s.box(0, -0.12, 0.27, 1.16, 0.2, 0.28, STUFF.plaster, tone("#c9724a", 1.05)));
      if (isFirst) for (const k of [-0.34, 0, 0.34]) this.greens.push({ at: new THREE.Vector3(k, 1.33, 0.27).applyMatrix4(turned(x, z, yaw, 0)).applyMatrix4(place), size: 0.24 + random() * 0.07 });
    }
    return s.finish(this.material);
  }

  /** Every other house has a bougainvillea at one corner. */
  private creep(place: THREE.Matrix4, { width: w, depth: d, height: h }: HouseStyle, nth: number, random: () => number) {
    const ivy = new Ivy(random), k = nth % 4 ? 1 : -1;
    const reach = (y: number) => 0.35 + 0.35 * Math.abs(Math.sin(y * 1.7)) + (y > h - 1 ? 1.5 : 0);
    ivy.patch(turned((k * w) / 2, d / 2, 0, 0), realLook.isLight ? 110 : 330, () => { const y = 0.1 + random() ** 0.7 * (h - 0.1); return [-k * random() * reach(y), y]; }, 0.4, 1.1);
    ivy.patch(turned((k * w) / 2, d / 2, (k * Math.PI) / 2, 0), realLook.isLight ? 60 : 180, () => { const y = 0.1 + random() ** 0.8 * (h - 0.3); return [k * random() * reach(y) * 0.7, y]; }, 0.36, 1.1);
    const creeper = new THREE.InstancedMesh(ivy.finish(), this.leaves, 1);
    creeper.setMatrixAt(0, place);
    creeper.setColorAt(0, new THREE.Color(0.95, 1.1, 0.75));
    this.meshes.push(creeper);
  }

  /** A plastered tower on a foot of rough stones. bands are painted round it: from, to. */
  tower(place: THREE.Matrix4, profile: [radius: number, y: number][], bands: [number, number][], holes: { turn: number; y: number; w: number; h: number; isDoor?: boolean }[], paint: THREE.Color) {
    const s = new Shell(), random = randomFrom(700 + this.count++), sides = realLook.isLight ? 24 : 48;
    const top = profile[profile.length - 1][1], foot = profile[0][1];
    const radiusAt = (y: number) => {
      const k = Math.max(1, profile.findIndex(([, high]) => high >= y)), [[r0, y0], [r1, y1]] = [profile[k - 1], profile[k]];
      return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
    };
    const cuts = [foot, ...bands.flat(), top];
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (cuts[i + 1] - cuts[i] < 0.01) continue;
      const inside = profile.filter(([, y]) => y > cuts[i] && y < cuts[i + 1]);
      s.round([[radiusAt(cuts[i]), cuts[i]], ...inside, [radiusAt(cuts[i + 1]), cuts[i + 1]]], STUFF.plaster, i % 2 ? paint : tone("#f7efe0", 1.4), sides, top + 0.4, foot);
    }
    const stones = realLook.isLight ? 14 : 30;
    for (let row = 0; row < 2; row++) for (let i = 0; i < stones; i++) {
      const turn = ((i + row / 2) / stones) * Math.PI * 2, r = radiusAt(foot + 0.3) + 0.05, light = 0.95 + random() * 0.5;
      s.within(turned(Math.sin(turn) * r, Math.cos(turn) * r, turn, 0), () => s.box(0, foot - 0.05 + row * 0.42, 0, (r * 2.12 * Math.PI) / stones, 0.42, 0.3, STUFF.cliff, new THREE.Color(light, light * 0.97, light * 0.91), () => (random() - 0.5) * 0.04));
    }
    for (const { turn, y, w, h, isDoor } of holes) {
      const r = radiusAt(y + h / 2);
      s.within(turned(Math.sin(turn) * r, Math.cos(turn) * r, turn, y), () => {
        const deep = isDoor ? 0.12 : 0.02;
        if (isDoor) for (let i = 0; i < 5; i++) s.box(-w / 2 + ((i + 0.5) * w) / 5, h / 2, deep, w / 5 - 0.012, h, 0.06, STUFF.paint, tone("#4f6b66", 0.55 + 0.25 * random()));
        else {
          s.face([[-w / 2, 0, deep + 0.05], [w / 2, 0, deep + 0.05], [w / 2, h, deep + 0.05], [-w / 2, h, deep + 0.05]], STUFF.glass, tone("#1b2226"));
          for (const [bx, by, bw, bh] of [[0, h / 2, 0.045, h], [0, h / 2, w, 0.045]]) s.box(bx, by, deep + 0.06, bw, bh, 0.04, STUFF.paint, tone("#e9e2d2"));
        }
        const edge = 0.17, stone = () => tone("#efe4d0", 1.05 + random() * 0.4);
        for (const side of [-1, 1]) for (let up = 0; up < h; up += 0.36) s.box(side * (w / 2 + edge / 2), Math.min(h, up + 0.17), 0.06, edge + random() * 0.05, 0.34, 0.34, STUFF.cliff, stone());
        s.box(0, h + 0.12, 0.07, w + 0.5, 0.24, 0.36, STUFF.cliff, stone());
        if (!isDoor) s.box(0, -0.06, 0.1, w + 0.42, 0.12, 0.42, STUFF.cliff, stone());
      });
    }
    const mesh = s.finish(this.material);
    mesh.applyMatrix4(place);
    this.meshes.push(mesh);
  }

  /** A boulder instead of a ball of the same size. */
  rock(place: THREE.Matrix4) { this.rocks.push(place); }

  /** A baked prop. Only if there are any. */
  prop(name: PropName, place: THREE.Matrix4, tint: THREE.Color) {
    let group = this.props.get(name);
    if (!group) this.props.set(name, (group = { matrices: [], tints: [] }));
    group.matrices.push(place);
    group.tints.push(tint);
  }

  /** A bush or a flower, where a round one stood. */
  green(at: THREE.Vector3, size: number) { this.greens.push({ at, size }); }

  /** Once there are trees. */
  finish(trees: Trees | null) {
    trees?.take("crag", this.rocks, this.rocks.map((_, i) => new THREE.Color(1.5, 1.14, 0.88).multiplyScalar(0.85 + 0.3 * ((i * 0.37) % 1))));
    this.props.forEach(({ matrices, tints }, name) => trees?.take(name, matrices, tints));
    for (const mesh of this.meshes) {
      mesh.castShadow = mesh.receiveShadow = true;
      if (!mesh.parent) this.scene.add(mesh);
    }
    if (this.changing.length) this.scene.add(...this.changing);
    this.greens.forEach(({ at, size }, i) => trees?.add("bush", at.x, at.y, at.z, size, i * 1.7));
  }

  dispose() {
    this.changing.forEach((both) => both.removeFromParent());
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
    }
    this.material.dispose();
    this.leaves.dispose();
  }
}
