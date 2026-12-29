// What the houses of the city are made of. Behind each window is a room that the graphics card works out:
// there is no furniture, but walls, a floor and a ceiling in the right perspective.

import * as THREE from "three";
import { patched } from "../car/looks";
import { LAND_LIGHT, type LandLight } from "./land-light";
import { NOISE } from "./ground-look";

const FOLDER = "/drive/city";
export type CityPictures = Map<string, THREE.Texture>;

export async function loadCityPictures(isRich: boolean, sharpness: number): Promise<CityPictures> {
  const pictures: CityPictures = new Map(), loader = new THREE.TextureLoader();
  const load = async (name: string, isColor: boolean, file = name) => {
    const picture = await loader.loadAsync(`${FOLDER}/${file}.webp`);
    picture.flipY = false;
    picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
    picture.anisotropy = sharpness;
    picture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    pictures.set(name, picture);
  };
  await Promise.all([
    ...["brick", "plaster", "stone", "posters"].map((name) => load(name, true)), load("shops", true, isRich ? "shops" : "shops-small"),
    ...(isRich ? ["brick", "plaster", "stone"].map((name) => load(`${name}-slope`, false)) : []),
  ]);
  return pictures;
}

/** Kinds whose colour each house chooses. */
export const TINTED = ["plaster", "brick", "stone"];
export const isCityKind = (kind: string) => ["plaster", "brick", "stone", "window", "bars", "panes", "awning", "shops", "posters", "lights"].includes(kind);

export interface CityLight { land: LandLight; y: number; clock: { value: number } }
type Shader = THREE.WebGLProgramParametersWithUniforms;

/** Down in the streets, less light comes from the sky than up on the roofs. The baked map of the ground tells how
 * much. Also gives each house a number of its own (vOwn), and vSpot. */
export function streetLight(shader: Shader, { land, y }: CityLight) {
  Object.assign(shader.uniforms, { uLandSun: { value: land.pictures.sun }, uLandMore: { value: land.pictures.more }, uLand: { value: [land.reach, land.shadowReach, land.x, land.z] } });
  shader.vertexShader = `varying vec3 vSpot, vOut;\nvarying float vOwn;\n${shader.vertexShader}`.replace("#include <worldpos_vertex>", /* glsl */ `
    #include <worldpos_vertex>
    vec4 spot0 = vec4(transformed, 1.0);
    vec3 out0 = objectNormal;
    vOwn = 0.0;
    #ifdef USE_INSTANCING
      spot0 = instanceMatrix * spot0;
      out0 = normalize(mat3(instanceMatrix) * out0);
      vOwn = floor(fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 4375.5453) * 256.0) / 256.0;
    #endif
    vSpot = (modelMatrix * spot0).xyz;
    vOut = out0;`);
  shader.fragmentShader = `varying vec3 vSpot, vOut;\nvarying float vOwn;\n${LAND_LIGHT}\n${shader.fragmentShader}`.replace("reflectedLight.indirectDiffuse *= vColor.a;", /* glsl */ `
    float open0 = texture2D(uLandMore, landAt(vSpot + vOut * 5.0)).r;
    open0 = mix(open0, 1.0, smoothstep(0.0, 26.0, vSpot.y - ${y.toFixed(1)}));
    reflectedLight.indirectDiffuse *= vColor.a * open0;
    reflectedLight.indirectSpecular *= open0;`);
}

