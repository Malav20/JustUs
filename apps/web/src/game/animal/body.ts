// An animal's skin and fur as three.js meshes. Fur is a stack of copies of the skin, each a little
// further out, that keep only the pixels where a hair passes through.

import * as THREE from "three";
import { COAT_SHADER } from "./coat-shader";
import { PATTERNS, type Coat } from "./coats";
import { furLength, ramp, type FurStyle, type Spot } from "./fur";
import { makeShape, type Build } from "./shape";
import { SKELETONS, TAIL_BONES, type Skeleton } from "./skeleton";
import { meshSurface } from "./surface";

const CELL = { cat: 0.0125, cub: 0.0125, dog: 0.0125 };
// Hair layers from skin to tip, in an order where the first few already span the whole length
const LAYERS = [1, 0.5, 0.75, 0.25, 0.875, 0.375, 0.625, 0.125, 0.9375, 0.4375, 0.6875, 0.1875, 0.8125, 0.3125, 0.5625, 0.0625];

interface AnimalGeometry {
  skin: THREE.BufferGeometry;
  fur: THREE.BufferGeometry;
  indexPerLayer: number;
}

/** The insides that are coloured differently: a cat's ears, a dog's mouth. */
function innerShare(build: Build, s: Spot, ear: number, jaw: number): number {
  if (build !== "dog") return ear * ramp(0.35, 0.75, s.nz) * ramp(0.735, 0.76, s.y);
  if (s.z < 0.5 || Math.abs(s.x) > 0.05) return 0;
  return jaw > 0.5 ? ramp(0.35, 0.65, s.ny) : ramp(-0.6, -0.85, s.ny) * ramp(0.72, 0.715, s.y) * ramp(0.68, 0.67, s.z);
}

function buildGeometry(build: Build, style: FurStyle): AnimalGeometry {
  const shape = makeShape(build);
  const { skeleton } = shape;
  const { positions, normals, index } = meshSurface(shape.distance, shape.min, shape.max, CELL[build]);
  const count = positions.length / 3;
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  const region = new Float32Array(count * 4);
  const lengths = new Float32Array(count);

  const { bones: list, measures } = skeleton;
  for (let v = 0; v < count; v++) {
    const [x, y, z] = positions.subarray(v * 3, v * 3 + 3);
    const [nx, ny, nz] = normals.subarray(v * 3, v * 3 + 3);
    const { bones, weights } = shape.boneWeights(x, y, z);
    skinIndex.set(bones, v * 4);
    skinWeight.set(weights, v * 4);
    const share = (test: RegExp) => bones.reduce((sum, b, i) => sum + (test.test(list[b].name) ? weights[i] : 0), 0);
    const spot: Spot = {
      x, y, z, nx, ny, nz,
      head: share(/^(head|jaw|ear)/),
      leg: share(/^(front|hind)/),
      tail: share(/^tail/) > 0.5 ? Math.min(1, Math.max(0.001, (measures.tail[2] - z) / (TAIL_BONES * measures.tailStep))) : 0,
      inner: 0,
    };
    spot.inner = innerShare(build, spot, share(/^ear/), share(/^jaw/));
    region.set([spot.head, spot.leg, spot.tail, spot.inner], v * 4);
    lengths[v] = furLength(style, spot, skeleton);
  }

  const skin = new THREE.BufferGeometry();
  skin.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  skin.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  skin.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
  skin.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
  skin.setAttribute("region", new THREE.BufferAttribute(region, 4));
  skin.setAttribute("furLength", new THREE.BufferAttribute(lengths, 1));
  skin.setIndex(new THREE.BufferAttribute(index, 1));

  const fur = new THREE.BufferGeometry();
  const layers = LAYERS.length;
  for (const [name, attribute] of Object.entries(skin.attributes)) {
    const source = (attribute as THREE.BufferAttribute).array;
    const copies = new (source.constructor as Float32ArrayConstructor)(source.length * layers);
    for (let layer = 0; layer < layers; layer++) copies.set(source as Float32Array, layer * source.length);
    fur.setAttribute(name, new THREE.BufferAttribute(copies, attribute.itemSize));
  }
  const heights = new Float32Array(count * layers);
  const furIndex = new Uint32Array(index.length * layers);
  LAYERS.forEach((height, layer) => {
    heights.fill(height, layer * count, (layer + 1) * count);
    for (let i = 0; i < index.length; i++) furIndex[layer * index.length + i] = index[i] + layer * count;
  });
  fur.setAttribute("layer", new THREE.BufferAttribute(heights, 1));
  fur.setIndex(new THREE.BufferAttribute(furIndex, 1));
  return { skin, fur, indexPerLayer: index.length };
}

// Building one takes a moment, so animals of the same kind share it
const geometries = new Map<string, AnimalGeometry>();

function geometryFor(coat: Coat): AnimalGeometry {
  const key = `${coat.build} ${coat.fur}`;
  let geometry = geometries.get(key);
  if (!geometry) geometries.set(key, (geometry = buildGeometry(coat.build, coat.fur)));
  return geometry;
}

export function freeGeometries() {
  geometries.forEach(({ skin, fur }) => { skin.dispose(); fur.dispose(); });
  geometries.clear();
}

/** What changes on the painted face while it moves, shared by skin and fur. */
interface Live {
  mouth: { value: number };
  lids: { value: number };
}

