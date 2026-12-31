// How the parts of a car look: paint, glass, lamps, and the rest.
//
// The corners of the shapes carry a colour (its root, so that dark tones stay apart) and in the fourth
// number how much light from around reaches the spot. In "trim" the place in the picture says how
// rough and how metallic it is.

import * as THREE from "three";
import { addMirror, type Live } from "../render/mirror";
import type { CarModel } from "./models";

export interface CarColors { uFlakes: { value: number }; uLamps: { value: number }; uBrake: { value: number }; uInside: { value: number }; /** 1 deep in a tunnel, 0 under the sky. */ uShelter: { value: number } }
export const makeColors = (): CarColors => ({ uFlakes: { value: 0 }, uLamps: { value: 1 }, uBrake: { value: 0 }, uInside: { value: 0 }, uShelter: { value: 0 } });

type Shader = THREE.WebGLProgramParametersWithUniforms;

/** Reads the corners. The sun still gets into places that see little of the sky, so it is dimmed less. */
function readCorners(shader: Shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <color_fragment>", "diffuseColor.rgb *= vColor.rgb * vColor.rgb;")
    .replace("#include <aomap_fragment>", /* glsl */ `
      reflectedLight.indirectDiffuse *= vColor.a;
      reflectedLight.indirectSpecular *= vColor.a * vColor.a;
      reflectedLight.directDiffuse *= 0.45 + 0.55 * vColor.a;
      #ifdef USE_CLEARCOAT
        clearcoatSpecularIndirect *= smoothstep(0.1, 0.75, vColor.a);
      #endif`);
}

export const patched = <T extends THREE.Material>(material: T, key: string, change: (shader: Shader) => void): T => {
  material.onBeforeCompile = (shader) => { readCorners(shader); change(shader); };
  material.customProgramCacheKey = () => key;
  return material;
};

/** In a tunnel, no sky lights the car but the lamps under the roof. hasMirror: what it mirrors is seen from there. */
function sheltered<T extends THREE.Material>(material: T, colors: CarColors, hasMirror: boolean): T {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uShelter = colors.uShelter;
    const { fragmentShader } = shader;
    shader.fragmentShader = `uniform float uShelter;\n${fragmentShader}`.replace("reflectedLight.indirectDiffuse *= vColor.a;", /* glsl */ `
      reflectedLight.indirectDiffuse *= 1.0 - 0.96 * uShelter;
      reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.5, 0.43, 0.31) * uShelter * (0.45 + 0.55 * dot(normal, viewMatrix[1].xyz));
      ${hasMirror ? "" : "reflectedLight.indirectSpecular *= 1.0 - 0.85 * uShelter;"}
      reflectedLight.indirectDiffuse *= vColor.a;`);
    if (shader.fragmentShader.length < fragmentShader.length + 60) console.warn("Shelter: nothing to change in", key);
  };
  material.customProgramCacheKey = () => `${key} sheltered ${hasMirror}`;
  return material;
}

/** Across, it gets rougher, and upwards more metallic. */
export function mixPicture(): THREE.DataTexture {
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data.set([0, ((x + 0.5) / size) * 255, ((y + 0.5) / size) * 255, 255], (y * size + x) * 4);
  const picture = new THREE.DataTexture(data, size, size);
  picture.minFilter = picture.magFilter = THREE.LinearFilter;
  picture.needsUpdate = true;
  return picture;
}