const PANES = /* glsl */ `
  // Which kind of window it is, which pane of it, and where on that pane
  float kind0 = floor(vMapUv.x / 512.0 + 0.0001);
  vec2 pane = vec2(vMapUv.x - kind0 * 512.0, vMapUv.y), cell = floor(pane + vec2(0.0001, 0.0)), part = clamp(pane - cell, 0.0, 1.0);
  vec2 size0 = max(vec2(0.3), vColor.gb * vColor.gb * 8.0), at0 = part * size0, rim = min(at0, size0 - at0);
  // Rounded: from pixel to pixel they differ a little, and the dice would make noise of that
  float house0 = floor(vOwn * 256.0 + 0.5) / 256.0, wall1 = floor(vColor.r * 255.0 + 0.5) / 255.0;
  float own0 = hash21(cell * 1.37 + vec2(house0 * 91.0, wall1 * 57.0) + 3.1), own1 = hash21(cell.yx * 2.11 + vec2(own0 * 37.0, house0 * 17.0)), own2 = fract(own0 * 13.7 + own1 * 5.3);
  vec2 soft0 = max(fwidth(pane) * size0, vec2(0.002));
  // Thin bars fade out before they flicker
  #define BAR(d, w, s) ((1.0 - smoothstep((w), (w) + (s), (d))) * min(1.0, (w) / (s) + 0.15))
  bool isSash = kind0 < 0.5, isShop = kind0 > 1.5 && kind0 < 2.5, isTower = kind0 > 2.5 && kind0 < 3.5, isRibbon = kind0 > 3.5 && kind0 < 4.5, isLoft = kind0 > 4.5 && kind0 < 5.5, isDoor = kind0 > 5.5;
  float bar = max(BAR(rim.x, isSash ? 0.07 : isTower ? 0.035 : isShop ? 0.04 : 0.055, soft0.x), BAR(rim.y, isSash ? 0.07 : isTower ? 0.03 : 0.055, soft0.y));
  vec3 frame0 = isSash ? vec3(0.62, 0.6, 0.55) : isTower ? vec3(0.1, 0.11, 0.12) : vec3(0.035, 0.036, 0.04);
  if (isSash) {
    bar = max(bar, BAR(abs(at0.y - size0.y * 0.52), 0.035, soft0.y));
    bar = max(bar, BAR(abs(at0.x - size0.x * 0.5), 0.02, soft0.x));
  }
  if (isLoft) {
    vec2 grid = size0 / vec2(4.0, 4.0), near0 = abs(fract(at0 / grid + 0.5) - 0.5) * grid;
    bar = max(bar, max(BAR(near0.x, 0.025, soft0.x), BAR(near0.y, 0.025, soft0.y)));
  }
  if (isDoor) bar = max(bar, max(BAR(abs(at0.x - size0.x * 0.5), 0.03, soft0.x), BAR(at0.y, 0.24, soft0.y)));
  // Between the floors of a tower, the glass is closed
  float closed = isTower ? 1.0 - smoothstep(0.95, 0.95 + soft0.y, at0.y) : 0.0;

  // ── the room ─────────────────────────────────────────────────────────────
  vec3 out1 = normalize(vOut), right1 = normalize(cross(vec3(0.0, 1.0, 0.0), out1)), see = normalize(vSpot - cameraPosition);
  vec3 ray = vec3(dot(see, right1), see.y, max(0.02, -dot(see, out1)));
  // Rooms are wider than one pane
  float many = isShop ? 3.0 : isTower ? 4.0 : isRibbon ? 3.0 : 1.0, inRoom = mod(cell.x, many);
  vec3 room = vec3(size0.x * many + (isSash ? 1.6 : 0.4), size0.y + (isSash ? 1.0 : isShop ? 0.6 : 0.3), isShop ? 7.0 : isTower || isRibbon ? 8.0 : 4.2);
  vec3 from0 = vec3(inRoom * size0.x + at0.x + (isSash ? 0.8 : 0.2), at0.y + (isSash ? 0.75 : 0.0), 0.0);
  float roomOwn = hash21(vec2(floor(cell.x / many), cell.y) * 3.1 + vec2(house0 * 53.0, wall1 * 31.0));
  vec3 far0 = vec3((ray.x > 0.0 ? room.x - from0.x : from0.x) / max(abs(ray.x), 0.001), (ray.y > 0.0 ? room.y - from0.y : from0.y) / max(abs(ray.y), 0.001), room.z / ray.z);
  float hit = min(far0.x, min(far0.y, far0.z));
  vec3 spot1 = from0 + ray * hit;
  vec3 wall0 = mix(vec3(0.5, 0.46, 0.4), mix(vec3(0.42, 0.3, 0.22), vec3(0.3, 0.36, 0.38), fract(roomOwn * 7.0)), step(0.45, roomOwn));
  vec3 inside = wall0;
  if (hit == far0.y) inside = ray.y > 0.0 ? vec3(0.6) : vec3(0.2, 0.15, 0.11);
  else {
    // Pictures, shelves and furniture as patches of colour
    vec2 on = hit == far0.z ? spot1.xy : spot1.zy;
    vec2 many0 = isShop ? vec2(3.1, 2.2) : vec2(1.3, 1.6), patch0 = floor(on * many0), in0 = fract(on * many0);
    float dice0 = hash21(patch0 + roomOwn * 71.0), isThing = step(isShop ? 0.25 : 0.68, dice0) * step(0.1, in0.x) * step(in0.x, 0.9) * step(isShop ? 0.08 : 0.14, in0.y) * step(in0.y, isShop ? 0.35 + 0.5 * fract(dice0 * 61.0) : 0.86);
    // Shops have shelves up to where hands reach
    if (isShop) { isThing *= step(on.y, 2.25); inside *= on.y < 2.3 ? 0.45 : 1.0; inside = mix(inside, vec3(0.16, 0.12, 0.09), step(in0.y, 0.08) * step(on.y, 2.3)); }
    inside = mix(inside, mix(vec3(0.12, 0.09, 0.07) + 0.4 * fract(dice0 * 17.0), vec3(fract(dice0 * 17.0), fract(dice0 * 29.0) * 0.8, fract(dice0 * 43.0) * 0.7) * 0.6, isShop ? 0.4 : 0.15), isThing * 0.75);
    if (on.y < 0.8 && !isTower) inside *= 0.5;
  }
  // Day comes in from the window, and in some rooms a lamp is on
  float isLit = step(isShop ? 0.12 : isTower || isRibbon ? 0.55 : 0.8, fract(roomOwn * 23.0));
  inside *= 0.16 * exp(-spot1.z * 0.42) + isLit * (isShop ? 0.4 : 0.16) * vec3(1.0, 0.8, 0.55) * (0.5 + 0.5 * spot1.y / room.y);
  // Curtains and blinds
  if (isSash || kind0 == 1.0) {
    float cloth0 = own1 < 0.55 ? 0.1 + 0.32 * own2 : 0.0, folds = 0.75 + 0.25 * sin(at0.x * 55.0);
    float isCloth = max(step(part.x, cloth0), step(1.0 - cloth0, part.x)) * step(0.02, cloth0);
    float blind = own2 > 0.72 ? step(1.0 - 0.75 * own0, part.y) : 0.0;
    inside = mix(inside, mix(vec3(0.34, 0.32, 0.28), vec3(0.24, 0.2, 0.17), own0) * folds, isCloth);
    inside = mix(inside, vec3(0.32, 0.3, 0.26) * (0.85 + 0.15 * step(0.5, fract(at0.y * 16.0))), blind);
  }
  if (isTower || isRibbon) inside = mix(inside, vec3(0.2, 0.2, 0.19), step(1.0 - 0.6 * own1 * step(0.6, roomOwn), part.y));
  float glass = (1.0 - bar) * (1.0 - closed);
  diffuseColor = vec4(mix(isTower ? vec3(0.05, 0.075, 0.09) : vec3(0.012), frame0, bar), 1.0);`;