function coatMaterial(coat: Coat, isFur: boolean, live: Live, { measures }: Skeleton): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  if (isFur) {
    material.alphaToCoverage = true;
    // Alpha only thins out the hairs. The picture itself has to stay opaque, or the page shows through.
    material.blending = THREE.CustomBlending;
    material.blendSrc = THREE.OneFactor;
    material.blendDst = THREE.ZeroFactor;
    material.blendSrcAlpha = THREE.ZeroFactor;
    material.blendDstAlpha = THREE.OneFactor;
  }
  const uniforms = {
    uPattern: { value: PATTERNS.indexOf(coat.pattern) },
    uBase: { value: new THREE.Color(coat.base) },
    uMark: { value: new THREE.Color(coat.mark) },
    uLight: { value: new THREE.Color(coat.light) },
    uWhite: { value: coat.white },
    uMouth: live.mouth,
    uLids: live.lids,
    uEye: { value: new THREE.Vector4(...measures.eye, measures.eyeRadius) },
    uPaws: { value: new THREE.Vector2(measures.frontFoot[0], measures.hindFoot[0]) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        attribute vec4 region;
        uniform vec4 uEye;
        attribute float furLength;
        ${isFur ? "attribute float layer;" : "const float layer = 0.0;"}
        varying vec3 vRest;
        varying vec3 vRestNormal;
        varying vec4 vRegion;
        varying float vLayer;
        varying float vFurLength;`)
      .replace("#include <begin_vertex>", /* glsl */ `
        vec3 transformed = position;
        // Hair lies back along the body, down the legs and away from the nose
        vec3 flow = mix(vec3(0.0, -0.45, -1.0), vec3(0.0, -1.0, -0.2), region.y);
        flow = normalize(mix(flow, normalize(position - uEye.xyz * vec3(0.0, 0.94, 1.18)) + vec3(0.0, -0.35, 0.0), region.x));
        flow -= normal * dot(flow, normal);
        float height = layer * furLength;
        transformed += normal * height * 0.8 + flow * height * layer * 0.75;
        vRest = position;
        vRestNormal = normal;
        vRegion = region;
        vLayer = layer;
        vFurLength = furLength;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        varying vec3 vRest;
        varying vec3 vRestNormal;
        varying vec4 vRegion;
        varying float vLayer;
        varying float vFurLength;
        ${COAT_SHADER}`)
      .replace("#include <color_fragment>", /* glsl */ `
        vec3 coat = coatColor(vRest, normalize(vRestNormal), vRegion);
        float isFurry = ramp(0.003, 0.018, vFurLength);
        ${isFur ? /* glsl */ `
        if (vFurLength < 0.0015) discard;
        vec3 q = vRest * 210.0;
        vec3 cell = floor(q);
        vec3 seed = hash33(cell);
        float strand = length(fract(q) - 0.5 - (seed - 0.5) * 0.35);
        float reach = 0.55 + 0.45 * seed.x;
        float thickness = 0.72 * (1.0 - pow(min(1.0, vLayer / reach), 1.6));
        float soft = max(fwidth(strand), 0.04);
        float alpha = ramp(thickness + soft, thickness - soft, strand);
        if (alpha < 0.12) discard;
        diffuseColor.a = alpha;
        coat *= mix(vec3(1.0), mix(vec3(0.8, 0.7, 0.62), vec3(1.07), vLayer) * (0.93 + 0.14 * seed.y), isFurry);`
        : "coat *= mix(vec3(1.0), vec3(0.76, 0.66, 0.58), isFurry);"}
        diffuseColor.rgb = coat;`);
  };
  material.customProgramCacheKey = () => (isFur ? "animal-fur" : "animal-skin");
  return material;
}

export interface AnimalBody {
  group: THREE.Group;
  skeleton: Skeleton;
  bones: THREE.Bone[];
  /** 0 hides the fur, 1 shows all of its layers. */
  setFur(detail: number): void;
  setFace(mouthOpen: number, lidsShut: number): void;
  dispose(): void;
}

export function makeBody(coat: Coat): AnimalBody {
  const { skin, fur, indexPerLayer } = geometryFor(coat);
  const plan = SKELETONS[coat.species];
  const bones = plan.bones.map(({ name }) => Object.assign(new THREE.Bone(), { name }));
  plan.bones.forEach(({ parent, position }, i) => {
    const from = parent < 0 ? [0, 0, 0] : plan.bones[parent].position;
    bones[i].position.set(position[0] - from[0], position[1] - from[1], position[2] - from[2]);
    if (parent >= 0) bones[parent].add(bones[i]);
  });

  const group = new THREE.Group();
  group.add(bones[0]);
  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  const live: Live = { mouth: { value: 0 }, lids: { value: 0 } };
  const skinMesh = new THREE.SkinnedMesh(skin, coatMaterial(coat, false, live, plan));
  skinMesh.castShadow = true;
  skinMesh.receiveShadow = true;
  // The fur draws only part of its layers, which is a setting of the geometry, so each animal has its own
  const ownFur = new THREE.BufferGeometry();
  Object.entries(fur.attributes).forEach(([name, attribute]) => ownFur.setAttribute(name, attribute));
  ownFur.setIndex(fur.index);
  const furMesh = new THREE.SkinnedMesh(ownFur, coatMaterial(coat, true, live, plan));
  furMesh.receiveShadow = true;
  for (const mesh of [skinMesh, furMesh]) {
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false; // its bounds are those of the resting body
    group.add(mesh);
  }

  const setFur = (detail: number) => {
    const layers = Math.round(Math.max(0, Math.min(1, detail)) * LAYERS.length);
    furMesh.visible = layers > 0;
    ownFur.setDrawRange(0, layers * indexPerLayer);
  };
  setFur(1);

  return {
    group,
    skeleton: plan,
    bones,
    setFur,
    setFace(mouthOpen, lidsShut) {
      live.mouth.value = mouthOpen;
      live.lids.value = lidsShut;
    },
    dispose() {
      skeleton.dispose();
      (skinMesh.material as THREE.Material).dispose();
      (furMesh.material as THREE.Material).dispose();
    },
  };
}