/** Clear things: what they mirror is added in full, however little of them there is. */
function clear(options: THREE.MeshStandardMaterialParameters, colors: CarColors, key: string, inside: number, live: Live | null): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ metalness: 0, transparent: true, depthWrite: false, premultipliedAlpha: true, vertexColors: true, ...options });
  return patched(material, `clear ${key} ${!!live}`, (shader) => {
    if (live) addMirror(shader, live);
    shader.uniforms.uInside = colors.uInside;
    shader.fragmentShader = `uniform float uInside;\n${shader.fragmentShader}`
      .replace("#include <opaque_fragment>", /* glsl */ `
        float edge = pow(1.0 - saturate(abs(dot(normalize(vViewPosition), normal))), 4.0);
        float through = mix(diffuseColor.a, ${inside.toFixed(2)}, uInside);
        vec3 mirrored = reflectedLight.directSpecular + reflectedLight.indirectSpecular * (1.0 - 0.92 * uInside);
        gl_FragColor = vec4(diffuseColor.rgb * through + mirrored, mix(through, 0.9, edge * (1.0 - uInside)));`)
      .replace("#include <premultiplied_alpha_fragment>", "");
  });
}

export interface CarLooks { of(kind: string, place: string): THREE.Material; paint: THREE.MeshStandardMaterial; dispose(): void }

/** Rough and metal of the parts that have pictures; for the rest it stands in the corners. */
const GRAINS: Record<string, { rough: number; metal?: number; color?: string; slope?: string; steep?: number; roughMap?: string }> = {
  leather: { rough: 0.59, slope: "leather-slope" }, leather2: { rough: 0.6, slope: "leather-slope" }, perforated: { rough: 0.62, slope: "perforated-slope" }, seam: { rough: 0.6, slope: "seam-slope" },
  cloth: { rough: 0.96, slope: "cloth-slope" }, rug: { rough: 1, slope: "rug-slope" }, belt: { rough: 0.6, slope: "belt-slope" }, speaker: { rough: 0.84, color: "speaker", slope: "speaker-slope" },
  tyre: { rough: 0.82, slope: "tyre-slope", steep: 1.3 }, reflector: { rough: 0.34, metal: 0.6, color: "reflector", slope: "reflector-slope" }, lampgrid: { rough: 0.5, slope: "lampgrid-slope" },
  seat: { rough: 0.62, color: "seat" }, seat2: { rough: 0.7, color: "seat2" }, disc: { rough: 0.36, metal: 0.85, color: "disc" }, taillight: { rough: 0.15, color: "taillight" },
  roundel: { rough: 0.25, metal: 0.2, color: "roundel" }, plate: { rough: 0.5, color: "plate" }, signs1: { rough: 0.8, color: "signs1" }, signs2: { rough: 0.5, color: "signs2" }, signs3: { rough: 0.8, color: "signs3" },
};
const CARBON = { porsche: { rough: 1, roughMap: "carbon" }, bmw: { rough: 0.3, color: "carbon" } };

