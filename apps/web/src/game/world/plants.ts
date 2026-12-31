// Trees, bushes, rocks and small plants. Each kind is drawn many times over from one shape.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { randomFrom } from "../rules/random";
import { post, type Solids } from "../rules/solids";
import { ISLAND_SIZE, PLACES, TILES, groundHeight, natureAt, pathDistance, steepness, type Nature, type Tile } from "../rules/terrain";
import { broadleaf, fern, leaves, palm, pine, rock, smallMushroom, tuft } from "./plant-shapes";
import type { Sky } from "./sky";
import { FADES, clearView, snowy } from "./snow";
import { SURFACES } from "./textures/dress";
import { LEAF_COVER, drawLeaves } from "./textures/leaves";
import { layerOf, surfaceUniforms } from "./textures/surfaces";

export { branch, broadleaf, fern, leaves, paint, pine, rock, smallMushroom, trunk, tuft } from "./plant-shapes";

type Kind = "oak" | "pine" | "cherry" | "palm" | "bush" | "rock" | "mushroom" | "fern" | "reed";

const TILE = 68;
const SEEN_FROM_AFAR = 0.3; // of the trees, across the sea

/** One kind of plant or rock. */
export interface Species {
  shape(): THREE.BufferGeometry;
  /** Radius of the trunk, for bumping into. Only trees have one. */
  trunk?: number;
  isRock?: boolean;
  /** Too small to throw a shadow worth drawing. */
  isSmall?: boolean;
}

export interface Growth<K extends string> {
  kind: K;
  /** One spot is tried in every square of this size. */
  spacing: number;
  /** How likely something grows there. */
  chance(x: number, z: number, nature: Nature, height: number): number;
  size: [number, number];
}

/** Everything that grows on one island. */
export interface Flora<K extends string> {
  tile: Tile;
  seed: number;
  species: Record<K, Species>;
  growth: Growth<K>[];
  /** Trees that belong to a place: x, z and size. */
  planted: [K, number, number, number][];
  /** Places where nothing grows, or only small things. */
  isClosed(x: number, z: number, isTree: boolean, isSmall: boolean): boolean;
}

const from = (place: { x: number; z: number }, x: number, z: number) => Math.hypot(x - place.x, z - place.z);
const isMeadow = (n: Nature) => n.sand < 0.2 && n.forest < 0.3;

