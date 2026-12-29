// Draws the place: land, roads, kerbs, rails, cones and trees.

import * as THREE from "three";
import { CONE, type LandBodies, type LandShapes } from "../physics/land.ts";
import type { PhysicsWorld } from "../physics/world.ts";
import type { Ground } from "../rules/ground.ts";
import { gravelShape, type Shape } from "../rules/shapes.ts";
import { cityGround, tunnelLook } from "./city-ground";
import type { CityPictures } from "./city-look";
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

/** The part of a shape that lies on one of the pieces of land: those whose first corner is there. */
function partOn(shape: Shape, isHere: (x: number, z: number) => boolean): Shape | null {
  const { positions, index } = shape, own: number[] = [];
  for (let i = 0; i < index.length; i += 3) if (isHere(positions[index[i] * 3], positions[index[i] * 3 + 2])) own.push(index[i], index[i + 1], index[i + 2]);
  return own.length === index.length ? shape : own.length ? { ...shape, index: new Uint32Array(own) } : null;
}

function signPicture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas"), wide = canvas.width = 1024, high = canvas.height = 184, pen = canvas.getContext("2d")!;
  pen.fillStyle = "#0d4a2c";
  pen.fillRect(0, 0, wide, high);
  pen.strokeStyle = pen.fillStyle = "#eef2ee";
  pen.lineWidth = 7;
  pen.strokeRect(12, 12, wide - 24, high - 24);
  pen.font = "700 104px Arial, sans-serif";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillText(text, wide / 2, high / 2 + 6);
  const picture = new THREE.CanvasTexture(canvas);
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.anisotropy = 4;
  return picture;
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
  /** Seconds, for the traffic lights: about the same on both devices. */
  private readonly clock = { value: 0 };

  constructor(scene: THREE.Scene, ground: Ground, shapes: LandShapes, pictures: GroundSet, landPictures: LandPictures[], trees: TreeModels, props: PropModels, cityPictures: CityPictures, private readonly bodies: LandBodies, private readonly physics: PhysicsWorld, quality: SceneryQuality) {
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
    const keep = <T extends { dispose(): void }>(material: T): T => { this.things.push(material); return material; };

    const { lands } = ground.place, shadowReach = quality.forest.shadows > 0 ? quality.shadowReach : 0.1;
    const lights = lands.map(({ x, z, reach }, i): LandLight => ({ pictures: landPictures[i], x, z, reach, shadowReach })), [light] = lights;
    /** Draws a shape in parts, each with the light of its own piece of land. */
    const lay = (shape: Shape, look: (light: LandLight) => THREE.Material, order = 0, dress = toGeometry) => lands.forEach(({ x, z, reach }, i) => {
      const isIn = (px: number, pz: number) => Math.abs(px - x) <= reach && Math.abs(pz - z) <= reach;
      const part = lands.length > 1 ? partOn(shape, (px, pz) => (i ? !(Math.abs(px - lands[0].x) <= lands[0].reach && Math.abs(pz - lands[0].z) <= lands[0].reach) && isIn(px, pz) : isIn(px, pz))) : shape;
      if (part?.index.length) add(dress(part), look(lights[i]), order);
    });
    const perLand = (make: (light: LandLight) => THREE.Material) => { const made = new Map<LandLight, THREE.Material>(); return (one: LandLight) => { if (!made.has(one)) made.set(one, keep(make(one))); return made.get(one)!; }; };
    const grass = perLand((light) => groundMaterial({ light, pictures: pictures.grass, size: 3.2, bumps: 0.9, shine: 0.35, paint: GRASS_PAINT }));
    shapes.lands.forEach((tiles, i) => tiles.forEach((shape) => add(toGeometry(shape), grass(lights[i]))));
    const runOff = perLand((light) => groundMaterial({ light, pictures: pictures.grass, size: 3.2, bumps: 0.9, shine: 0.35, paint: GRASS_PAINT }, 0.8));
    for (const shape of shapes.runOffs) lay(shape, runOff);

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
    const streets = new Map(ground.roads.map((road) => [road, perLand((light) => groundMaterial({ light, pictures: pictures.asphalt, size: 2.6, bumps: 0.55, paint: roadPaint(false), hasPlace: true, tunnel: road.tunnel }, 2))]));
    shapes.roads.forEach((shape, r) => {
      const road = ground.roads[r];
      if (road.kind !== "track") return lay(shape, streets.get(road)!, 3);
      const geometry = toGeometry(shape);
      {
        const { place } = geometry.attributes, line = new Float32Array(place.count);
        for (let i = 0; i < place.count; i++) line[i] = road.lineAt(place.getX(i));
        geometry.setAttribute("line", new THREE.BufferAttribute(line, 1));
      }
      add(geometry, track, 3);
    });
    const kerb = keep(groundMaterial({ light, pictures: pictures.concrete, size: 2, bumps: 0.4, paint: KERB_PAINT, hasPlace: true }, 3));
    for (const shape of shapes.kerbs) if (shape.index.length) add(toGeometry(shape), kerb, 4);

    // ── the city, and the tunnel to it ───────────────────────────────────────
    const cityLight = lights[1] ?? light;
    if (shapes.city && ground.city) for (const { shape, street, look, order } of cityGround(shapes.city, ground.city, pictures, cityLight)) {
      const geometry = toGeometry(shape);
      if (street) geometry.setAttribute("street", new THREE.BufferAttribute(street, 2));
      add(geometry, keep(look), order);
    }
    for (const shape of shapes.tubes) add(toGeometry(shape), keep(tunnelLook(pictures.concrete))).castShadow = true;

    // Where a tunnel leads to, over its two mouths
    shapes.things.filter(({ model }) => model === "portal").forEach(({ x, y, z, heading }, i) => {
      const picture = keep(signPicture(i % 2 ? "CIRCUIT" : "CITY CENTRE"));
      const sign = add(keep(new THREE.PlaneGeometry(5.1, 0.92)), keep(new THREE.MeshStandardMaterial({ map: picture, roughness: 0.45 })));
      sign.position.set(x + Math.sin(heading) * 0.17, y + 8.4, z + Math.cos(heading) * 0.17);
      sign.rotation.y = heading;
      sign.updateMatrix();
    });

    // ── cones ────────────────────────────────────────────────────────────────
    const coneShape = coneGeometry();
    this.cones = new THREE.InstancedMesh(coneShape, keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })), bodies.cones.length);
    this.cones.castShadow = this.cones.receiveShadow = true;
    this.cones.frustumCulled = false;
    this.meshes.push(this.cones);
    this.things.push(coneShape, this.cones);

    this.forest = new Forest(trees, shapes.trees, quality.forest);
    this.props = new Props(props, shapes.things, quality.props, { pictures: cityPictures, light: { land: cityLight, y: ground.city?.plan.y ?? 0, clock: this.clock } });
    this.grass = landPictures[0].grass && quality.grass.length ? new Grass(ground, light, quality.grass) : null;
    scene.add(this.cones, this.forest.group, this.props.group);
    if (this.grass) scene.add(this.grass.group);
  }

  update(dt: number, camera: THREE.Camera) {
    this.forest.update(dt, camera);
    this.clock.value = (Date.now() / 1000) % 3000;
    this.moveLoose(camera);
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

  /** What a car has knocked over moves in the picture too, and stands up again when nobody sees it. */
  private moveLoose(camera: THREE.Camera) {
    const { physics, bodies, props } = this, now = performance.now() / 1000;
    const at = new THREE.Vector3(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const it of bodies.loose) {
      if (!physics.bodies.IsActive(it.id)) continue;
      const p = physics.bodies.GetPosition(it.id);
      at.set(p.GetX(), p.GetY(), p.GetZ());
      const r = physics.bodies.GetRotation(it.id);
      turn.set(r.GetX(), r.GetY(), r.GetZ(), r.GetW());
      // The body turns about its middle, the model stands on its foot
      props.move(it.thing, at.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(turn), -it.high / 2), turn);
      it.moved = now;
    }
    for (const { thing, start: { x, y, z }, heading, high } of bodies.mend(now, [camera.position])) props.move(thing, at.set(x, y - high / 2, z), turn.setFromAxisAngle(up, heading));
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
