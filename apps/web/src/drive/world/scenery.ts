// Draws the place: land, roads, kerbs, rails, cones and trees.

import * as THREE from "three";
import { CONE, RAIL_HIGH, type LandBodies, type LandShapes } from "../physics/land.ts";
import type { PhysicsWorld } from "../physics/world.ts";
import type { Ground } from "../rules/ground.ts";
import { gravelShape, type RailPost, type Shape } from "../rules/shapes.ts";
import { GRASS_PAINT, GRAVEL_PAINT, KERB_PAINT, PAD_PAINT, groundMaterial, roadPaint, withLine, type GroundSet } from "./ground-look";
import { Trees } from "./trees";

function toGeometry({ positions, index, place }: Shape): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  if (place) geometry.setAttribute("place", new THREE.BufferAttribute(place, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The rail as it stands beside real tracks: a band of steel with two waves in it. */
function railGeometry(line: RailPost[]): THREE.BufferGeometry {
  const profile = [[0, -0.31], [0.05, -0.27], [0.08, -0.2], [0.05, -0.12], [0, -0.05], [0, 0.05], [0.05, 0.12], [0.08, 0.2], [0.05, 0.27], [0, 0.31]];
  const positions: number[] = [], index: number[] = [];
  line.forEach(({ x, y, z, heading }, i) => {
    // The waves look to both sides, so that it is right from the road and from behind
    for (const [out, up] of profile) positions.push(x - Math.cos(heading) * (out - 0.04), y + RAIL_HIGH - 0.33 + up, z + Math.sin(heading) * (out - 0.04));
    if (!i) return;
    const n = profile.length, a = (i - 1) * n, b = i * n;
    for (let k = 0; k < n - 1; k++) index.push(a + k, a + k + 1, b + k + 1, a + k, b + k + 1, b + k);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function coneGeometry(): THREE.BufferGeometry {
  const points = [[0, 0.25], [0.022, 0.25], [0.03, 0.22], [0.055, 0.1], [0.082, 0], [0.108, -0.12], [0.13, -0.222], [0.17, -0.225], [0.172, -0.25], [0, -0.25]].map(([x, y]) => new THREE.Vector2(x, y)).reverse();
  const geometry = new THREE.LatheGeometry(points, 24);
  const { position } = geometry.attributes, colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i), isWhite = y > -0.01 && y < 0.11;
    colors.set(isWhite ? [0.8, 0.8, 0.78] : [0.85, 0.13, 0.02], i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export interface SceneryQuality { trees: number; hasTreeShadows: boolean }

export class Scenery {
  private readonly things: { dispose(): void }[] = [];
  private readonly meshes: THREE.Object3D[] = [];
  private readonly cones: THREE.InstancedMesh;
  private readonly trees: Trees;
  private readonly matrix = new THREE.Matrix4();

  constructor(scene: THREE.Scene, ground: Ground, shapes: LandShapes, pictures: GroundSet, private readonly bodies: LandBodies, private readonly physics: PhysicsWorld, quality: SceneryQuality) {
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, order = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      mesh.matrixAutoUpdate = false;
      this.meshes.push(mesh);
      this.things.push(geometry);
      scene.add(mesh);
      return mesh;
    };
    const keep = <T extends THREE.Material>(material: T): T => { this.things.push(material); return material; };

    const grass = keep(groundMaterial({ pictures: pictures.grass, size: 3.2, bumps: 0.9, paint: GRASS_PAINT }));
    // Normals over the seams of the tiles come from the land itself, or the seams would show
    for (const shape of shapes.land) {
      const geometry = toGeometry(shape), { position, normal } = geometry.attributes, up = new THREE.Vector3();
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), z = position.getZ(i);
        up.set(ground.heightAt(x - 2, z) - ground.heightAt(x + 2, z), 4, ground.heightAt(x, z - 2) - ground.heightAt(x, z + 2)).normalize();
        normal.setXYZ(i, up.x, up.y, up.z);
      }
      add(geometry, grass);
    }

    const gravel = keep(groundMaterial({ pictures: pictures.gravel, size: 2.2, bumps: 1.1, paint: GRAVEL_PAINT, hasPlace: true }, 1));
    for (const road of ground.roads) for (const side of [0, 1] as const) {
      const shape = gravelShape(ground, road, side);
      if (shape.index.length) add(toGeometry(shape), gravel, 1);
    }

    const tarmac = keep(groundMaterial({ pictures: pictures.asphalt, size: 2.6, bumps: 0.55, paint: PAD_PAINT }, 2));
    for (const pad of ground.place.pads) {
      const geometry = new THREE.PlaneGeometry(pad.wide, pad.deep, 8, 8).rotateX(-Math.PI / 2).translate(pad.x, pad.y + 0.005, pad.z);
      add(geometry, tarmac, 2);
    }

    const track = keep(withLine(groundMaterial({ pictures: pictures.asphalt, size: 2.6, bumps: 0.55, paint: roadPaint(true), hasPlace: true }, 3)));
    const street = keep(groundMaterial({ pictures: pictures.asphalt, size: 2.6, bumps: 0.55, paint: roadPaint(false), hasPlace: true }, 2));
    shapes.roads.forEach((shape, r) => {
      const road = ground.roads[r], geometry = toGeometry(shape);
      if (road.kind === "track") {
        const { place } = geometry.attributes, line = new Float32Array(place.count);
        for (let i = 0; i < place.count; i++) line[i] = road.lineAt(place.getX(i));
        geometry.setAttribute("line", new THREE.BufferAttribute(line, 1));
      }
      add(geometry, road.kind === "track" ? track : street, 3);
    });
    const kerb = keep(groundMaterial({ pictures: pictures.concrete, size: 2, bumps: 0.4, paint: KERB_PAINT, hasPlace: true }, 3));
    for (const shape of shapes.kerbs) if (shape.index.length) add(toGeometry(shape), kerb, 4);

    // ── rails ────────────────────────────────────────────────────────────────
    const steel = keep(new THREE.MeshStandardMaterial({ color: 0x9a9fa3, metalness: 0.85, roughness: 0.42, side: THREE.DoubleSide }));
    const posts = shapes.rails.flat();
    for (const line of shapes.rails) add(railGeometry(line), steel).castShadow = true;
    const postShape = new THREE.BoxGeometry(0.07, RAIL_HIGH + 0.3, 0.12);
    const postMesh = new THREE.InstancedMesh(postShape, steel, posts.length);
    posts.forEach(({ x, y, z, heading }, i) => postMesh.setMatrixAt(i, this.matrix.makeRotationY(heading).setPosition(x, y + RAIL_HIGH / 2 - 0.17, z)));
    postMesh.computeBoundingSphere();
    postMesh.castShadow = postMesh.receiveShadow = true;
    this.meshes.push(postMesh);
    this.things.push(postShape, postMesh);

    // ── cones ────────────────────────────────────────────────────────────────
    const coneShape = coneGeometry();
    this.cones = new THREE.InstancedMesh(coneShape, keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })), bodies.cones.length);
    this.cones.castShadow = this.cones.receiveShadow = true;
    this.cones.frustumCulled = false;
    this.meshes.push(this.cones);
    this.things.push(coneShape, this.cones);

    this.trees = new Trees(ground, quality.trees);
    scene.add(postMesh, this.cones, this.trees.group);
    this.update();
  }

  update() {
    const { physics, bodies, cones, matrix } = this;
    const at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(1, CONE.high / 0.5, 1);
    bodies.cones.forEach(({ id }, i) => {
      const p = physics.bodies.GetPosition(id);
      at.set(p.GetX(), p.GetY(), p.GetZ());
      const r = physics.bodies.GetRotation(id);
      turn.set(r.GetX(), r.GetY(), r.GetZ(), r.GetW());
      cones.setMatrixAt(i, matrix.compose(at, turn, size));
    });
    cones.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.meshes.forEach((mesh) => mesh.removeFromParent());
    this.trees.dispose();
    this.things.forEach((thing) => thing.dispose());
  }
}
