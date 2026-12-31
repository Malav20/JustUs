// Olive trees, cypresses, bushes and rocks. They stand exactly where world/plants.ts puts
// its own, so that both players always walk round the same trees. Near ones are full models, those
// further away have fewer leaves, and the rest are two crossed pictures.

import * as THREE from "three";
import { THIN } from "../../render/through";
import type { LandId } from "../../rules/terrain";
import type { Sky } from "../sky";
import { FADES, clearView, mattMaterial, snowy, withoutReflections } from "../snow";
import { SURFACES } from "../textures/dress";
import { surfaceUniforms } from "../textures/surfaces";
import { growShape } from "./leafwork";
import type { RealWorld } from "./assets";
import { PROPS, propMaterial } from "./props";

interface Look {
  /** Shapes in plants.bin from near to far, one list for each variant. */
  shapes: string[][];
  /** Up to where each of them is drawn, in metres. */
  until: number[];
  /** Metres wide and high, next to what the plant that it stands for would be. */
  wide: number;
  high: number;
  isRock?: boolean;
  /** Built by somebody: see props.ts. */
  isProp?: boolean;
  /** Leaves become blossom. */
  isBloom?: boolean;
  /** What its leaves look like on average, in linear light, if not as in the photo. */
  leaf?: [number, number, number];
  /** Its pictures are those of the meadow. Too small to throw a shadow. */
  isField?: boolean;
  /** How many it takes to be missed: the others are left out on phones. */
  isMany?: boolean;
}

const TREE = [15, 48, 420];
/** The simpler ones come from models/world/lighter.mjs. */
const ROCKS = [["rock0", "rock0a", "rock0b"], ["rock1", "rock1a", "rock1b"]];
/** On phones the simplest shape begins this much closer. */
const SOONER = 0.38;
const LOOKS: Record<string, Look> = {
  oak: { shapes: [["olive0", "olive1", "olive2"]], until: TREE, wide: 1.12, high: 1.12 },
  cherry: { shapes: [["olive0", "olive1", "olive2"]], until: TREE, wide: 0.98, high: 1.02, isBloom: true },
  pine: { shapes: [["cypress0", "cypress1", "cypress2"]], until: [12, 42, 420], wide: 0.98, high: 1.4 },
  bush: { shapes: [["bush00", "bush01"], ["bush10", "bush11"]], until: [22, 90], wide: 0.95, high: 0.95 },
  rock: { shapes: ROCKS, until: [16, 40, 110], wide: 0.66, high: 0.74, isRock: true },
  reed: { shapes: [["reed"]], until: [55], wide: 1, high: 1, isField: true, isMany: true },
  // Bramble's island
  maple: { shapes: [["maple0", "maple1"]], until: [44, 420], wide: 1, high: 1, leaf: [0.135, 0.046, 0.027] },
  gold: { shapes: [["maple0", "maple1"]], until: [44, 420], wide: 0.95, high: 1.05, leaf: [0.25, 0.155, 0.04] },
  birch: { shapes: [["birch0", "birch1"]], until: [44, 420], wide: 1, high: 1, leaf: [0.11, 0.135, 0.045] },
  fir: { shapes: [["cypress0", "cypress1", "cypress2"]], until: [12, 42, 420], wide: 1.15, high: 1.25 },
  boulder: { shapes: ROCKS, until: [18, 45, 130], wide: 0.66, high: 0.74, isRock: true },
  crag: { shapes: ROCKS, until: [34, 90, 330], wide: 0.92, high: 0.98, isRock: true },
  heather: { shapes: [["heather"]], until: [48], wide: 1.1, high: 1.1, isField: true, isMany: true },
  sedge: { shapes: [["reed"]], until: [48], wide: 0.9, high: 0.8, isField: true, isMany: true },
  fern: { shapes: [["undergrowth"]], until: [45], wide: 1.1, high: 1.1, isField: true, isMany: true },
  // The field of lavender
  lavender: { shapes: [["lavender", "lavender1"]], until: [16, 95], wide: 1, high: 1, isField: true },
  blossom: { shapes: [["blossom"]], until: [95], wide: 1, high: 1, isField: true },
  ...PROPS,
};

