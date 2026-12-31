// The city's streets with their markings, its pavements, lawns and car park, and the walls of the tunnel.

import * as THREE from "three";
import { STOP_LINE } from "../rules/city-fill.ts";
import { MEDIAN, PATH, type City } from "../rules/city.ts";
import type { CityShapes } from "../rules/city-shapes.ts";
import type { Shape } from "../rules/shapes.ts";
import { TUBE } from "../rules/tunnel.ts";
import { GRASS_PAINT, LAMP_EVERY, NOISE, groundMaterial, type GroundPictures, type GroundSet } from "./ground-look";
import type { LandLight } from "./land-light";

/** Asphalt that thousands of cars drive on: mended here and there, with oil where they wait. */
const CITY_WORN = /* glsl */ `
  float patches = softNoise(spot * 0.05) * 0.5 + softNoise(spot * 0.31) * 0.3 + softNoise(spot * 1.9) * 0.2;
  ground = mix(vec3(dot(ground, vec3(0.3, 0.5, 0.2))), ground, 0.35) * (0.66 + 0.4 * patches);
  rough = clamp(0.6 + 0.3 * rough - 0.12 * patches, 0.0, 1.0);`;

const STREET_PAINT = /* glsl */ `${CITY_WORN}
  float along = vPlace.x, across = vPlace.y, half0 = vPlace.z, edge = half0 - abs(across), long0 = vStreet.x;
  float code = floor(vStreet.y + 0.5), isRing = step(64.0, code), isWide = mod(code, 2.0), hasMiddle = mod(floor(code / 2.0), 2.0);
  float end0 = mod(floor(code / 4.0), 4.0), end1 = mod(floor(code / 16.0), 4.0) * (1.0 - isRing);
  float fine = max(fwidth(across), 0.004), fineA = max(fwidth(along), 0.004);
  // Metres to each end. Whoever drives to it is on the right of the street
  float to0 = along, to1 = long0 - along, near0 = min(to0, to1), end = to0 < to1 ? end0 : end1, isComing = to0 < to1 ? step(across, 0.0) : step(0.0, across);
  #define LINE(d, w, f) (1.0 - smoothstep((w) - (f) * 0.5, (w) + (f) * 0.5, abs(d)))
  // Mended places
  vec2 mend0 = floor(vec2(along / 7.0, across / 3.1)), in0 = fract(vec2(along / 7.0, across / 3.1));
  float mend = step(0.9, hash21(mend0 + long0)) * step(0.06, in0.x) * step(in0.x, 0.5 + 0.4 * hash21(mend0 + 5.0)) * step(0.1, in0.y) * step(in0.y, 0.85);
  ground *= 1.0 - 0.28 * mend;
  // Wheels polish two tracks in each lane, and between them oil drips
  float lane = isWide > 0.5 ? (half0 - (hasMiddle > 0.5 ? ${MEDIAN.toFixed(1)} : 0.0)) / 2.0 : half0, inLane = abs(across) - (hasMiddle > 0.5 ? ${MEDIAN.toFixed(1)} : 0.0);
  float fromLane = mod(inLane, lane) - lane * 0.5;
  ground *= 1.0 - 0.13 * exp(-pow((abs(fromLane) - 0.8) / 0.35, 2.0)) - 0.16 * exp(-fromLane * fromLane * 5.0) * (0.4 + softNoise(spot * 0.4)) * (end > 1.5 ? 1.0 - 0.6 * smoothstep(12.0, 45.0, near0) : 0.4);
  float worn = smoothstep(0.2, 0.5, softNoise(spot * 3.1) * 0.5 + softNoise(spot * 11.0) * 0.5);
  float stop = end > 1.5 ? ${STOP_LINE.toFixed(1)} : 1.6, isOpen = isRing > 0.5 ? 1.0 : step(stop, near0);
  // The middle: a dashed line, two lines on the avenue, none where trees stand
  float dash = LINE(fract(along / 6.0) * 6.0 - 1.5, 1.5, fineA), white = 0.0;
  white += isOpen * (1.0 - hasMiddle) * (isWide > 0.5 ? max(LINE(across - 0.16, 0.06, fine), LINE(across + 0.16, 0.06, fine)) : LINE(across, 0.06, fine) * dash);
  white += isOpen * isWide * LINE(inLane - lane, 0.06, fine) * dash;
  // The edge of the lanes, where cars may stop beside it
  white += isOpen * LINE(edge - 0.35, 0.05, fine) * 0.8;
  if (end > 1.5) {
    white += isComing * LINE(near0 - stop + 0.2, 0.2, fineA) * step(0.35, edge) * step(hasMiddle * ${(MEDIAN + 0.3).toFixed(1)}, abs(across));
    // Stripes for people to cross
    float inside = LINE(near0 - 8.5, 1.6, fineA) * step(0.3, edge);
    white += inside * LINE(fract(across + 0.5) - 0.5, 0.25, fine);
  } else if (end > 0.5 && isRing < 0.5) white += isComing * LINE(near0 - 1.0, 0.18, fineA) * step(0.4, fract(across * 1.25)) * step(0.35, edge);
  ground = mix(ground, vec3(0.6, 0.6, 0.57), min(1.0, white) * (0.3 + 0.62 * worn));
  // Lids over the sewers
  vec2 lid0 = vec2(mod(along + 17.0, 43.0) - 21.0, abs(across) - lane * 0.52);
  float lid = length(lid0), isLid = 1.0 - smoothstep(0.34, 0.34 + fine, lid);
  ground = mix(ground, vec3(0.05, 0.046, 0.042) * (0.7 + 0.6 * step(0.5, fract(lid0.x * 12.0)) * step(0.5, fract(lid0.y * 12.0))) * (1.0 - 0.6 * step(0.3, lid)), isLid * step(${(STOP_LINE + 3).toFixed(1)}, near0));
  // Dust and leaves in the gutter
  float gutter = 1.0 - smoothstep(0.05, 0.6, edge + 0.3 * (softNoise(spot * 2.3) - 0.5));
  ground = mix(ground, vec3(0.06, 0.054, 0.045) * (0.6 + 0.8 * softNoise(spot * 21.0)), gutter * 0.7);
  rough = mix(rough, 0.55, min(1.0, white));`;

