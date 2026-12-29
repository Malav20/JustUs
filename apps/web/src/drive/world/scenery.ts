// Draws the place: land, roads, kerbs, rails, cones and trees.

import * as THREE from "three";
import { CONE, type LandBodies, type LandShapes } from "../physics/land.ts";
import type { PhysicsWorld } from "../physics/world.ts";
import type { Ground } from "../rules/ground.ts";
import { gravelShape, type Shape } from "../rules/shapes.ts";
import { GRASS_PAINT, GRAVEL_PAINT, KERB_PAINT, PAD_PAINT, groundMaterial, roadPaint, withLine, type GroundSet } from "./ground-look";
import { Grass, type GrassQuality } from "./grass";
import type { LandLight, LandPictures } from "./land-light";
import { Forest, type ForestQuality, type TreeModels } from "./forest";
import { Props, type PropModels, type PropQuality } from "./props";

function toGeometry({ positions, index, place, normals }: Shape): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  if (place) geometry.setAttribute("place", new THREE.BufferAttribute(place, 3));
  if (normals) geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  else geometry.computeVertexNormals();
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

export interface SceneryQuality { forest: ForestQuality; props: PropQuality; grass: GrassQuality; shadowReach: number }

export class Scenery {
  private readonly things: { dispose(): void }[] = [];
  private readonly meshes: THREE.Object3D[] = [];
  private readonly cones: THREE.InstancedMesh;
  private readonly forest: Forest;
  private readonly props: Props;
  private readonly grass: Grass | null;
  private readonly matrix = new THREE.Matrix4();

  constructor(scene: THREE.Scene, ground: Ground, shapes: LandShapes, pictures: GroundSet, landPictures: LandPictures, trees: TreeModels, props: PropModels, private readonly bodies: LandBodies, private readonly physics: PhysicsWorld, quality: SceneryQuality) {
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

    const light: LandLight = { pictures: landPictures, reach: ground.place.reach, shadowReach: quality.forest.shadows > 0 ? quality.shadowReach : 0.1 };
    const grass = keep(groundMaterial({ light, pictures: pictures.grass, size: 3.2, bumps: 0.9, shine: 0.35, paint: GRASS_PAINT }));
    for (const shape of shapes.land) add(toGeometry(shape), grass);
    const runOff = keep(groundMaterial({ light, pictures: pictures.grass, size: 3.2, bumps: 0.9, shine: 0.35, paint: GRASS_PAINT }, 0.8));
    for (const shape of shapes.runOffs) add(toGeometry(shape), runOff);

    const gravel = keep(groundMaterial({ light, pictures: pictures.gravel, size: 2.2, bumps: 1.1, paint: GRAVEL_PAINT, hasPlace: true }, 1.9));
    for (const road of ground.roads) for (const side of [0, 1] as const) {
      const shape = gravelShape(ground, road, side);
      if (shape.index.length) add(toGeometry(shape), gravel, 1);
    }

    const tarmac = keep(groundMaterial({ light, pictures: pictures.asphalt, size: 2.6, bumps: 0.55, paint: PAD_PAINT }, 2));
    for (const pad of ground.place.pads) {
      const geometry = new THREE.PlaneGeometry(pad.wide, pad.deep, 8, 8).rotateX(-Math.PI / 2).translate(pad.x, pad.y + 0.005, pad.z);
      add(geometry, tarmac, 2);
    }

    const start = ground.place.things?.find(({ model }) => model === "gantry");
    const track = keep(withLine(groundMaterial({ light, pictures: pictures.asphalt, size: 2.6, bumps: 0.16, paint: roadPaint(true, start ? ground.roads[0].find(start.x, start.z)?.along : undefined), hasPlace: true }, 3)));
    const street = keep(groundMaterial({ light, pictures: pictures.asphalt, size: 2.6, bumps: 0.55, paint: roadPaint(false), hasPlace: true }, 2));
    shapes.roads.forEach((shape, r) => {
      const road = ground.roads[r], geometry = toGeometry(shape);
      if (road.kind === "track") {
        const { place } = geometry.attributes, line = new Float32Array(place.count);
        for (let i = 0; i < place.count; i++) line[i] = road.lineAt(place.getX(i));
        geometry.setAttribute("line", new THREE.BufferAttribute(line, 1));
      }
      add(geometry, road.kind === "track" ? track : street, 3);
    });
    const kerb = keep(groundMaterial({ light, pictures: pictures.concrete, size: 2, bumps: 0.4, paint: KERB_PAINT, hasPlace: true }, 3));
    for (const shape of shapes.kerbs) if (shape.index.length) add(toGeometry(shape), kerb, 4);

    // ── cones ────────────────────────────────────────────────────────────────
    const coneShape = coneGeometry();
    this.cones = new THREE.InstancedMesh(coneShape, keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })), bodies.cones.length);
    this.cones.castShadow = this.cones.receiveShadow = true;
    this.cones.frustumCulled = false;
    this.meshes.push(this.cones);
    this.things.push(coneShape, this.cones);

    this.forest = new Forest(trees, shapes.trees, quality.forest);
    this.props = new Props(props, shapes.things, quality.props);
    this.grass = landPictures.grass && quality.grass.length ? new Grass(ground, light, quality.grass) : null;
    scene.add(this.cones, this.forest.group, this.props.group);
    if (this.grass) scene.add(this.grass.group);
  }

  update(dt: number, camera: THREE.Camera) {
    this.forest.update(dt, camera);
    this.props.update(camera, dt);
    this.grass?.update(dt);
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

  /** For a view from the car, that its paint mirrors. */
  readyForMirror(camera: THREE.Camera | null) {
    this.forest.showPhotos(!!camera);
    if (this.grass) this.grass.group.visible = !camera;
    if (camera) this.props.update(camera);
  }

  dispose() {
    this.meshes.forEach((mesh) => mesh.removeFromParent());
    this.forest.dispose();
    this.props.dispose();
    this.grass?.dispose();
    this.things.forEach((thing) => thing.dispose());
  }
}