export const HOME_FLORA: Flora<Kind> = {
  tile: TILES[0],
  seed: 2027,
  species: {
    oak: { shape: () => broadleaf("#3f7a35", "#8dbf50"), trunk: 0.34 },
    cherry: { shape: () => broadleaf("#dd7f9c", "#ffd3de", "round"), trunk: 0.34 },
    pine: { shape: () => pine(), trunk: 0.26 },
    palm: { shape: () => palm(), trunk: 0.2 },
    bush: { shape: () => mergeGeometries([leaves(0, 0.42, 0, 0.72, "#3d7634", "#86b84c", 1), leaves(0.6, 0.3, 0.2, 0.5, "#3d7634", "#7fb248", 1), leaves(-0.5, 0.3, -0.3, 0.52, "#3d7634", "#7fb248", 1)]) },
    rock: { shape: () => rock(), isRock: true },
    mushroom: { shape: smallMushroom, isSmall: true },
    fern: { shape: () => fern(9, 0.95, "#24502a", "#6fae48"), isSmall: true },
    reed: { shape: () => tuft(8, 1.25, 0.035, 0.28, "#5f8f3c", "#b9c46a"), isSmall: true },
  },
  growth: [
    { kind: "pine", spacing: 4.6, size: [0.85, 1.5], chance: (x, z, n) => (n.forest > 0.45 ? 0.55 : 0) },
    { kind: "oak", spacing: 5.4, size: [0.85, 1.35], chance: (x, z, n) => (n.forest > 0.4 ? 0.5 : 0) },
    { kind: "oak", spacing: 15, size: [0.9, 1.4], chance: (x, z, n, h) => (isMeadow(n) && h > 1.6 && from(PLACES.meadow, x, z) > 26 ? 0.55 : 0) },
    { kind: "cherry", spacing: 13, size: [0.75, 1.05], chance: (x, z, n) => (isMeadow(n) && from(PLACES.meadow, x, z) < 34 && from(PLACES.meadow, x, z) > 11 ? 0.32 : 0) },
    { kind: "palm", spacing: 7, size: [0.85, 1.25], chance: (x, z, n, h) => (n.sand > 0.5 && h > 0.65 ? (from(PLACES.beach, x, z) < 40 ? 0.42 : 0.16) : 0) },
    { kind: "bush", spacing: 7, size: [0.7, 1.3], chance: (x, z, n, h) => (n.sand < 0.2 && h > 1.4 ? (n.forest > 0.4 ? 0.3 : 0.2) : 0) },
    { kind: "rock", spacing: 10, size: [0.35, 1.25], chance: (x, z, n, h) => (h > 0.2 ? (n.sand > 0.5 ? 0.28 : 0.17) : 0) },
    { kind: "mushroom", spacing: 3.4, size: [0.8, 1.9], chance: (x, z, n) => (n.forest > 0.5 ? 0.3 : 0) },
    { kind: "fern", spacing: 2.5, size: [0.6, 1.25], chance: (x, z, n) => (n.forest > 0.5 ? 0.5 : 0) },
    { kind: "reed", spacing: 1.5, size: [0.7, 1.2], chance: (x, z, n, h) => (h > -0.4 && h < 0.35 && from(PLACES.pond, x, z) < 17 ? 0.55 : 0) },
  ],
  planted: [
    ["cherry", PLACES.village.x - 13.6, PLACES.village.z + 0.8, 1], ["cherry", PLACES.village.x + 13.4, PLACES.village.z - 3.4, 0.95],
    ["cherry", PLACES.village.x + 3.6, PLACES.village.z + 14.6, 0.9], ["cherry", PLACES.hill.x + 3.4, PLACES.hill.z - 2.2, 1.25],
    ["oak", PLACES.meadow.x + 15, PLACES.meadow.z + 4.5, 1.9],
  ],
  isClosed: (x, z, isTree) => (isTree && from(PLACES.village, x, z) < 30) || from(PLACES.hill, x, z) < 8 || from(PLACES.lighthouse, x, z) < 10,
};

/** The picture of the leaves, drawn once for all plants. */
const leafUniforms = { uLeaves: { value: null as THREE.Texture | null } };
let users = 0;

