// How the ground is painted: grass, forest floor, paths, sand, rock and snow, each with its own
// picture from surfaces.ts, and edges that follow the stones and blades instead of a line.

import { LAND_SHADER } from "../maps";
import { SURFACES } from "./dress";
import { layerOf } from "./surfaces";

export const LAND_TOP = /* glsl */ `
  varying vec3 vLand;
  varying vec3 vLandNormal;
  ${LAND_SHADER}
  ${SURFACES}
  /** With the size of a pixel handed in, so that it also works inside an "if". */
  vec4 landSkin(int layer, vec2 metres, vec2 dx, vec2 dy, float size) {
    float s = 1.0 / (SURFACE_SIZE[layer] * size);
    return textureGrad(uSurfaces, vec3(metres * s, float(layer)), dx * s, dy * s);
  }
  vec2 leanOf(vec4 skin) { return skin.ba * 2.0 - 1.0; }`;

const [ROCK, GRASS, EARTH, SAND, LITTER, SNOW] = (["rock", "grass", "earth", "sand", "litter", "snow"] as const).map(layerOf);

/** Leaves landLean (in the world) and landRough for the light. */
export const LAND_COLOR = /* glsl */ `
  vec2 at = vLand.xz, atX = dFdx(at), atY = dFdy(at);
  vec3 up = normalize(vLandNormal);
  float steep = 1.0 - up.y, isFar = step(330.0, at.y);
  vec4 nature = landNature(at);
  float fine = landNoise(at * 3.1), wide = landNoise(at * 0.37 + 5.0);
  vec3 landLean = vec3(0.0);
  float landRough = 1.0;

  // Grass, seen from above. A second, larger picture keeps the first from repeating to the eye
  vec4 blades = landSkin(${GRASS}, at, atX, atY, 1.0), tufts = landSkin(${GRASS}, at.yx + 3.3, atX.yx, atY.yx, 3.7);
  float turf = blades.r * 0.62 + tufts.r * 0.38;
  vec3 land = grassColor(at, nature.b, clamp(0.12 + 0.98 * turf + 0.16 * (fine - 0.5), 0.0, 1.0));
  landLean.xz = leanOf(blades) * 0.75 + leanOf(tufts).yx * 0.35;

  float littered = nature.b * smoothstep(0.3, 0.62, landNoise(at * 0.9) + 0.35 * (blades.r - 0.5));
  if (littered > 0.01) {
    vec4 skin = landSkin(${LITTER}, at, atX, atY, 1.0);
    vec3 leaf = mix(vec3(0.2, 0.13, 0.06), vec3(0.36, 0.22, 0.08), skin.g);
    leaf = mix(vec3(0.085, 0.065, 0.035), leaf, smoothstep(0.02, 0.25, skin.g)) * (0.45 + 1.1 * skin.r);
    land = mix(land, leaf, littered * 0.9);
    landLean.xz = mix(landLean.xz, leanOf(skin) * 0.9, littered);
  }

  // Bare rock where it is too steep for soil
  float stony = smoothstep(0.2, 0.34, steep + 0.12 * (fine - 0.5) + 0.1 * (turf - 0.4));
  if (stony > 0.01) {
    bool isSide = abs(up.x) > abs(up.z);
    vec2 wall = isSide ? vLand.zy : vLand.xy;
    vec2 wx = dFdx(wall), wy = dFdy(wall);
    vec4 skin = landSkin(${ROCK}, wall, wx, wy, 1.0), more = landSkin(${ROCK}, wall + 1.7, wx, wy, 3.1);
    float tone = skin.r * 0.6 + more.r * 0.4;
    vec3 rock = mix(vec3(0.2, 0.18, 0.155), vec3(0.52, 0.47, 0.4), smoothstep(0.12, 0.8, tone));
    rock = mix(rock, rock * vec3(0.84, 0.93, 1.1), isFar);
    // Damp streaks that run down, and moss on what lies flatter
    rock *= 0.82 + 0.3 * landNoise(vec2((isSide ? vLand.z : vLand.x) * 1.3, vLand.y * 0.12));
    rock = mix(rock, vec3(0.13, 0.19, 0.05) * (0.6 + tone), smoothstep(0.52, 0.3, steep + 0.4 * (tone - 0.5)) * 0.75);
    land = mix(land, rock, stony);
    vec2 lean = leanOf(skin) * 1.1 + leanOf(more) * 0.8;
    landLean = mix(landLean, isSide ? vec3(0.0, lean.y, lean.x) : vec3(lean, 0.0), stony);
  }

  float sandy = smoothstep(0.36, 0.64, nature.g + 0.25 * (fine - 0.5) - 0.16 * (turf - 0.4));
  sandy *= 1.0 - isFar * smoothstep(0.25, 0.42, steep); // bare rock behind the falls
  float wet = smoothstep(0.42, 0.06, vLand.y + 0.05 * (fine - 0.5));
  if (sandy > 0.01) {
    vec4 skin = landSkin(${SAND}, at + 0.6 * vec2(wide, -wide), atX, atY, 1.0);
    vec3 sand = mix(vec3(0.66, 0.52, 0.31), vec3(0.84, 0.71, 0.48), 0.35 * wide + 0.65 * smoothstep(0.25, 0.75, skin.r));
    sand *= 1.0 - 0.3 * step(0.988, skin.g); // a dark grain here and there
    land = mix(land, sand, sandy);
    landLean.xz = mix(landLean.xz, leanOf(skin) * mix(1.0, 0.25, wet), sandy);
  }

  float trodden = nature.r + 0.3 * (fine - 0.5);
  if (trodden > 0.2) {
    vec4 skin = landSkin(${EARTH}, at, atX, atY, 1.0), more = landSkin(${EARTH}, at.yx + 1.1, atX.yx, atY.yx, 2.9);
    // Stones lie on top at the edges, and grass grows in between them
    trodden = smoothstep(0.34, 0.62, trodden + 0.22 * skin.g - 0.3 * (turf - 0.36));
    float tone = skin.r * 0.65 + more.r * 0.35;
    vec3 earth = mix(vec3(0.3, 0.205, 0.12), vec3(0.62, 0.47, 0.3), smoothstep(0.18, 0.78, tone + 0.2 * (wide - 0.5)));
    earth = mix(earth, mix(vec3(0.4, 0.36, 0.31), vec3(0.72, 0.66, 0.57), skin.r), skin.g * 0.85);
    earth = mix(earth, vec3(0.7, 0.6, 0.46) * (0.7 + 0.6 * tone), 0.3 * smoothstep(0.55, 0.75, landNoise(at * 0.9 + 40.0)));
    float share = trodden * (1.0 - sandy * 0.55);
    land = mix(land, earth, share);
    landLean.xz = mix(landLean.xz, leanOf(skin) + leanOf(more).yx * 0.5, share);
  } else trodden = 0.0;

  // Snow lies thickest on the grass, thinly on paths, and not where the waves reach
  float snow = uSnow * smoothstep(0.55, 1.5, vLand.y + 0.5 * (fine - 0.5)) * (1.0 - 0.7 * trodden) * (1.0 - 0.45 * sandy) * smoothstep(0.4, 0.22, steep);
  snow *= smoothstep(0.05, 0.4, 0.55 + 0.6 * landNoise(at * 0.23) - 0.35 * nature.b);
  if (snow > 0.01) {
    vec4 skin = landSkin(${SNOW}, at, atX, atY, 1.0), more = landSkin(${SNOW}, at.yx, atX.yx, atY.yx, 4.3);
    snow = smoothstep(0.25, 0.7, snow + 0.5 * (skin.r - 0.5));
    land = mix(land, mix(vec3(0.7, 0.79, 0.92), vec3(0.93, 0.95, 0.98), smoothstep(0.3, 0.7, 0.5 * skin.r + 0.5 * more.r)), snow);
    landLean.xz = mix(landLean.xz, leanOf(skin) * 0.7 + leanOf(more).yx * 0.8, snow);
    landRough = mix(landRough, 0.72, snow);
    // Crystals that flash as you walk by
    float glint = step(0.996, skin.g) * step(0.6, fract(skin.g * 917.0 + dot(normalize(vViewPosition), vec3(9.0, 13.0, 7.0))));
    land += glint * snow * smoothstep(16.0, 5.0, length(vViewPosition)) * 1.6;
  }

  // Wet and dark where the waves have just been
  land *= mix(1.0, 0.6, wet);
  landRough = mix(landRough, 0.32, wet * sandy);
  land = mix(land, vec3(0.1, 0.28, 0.32), smoothstep(-0.3, -4.0, vLand.y) * 0.8);
  diffuseColor.rgb = land;`;

export const LAND_NORMAL = /* glsl */ `
  normal = normalize((viewMatrix * vec4(normalize(up + landLean * mix(1.0, 0.4, smoothstep(0.0, -1.5, vLand.y))), 0.0)).xyz);`;