/** Crossings, and the roundabout with its two lanes. */
const floorPaint = ({ x, z, radius, island }: City["plan"]["circle"]) => /* glsl */ `${CITY_WORN}
  // Where cars turn, their tyres leave dark bends
  ground *= 1.0 - 0.14 * smoothstep(0.5, 0.8, softNoise(spot * 0.6 + 7.0));
  vec2 round0 = vec2(vSpot.x - ${x.toFixed(1)}, vSpot.z - ${z.toFixed(1)});
  float away0 = length(round0), fine = max(fwidth(away0), 0.004), middle = ${((radius + island) / 2).toFixed(1)}, turn0 = atan(round0.y, round0.x) * middle / 6.0;
  float dash = 1.0 - smoothstep(0.25 - fine / 12.0, 0.25 + fine / 12.0, abs(fract(turn0 + 0.5) - 0.5));
  float white = (1.0 - smoothstep(0.06 - fine * 0.5, 0.06 + fine * 0.5, abs(away0 - middle))) * dash;
  white = max(white, 1.0 - smoothstep(0.06 - fine * 0.5, 0.06 + fine * 0.5, abs(away0 - ${(island + 0.5).toFixed(1)})));
  float worn = smoothstep(0.2, 0.5, softNoise(spot * 3.1) * 0.5 + softNoise(spot * 11.0) * 0.5);
  ground = mix(ground, vec3(0.6, 0.6, 0.57), white * (0.3 + 0.62 * worn));`;

const WALK_PAINT = /* glsl */ `
  float dirt = softNoise(spot * 0.4) * 0.5 + softNoise(spot * 2.7) * 0.3 + softNoise(spot * 9.0) * 0.2;
  ground *= 0.78 + 0.36 * dirt;
  // Chewing gum, and slabs that were laid later
  vec2 gum = fract(spot * 1.9) - 0.5, own = floor(spot * 1.9);
  ground *= 1.0 - 0.4 * step(0.86, hash21(own)) * (1.0 - smoothstep(0.02, 0.035, length(gum + (hash21(own + 3.0) - 0.5) * 0.6))) * (1.0 - isFar);
  ground *= 0.94 + 0.1 * step(0.8, hash21(floor(vec2(spot.x / 3.6, spot.y / 1.8))));
  rough = 0.72 + 0.25 * rough;`;

const KERBSTONE_PAINT = /* glsl */ `
  // Stones a metre long, black where tyres touch them
  float joint = abs(fract(vPlace.x) - 0.5), fine = max(fwidth(vPlace.x), 0.004);
  ground = mix(ground, vec3(dot(ground, vec3(0.33))), 0.6) * (0.98 + 0.2 * hash21(vec2(floor(vPlace.x), 3.0)));
  ground *= 1.0 - 0.55 * smoothstep(0.488 - fine, 0.495, joint) * (1.0 - isFar);
  ground *= mix(1.0, 0.5 + 0.4 * softNoise(vec2(vPlace.x * 0.7, 2.0)), 1.0 - smoothstep(0.05, 0.24, vPlace.y));
  rough = 0.8;`;

