// Draws what stands along the track: only what is in view, near things in full and far ones simply.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mixPicture, patched } from "../car/looks";
import type { Thing } from "../rules/trackside.ts";
import { NOISE } from "./ground-look";
import { rockLook, type WildPictures } from "./shore-look";
import { TINTED, cityLook, isCityKind, streetLight, type CityLight, type CityPictures } from "./city-look";

const FOLDER = "/drive/track", CITY = "/drive/city/city.glb", NORTH = "/drive/wild/wild.glb";
type Level = "near" | "far";
type Zone = "plain" | "city" | number;

export interface PropModels {
  shapes: Map<string, { kind: string; geometry: THREE.BufferGeometry }[]>;
  about: Record<string, { reach: number; scale: number; isWild?: boolean }>;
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
  const [{ scene }, city, north] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${FOLDER}/track.glb`), new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(CITY), new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(NORTH),
    load("signs", true, isRich ? "signs" : "signs-small"), load("concrete", true), load("sheet", true), load("fence", true),
    ...(isRich ? [load("concrete-slope", false), load("sheet-slope", false)] : []),
  ]);
  const shapes: PropModels["shapes"] = new Map();
  const about: PropModels["about"] = {};
  for (const file of [scene, city.scene, north.scene]) file.traverse((thing) => {
    if (!(thing instanceof THREE.Mesh)) return;
    const [model, level, kind] = (thing.userData.name as string).split("/"), key = `${model}/${level}`;
    if (!shapes.has(key)) shapes.set(key, []);
    shapes.get(key)!.push({ kind, geometry: thing.geometry });
    about[model] = { reach: file.userData.about[model].reach, scale: thing.scale.x, isWild: file === north.scene };
  });
  return { shapes, about, pictures };
}

export function disposeProps({ shapes, pictures }: PropModels) {
  shapes.forEach((list) => list.forEach(({ geometry }) => geometry.dispose()));
  pictures.forEach((picture) => picture.dispose());
}

/** near: metres up to where things of ordinary size are drawn in full. Large ones stay longer. */
/** shadows: metres up to where there are any, or 0. */
export interface PropQuality { near: number; far: number; shadows: number }

interface Spot { matrix: Float32Array; sphere: THREE.Sphere; tint: THREE.Color | null; size: THREE.Vector3 }

interface Batch {
  spots: Spot[];
  near: THREE.InstancedMesh[];
  far: THREE.InstancedMesh[];
  /** Far models again, which only throw shadows. */
  shades: THREE.InstancedMesh[];
  count: { shades: number };
  nearTo: number;
  farTo: number;
  /** Metres away up to where it throws a shadow, and up to where it does even from behind you, as tall houses do. */
  shadowTo: number;
  shadowBehind: number;
}

export class Props {
  readonly group = new THREE.Group();
  private readonly things: { dispose(): void }[] = [];
  private readonly batches: Batch[] = [];
  /** In the order of the things. */
  private readonly spots: Spot[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly time = { value: 0 };

  constructor({ shapes, about, pictures }: PropModels, things: Thing[], quality: PropQuality, city: { pictures: CityPictures; light: CityLight; wild: WildPictures; /** For each piece of land, and which one a place is on. */ wildLights: CityLight[]; landOf(x: number, z: number): number }) {
    const mix = mixPicture(), looks = new Map<string, THREE.Material>();
    const plain = { vertexColors: true } as const;
    /** Whose light it gets: nobody's, that of the city, or that of one of the pieces of land in the north. */
    const lightOf = (zone: Zone) => (typeof zone === "number" ? city.wildLights[zone] : zone === "city" ? city.light : null);
    const make = (kind: string, zone: Zone): THREE.Material => {
      const light = lightOf(zone);
      if (isCityKind(kind)) return cityLook(kind, city.pictures, light ?? city.light);
      if (kind === "rock") return rockLook(city.wild, light ?? city.light, NOISE);
      const inStreet = (shader: Parameters<typeof streetLight>[0]) => { if (light) streetLight(shader, light); }, key = light ? " city" : "";
      const map = pictures.get(kind) ?? null, normalMap = pictures.get(`${kind}-slope`) ?? null;
      if (kind === "fence") return new THREE.MeshStandardMaterial({ map, roughness: 0.45, metalness: 0.5, transparent: true, depthWrite: false });
      if (kind === "cloth") return this.waving(new THREE.MeshStandardMaterial({ ...plain, map: pictures.get("signs") ?? null, roughness: 0.8, side: THREE.DoubleSide }), about.flag0.scale);
      if (kind === "screen") {
        const picture = pictures.get("signs") ?? null;
        return new THREE.MeshStandardMaterial({ map: picture, color: 0x222222, emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: 1.5, roughness: 0.3 });
      }
      if (kind === "signs") return patched(new THREE.MeshStandardMaterial({ ...plain, map, roughness: 0.42 }), "world picture", () => {});
      if (kind === "concrete") return patched(new THREE.MeshStandardMaterial({ ...plain, map, normalMap, roughness: 0.85 }), `world picture${key}`, inStreet);
      if (kind === "sheet") return patched(new THREE.MeshStandardMaterial({ ...plain, map, normalMap, roughness: 0.45, metalness: 0.55 }), "world picture", () => {});
      return patched(new THREE.MeshStandardMaterial({ ...plain, roughness: 1, metalness: 1, roughnessMap: mix, metalnessMap: mix }), `world trim${key}`, inStreet);
    };
    const look = (kind: string, zone: Zone) => { const key = `${kind} ${zone}`; if (!looks.has(key)) {
      const made = make(kind, zone), programKey = made.customProgramCacheKey;
      // The height of the ground is written into the shader
      if (typeof zone === "number") made.customProgramCacheKey = () => `${programKey.call(made)} ${zone}`;
      // With their far sides alone, light would leak in along the foot of the houses
      if (zone !== "plain") made.shadowSide = THREE.DoubleSide;
      looks.set(key, made);
    } return looks.get(key)!; };
    const byModel = new Map<string, Thing[]>();
    for (const thing of things) {
      const key = about[thing.model].isWild ? `${thing.model} ${city.landOf(thing.x, thing.z)}` : thing.model;
      if (!byModel.has(key)) byModel.set(key, []);
      byModel.get(key)!.push(thing);
    }
    const spotOf = new Map<Thing, Spot>();
    const turn = new THREE.Quaternion(), way = new THREE.Euler(0, 0, 0, "YXZ"), at = new THREE.Vector3(), size = new THREE.Vector3();
    for (const list of byModel.values()) {
      const { model } = list[0], { scale, isWild } = about[model], zone: Zone = isWild ? city.landOf(list[0].x, list[0].z) : scale !== about.flag0.scale || list[0].loose ? "city" : "plain", isInCity = zone === "city";
      const larger = ({ long = 1, wide = 1 }: Thing) => Math.max(1, long, wide), reach = about[model].reach * (isWild ? Math.max(...list.map(larger)) : 1), isHouse = reach > 14 && !!list[0].tint && !isWild;
      const spots = list.map((thing) => {
        const { x, y, z, heading, climb = 0, long = 1, wide = 1, tint } = thing;
        this.matrix.compose(at.set(x, y, z), turn.setFromEuler(way.set(-climb, heading, 0)), size.set(scale * wide, scale, scale * long));
        const color = tint ? new THREE.Color(tint) : null;
        // The shader takes the square of it
        if (color) color.setRGB(Math.sqrt(color.r), Math.sqrt(color.g), Math.sqrt(color.b));
        const spot: Spot = { matrix: new Float32Array(this.matrix.elements), sphere: new THREE.Sphere(at.clone(), about[model].reach * (isWild ? larger(thing) : 1)), tint: color, size: size.clone() };
        spotOf.set(thing, spot);
        return spot;
      });
      const count = { shades: 0 };
      const throwsShadow = (kind: string) => quality.shadows > 0 && !["fence", "bars", "panes", "shops", "posters", "lights"].includes(kind) && !model.startsWith("crowd");
      const meshes = (level: Level, isShade = false) => (shapes.get(`${model}/${level}`) ?? []).filter(({ kind }) => !isShade || throwsShadow(kind)).map(({ kind, geometry }) => {
        const mesh = new THREE.InstancedMesh(geometry, look(kind, zone), spots.length);
        if (spots[0].tint && !isShade && TINTED.includes(kind)) {
          mesh.setColorAt(0, spots[0].tint);
          mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
        }
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = isShade;
        if (isShade) {
          mesh.onBeforeShadow = () => { mesh.count = count.shades; };
          mesh.onAfterShadow = () => { mesh.count = 0; };
        }
        mesh.receiveShadow = !isShade;
        mesh.count = 0;
        this.group.add(mesh);
        this.things.push(mesh);
        return mesh;
      });
      // A crowd is large, but made of small things: it doesn't need the fine model from as far away
      this.batches.push({ spots, near: meshes("near"), far: meshes("far"), shades: meshes("far", true), count, nearTo: model.startsWith("crowd") ? Math.max(0, quality.near - 18) : quality.near > 0 ? quality.near + reach * 3 : 0, farTo: isHouse ? quality.far * (reach > 60 ? 5 : 2.6) : quality.far * Math.min(isWild && reach > 20 ? 4 : 1.6, (isInCity ? 0.2 : 0.35) + reach / 8), shadowTo: isHouse ? quality.shadows + reach : Math.min(quality.shadows, 50 + reach * 25), shadowBehind: isHouse ? Math.min(110, quality.shadows) + reach * 1.8 : 0 });
    }
    this.spots = things.map((thing) => spotOf.get(thing)!);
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

  /** Something was knocked over. thing: its number. at: its new place on the ground, turned about its foot. */
  move(thing: number, at: THREE.Vector3, turn: THREE.Quaternion) {
    const { matrix, sphere, size } = this.spots[thing];
    this.matrix.compose(at, turn, size).toArray(matrix);
    sphere.center.copy(at);
  }

  update(camera: THREE.Camera, dt = 0) {
    this.time.value += dt;
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const eye = camera.position;
    for (const { spots, near, far, shades, count, nearTo, farTo, shadowTo, shadowBehind } of this.batches) {
      let n = 0, f = 0, s = 0;
      const add = (list: THREE.InstancedMesh[], { matrix, tint }: Spot, i: number) => {
        for (const { instanceMatrix, instanceColor } of list) {
          instanceMatrix.array.set(matrix, i * 16);
          if (instanceColor && tint) tint.toArray(instanceColor.array, i * 3);
        }
      };
      for (const spot of spots) {
        const { sphere } = spot;
        const away = sphere.center.distanceTo(eye) - sphere.radius;
        // What is close by may throw a shadow into the picture
        if (away > farTo) continue;
        const isSeen = away <= 25 || this.frustum.intersectsSphere(sphere);
        if (shades.length && away < (isSeen ? shadowTo : shadowBehind)) add(shades, spot, s++);
        if (!isSeen) continue;
        if (away < nearTo) add(near, spot, n++);
        else add(far, spot, f++);
      }
      count.shades = s;
      for (const [list, shown, used] of [[near, n, n], [far, f, f], [shades, 0, s]] as const) for (const mesh of list) {
        mesh.count = shown;
        mesh.visible = used > 0;
        if (!used) continue;
        for (const list of [mesh.instanceMatrix, mesh.instanceColor]) {
          if (!list) continue;
          list.clearUpdateRanges();
          list.addUpdateRange(0, used * list.itemSize);
          list.needsUpdate = true;
        }
      }
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.things.forEach((thing) => thing.dispose());
  }
}
