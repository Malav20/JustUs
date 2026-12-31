// Puts simple shapes together into one mesh, so that a whole village draws in one go, and
// notes what can be bumped into or stood on.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { noise, randomFrom } from "../rules/random";
import { PANE, isPane, realLook, weathered } from "./real/mode";
import type { Awake } from "../rules/story";
import { box as solidBox, post as solidPost, type Solids } from "../rules/solids";
import { dress, guessStuff } from "./textures/dress";
import { boxGrain, smoothNormals, tubeGrain, wrapGrain } from "./textures/grain";
import type { Stuff } from "./textures/surfaces";
import type { Masons } from "./real/houses";
import { CAP_LIGHT, type PropName } from "./real/props-list";

export interface Turn {
  yaw?: number;
  pitch?: number;
  roll?: number;
  /** Something to bump into and stand on. Only for shapes that stand upright. */
  solid?: boolean;
  /** A lit window or lamp. */
  glows?: boolean;
  /** What it is made of. Guessed by its colour if left out. */
  of?: Stuff;
}

export interface Lamp {
  position: THREE.Vector3;
  /** Metres that its light reaches. */
  reach: number;
  /** For a lamp that stays dark until the story has got there. */
  wakes?: (awake: Awake) => boolean;
}

/** Makes a boulder of a ball: lumps, and flat places where pieces broke off. */
function weather(ball: THREE.BufferGeometry, radius: number, seed: number) {
  const position = ball.getAttribute("position");
  const cuts = [[0.9, 0.3, 0.2], [-0.7, 0.6, 0.3], [0.2, 0.5, -0.8], [-0.4, 0.1, 0.9], [-0.5, -0.4, -0.7], [0.1, 1, 0.2]].map(([a, b, c]) => new THREE.Vector3(a, b, c).applyAxisAngle(THREE.Object3D.DEFAULT_UP, seed).normalize());
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).divideScalar(radius);
    p.multiplyScalar(0.94 + 0.22 * (noise(p.x * 1.7 + seed + 50, p.z * 1.7 + p.y * 1.4 + 50) - 0.3));
    for (const cut of cuts) p.addScaledVector(cut, -0.85 * Math.max(0, p.dot(cut) - 0.86));
    p.multiplyScalar(1 + 0.045 * (noise(p.x * 6 + 60, p.z * 6 + p.y * 5 + seed + 60) - 0.5));
    position.setXYZ(i, p.x * radius, p.y * radius, p.z * radius);
  }
  smoothNormals(ball);
}

/** How large they are, in metres. */
const BLOCK = 26;

export class Builder {
  readonly lamps: Lamp[] = [];
  private readonly parts: THREE.BufferGeometry[] = [];
  private readonly glowing: THREE.BufferGeometry[] = [];
  private readonly random = randomFrom(5);
  private origin = new THREE.Vector3();
  private yaw = 0;
  private readonly paint = new THREE.Color();

  /** masons build whole houses with photos on them, see real/houses.ts. */
  constructor(readonly solids: Solids, readonly masons: Masons | null = null) {}

  /** Everything built inside stands here and is turned this way. */
  at(x: number, y: number, z: number, yaw: number, build: () => void) {
    const [origin, turned] = [this.origin, this.yaw];
    this.origin = this.world(x, y, z);
    this.yaw = turned + yaw;
    build();
    this.origin = origin;
    this.yaw = turned;
  }