export function makeLooks(id: "porsche" | "bmw", { pictures }: CarModel, colors: CarColors, isRich: boolean, live: Live | null): CarLooks {
  const made = new Map<string, THREE.Material>(), mix = mixPicture();
  const paint = isRich
    ? new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.025, vertexColors: true, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ roughness: 0.16, vertexColors: true, side: THREE.DoubleSide });
  patched(paint, `paint ${isRich} ${!!live}`, (shader) => {
    if (live) addMirror(shader, live);
    shader.uniforms.uFlakes = colors.uFlakes;
    shader.vertexShader = `varying vec3 vSpot;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position;");
    // Flakes in the paint, up close
    shader.fragmentShader = `uniform float uFlakes;\nvarying vec3 vSpot;\n${shader.fragmentShader}`.replace("#include <map_fragment>", /* glsl */ `
      vec3 grain = floor(vSpot * 2400.0);
      float flake = fract(sin(dot(grain, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      diffuseColor.rgb *= 1.0 + uFlakes * (flake - 0.5) * 0.45 * (1.0 - smoothstep(0.0004, 0.0012, fwidth(vSpot.x) + fwidth(vSpot.y) + fwidth(vSpot.z)));`);
  });
  sheltered(paint, colors, !!live);

  /** From the driver's seat the eyes get used to the dark in there. */
  const cabin = (material: THREE.Material, key: string, isCabin: boolean, mirrors: Live | null = null) => patched(material, `${key} ${isCabin} ${!!mirrors}`, (shader) => {
    if (mirrors) addMirror(shader, mirrors);
    if (!isCabin) return;
    shader.uniforms.uInside = colors.uInside;
    shader.fragmentShader = `uniform float uInside;\n${shader.fragmentShader}`.replace("#include <opaque_fragment>", "outgoingLight *= 1.0 + 1.6 * uInside * smoothstep(0.1, 0.3, roughnessFactor);\n#include <opaque_fragment>");
  });

  const make = (kind: string, isCabin: boolean): THREE.Material => {
    if (kind === "glass") return clear({ color: 0x0a0e0d, opacity: 0.5, roughness: 0.04, side: THREE.DoubleSide }, colors, "glass", 0.05, live);
    if (kind === "lens") return clear({ color: 0x07080a, opacity: 0.13, roughness: 0.05 }, colors, "lens", 0.1, live);
    const plain = { vertexColors: true, side: THREE.DoubleSide, envMapIntensity: isCabin ? 0.7 : 1 } as const;
    if (kind === "lamp") {
      const material = new THREE.MeshStandardMaterial({ ...plain, roughness: 0.4, emissive: 0xffffff });
      return patched(material, "lamp", (shader) => {
        shader.uniforms.uLamps = colors.uLamps;
        shader.fragmentShader = `uniform float uLamps;\n${shader.fragmentShader}`.replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = vec3(0.92, 0.96, 1.0) * 5.0 * uLamps;");
      });
    }
    if (kind === "tail") {
      const material = new THREE.MeshStandardMaterial({ ...plain, roughness: 0.3, emissive: 0xffffff, emissiveMap: pictures.get("tail") ?? null });
      return patched(material, `tail ${id}`, (shader) => {
        Object.assign(shader.uniforms, { uLamps: colors.uLamps, uBrake: colors.uBrake });
        shader.fragmentShader = `uniform float uLamps, uBrake;\n${shader.fragmentShader}`.replace("#include <emissivemap_fragment>", /* glsl */ `
          float lit = 1.0;
          #ifdef USE_EMISSIVEMAP
            lit = smoothstep(0.02, 0.5, texture2D(emissiveMap, vEmissiveMapUv).r) + 0.05;
          #endif
          totalEmissiveRadiance = vec3(1.0, 0.02, 0.008) * lit * (0.55 * uLamps + 6.0 * uBrake);`);
      });
    }
    if (kind === "dials" || kind === "map") {
      const picture = pictures.get(kind)!;
      return patched(new THREE.MeshStandardMaterial({ ...plain, map: picture, emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: 1.1, roughness: 0.2 }), "screen", () => {});
    }
    const grain = kind === "carbon" ? CARBON[id] : GRAINS[kind];
    if (grain) {
      const { rough, metal = 0, color, slope, steep = 1, roughMap } = grain as (typeof GRAINS)[string];
      const material = new THREE.MeshStandardMaterial({ ...plain, roughness: rough, metalness: metal, map: (color && pictures.get(color)) || null, normalMap: (slope && pictures.get(slope)) || null, roughnessMap: (roughMap && pictures.get(roughMap)) || null });
      material.normalScale.setScalar(steep);
      return cabin(material, "grain", isCabin);
    }
    return cabin(new THREE.MeshStandardMaterial({ ...plain, roughness: 1, metalness: 1, roughnessMap: mix, metalnessMap: mix }), "trim", isCabin, live);
  };
  return {
    paint,
    of(kind, place) {
      if (kind === "paint") return paint;
      const isCabin = place === "cabin" || place === "steering", key = `${kind} ${isCabin}`;
      if (!made.has(key)) made.set(key, sheltered(make(kind, isCabin), colors, !!live && !isCabin));
      return made.get(key)!;
    },
    dispose() {
      paint.dispose();
      mix.dispose();
      made.forEach((material) => material.dispose());
    },
  };
}