export interface Trees {
  /** Takes over a kind of plant from world/plants.ts, if there is a photo of it. */
  take(kind: string, matrices: THREE.Matrix4[], tints?: THREE.Color[]): boolean;
  /** Plants one more. */
  add(kind: string, x: number, y: number, z: number, size: number, turn: number): void;
  update(camera: THREE.PerspectiveCamera, isNear: (land: LandId) => boolean): void;
  dispose(): void;
}

const SHARP = /* glsl */ `
  float sharpCover(float a, vec2 on) {
    // Small copies of the picture lose thin leaves: far away they count for more
    vec2 dx = dFdx(on * 2048.0), dy = dFdy(on * 2048.0);
    a *= 1.0 + 0.22 * max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
    return clamp((a - 0.42) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0);
  }`;

/** leaf is the colour that leaves have on average, if not as in the photo. */
export function leafMaterial(sky: Sky, picture: THREE.Texture, { isBloom = false, leaf }: { isBloom?: boolean; leaf?: [number, number, number] } = {}): THREE.MeshLambertMaterial {
  const material = mattMaterial(THIN);
  const own = { uPlants: { value: picture }, uLeaf: { value: new THREE.Vector4(...(leaf ?? [0, 0, 0]), leaf ? 1 : 0) }, uBloom: { value: isBloom ? 1 : 0 }, uTime: sky.uniforms.uTime, uSnow: sky.uniforms.uSnow, uAutumn: sky.uniforms.uAutumn };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nvarying vec3 vOn;\nvarying float vKind;")
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        vOn = vec3(uv, normalLeaf);
        vec2 root = instanceMatrix[3].xz;
        vKind = fract(root.x * 0.37 + root.y * 0.71);
        float gust = sin(uTime * 1.1 + root.x * 0.21 + root.y * 0.13) + 0.5 * sin(uTime * 2.7 + root.y * 0.4 + position.x);
        transformed.xz += vec2(0.8, 0.5) * gust * 0.0035 * position.y * min(position.y, 6.0);
        transformed += vec3(0.5, 0.8, 0.4) * vOn.z * 0.018 * sin(uTime * 3.3 + dot(position, vec3(4.0, 7.0, 5.0)) + root.x);`)
      .replace("#include <common>", "#include <common>\nattribute float normalLeaf;");
    shader.fragmentShader = clearView(withoutReflections(shader.fragmentShader))
      .replace("#include <common>", `#include <common>\nuniform sampler2D uPlants;\nuniform float uBloom, uAutumn, uSnow;\nuniform vec4 uLeaf;\nvarying vec3 vOn;\nvarying float vKind;\n${SHARP}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        vec4 seen = texture2D(uPlants, vOn.xy);
        bool isLeaf = vOn.z > 0.5;
        if (isLeaf) {
          diffuseColor.a = sharpCover(seen.a, vOn.xy);
          if (diffuseColor.a < 0.12) discard;
          float light = dot(seen.rgb, vec3(0.3, 0.6, 0.1));
          seen.rgb = mix(seen.rgb, mix(vec3(0.95, 0.52, 0.6), vec3(1.0, 0.86, 0.87), clamp(light * 5.0, 0.0, 1.0)) * (0.35 + 3.2 * light), uBloom * smoothstep(0.02, 0.07, light));
          // How deep it lies in the shade of other leaves; blossoms begin at 3 (see leafwork.ts)
          float shade = fract(vOn.z + 0.0001);
          if (vOn.z > 2.5) seen.rgb = mix(vec3(0.16, 0.022, 0.055), vec3(0.48, 0.082, 0.14), clamp(light * 6.0, 0.0, 1.0)) * (0.5 + 5.0 * light);
          else if (uLeaf.w > 0.5) seen.rgb = uLeaf.rgb * mix(vec3(0.8, 0.95, 1.0), vec3(1.2, 1.25, 1.0), vKind) * (0.12 + light * 12.5);
          seen.rgb *= 1.0 - 0.8 * shade;
          seen.rgb *= mix(vec3(1.0), vKind < 0.5 ? vec3(2.0, 1.15, 0.6) : vec3(1.4, 1.1, 0.7), uAutumn * (1.0 - uBloom) * (1.0 - uLeaf.w) * step(vOn.z, 2.5) * step(0.1, seen.g));
          // The sun shines through leaves, the more so the paler and the farther out they are
          airThin = vec4(seen.rgb * vec3(1.45, 1.35, 0.55), (0.35 + 1.5 * smoothstep(0.012, 0.19, seen.g)) * (1.0 - shade) * (1.0 - 0.6 * uSnow));
          airThinLoose = 1.0;
        } else if (vOn.z > 0.2) seen.rgb = vec3(0.6, 0.57, 0.51) * smoothstep(0.045, 0.1, seen.g + 0.02); // birch
        diffuseColor.rgb *= seen.rgb * 1.12;`)
      .replace("#include <normal_fragment_begin>", /* glsl */ `#include <normal_fragment_begin>
        if (isLeaf) normal = normalize(vNormal); // the same on both sides, or half of the crown would be dark
        // Snow on the upper side of a crown, as much on the pictures far away as on the models near you
        float whiter = smoothstep(0.1, 0.95, dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.97), uSnow * whiter * 0.72);`);
  };
  material.customProgramCacheKey = () => "real leaves";
  return material;
}

function rockMaterial(sky: Sky, real: RealWorld): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.92, ...FADES });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surfaceUniforms, { uPlants: { value: real.rocks }, uLean: { value: real.rockBumps }, uSnow: sky.uniforms.uSnow });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vOn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOn = uv;");
    shader.fragmentShader = clearView(snowy(shader.fragmentShader))
      .replace("#include <common>", `#include <common>\nuniform sampler2D uPlants, uLean;\nvarying vec2 vOn;\n${SURFACES}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        vec3 seen = texture2D(uPlants, vOn).rgb;
        float facesUp = dot(normalize(vNormal), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
        seen = mix(seen, vec3(0.14, 0.15, 0.05) * (0.4 + 2.6 * seen.g), 0.5 * smoothstep(0.55, 0.95, facesUp + 1.2 * (seen.g - 0.22)));
        diffuseColor.rgb *= seen;`)
      .replace("#include <normal_fragment_begin>", /* glsl */ `#include <normal_fragment_begin>
        vec2 lean = texture2D(uLean, vOn).xy * 2.0 - 1.0;
        normal = normalize(normal + alongSurface(-vViewPosition, normal, vOn) * (lean * vec2(1.0, -1.0)));`);
  };
  material.customProgramCacheKey = () => "real rocks";
  return material;
}

/** So that light falls through between the leaves. */
export function leafShadow(real: RealWorld): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPlants = { value: real.plants };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float normalLeaf;\nvarying vec3 vOn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOn = vec3(uv, normalLeaf);");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uPlants;\nvarying vec3 vOn;")
      .replace("#include <map_fragment>", "#include <map_fragment>\nif (vOn.z > 0.5 && texture2D(uPlants, vOn.xy).a < 0.38) discard;");
  };
  return material;
}

/** Bramble's island lies beyond this line. */
const STRAIT = 260;
/** Of the trees across the sea every third is enough. */
const AFAR = 3;

interface Group { look: Look; material?: THREE.Material; matrices: THREE.Matrix4[]; tints: THREE.Color[]; variant: number[]; levels: THREE.InstancedMesh[][] }

/** isLight: the full models are left out, for phones and tablets. Nothing is drawn where isTaken. */
export function makeTrees(scene: THREE.Scene, sky: Sky, real: RealWorld, isLight: boolean, isTaken: (x: number, z: number) => boolean): Trees {
  const groups = new Map<string, Group>();
  const shadow = leafShadow(real), rock = rockMaterial(sky, real), leaves: THREE.Material[] = [];
  const groupOf = (kind: string): Group => {
    let group = groups.get(kind);
    if (!group) groups.set(kind, (group = { look: LOOKS[kind], matrices: [], tints: [], variant: [], levels: [] }));
    return group;
  };
  const place = (kind: string, matrix: THREE.Matrix4, tint: THREE.Color) => {
    const group = groupOf(kind);
    group.variant.push(group.matrices.length % group.look.shapes.length);
    group.matrices.push(matrix.clone().scale(new THREE.Vector3(group.look.wide, group.look.high, group.look.wide)));
    group.tints.push(tint);
  };
  const shapeOf = (name: string) => {
    if (!real.shapes.has(name)) real.shapes.set(name, growShape(name));
    return real.shapes.get(name)!;
  };
  let isBuilt = false, prop: THREE.Material | null = null;
  const build = () => {
    isBuilt = true;
    for (const group of groups.values()) {
      const { look, matrices } = group;
      group.material = look.isProp ? (prop ??= propMaterial(sky, real.props!)) : look.isRock ? rock : leafMaterial(sky, look.isField ? real.meadow : real.plants, look);
      if (!look.isRock && !look.isProp) leaves.push(group.material);
      group.levels = look.shapes.map((names) => names.map((name) => {
        const mesh = new THREE.InstancedMesh(shapeOf(name), group.material, matrices.length);
        mesh.setColorAt(0, new THREE.Color());
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false; // each plant is sorted out by itself below
        mesh.castShadow = !look.isField;
        mesh.receiveShadow = true;
        if (!look.isRock && !look.isProp) mesh.customDepthMaterial = shadow;
        scene.add(mesh);
        return mesh;
      }));
    }
  };

  const ahead = new THREE.Vector3();
  return {
    take(kind, matrices, tints) {
      if (!LOOKS[kind]) return false;
      if (LOOKS[kind].isProp) {
        if (!real.props) return false;
        matrices.forEach((matrix, i) => place(kind, matrix, tints![i]));
        return true;
      }
      matrices.forEach((matrix, i) => { if (!(isLight && LOOKS[kind].isMany && i % 2) && !isTaken(matrix.elements[12], matrix.elements[14])) place(kind, matrix, tints?.[i] ?? new THREE.Color(1, 1, 1)); });
      return true;
    },
    add(kind, x, y, z, size, turn) {
      place(kind, new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(size, size, size)).setPosition(x, y, z), new THREE.Color(0.95, 0.95, 0.95));
    },
    update(camera, isNear) {
      if (!isBuilt) build();
      const [atHome, atShore] = [isNear("home"), isNear("shore")];
      camera.getWorldDirection(ahead);
      const { x, y, z } = camera.position;
      const wide = Math.tan((camera.fov * Math.PI) / 360) * Math.hypot(1, camera.aspect);
      const edge = 1 / Math.hypot(1, wide); // the cosine from the middle of the picture to its corner
      for (const { look, matrices, tints, variant, levels } of groups.values()) {
        levels.forEach((level) => level.forEach((mesh) => { mesh.count = 0; }));
        const last = look.until.length - 1;
        for (let i = 0; i < matrices.length; i++) {
          const at = matrices[i].elements, isHere = at[14] > STRAIT ? atShore : atHome;
          if (!isHere && (look.until[last] < 400 || i % AFAR)) continue;
          const dx = at[12] - x, dy = at[13] + 2 - y, dz = at[14] - z, away = Math.hypot(dx, dy, dz);
          if (away > look.until[last] * (isHere ? 1 : 1.7)) continue;
          let level = isHere ? look.until.findIndex((until, k) => away <= until * (isLight && k < last ? SOONER : 1)) : last;
          // Out of sight only its shadow matters, and the simplest shape will do for that
          const isSeen = dx * ahead.x + dy * ahead.y + dz * ahead.z > away * edge - 5;
          if (!isSeen) {
            if (away > 70 || look.isField) continue;
            level = last;
          } else if (isLight && last > 1) level = Math.max(1, level);
          const mesh = levels[variant[i]][level];
          mesh.instanceMatrix.array.set(at, mesh.count * 16);
          const { r, g, b } = tints[i], colors = mesh.instanceColor!.array;
          colors[mesh.count * 3] = r;
          colors[mesh.count * 3 + 1] = g;
          colors[mesh.count * 3 + 2] = b;
          mesh.count++;
        }
        for (const mesh of levels.flat()) {
          mesh.visible = mesh.count > 0;
          if (!mesh.visible) continue;
          for (const [attribute, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor!, 3]] as const) {
            attribute.clearUpdateRanges();
            attribute.addUpdateRange(0, mesh.count * size);
            attribute.needsUpdate = true;
          }
        }
      }
    },
    dispose() {
      for (const { levels } of groups.values()) levels.flat().forEach((mesh) => { mesh.removeFromParent(); mesh.dispose(); });
      prop?.dispose();
      [shadow, rock, ...leaves].forEach((material) => material.dispose());
    },
  };
}