function windowLook(light: CityLight): THREE.MeshStandardMaterial {
  // Any picture makes three.js hand over the place on the wall
  const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  blank.needsUpdate = true;
  const look = patched(new THREE.MeshStandardMaterial({ vertexColors: true, map: blank, roughness: 0.06, metalness: 0 }), "city window", (shader) => {
    streetLight(shader, light);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${NOISE}`)
      .replace("diffuseColor.rgb *= vColor.rgb * vColor.rgb;", PANES)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(isTower ? 0.045 : 0.07, 0.5, bar);")
      // Glass with a thin coat of metal, as on towers, mirrors much more
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = 0.0;\nif (isTower) { metalnessFactor = 0.92 * (1.0 - bar); diffuseColor.rgb = mix(mix(vec3(0.34, 0.43, 0.47), vec3(0.2, 0.25, 0.28), closed), diffuseColor.rgb, bar); }\nelse if (isRibbon) { metalnessFactor = 0.6 * (1.0 - bar); diffuseColor.rgb = mix(vec3(0.24, 0.29, 0.3), diffuseColor.rgb, bar); }")
      .replace("#include <normal_fragment_maps>", /* glsl */ `
        // No pane is perfectly flat or straight, so each mirrors another part of the sky
        vec3 tilt = right1 * (own0 - 0.5 + 0.25 * sin(at0.x * 2.6 + own1 * 6.0)) + vec3(0.0, own1 - 0.5 + 0.25 * sin(at0.y * 2.1 + own0 * 6.0), 0.0);
        normal = normalize(normal + (viewMatrix * vec4(tilt * (isTower ? 0.016 : 0.022) * (1.0 - bar), 0.0)).xyz);`)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = inside * glass * (isTower ? 0.45 : 1.0);")
      .replace("reflectedLight.indirectSpecular *= open0;", /* glsl */ `
        // Low down, the glass mirrors the houses across the street and not the sky
        vec3 back0 = reflect(see, normalize((vec4(normal, 0.0) * viewMatrix).xyz));
        float line0 = 0.62 * (1.0 - open0) + 0.05 + 0.1 * softNoise(vec2(atan(back0.x, back0.z) * 9.0, vOwn * 9.0));
        reflectedLight.indirectSpecular *= mix(0.22, 1.0, smoothstep(line0 - 0.04, line0 + 0.03, back0.y));`);
  });
  look.addEventListener("dispose", () => blank.dispose());
  return look;
}

/** The look of a kind of part, or null when it is none of the city's own. */
export function cityLook(kind: string, pictures: CityPictures, light: CityLight): THREE.Material {
  const map = pictures.get(kind) ?? null, normalMap = pictures.get(`${kind}-slope`) ?? null, plain = { vertexColors: true, map } as const;
  if (kind === "window") return windowLook(light);
  if (kind === "bars" || kind === "panes") {
    const look = new THREE.MeshStandardMaterial({ map: pictures.get("posters") ?? null, color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: kind === "bars" ? 0.6 : 0.08, premultipliedAlpha: true });
    look.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", kind === "bars" ? /* glsl */ `
        float beside = abs(fract(vMapUv.x * 8.0) - 0.5) / 8.0, thin = max(fwidth(vMapUv.x), 0.0005);
        float cover = min(1.0, 0.011 / thin + 0.1) * (1.0 - smoothstep(0.011, 0.011 + thin, beside));
        cover = max(cover, 1.0 - smoothstep(0.05, 0.05 + fwidth(vMapUv.y), 1.0 - vMapUv.y));
        diffuseColor = vec4(vec3(0.016), mix(cover, 0.18, smoothstep(0.03, 0.12, thin)));` : "diffuseColor = vec4(vec3(0.5, 0.62, 0.6), 0.16);")
        .replace("#include <opaque_fragment>", "gl_FragColor = vec4(diffuseColor.rgb * diffuseColor.a * (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(0.001)) + reflectedLight.directSpecular + reflectedLight.indirectSpecular * (0.25 + 0.75 * diffuseColor.a), diffuseColor.a);")
        .replace("#include <premultiplied_alpha_fragment>", "");
    };
    look.customProgramCacheKey = () => `city ${kind}`;
    return look;
  }
  if (kind === "lights") return patched(new THREE.MeshStandardMaterial({ ...plain, map: pictures.get("posters") ?? null, roughness: 0.35 }), "city lights", (shader) => {
    shader.uniforms.uClock = light.clock;
    shader.vertexShader = `varying float vWay;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvWay = step(abs(instanceMatrix[2].x), abs(instanceMatrix[2].z));");
    shader.fragmentShader = `uniform float uClock;\nvarying float vWay;\n${shader.fragmentShader}`
      .replace("#include <map_fragment>", /* glsl */ `
        // Which of the three it is, and when it is on. Streets that cross take turns, both red for a moment
        float which = floor(vMapUv.x + 0.001), when = mod(uClock + vWay * 15.0, 30.0);
        float isOn = which < 0.5 ? step(13.0, when) : which < 1.5 ? step(11.0, when) * step(when, 13.0) : step(when, 11.0);
        float round0 = length(fract(vMapUv) - 0.5) * 2.0, disc = 1.0 - smoothstep(0.86, 0.96, round0);
        vec3 tone = which < 0.5 ? vec3(1.0, 0.03, 0.015) : which < 1.5 ? vec3(1.0, 0.42, 0.02) : vec3(0.03, 1.0, 0.38);
        diffuseColor.rgb = mix(vec3(0.012), tone * 0.05, disc);`)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = tone * disc * isOn * (3.4 - 1.5 * round0);");
  });
  const look = new THREE.MeshStandardMaterial({ ...plain, normalMap, roughness: kind === "shops" || kind === "posters" ? 0.4 : kind === "stone" ? 0.78 : 0.9, side: kind === "awning" ? THREE.DoubleSide : THREE.FrontSide });
  if (kind === "awning") look.map = pictures.get("posters") ?? null;
  return patched(look, `city ${kind}`, (shader) => {
    streetLight(shader, light);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${NOISE}`);
    // Each house has other shops
    if (kind === "shops") shader.vertexShader = shader.vertexShader.replace("vOwn = floor(", "vMapUv += vec2(floor(fract(sin(dot(instanceMatrix[3].xz, vec2(39.3, 11.1))) * 951.1) * 2.0) / 2.0, floor(fract(sin(dot(instanceMatrix[3].xz, vec2(7.7, 51.9))) * 713.7) * 16.0) / 16.0);\n vOwn = floor(");
    if (kind === "awning") shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", /* glsl */ `
      vec3 cloth = vOwn < 0.25 ? vec3(0.28, 0.02, 0.02) : vOwn < 0.5 ? vec3(0.03, 0.12, 0.07) : vOwn < 0.75 ? vec3(0.03, 0.06, 0.16) : vec3(0.4, 0.2, 0.03);
      float stripe = smoothstep(0.24, 0.26, abs(fract(vMapUv.x * 1.6) - 0.5));
      diffuseColor.rgb = mix(cloth, vec3(0.62, 0.59, 0.52), vOwn * 7.0 - floor(vOwn * 7.0) > 0.35 ? stripe : 0.0);`);
    // Rain leaves dark streaks, and the street dust at the foot of the wall
    if (TINTED.includes(kind)) shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", /* glsl */ `
      #include <map_fragment>
      float up0 = vSpot.y - ${light.y.toFixed(1)}, side0 = dot(vSpot.xz, vec2(-vOut.z, vOut.x));
      float streaks = softNoise(vec2(side0 * 2.6, vSpot.y * 0.13 + vOwn * 40.0)) * 0.6 + softNoise(vec2(side0 * 8.0, vSpot.y * 0.3)) * 0.4;
      diffuseColor.rgb *= 0.8 + 0.3 * softNoise(vec2(side0, vSpot.y) * 0.21 + vOwn * 9.0) - 0.16 * smoothstep(0.5, 0.85, streaks);
      diffuseColor.rgb *= mix(vec3(0.62, 0.59, 0.55), vec3(1.0), smoothstep(0.0, 1.1 + streaks, up0));`);
  });
}