/** Sways in the wind, turns with the seasons, and carries snow. */
export function makePlantMaterial(sky: Sky): THREE.MeshStandardMaterial {
  leafUniforms.uLeaves.value ??= drawLeaves();
  users++;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, ...FADES }); // the edges of leaves are only part of a pixel
  material.addEventListener("dispose", () => {
    if (--users > 0) return;
    leafUniforms.uLeaves.value?.dispose();
    leafUniforms.uLeaves.value = null;
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surfaceUniforms, leafUniforms, { uTime: sky.uniforms.uTime, uSnow: sky.uniforms.uSnow, uAutumn: sky.uniforms.uAutumn });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uAutumn;\nattribute vec3 grain;\nvarying vec3 vGrain;")
      .replace("#include <color_vertex>", /* glsl */ `#include <color_vertex>
        vGrain = grain;
        // Green leaves turn yellow, orange or red; every tree in its own way. Pines stay as they are
        float isLeaf = step(color.r * 1.05, color.g) * step(color.b, color.g * 0.24);
        float kind = fract(instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.71);
        vec3 warm = kind < 0.4 ? vec3(3.3, 1.2, 0.45) : kind < 0.75 ? vec3(3.9, 0.85, 0.4) : vec3(3.4, 0.5, 0.5);
        vColor.rgb *= mix(vec3(1.0), warm, isLeaf * uAutumn);`)
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        vec2 root = instanceMatrix[3].xz;
        float gust = sin(uTime * 1.1 + root.x * 0.21 + root.y * 0.13) + 0.5 * sin(uTime * 2.7 + root.y * 0.4 + position.x);
        transformed.xz += vec2(0.8, 0.5) * gust * 0.006 * position.y * position.y;
        // Leaves flutter a little on their own
        if (grain.z < 0.0) transformed += normal * 0.022 * sin(uTime * 3.1 + dot(position, vec3(4.0, 7.0, 5.0)) + root.x);`);
    shader.fragmentShader = clearView(snowy(shader.fragmentShader))
      .replace("#include <common>", `#include <common>\nvarying vec3 vGrain;\n${SURFACES}\n${LEAF_COVER}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        bool isCard = vGrain.z < -0.5;
        int stuff = int(max(0.0, vGrain.z) + 0.001);
        vec4 leaf = texture2D(uLeaves, vGrain.xy), skin = surfaceAt(stuff, vGrain.xy);
        float roughHere = 0.95;
        if (isCard) {
          diffuseColor.a = clamp(leafCover(leaf, vGrain.xy), 0.0, 1.0);
          if (diffuseColor.a < 0.15) discard;
          diffuseColor.rgb *= 0.42 + 1.05 * leaf.r;
          // Leaves let light through: they glow when the sun is behind them
          vec3 look = normalize(vViewPosition) * mat3(viewMatrix);
          diffuseColor.rgb *= 1.0 + vec3(1.05, 1.0, 0.45) * pow(max(0.0, dot(-look, uAirSun)), 3.0) * (0.35 + leaf.r);
          roughHere = 0.66;
        } else {
          diffuseColor.rgb *= 1.0 + (skin.r - 0.5) * 1.24 * SURFACE_CONTRAST[stuff];
          if (stuff == ${layerOf("rock")} || stuff == ${layerOf("bark")}) { // moss on what faces the sky
            float skyward = dot(normalize(vNormal), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
            float moss = smoothstep(0.35, 0.85, skyward + 0.7 * (skin.r - 0.5)) * (stuff == ${layerOf("rock")} ? 0.8 : 0.25);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.18, 0.045) * (0.5 + skin.r), moss);
          }
        }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughHere;")
      .replace("#include <normal_fragment_begin>", /* glsl */ `#include <normal_fragment_begin>
        if (isCard) normal = normalize(vNormal); // the same on both sides, or half of the crown would be dark
        else normal = normalize(normal + alongSurface(-vViewPosition, normal, vGrain.xy) * ((skin.ba * 2.0 - 1.0) * SURFACE_LEAN[stuff]));`);
  };
  return material;
}

/** So that the light falls through between the leaves. */
export function makeLeafShadow(): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, leafUniforms);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 grain;\nvarying vec3 vGrain;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGrain = grain;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vGrain;\nuniform sampler2D uLeaves;")
      .replace("#include <map_fragment>", "#include <map_fragment>\nif (vGrain.z < -0.5 && texture2D(uLeaves, vGrain.xy).a < 0.42) discard;");
  };
  return material;
}

export interface Plants {
  /** From far away only some of the trees are drawn. */
  setNear(isNear: boolean): void;
  dispose(): void;
}

