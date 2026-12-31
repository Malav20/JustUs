// Draws the woods. A tree near you is a whole model, further away a light one, and in the distance a
// photo of it, taken from eight sides in Blender (models/drive/world/trees.py). From one to the next
// they fade, pixel by pixel.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { TREE_NAMES, type Tree } from "../rules/forest.ts";

const FOLDER = "/drive/trees";
type Level = "near" | "mid";

export interface TreeModels {
  shapes: Map<string, THREE.BufferGeometry>;
  scale: number;
  about: Record<string, { high: number; wide: number; frame: number }>;
  pictures: Record<"leaves" | "leaves-way" | "far" | "far-way" | "bark-spruce" | "bark-broad" | "bark-spruce-slope" | "bark-broad-slope", THREE.Texture | null>;
}

export async function loadTrees(isRich: boolean, sharpness: number): Promise<TreeModels> {
  const pictures = {} as TreeModels["pictures"], loader = new THREE.TextureLoader();
  const load = async (name: keyof TreeModels["pictures"], file: string, isColor: boolean) => {
    const picture = await loader.loadAsync(`${FOLDER}/${file}.webp`);
    picture.flipY = false;
    picture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    picture.anisotropy = Math.min(4, sharpness);
    if (name.startsWith("bark")) picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
    pictures[name] = picture;
  };
  const [file] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${FOLDER}/trees.glb`),
    load("leaves", isRich ? "leaves" : "leaves-small", true), load("far", "far", true), load("far-way", "far-way", false),
    load("bark-spruce", "bark-spruce", true), load("bark-broad", "bark-broad", true),
    ...(isRich ? [load("leaves-way", "leaves-way", false), load("bark-spruce-slope", "bark-spruce-slope", false), load("bark-broad-slope", "bark-broad-slope", false)] : []),
  ]);
  const shapes: TreeModels["shapes"] = new Map();
  let scale = 1;
  file.scene.traverse((thing) => {
    if (!(thing instanceof THREE.Mesh)) return;
    shapes.set(thing.userData.name, thing.geometry);
    scale = thing.scale.x;
  });
  return { shapes, scale, about: file.scene.userData.about, pictures };
}

export function disposeTrees({ shapes, pictures }: TreeModels) {
  shapes.forEach((shape) => shape.dispose());
  Object.values(pictures).forEach((picture) => picture?.dispose());
}

type Shader = THREE.WebGLProgramParametersWithUniforms;
type Fade = { from: [number, number] | null; to: [number, number] | null };

/** Leaves let light through: from behind they glow, warmer and greener. */
function leafLight(shader: Shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <lights_physical_pars_fragment>", THREE.ShaderChunk.lights_physical_pars_fragment
      .replace(/float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);\s*vec3 irradiance = dotNL \* directLight\.color;/, /* glsl */ `
        float lean = dot( geometryNormal, directLight.direction );
        float dotNL = saturate( lean );
        vec3 irradiance = dotNL * directLight.color;
        float behind = pow( saturate( - dot( geometryViewDir, directLight.direction ) ), 3.0 );
        // Only the leaf's own colour: nothing shines on the side away from the sun
        reflectedLight.directDiffuse += ( saturate( lean * 0.72 + 0.28 ) - dotNL + vec3( 0.9, 1.0, 0.25 ) * ( 0.14 * saturate( 0.4 - lean ) + 0.42 * behind ) ) * directLight.color * BRDF_Lambert( material.diffuseContribution );`));
  if (!shader.fragmentShader.includes("float behind")) console.warn("Leaves: the light of three.js changed");
}

const DITHER = /* glsl */ `
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vFade.x < grain || vFade.y < 1.0 - grain) discard;`;
const fadeOf = ({ from, to }: Fade, far: string) => `vFade = vec2(${from ? `smoothstep(${from[0].toFixed(1)}, ${from[1].toFixed(1)}, ${far})` : "1.0"}, ${to ? `1.0 - smoothstep(${to[0].toFixed(1)}, ${to[1].toFixed(1)}, ${far})` : "1.0"});`;

/** Many trees of one kind. */
class Group {
  readonly meshes: THREE.InstancedMesh[];
  count = 0;

  /** isShadow: throws shadows, but isn't seen itself. */
  constructor(readonly most: number, shapes: [THREE.BufferGeometry, THREE.Material][], private readonly isShadow = false) {
    this.meshes = shapes.map(([shape, look]) => {
      const mesh = new THREE.InstancedMesh(shape, look, most);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (!isShadow) {
        mesh.setColorAt(0, new THREE.Color());
        mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      }
      mesh.frustumCulled = false;
      mesh.castShadow = isShadow;
      mesh.receiveShadow = !isShadow;
      mesh.count = 0;
      if (isShadow) {
        mesh.onBeforeShadow = () => { mesh.count = this.count; };
        mesh.onAfterShadow = () => { mesh.count = 0; };
      }
      return mesh;
    });
  }

  begin() { this.count = 0; }

  add(matrix: ArrayLike<number>, m: number, color: ArrayLike<number>, c: number) {
    if (this.count >= this.most) return;
    for (const { instanceMatrix, instanceColor } of this.meshes) {
      for (let k = 0; k < 16; k++) instanceMatrix.array[this.count * 16 + k] = matrix[m + k];
      if (instanceColor) for (let k = 0; k < 3; k++) instanceColor.array[this.count * 3 + k] = color[c + k];
    }
    this.count++;
  }

  end() {
    for (const mesh of this.meshes) {
      mesh.count = this.isShadow ? 0 : this.count;
      mesh.visible = this.count > 0;
      if (!this.count) continue;
      for (const list of [mesh.instanceMatrix, mesh.instanceColor]) {
        if (!list) continue;
        list.clearUpdateRanges();
        list.addUpdateRange(0, this.count * list.itemSize);
        list.needsUpdate = true;
      }
    }
  }
}

/** near, mid: metres up to where these models are drawn. shadows: metres up to where they throw one. share: how
 * many of the trees. */
export interface ForestQuality { share: number; near: number; mid: number; shadows: number; isRich: boolean }

export class Forest {
  readonly group = new THREE.Group();
  private readonly things: { dispose(): void }[] = [];
  private readonly groups: Record<Level | "shadow", Group[]>;
  private readonly time = { value: 0 };
  /** 1: photos everywhere, for mirrors. */
  private readonly photos = { value: 0 };
  private readonly matrices: Float32Array;
  private readonly colors: Float32Array;
  private readonly trees: Tree[];
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  /** The trees near enough to be models. */
  private around: number[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere();
  private readonly highest: number[];

  constructor(models: TreeModels, trees: Tree[], private readonly quality: ForestQuality) {
    this.trees = trees.filter(({ own }) => own < quality.share);
    this.highest = TREE_NAMES.map((name) => models.about[name].high);
    const { shapes, pictures, about, scale } = models, { near, mid, isRich } = quality;
    const wide = near * 0.18, far = mid * 0.05;
    const fades: Record<Level, Fade> = { near: { from: null, to: [near - wide, near] }, mid: { from: near > 0 ? [near - wide, near] : null, to: [mid - far, mid] } };

    // ── near and mid ─────────────────────────────────────────────────────────
    const bend = (shader: Shader, level: Level, isLeaf: boolean) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = `uniform float uTime;\nvarying vec2 vFade;\n${shader.vertexShader}`.replace("#include <begin_vertex>", /* glsl */ `
        #include <begin_vertex>
        vec3 root = instanceMatrix[3].xyz;
        float sway = transformed.y * ${scale.toFixed(1)};
        transformed.xz += vec2(sin(uTime * 1.1 + root.x * 0.13 + root.z * 0.09), cos(uTime * 0.9 + root.z * 0.11)) * sway * sway * ${(0.00022 / scale).toFixed(8)};
        ${isLeaf ? `transformed += normal * sin(uTime * 3.1 + dot(position, vec3(230.0, 190.0, 270.0))) * ${(0.022 / scale).toFixed(6)};` : ""}
        ${fadeOf(fades[level], "distance(root, cameraPosition)")}`);
      shader.fragmentShader = `varying vec2 vFade;\n${shader.fragmentShader}`.replace("#include <map_fragment>", `${DITHER}\n#include <map_fragment>`);
    };
    const leaves = (level: Level) => {
      const look = new THREE.MeshStandardMaterial({ map: pictures.leaves, normalMap: level === "near" ? pictures["leaves-way"] : null, vertexColors: true, alphaTest: level === "near" ? 0.42 : 0.36, side: THREE.DoubleSide, roughness: 0.62, envMapIntensity: 0.9, normalScale: new THREE.Vector2(0.55, 0.55) });
      look.onBeforeCompile = (shader) => {
        bend(shader, level, true);
        leafLight(shader);
        // Smaller copies of the picture close the gaps between needles, and a branch of spruce (the upper half of the
        // sheet) would look like one huge leaf. So it takes sharper ones, and thins out what lies between
        shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", /* glsl */ `
          bool isSpruce = vMapUv.y < 0.5;
          vec2 texels = fwidth(vMapUv) * 2048.0;
          float small = clamp(log2(max(texels.x, texels.y)), 0.0, 4.0);
          vec4 seen = texture2D(map, vMapUv, isSpruce ? -1.6 : 0.0);
          if (isSpruce) seen.a -= 0.07 * small;
          diffuseColor *= seen;`);
        // The back of a card is lit like its front, as the light is that of the whole crown
        shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0"));
      };
      look.customProgramCacheKey = () => `leaves ${level}`;
      return look;
    };
    const bark = (level: Level, kind: "spruce" | "broad") => {
      const look = new THREE.MeshStandardMaterial({ map: pictures[`bark-${kind}`], normalMap: level === "near" ? pictures[`bark-${kind}-slope`] : null, vertexColors: true, roughness: 0.95 });
      look.onBeforeCompile = (shader) => bend(shader, level, false);
      look.customProgramCacheKey = () => `bark ${level}`;
      return look;
    };
    const looks = {
      near: { leaves: leaves("near"), spruce: bark("near", "spruce"), broad: bark("near", "broad") },
      mid: { leaves: leaves("mid"), spruce: bark("mid", "spruce"), broad: bark("mid", "broad") },
    };
    this.things.push(...Object.values(looks).flatMap((set) => Object.values(set)));
    const most = (reach: number) => Math.min(this.trees.length, Math.ceil((reach * reach * Math.PI) / 105) + 20);
    const make = (level: Level, reach: number, isShadow = false) => TREE_NAMES.map((name) => new Group(reach > 0 ? most(reach) : 0, [
      [shapes.get(`${name}/${level}/leaves`)!, looks[level].leaves], [shapes.get(`${name}/${level}/bark`)!, looks[level][name.startsWith("spruce") ? "spruce" : "broad"]],
    ], isShadow));
    // The light models are good enough for shadows
    this.groups = { near: make("near", near), mid: make("mid", mid), shadow: make("mid", quality.shadows, true) };
    for (const { meshes } of Object.values(this.groups).flat()) {
      this.group.add(...meshes);
      this.things.push(...meshes);
    }

    // ── what each tree looks like ────────────────────────────────────────────
    const n = this.trees.length, matrix = new THREE.Matrix4(), color = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), turned = new THREE.Quaternion();
    this.matrices = new Float32Array(n * 16);
    this.colors = new Float32Array(n * 3);
    const spots = new Float32Array(n * 4), more = new Float32Array(n * 4);
    this.trees.forEach(({ x, y, z, kind, size, turn, own }, i) => {
      // Some are slim, some broad
      const s = size * scale, broad = 0.84 + 0.36 * ((own * 5.93) % 1);
      matrix.compose(new THREE.Vector3(x, y, z), turned.setFromAxisAngle(up, turn), new THREE.Vector3(s * broad, s, s * broad)).toArray(this.matrices, i * 16);
      // Neighbours have a similar tone, as they stand on the same ground
      const area = 0.5 + 0.25 * Math.sin(x * 0.021 + z * 0.013) + 0.25 * Math.sin(z * 0.034 - x * 0.017 + 1.3);
      const mood = 0.55 * ((own * 7.31) % 1) + 0.45 * area, light = 0.44 + 0.3 * ((own * 3.77) % 1) + 0.16 * area;
      color.setRGB(light * (0.92 + 0.32 * mood), light * 0.95, light * (0.92 - 0.2 * mood)).toArray(this.colors, i * 3);
      spots.set([x, y, z, size * about[TREE_NAMES[kind]].frame], i * 4);
      more.set([turn, kind, i, broad], i * 4);
    });

    // ── far ──────────────────────────────────────────────────────────────────
    const card = new THREE.InstancedBufferGeometry();
    card.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
    card.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    card.setIndex([0, 1, 2, 0, 2, 3]);
    card.setAttribute("spot", new THREE.InstancedBufferAttribute(spots, 4));
    card.setAttribute("more", new THREE.InstancedBufferAttribute(more, 4));
    card.setAttribute("tint", new THREE.InstancedBufferAttribute(this.colors, 3));
    card.instanceCount = n;
    const photo = new THREE.MeshStandardMaterial({ roughness: 0.8, alphaTest: 0.4, envMapIntensity: 0.9 });
    photo.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uPhotos: this.photos, uFar: { value: pictures.far }, uWay: { value: pictures["far-way"] } });
      shader.vertexShader = `uniform float uPhotos;\nattribute vec4 spot;\nattribute vec4 more;\nattribute vec3 tint;\nvarying vec2 vFade, vAt;\nvarying vec3 vTint;\nvarying float vTurn;\n${shader.vertexShader}`.replace("#include <begin_vertex>", /* glsl */ `
        vec3 toEye = cameraPosition - spot.xyz;
        vec2 away = normalize(toEye.xz);
        // The photo leans back a little when you look from above, so that it doesn't get thin
        float side = mod(floor((atan(away.x, away.y) - more.x) / 0.78539816 + 0.5), 8.0);
        vec3 transformed = spot.xyz + vec3(away.y, 0.0, -away.x) * position.x * spot.w * more.w + vec3(0.0, position.y * spot.w, 0.0);
        vAt = vec2((side + position.x + 0.5) / 8.0, (more.y + 1.0 - position.y) / 6.0);
        vTint = tint;
        vTurn = more.x;
        ${fadeOf({ from: [mid - far, mid], to: null }, "length(toEye)")}
        vFade.x = max(vFade.x, uPhotos);
        if (vFade.x <= 0.0) transformed = vec3(0.0, -1e4, 0.0);`);
      shader.fragmentShader = `uniform sampler2D uFar, uWay;\nvarying vec2 vFade, vAt;\nvarying vec3 vTint;\nvarying float vTurn;\n${shader.fragmentShader}`
        .replace("#include <map_fragment>", `${DITHER}\nvec4 seen = texture2D(uFar, vAt);\ndiffuseColor = vec4(seen.rgb * vTint, seen.a);`)
        .replace("#include <normal_fragment_begin>", /* glsl */ `
          vec3 way = texture2D(uWay, vAt).xyz * 2.0 - 1.0;
          float c = cos(vTurn), s = sin(vTurn);
          vec3 normal = normalize((viewMatrix * vec4(way.x * c + way.z * s, way.y, way.z * c - way.x * s, 0.0)).xyz);
          vec3 nonPerturbedNormal = normal;`);
      leafLight(shader);
    };
    photo.customProgramCacheKey = () => "far trees";
    const woods = new THREE.Mesh(card, photo);
    woods.frustumCulled = false;
    this.group.add(woods);
    this.things.push(card, photo);
  }

  update(dt: number, camera: THREE.Camera) {
    this.time.value += dt;
    const { near, mid, shadows } = this.quality, wide = near * 0.18, { groups, frustum, sphere, trees, last } = this, eye = camera.position;
    // Which trees are around only changes slowly
    if (last.distanceToSquared(eye) > 64) {
      last.copy(eye);
      this.around = [];
      trees.forEach(({ x, z }, i) => { if ((x - eye.x) ** 2 + (z - eye.z) ** 2 < (mid + 9) ** 2) this.around.push(i); });
    }
    frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const all = Object.values(groups).flat();
    all.forEach((group) => group.begin());
    for (const i of this.around) {
      const { x, y, z, kind, size } = trees[i], high = this.highest[kind] * size, d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
      if (d > mid) continue;
      sphere.center.set(x, y + high / 2, z);
      sphere.radius = high * 0.62;
      if (frustum.intersectsSphere(sphere)) {
        if (d < near) groups.near[kind].add(this.matrices, i * 16, this.colors, i * 3);
        if (d >= near - wide) groups.mid[kind].add(this.matrices, i * 16, this.colors, i * 3);
      }
      // A shadow can be in view when its tree isn't
      sphere.radius = high * 1.6;
      if (d < shadows && frustum.intersectsSphere(sphere)) groups.shadow[kind].add(this.matrices, i * 16, this.colors, i * 3);
    }
    all.forEach((group) => group.end());
  }

  /** Mirrors only show the photos of the trees, but all of them. */
  showPhotos(isOn: boolean) {
    this.photos.value = isOn ? 1 : 0;
    for (const { meshes } of [...this.groups.near, ...this.groups.mid]) for (const mesh of meshes) mesh.layers.set(isOn ? 1 : 0);
  }

  dispose() {
    this.group.removeFromParent();
    this.things.forEach((thing) => thing.dispose());
  }
}