  world(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw).add(this.origin);
  }

  /** x and z are its middle, y its underside. */
  box(x: number, y: number, z: number, width: number, height: number, depth: number, color: string, turn: Turn = {}) {
    const [stuff, strong] = this.stuffOf(color, turn);
    // A box in any other colour is painted wood, with a little of the grain to be seen
    const paint: [Stuff, number] = stuff === "plain" ? ["wood", 0.42] : [stuff, strong];
    this.shape(boxGrain(new THREE.BoxGeometry(width, height, depth), [width, height, depth], ...paint, x * 1.7 + y * 3.1 + z * 2.3, turn.pitch ?? 0), x, y + height / 2, z, color, turn);
    if (turn.solid) this.solid(x, z, width, depth, y, y + height, turn.yaw);
  }

  /** rb and rt are the radius at the bottom and at the top. It is turned round its middle. */
  tube(x: number, y: number, z: number, rb: number, rt: number, height: number, color: string, turn: Turn = {}, sides = 12) {
    // Four sides are meant to be seen; more of them stand for something round
    const isFine = realLook.isOn && !realLook.isLight && sides > 4;
    const corners = isFine ? Math.max(sides, Math.max(rb, rt) > 0.5 ? 28 : Math.max(rb, rt) > 0.12 ? 16 : 8) : realLook.isLight && Math.max(rb, rt) < 0.25 ? Math.min(sides, 6) : sides;
    this.place(tubeGrain(new THREE.CylinderGeometry(rt, rb, height, corners), Math.max(rb, rt), ...this.stuffOf(color, turn), x * 1.7 + z * 2.3), x, y + height / 2, z, color, turn, isFine || sides > 9);
    if (turn.solid) this.post(x, z, Math.max(rb, rt), y, y + height);
  }

  ball(x: number, y: number, z: number, radius: number, color: string, stretch: [number, number, number] = [1, 1, 1], turn: Turn = {}) {
    const [stuff] = this.stuffOf(color, turn);
    const isBoulder = stuff === "stone" && radius > 0.3;
    if (isBoulder && this.masons) {
      const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(turn.pitch ?? 0, this.yaw + (turn.yaw ?? 0), turn.roll ?? 0, "YXZ"));
      this.masons.rock(new THREE.Matrix4().compose(this.world(x, y, z), spin, new THREE.Vector3(...stretch).multiplyScalar(radius)));
      return;
    }
    const ball = new THREE.IcosahedronGeometry(radius, isBoulder ? 4 : radius > 0.22 ? (realLook.isLight ? 2 : 3) : 1);
    if (isBoulder) weather(ball, radius, x + z);
    this.place(ball.scale(...stretch), x, y, z, color, isBoulder ? { ...turn, of: "rock" } : turn, true);
  }

  /** A wall that fills the space under a pitched roof; the ridge runs along the width. */
  gable(x: number, y: number, z: number, width: number, depth: number, rise: number, color: string, of?: Stuff) {
    const [w, d] = [width / 2, depth / 2];
    const p = [[-w, 0, d], [w, 0, d], [w, 0, -d], [-w, 0, -d], [-w, rise, 0], [w, rise, 0]];
    const faces = [[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [1, 2, 5], [3, 0, 4]];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(faces.flat().flatMap((i) => p[i]), 3));
    this.shape(geometry, x, y, z, color, { of });
  }

  /** Flags on a string that sags between two points. */
  bunting(from: [number, number, number], to: [number, number, number], colors: string[]) {
    const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    const length = a.distanceTo(b);
    const count = Math.round(length / 0.55);
    const point = (t: number) => a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t - Math.sin(Math.PI * t) * length * 0.07);
    for (let i = 0; i < count; i++) {
      const [p, q] = [point(i / count), point((i + 1) / count)];
      const tip = p.clone().lerp(q, 0.5).setY((p.y + q.y) / 2 - 0.46);
      const flag = new THREE.BufferGeometry().setFromPoints([p.clone().lerp(q, 0.1), tip, p.clone().lerp(q, 0.9)]);
      this.shape(flag, 0, 0, 0, colors[i % colors.length], { of: "cloth" });
      const string = new THREE.BufferGeometry().setFromPoints([p, q, q.clone().setY(q.y + 0.03), p, q.clone().setY(q.y + 0.03), p.clone().setY(p.y + 0.03)]);
      this.shape(string, 0, 0, 0, "#f4ecdc", { of: "straw" });
    }
  }

  private stuffOf(color: string, turn: Turn): [Stuff, number] {
    return turn.of ? [turn.of, 1] : guessStuff(this.paint.set(color));
  }

  /** Any other geometry. */
  shape(geometry: THREE.BufferGeometry, x: number, y: number, z: number, color: string, turn: Turn = {}) {
    this.place(geometry, x, y, z, color, turn, false);
  }

  /** Any other geometry that brings its own soft light. */
  round(geometry: THREE.BufferGeometry, x: number, y: number, z: number, color: string, turn: Turn = {}) {
    this.place(geometry, x, y, z, color, turn, true);
  }

  /** Only what can be bumped into: something else draws it. */
  unseen(work: () => void) {
    const [parts, glowing] = [this.parts.length, this.glowing.length];
    work();
    this.parts.length = parts;
    this.glowing.length = glowing;
  }

  /** Something that was sculpted and baked, if there is one. "work" builds the plain one from there, and says what can be bumped into. */
  prop(name: PropName, x: number, y: number, z: number, scale: [number, number, number], color: string, work: () => void) {
    const build = () => this.at(x, y, z, 0, work);
    if (!this.masons?.hasProps) return build();
    this.unseen(build);
    const tint = weathered(new THREE.Color(color)).multiplyScalar((0.94 + this.random() * 0.12) * (name === "cap" ? CAP_LIGHT : 1));
    this.masons.prop(name, this.spot.multiply(new THREE.Matrix4().makeScale(...scale).setPosition(x, y, z)), tint);
  }

  /** Where things are built now, as a matrix. */
  get spot(): THREE.Matrix4 {
    return new THREE.Matrix4().makeRotationY(this.yaw).setPosition(this.origin);
  }

  /** Round things keep the soft light that they come with; the others get flat faces. */
  private place(geometry: THREE.BufferGeometry, x: number, y: number, z: number, color: string, turn: Turn, isRound: boolean) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    if (!part.getAttribute("grain")) wrapGrain(part, ...this.stuffOf(color, turn), x * 1.7 + y * 3.1 + z * 2.3);
    if (!part.getAttribute("face")) part.setAttribute("face", new THREE.BufferAttribute(new Float32Array(part.getAttribute("position").count * 4), 4));
    part.deleteAttribute("uv");
    if (!isRound) part.deleteAttribute("normal");
    part.rotateX(turn.pitch || 0).rotateZ(turn.roll || 0).rotateY(turn.yaw || 0).translate(x, y, z);
    part.rotateY(this.yaw).translate(this.origin.x, this.origin.y, this.origin.z);
    if (!isRound) part.computeVertexNormals();
    // No two planks are quite the same, and everything is a little darker near the ground
    part.computeBoundingBox();
    const { min, max } = part.boundingBox!;
    const own = new THREE.Color(color);
    if (realLook.isOn) {
      if (!turn.glows) weathered(own);
      else if (isPane(own)) own.set(PANE);
    }
    const tint = own.multiplyScalar(turn.glows ? 1 : 0.94 + this.random() * 0.12);
    const count = part.getAttribute("position").count;
    const patina = part.getAttribute("patina");
    part.deleteAttribute("patina");
    const colors = new Float32Array(count * 3);
    for (let v = 0; v < count; v++) {
      const up = max.y - min.y < 0.3 ? 1 : (part.getAttribute("position").getY(v) - min.y) / (max.y - min.y);
      const shade = turn.glows ? 1 : 0.86 + 0.14 * up;
      colors.set([tint.r * shade * (patina?.getX(v) ?? 1), tint.g * shade * (patina?.getY(v) ?? 1), tint.b * shade * (patina?.getZ(v) ?? 1)], v * 3);
    }
    part.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    (turn.glows ? this.glowing : this.parts).push(part);
  }

  /** Something to bump into without a shape of its own. */
  solid(x: number, z: number, width: number, depth: number, bottom: number, top: number, yaw = 0, rise = 0) {
    const p = this.world(x, 0, z);
    this.solids.add(solidBox(p.x, p.z, width, depth, bottom + this.origin.y, top + this.origin.y, this.yaw + yaw, rise));
  }

  post(x: number, z: number, radius: number, bottom: number, top: number) {
    const p = this.world(x, 0, z);
    this.solids.add(solidPost(p.x, p.z, radius, bottom + this.origin.y, top + this.origin.y));
  }

  lamp(x: number, y: number, z: number, reach = 7, wakes?: Lamp["wakes"]) {
    this.lamps.push({ position: this.world(x, y, z), reach, wakes });
  }

  /** One mesh of everything built so far. */
  finish(materials: BuildingMaterials): THREE.Group {
    const group = new THREE.Group();
    for (const [parts, material] of [[this.parts, materials.plain], [this.glowing, materials.glow]] as const) {
      // For phones in blocks, so that only those in view are drawn, and only those nearby throw shadows
      const blocks = new Map<string, THREE.BufferGeometry[]>();
      for (const part of parts) {
        const { min, max } = part.boundingBox!;
        const key = realLook.isLight ? `${Math.round((min.x + max.x) / 2 / BLOCK)},${Math.round((min.z + max.z) / 2 / BLOCK)}` : "";
        blocks.set(key, [...(blocks.get(key) ?? []), part]);
      }
      for (const block of blocks.values()) {
        const mesh = new THREE.Mesh(mergeGeometries(block), material);
        mesh.castShadow = material === materials.plain;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      parts.forEach((part) => part.dispose());
      parts.length = 0;
    }
    return group;
  }
}

export interface BuildingMaterials {
  plain: THREE.MeshStandardMaterial;
  glow: THREE.MeshStandardMaterial;
}

export const makeBuildingMaterials = (): BuildingMaterials => ({
  plain: dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })),
  glow: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, emissive: "#ffb95e", emissiveIntensity: 0, side: THREE.DoubleSide }),
});
