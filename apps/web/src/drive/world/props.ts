// Draws what stands along the track: only what is in view, near things in full and far ones simply.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mixPicture, patched } from "../car/looks";
import type { Thing } from "../rules/trackside.ts";

const FOLDER = "/drive/track";
type Level = "near" | "far";

export interface PropModels {
  shapes: Map<string, { kind: string; geometry: THREE.BufferGeometry }[]>;
  scale: number;
  about: Record<string, { reach: number }>;
  pictures: Map<string, THREE.Texture>;
}

export async function loadProps(isRich: boolean, sharpness: number): Promise<PropModels> {
  const pictures: PropModels["pictures"] = new Map(), loader = new THREE.TextureLoader();
  const load = async (name: string, isColor: boolean, file = name) => {
    const picture = await loader.loadAsync(`${FOLDER}/${file}.webp`);
    picture.flipY = false;
    picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
    picture.anisotropy = sharpness;
    picture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    pictures.set(name, picture);
  };
  const [{ scene }] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${FOLDER}/track.glb`),
    load("signs", true, isRich ? "signs" : "signs-small"), load("concrete", true), load("sheet", true), load("fence", true),
    ...(isRich ? [load("concrete-slope", false), load("sheet-slope", false)] : []),
  ]);
  const shapes: PropModels["shapes"] = new Map();
  let scale = 1;
  scene.traverse((thing) => {
    if (!(thing instanceof THREE.Mesh)) return;
    const [model, level, kind] = (thing.userData.name as string).split("/"), key = `${model}/${level}`;
    if (!shapes.has(key)) shapes.set(key, []);
    shapes.get(key)!.push({ kind, geometry: thing.geometry });
    scale = thing.scale.x;
  });
  return { shapes, scale, about: scene.userData.about, pictures };
}

export function disposeProps({ shapes, pictures }: PropModels) {
  shapes.forEach((list) => list.forEach(({ geometry }) => geometry.dispose()));
  pictures.forEach((picture) => picture.dispose());
}

/** near: metres up to where things of ordinary size are drawn in full. Large ones stay longer. */
export interface PropQuality { near: number; far: number; hasShadows: boolean }

interface Batch {
  spots: { matrix: Float32Array; sphere: THREE.Sphere }[];
  near: THREE.InstancedMesh[];
  far: THREE.InstancedMesh[];
  /** The far models also throw the shadows of the near ones, which come after them in the list. */
  count: { far: number; all: number };
  nearTo: number;
  farTo: number;
}

export class Props {
  readonly group = new THREE.Group();
  private readonly things: { dispose(): void }[] = [];
  private readonly batches: Batch[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly time = { value: 0 };

  constructor({ shapes, scale, about, pictures }: PropModels, things: Thing[], quality: PropQuality) {
    const mix = mixPicture(), looks = new Map<string, THREE.Material>();
    const plain = { vertexColors: true } as const;
    const make = (kind: string): THREE.Material => {
      const map = pictures.get(kind) ?? null, normalMap = pictures.get(`${kind}-slope`) ?? null;
      if (kind === "fence") return new THREE.MeshStandardMaterial({ map, roughness: 0.45, metalness: 0.5, transparent: true, depthWrite: false });
      if (kind === "cloth") return this.waving(new THREE.MeshStandardMaterial({ ...plain, map: pictures.get("signs") ?? null, roughness: 0.8, side: THREE.DoubleSide }), scale);
      if (kind === "screen") {
        const picture = pictures.get("signs") ?? null;
        return new THREE.MeshStandardMaterial({ map: picture, color: 0x222222, emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: 1.5, roughness: 0.3 });
      }
      if (kind === "signs") return patched(new THREE.MeshStandardMaterial({ ...plain, map, roughness: 0.42 }), "world picture", () => {});
      if (kind === "concrete") return patched(new THREE.MeshStandardMaterial({ ...plain, map, normalMap, roughness: 0.85 }), "world picture", () => {});
      if (kind === "sheet") return patched(new THREE.MeshStandardMaterial({ ...plain, map, normalMap, roughness: 0.45, metalness: 0.55 }), "world picture", () => {});
      return patched(new THREE.MeshStandardMaterial({ ...plain, roughness: 1, metalness: 1, roughnessMap: mix, metalnessMap: mix }), "world trim", () => {});
    };
    const look = (kind: string) => { if (!looks.has(kind)) looks.set(kind, make(kind)); return looks.get(kind)!; };
    const byModel = new Map<string, Thing[]>();
    for (const thing of things) byModel.set(thing.model, [...(byModel.get(thing.model) ?? []), thing]);
    const turn = new THREE.Quaternion(), way = new THREE.Euler(0, 0, 0, "YXZ"), at = new THREE.Vector3(), size = new THREE.Vector3();
    for (const [model, list] of byModel) {
      const { reach } = about[model];
      const spots = list.map(({ x, y, z, heading, climb = 0, long = 1 }) => {
        this.matrix.compose(at.set(x, y, z), turn.setFromEuler(way.set(-climb, heading, 0)), size.set(scale, scale, scale * long));
        return { matrix: new Float32Array(this.matrix.elements), sphere: new THREE.Sphere(at.clone(), reach) };
      });
      const count = { far: 0, all: 0 };
      const meshes = (level: Level) => (shapes.get(`${model}/${level}`) ?? []).map(({ kind, geometry }) => {
        const mesh = new THREE.InstancedMesh(geometry, look(kind), spots.length);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = quality.hasShadows && kind !== "fence" && level === "far" && !model.startsWith("crowd");
        if (mesh.castShadow) {
          mesh.onBeforeShadow = () => { mesh.count = count.all; };
          mesh.onAfterShadow = () => { mesh.count = count.far; };
        }
        mesh.receiveShadow = true;
        mesh.count = 0;
        this.group.add(mesh);
        this.things.push(mesh);
        return mesh;
      });
      // A crowd is large, but made of small things: it doesn't need the fine model from as far away
      this.batches.push({ spots, near: meshes("near"), far: meshes("far"), count, nearTo: model.startsWith("crowd") ? Math.max(0, quality.near - 18) : quality.near > 0 ? quality.near + reach * 3 : 0, farTo: quality.far * Math.min(1.6, 0.35 + reach / 8) });
    }
    this.things.push(mix, ...looks.values());
  }

  /** Flags in the wind: still at the pole, and more the further away from it. */
  private waving<T extends THREE.Material>(material: T, scale: number): T {
    return patched(material, "world cloth", (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace("#include <begin_vertex>", /* glsl */ `
        #include <begin_vertex>
        float out0 = position.x * ${scale.toFixed(3)}, phase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.4;
        float wave = sin(uTime * 7.0 - out0 * 3.1 + phase) * 0.6 + sin(uTime * 4.3 - out0 * 1.7 + position.y * ${(scale * 1.3).toFixed(3)} + phase * 2.0) * 0.4;
        transformed.z += wave * out0 * ${(0.13 / scale).toFixed(5)};
        transformed.y -= out0 * out0 * ${(0.035 / scale).toFixed(5)};
        vNormal = normalize(normalMatrix * mat3(instanceMatrix) * vec3(-cos(uTime * 7.0 - out0 * 3.1 + phase) * 0.45, 0.0, 1.0));`);
    });
  }

  update(camera: THREE.Camera, dt = 0) {
    this.time.value += dt;
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const eye = camera.position;
    for (const { spots, near, far, count, nearTo, farTo } of this.batches) {
      let n = 0, f = 0;
      const close: Float32Array[] = [];
      for (const { matrix, sphere } of spots) {
        const away = sphere.center.distanceTo(eye) - sphere.radius;
        // What is close by may throw a shadow into the picture
        if (away > farTo || (away > 25 && !this.frustum.intersectsSphere(sphere))) continue;
        if (away < nearTo) { for (const { instanceMatrix } of near) instanceMatrix.array.set(matrix, n * 16); n++; close.push(matrix); }
        else { for (const { instanceMatrix } of far) instanceMatrix.array.set(matrix, f * 16); f++; }
      }
      count.far = f;
      count.all = f;
      for (const matrix of close) { for (const { instanceMatrix } of far) instanceMatrix.array.set(matrix, count.all * 16); count.all++; }
      for (const [list, shown, used] of [[near, n, n], [far, f, count.all]] as const) for (const mesh of list) {
        mesh.count = shown;
        mesh.visible = used > 0;
        if (!used) continue;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, used * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.things.forEach((thing) => thing.dispose());
  }
}