/** Mown grass, with paths of fine gravel through the park. As onPath in rules/city.ts. */
const LAWN_PAINT = /* glsl */ `${GRASS_PAINT}
  vec2 park = vPlace.xy;
  float ragged = 0.3 * (softNoise(spot * 1.7) - 0.5) + 0.12 * (softNoise(spot * 9.0) - 0.5);
  float path = min(min(abs(park.y - sin(park.x * 0.045) * 7.0), abs(park.x - sin(park.y * 0.05) * 6.0)), abs(length(park) - 15.0)) - ${PATH.toFixed(2)} + ragged;
  if (abs(park.x) < 5000.0) {
    vec3 stones = vec3(0.3, 0.25, 0.185) * (0.72 + 0.4 * softNoise(spot * 0.6) + 0.35 * (softNoise(spot * 34.0) - 0.5) * (1.0 - isFar));
    ground = mix(stones, ground * mix(0.72, 1.0, smoothstep(0.0, 0.5, path)), smoothstep(-0.05, 0.06, path));
    rough = mix(0.95, rough, smoothstep(-0.05, 0.05, path));
  }`;

/** Bays along both long sides, and the round marks of those who came to drift. */
const lotPaint = (wide: number, deep: number) => /* glsl */ `${CITY_WORN}
  vec2 at0 = vPlace.xy, off = vec2(${wide.toFixed(2)}, ${deep.toFixed(2)}) - abs(at0);
  float fine = max(fwidth(at0.x), 0.004), bay = abs(fract(at0.x / 2.7) - 0.5) * 2.7;
  float white = smoothstep(1.35 - 0.06 - fine, 1.35 - 0.05, bay) * step(1.0, off.y) * step(off.y, 6.2) * step(9.0, off.x) * step(8.0, abs(at0.x)) * step(9.0, abs(abs(at0.x) - 84.0));
  float worn = smoothstep(0.2, 0.5, softNoise(spot * 3.1) * 0.5 + softNoise(spot * 11.0) * 0.5);
  ground = mix(ground, vec3(0.6, 0.6, 0.57), white * (0.25 + 0.6 * worn));
  float black = 0.0;
  for (int i = 0; i < 9; i++) {
    float n = float(i), size = 7.0 + 9.0 * hash21(vec2(n, 2.0)), turn = 6.28 * hash21(vec2(n, 5.0));
    vec2 to = at0 - vec2((n - 4.0) * 21.0 + 8.0 * hash21(vec2(n, 9.0)), 24.0 * (hash21(vec2(n, 7.0)) - 0.5));
    float ring = abs(abs(length(to) - size) - 0.78), arc0 = fract((atan(to.y, to.x) + turn) / 6.2831853);
    black = max(black, (1.0 - smoothstep(0.1, 0.16 + fine, ring)) * smoothstep(0.0, 0.1, arc0) * (1.0 - smoothstep(0.5, 0.75, arc0)) * (0.3 + 0.4 * hash21(vec2(n, 11.0))));
  }
  ground = mix(ground, vec3(0.018), black);`;

interface Layer { shape: Shape; street?: Float32Array; look: THREE.Material; order: number }

/** Everything of the city that lies flat, from below to above. */
export function cityGround({ floor, streets, kerbs, walks, lawns, lots }: CityShapes, city: City, pictures: GroundSet, light: LandLight): Layer[] {
  const asphalt = { light, pictures: pictures.asphalt, size: 2.6, bumps: 0.5 }, lot = city.blocks.find(({ use }) => use === "lot");
  const street = groundMaterial({ ...asphalt, paint: STREET_PAINT, hasPlace: true }, 1.5), before = street.onBeforeCompile;
  street.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.vertexShader = `attribute vec2 street;\nvarying vec2 vStreet;\n${shader.vertexShader}`.replace("vPlace = place;", "vPlace = place; vStreet = street;");
    shader.fragmentShader = `varying vec2 vStreet;\n${shader.fragmentShader}`;
  };
  // The floor is under everything, so it alone isn't drawn nearer than it is
  return [
    { shape: floor, look: groundMaterial({ ...asphalt, paint: floorPaint(city.plan.circle) }), order: 1 },
    { shape: streets, street: streets.street, look: street, order: 2 },
    { shape: walks, look: groundMaterial({ light, pictures: pictures.paving, size: 1.8, bumps: 0.7, paint: WALK_PAINT }, 0.5), order: 1 },
    { shape: kerbs, look: groundMaterial({ light, pictures: pictures.concrete, size: 2, bumps: 0.4, paint: KERBSTONE_PAINT, hasPlace: true }, 2), order: 3 },
    { shape: lawns, look: groundMaterial({ light, pictures: pictures.grass, size: 3.2, bumps: 0.9, shine: 0.35, paint: LAWN_PAINT, hasPlace: true }, 0.5), order: 1 },
    { shape: lots, look: groundMaterial({ ...asphalt, paint: lot ? lotPaint((lot.x[1] - lot.x[0]) / 2, (lot.z[1] - lot.z[0]) / 2) : CITY_WORN, hasPlace: true }, 0.5), order: 1 },
  ].filter(({ shape }) => shape.index.length);
}

