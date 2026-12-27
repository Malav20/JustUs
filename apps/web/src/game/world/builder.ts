// Puts simple shapes together into one mesh, so that a whole village draws in one go, and
// notes what can be bumped into or stood on.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { randomFrom } from "../rules/random";
import type { Awake } from "../rules/story";
import { box as solidBox, post as solidPost, type Solids } from "../rules/solids";

export interface Turn {
  yaw?: number;
  pitch?: number;
  roll?: number;
  /** Something to bump into and stand on. Only for shapes that stand upright. */
  solid?: boolean;
  /** A lit window or lamp. */
  glows?: boolean;
}

export interface Lamp {
  position: THREE.Vector3;
  /** Metres that its light reaches. */
  reach: number;
  /** For a lamp that stays dark until the story has got there. */
  wakes?: (awake: Awake) => boolean;
}

export class Builder {
  readonly lamps: Lamp[] = [];
  private readonly parts: THREE.BufferGeometry[] = [];
  private readonly glowing: THREE.BufferGeometry[] = [];
  private readonly random = randomFrom(5);
  private origin = new THREE.Vector3();
  private yaw = 0;

  constructor(readonly solids: Solids) {}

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
    this.shape(new THREE.BoxGeometry(width, height, depth), x, y + height / 2, z, color, turn);
    if (turn.solid) this.solid(x, z, width, depth, y, y + height, turn.yaw);
  }

  /** rb and rt are the radius at the bottom and at the top. It is turned round its middle. */
  tube(x: number, y: number, z: number, rb: number, rt: number, height: number, color: string, turn: Turn = {}, sides = 12) {
    this.shape(new THREE.CylinderGeometry(rt, rb, height, sides), x, y + height / 2, z, color, turn);
    if (turn.solid) this.post(x, z, Math.max(rb, rt), y, y + height);
  }

  ball(x: number, y: number, z: number, radius: number, color: string, stretch: [number, number, number] = [1, 1, 1], turn: Turn = {}) {
    this.shape(new THREE.IcosahedronGeometry(radius, 1).scale(...stretch), x, y, z, color, turn);
  }

  /** A wall that fills the space under a pitched roof; the ridge runs along the width. */
  gable(x: number, y: number, z: number, width: number, depth: number, rise: number, color: string) {
    const [w, d] = [width / 2, depth / 2];
    const p = [[-w, 0, d], [w, 0, d], [w, 0, -d], [-w, 0, -d], [-w, rise, 0], [w, rise, 0]];
    const faces = [[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [1, 2, 5], [3, 0, 4]];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(faces.flat().flatMap((i) => p[i]), 3));
    this.shape(geometry, x, y, z, color);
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
      this.shape(flag, 0, 0, 0, colors[i % colors.length]);
      const string = new THREE.BufferGeometry().setFromPoints([p, q, q.clone().setY(q.y + 0.03), p, q.clone().setY(q.y + 0.03), p.clone().setY(p.y + 0.03)]);
      this.shape(string, 0, 0, 0, "#f4ecdc");
    }
  }

  /** Any other geometry. */
  shape(geometry: THREE.BufferGeometry, x: number, y: number, z: number, color: string, turn: Turn = {}) {
    let part = geometry.index ? geometry.toNonIndexed() : geometry;
    part.deleteAttribute("uv");
    part.deleteAttribute("normal");
    part.rotateX(turn.pitch || 0).rotateZ(turn.roll || 0).rotateY(turn.yaw || 0).translate(x, y, z);
    part.rotateY(this.yaw).translate(this.origin.x, this.origin.y, this.origin.z);
    part.computeVertexNormals();
    // No two planks are quite the same, and everything is a little darker near the ground
    part.computeBoundingBox();
    const { min, max } = part.boundingBox!;
    const tint = new THREE.Color(color).multiplyScalar(turn.glows ? 1 : 0.94 + this.random() * 0.12);
    const count = part.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let v = 0; v < count; v++) {
      const up = max.y - min.y < 0.3 ? 1 : (part.getAttribute("position").getY(v) - min.y) / (max.y - min.y);
      const shade = turn.glows ? 1 : 0.86 + 0.14 * up;
      colors.set([tint.r * shade, tint.g * shade, tint.b * shade], v * 3);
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
      if (!parts.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(parts), material);
      mesh.castShadow = material === materials.plain;
      mesh.receiveShadow = true;
      group.add(mesh);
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
  plain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
  glow: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, emissive: "#ffb95e", emissiveIntensity: 0, side: THREE.DoubleSide }),
});