/** Nothing grows within a few steps of the places in keepClear. "take" may draw a kind in its own way, and then returns true. */
export function growPlants<K extends string>(scene: THREE.Scene, solids: Solids, sky: Sky, keepClear: { x: number; z: number }[], flora: Flora<K>, take?: (kind: K, matrices: THREE.Matrix4[], tints: THREE.Color[]) => boolean): Plants {
  const { tile, species } = flora;
  const material = makePlantMaterial(sky);
  const shadow = makeLeafShadow();
  const random = randomFrom(flora.seed);
  const found = new Map<string, { kind: K; matrices: THREE.Matrix4[]; tints: THREE.Color[] }>();
  const spot = new THREE.Object3D();
  const plant = (kind: K, x: number, z: number, size: number) => {
    const y = groundHeight(x, z);
    spot.position.set(x, y - (species[kind].isRock ? 0.12 * size : 0.03), z);
    spot.rotation.set(0, random() * Math.PI * 2, 0);
    spot.scale.set(size, size * (0.9 + random() * 0.2), size);
    spot.updateMatrix();
    const key = `${kind} ${Math.floor((x + ISLAND_SIZE) / TILE)} ${Math.floor((z + ISLAND_SIZE) / TILE)}`;
    let group = found.get(key);
    if (!group) found.set(key, (group = { kind, matrices: [], tints: [] }));
    group.matrices.push(spot.matrix.clone());
    const light = 0.84 + random() * 0.24;
    group.tints.push(new THREE.Color(light * (0.96 + random() * 0.1), light, light * (0.92 + random() * 0.1)));
    const { trunk: radius, isRock } = species[kind];
    if (radius) solids.add(post(x, z, radius * size, y - 1, y + 4.6 * size));
    else if (isRock && size > 0.5) solids.add(post(x, z, size * 0.72, y - 0.5, y + size * 0.5));
  };

  flora.planted.forEach(([kind, x, z, size]) => plant(kind, x, z, size));
  const trees: [number, number][] = flora.planted.map(([, x, z]) => [x, z]);
  for (const { kind, spacing, chance, size } of flora.growth) {
    const isTree = Boolean(species[kind].trunk);
    const needsRoom = !species[kind].isSmall;
    for (let gx = tile.x - tile.size / 2; gx < tile.x + tile.size / 2; gx += spacing) {
      for (let gz = tile.z - tile.size / 2; gz < tile.z + tile.size / 2; gz += spacing) {
        // Always draw the same number of random values, so that one change doesn't move everything
        const [x, z, luck, large] = [gx + random() * spacing, gz + random() * spacing, random(), random()];
        const height = groundHeight(x, z);
        if (height < -0.5) continue;
        const nature = natureAt(x, z);
        if (luck > chance(x, z, nature, height)) continue;
        const scale = size[0] + (size[1] - size[0]) * large;
        const room = isTree ? 1.5 : 0.5;
        if (nature.path > 0.2 || pathDistance(x, z) < 1.4 + room || steepness(x, z) > 0.8) continue;
        if (flora.isClosed(x, z, isTree, !needsRoom)) continue;
        if (isTree && trees.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 3)) continue;
        if (needsRoom && keepClear.some((spot) => from(spot, x, z) < 2.2)) continue;
        const [px, pz] = solids.pushOut(x, z, height, room + 0.4, 2);
        if (px !== x || pz !== z) continue;
        if (isTree) trees.push([x, z]);
        plant(kind, x, z, scale);
      }
    }
  }

  const shapes = new Map<K, THREE.BufferGeometry>();
  const meshes: { mesh: THREE.InstancedMesh; isTree: boolean; count: number }[] = [];
  for (const { kind, matrices, tints } of found.values()) {
    if (take?.(kind, matrices, tints)) continue;
    // A palm may have a baked trunk below its own crown
    const isBare = kind === "palm" && Boolean(take?.("trunk" as K, matrices, tints));
    if (!shapes.has(kind)) shapes.set(kind, isBare ? palm(true) : species[kind].shape());
    const mesh = new THREE.InstancedMesh(shapes.get(kind)!, material, matrices.length);
    matrices.forEach((matrix, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tints[i]); });
    mesh.castShadow = !species[kind].isSmall;
    mesh.customDepthMaterial = shadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push({ mesh, isTree: Boolean(species[kind].trunk), count: matrices.length });
  }
  return {
    setNear(isNear) {
      for (const { mesh, isTree, count } of meshes) {
        mesh.visible = isNear || isTree;
        mesh.count = isNear ? count : Math.ceil(count * SEEN_FROM_AFAR);
      }
    },
    dispose() {
      meshes.forEach(({ mesh }) => { mesh.removeFromParent(); mesh.dispose(); });
      shapes.forEach((shape) => shape.dispose());
      material.dispose();
      shadow.dispose();
    },
  };
}