/** Tiled walls, concrete above them, and two rows of lamps under the roof. No sun and no sky reach it. */
export function tunnelLook({ color, shape }: GroundPictures): THREE.MeshStandardMaterial {
  const look = new THREE.MeshStandardMaterial({ roughness: 0.6, shadowSide: THREE.DoubleSide });
  look.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uColor: { value: color }, uShape: { value: shape } });
    shader.vertexShader = `attribute vec3 place;\nvarying vec3 vPlace;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlace = place;");
    shader.fragmentShader = `varying vec3 vPlace;\nuniform sampler2D uColor, uShape;\n${NOISE}\n${shader.fragmentShader}`
      .replace("#include <map_fragment>", /* glsl */ `
        vec3 wall = texture2D(uColor, vPlace.xy / 3.0).rgb;
        float up = vPlace.z, tiles = step(0.3, up) * (1.0 - smoothstep(3.0, 3.02, up)), fine = max(fwidth(vPlace.x), fwidth(up));
        vec2 tile = fract(vec2(vPlace.x / 0.6, up / 0.3)), rim = min(tile, 1.0 - tile) * vec2(0.6, 0.3);
        float joint = (1.0 - smoothstep(0.004, 0.006 + fine, min(rim.x, rim.y))) * min(1.0, 0.012 / fine);
        wall = mix(wall * 0.75, mix(vec3(0.62, 0.6, 0.53) * (0.92 + 0.1 * hash21(floor(vec2(vPlace.x / 0.6, up / 0.3)))), vec3(0.25), joint), tiles);
        // A coloured band along the tiles, and soot from the road
        wall = mix(wall, vec3(0.03, 0.17, 0.13), step(1.5, up) * step(up, 1.8));
        float soot = softNoise(vec2(vPlace.x * 0.08, up * 0.7)) * 0.6 + softNoise(vec2(vPlace.x * 0.9, up * 2.0)) * 0.4;
        wall *= mix(0.45 + 0.3 * soot, 0.8 + 0.3 * soot, smoothstep(0.0, 1.5, up));
        diffuseColor.rgb = wall;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.9, 0.28, tiles);")
      .replace("vec3 outgoingLight =", /* glsl */ `
        // Lamps hang right and left of the middle of the roof
        float at0 = (fract(vPlace.x / ${LAMP_EVERY.toFixed(1)}) - 0.5) * ${LAMP_EVERY.toFixed(1)}, high0 = ${(TUBE.high - 0.45).toFixed(2)};
        float isRoof = smoothstep(${(TUBE.wall + 1.2).toFixed(1)}, ${(TUBE.high - 0.5).toFixed(1)}, up);
        float lamp0 = step(${(TUBE.high - 0.75).toFixed(2)}, up) * step(up, ${(TUBE.high - 0.42).toFixed(2)}) * step(abs(at0), 1.1);
        float below = high0 - up, fall = 1.0 / (1.0 + (at0 * at0 + below * below) * 0.09);
        vec3 glow = vec3(1.0, 0.86, 0.62) * (0.62 * fall + 0.24);
        reflectedLight.directDiffuse *= 0.0; reflectedLight.directSpecular *= 0.0;
        reflectedLight.indirectDiffuse = diffuseColor.rgb * glow * mix(1.0, 0.75, isRoof);
        // Wet looking tiles mirror the row of lamps
        reflectedLight.indirectSpecular = vec3(1.0, 0.86, 0.62) * tiles * 0.05 * fall;
        totalEmissiveRadiance = vec3(1.0, 0.88, 0.66) * 7.0 * lamp0;
        vec3 outgoingLight =`);
  };
  look.customProgramCacheKey = () => "tunnel";
  return look;
}
