// The ground, painted with photos (see models/world/ground.py): a gravel path with worn
// edges, dry grass and layered cliffs. Add two separate layers for paving and beach sand.

import { LAND_TOP } from "../textures/land";
import { PHOTO_METRES, type Photo } from "../textures/sizes";
import { layerOf } from "../textures/surfaces";
import { WEAR } from "../textures/wear";

/** The squares in skins.webp and bumps.webp, from the top. */
export const SKIN = { gravel: 0, stones: 1, grass: 2, cliff: 3, plaster: 4, roof: 5 } as const;
export const SKIN_COUNT = Object.keys(SKIN).length;
const PAVING = SKIN_COUNT, STRAND = PAVING + 1;
/** Which photo, and how large it is, for skinAt. */
const photo = (name: Photo) => PHOTO_METRES[name].toFixed(2);

/** How green or golden a meadow is here: 0 is lush, 1 is dry. Needs LAND_SHADER. */
export const MEADOW = /* glsl */ `
  float meadowDry(vec2 at) {
    return clamp(landNoise(at * 0.055 + 17.0) * 0.75 + landNoise(at * 0.23 + 4.0) * 0.45 - 0.12, 0.0, 1.0);
  }
  /** The colour of a meadow seen from afar, from the roots (0) to the tips (1). */
  vec3 meadowColor(float dry, float forest, float up) {
    vec3 low = mix(vec3(0.05, 0.07, 0.018), vec3(0.11, 0.095, 0.035), dry);
    vec3 high = mix(vec3(0.15, 0.175, 0.055), vec3(0.3, 0.27, 0.115), dry);
    high = mix(high, vec3(0.11, 0.155, 0.045), forest * 0.8);
    low = mix(low, vec3(0.035, 0.045, 0.018), forest * 0.6);
    high = mix(high, vec3(0.46, 0.31, 0.1), uAutumn * 0.6);
    return mix(low, high, up);
  }`;

export const REAL_LAND_TOP = /* glsl */ `
  ${LAND_TOP}
  ${MEADOW}
  ${WEAR}
  uniform vec3 uFeet[4];
  uniform vec4 uBody;
  uniform highp sampler2DArray uSkins, uBumps;
  /** Colour and roughness, and in the other how the photo leans to the east and south, how high it is, and whether that is hollow or stands out. */
  void skinAt(int layer, vec2 metres, vec2 dx, vec2 dy, float size, out vec4 color, out vec4 bump) {
    vec3 spot = vec3(metres / size, float(layer));
    color = textureGrad(uSkins, spot, dx / size, dy / size);
    bump = textureGrad(uBumps, spot, dx / size, dy / size);
    bump.xy = (bump.xy * 2.0 - 1.0) * vec2(1.0, -1.0);
  }
  /**
   * How far the photo has to move so that you look into its joints: the way of your eye through the
   * stones, whose tops lie level with the ground, so that nobody sinks in. slope: metres sideways
   * for one metre down, deep: metres from the top to the bottom.
   */
  vec2 landDepth(int layer, vec2 metres, vec2 dx, vec2 dy, float size, vec2 slope, float deep, float share) {
    vec2 moved = vec2(0.0);
    #ifdef LAND_DEPTH
      if (share > 0.01) {
        const float STEPS = 10.0;
        vec2 most = slope * deep * share;
        moved = most;
        float before = 0.0, over = 1.0 - textureGrad(uBumps, vec3(metres / size, float(layer)), dx / size, dy / size).b;
        for (float i = 1.0; i <= STEPS; i++) {
          float down = i / STEPS;
          float under = 1.0 - textureGrad(uBumps, vec3((metres + most * down) / size, float(layer)), dx / size, dy / size).b - down;
          if (under <= 0.0) {
            moved = most * (before + (over / max(0.0001, over - under)) / STEPS);
            break;
          }
          before = down;
          over = under;
        }
      }
    #endif
    return moved;
  }`;

const [SAND, LITTER, SNOW] = (["sand", "litter", "snow"] as const).map(layerOf);

export const REAL_LAND_COLOR = /* glsl */ `
  vec2 at = vLand.xz, atX = dFdx(at), atY = dFdy(at);
  vec3 up = normalize(vLandNormal);
  float steep = 1.0 - up.y, isFar = step(330.0, at.y);
  vec4 nature = landNature(at);
  float fine = landNoise(at * 3.1), wide = landNoise(at * 0.37 + 5.0);
  float away = length(vViewPosition);
  vec3 ray = (vLand - cameraPosition) / max(0.001, away);
  vec2 slope = ray.xz / max(0.22, -ray.y);
  float deepShare = smoothstep(12.0, 7.5, away) * step(ray.y, -0.02);
  vec3 landLean = vec3(0.0);
  float landRough, landOut; // how rough, and whether it is hollow (0) or stands out (1)
  vec4 color, bump, color2, bump2;

  // Soil and dry stalks. Two sizes, turned against each other, hide that a photo repeats
  skinAt(${SKIN.grass}, at, atX, atY, ${photo("grass")}, color, bump);
  skinAt(${SKIN.grass}, at.yx * vec2(1.0, -1.0) + 2.7, atX.yx * vec2(1.0, -1.0), atY.yx * vec2(1.0, -1.0), 7.3, color2, bump2);
  float dry = meadowDry(at), turf = bump.b * 0.6 + bump2.b * 0.4;
  vec3 straw = color.rgb * color2.rgb * 3.6;
  // Up close you see the ground between the stalks, from afar the meadow itself
  float asMeadow = smoothstep(9.0, 34.0, away);
  vec3 land = mix(straw * mix(vec3(0.42, 0.5, 0.26), vec3(0.8, 0.72, 0.45), dry), meadowColor(dry, nature.b, 0.42 + 0.75 * (turf - 0.5) + 0.3 * (fine - 0.5) + 0.35 * (wide - 0.5)), mix(0.35, 0.92, asMeadow));
  landLean.xz = bump.xy * 0.8 + bump2.yx * 0.35;
  landRough = mix(color.a, 1.0, asMeadow);
  landOut = mix(bump.a, 0.5, asMeadow);
  landLean += uAirSun * (0.35 + 0.5 * asMeadow);

  float littered = nature.b * smoothstep(0.3, 0.62, landNoise(at * 0.9) + 0.35 * (turf - 0.5));
  if (littered > 0.01) {
    vec4 skin = landSkin(${LITTER}, at * 2.7, atX * 2.7, atY * 2.7, 1.0);
    vec3 leaf = mix(vec3(0.15, 0.105, 0.06), vec3(0.24, 0.16, 0.08), skin.g);
    leaf = mix(vec3(0.095, 0.075, 0.045), leaf, smoothstep(0.02, 0.25, skin.g)) * (0.55 + 0.9 * skin.r) * (0.75 + 0.5 * turf);
    land = mix(land, leaf, littered * 0.85);
    landLean.xz = mix(landLean.xz, leanOf(skin) * 0.9, littered);
    landRough = mix(landRough, 0.92, littered);
  }

  // Cliffs, where it is too steep for soil: seen from two sides, and softly from one to the other
  float stony = smoothstep(0.17, 0.3, steep + 0.12 * (fine - 0.5) + 0.12 * (turf - 0.5));
  if (stony > 0.01) {
    float side = smoothstep(0.4, 0.6, abs(up.x) / (abs(up.x) + abs(up.z) + 0.0001) + 0.2 * (wide - 0.5));
    vec3 down = vec3(1.0, 1.0, -1.0);
    vec2 a = vec2(vLand.z, -vLand.y), b = vec2(vLand.x, -vLand.y);
    vec3 dX = dFdx(vLand), dY = dFdy(vLand);
    skinAt(${SKIN.cliff}, a, vec2(dX.z, -dX.y), vec2(dY.z, -dY.y), ${photo("cliff")}, color, bump);
    skinAt(${SKIN.cliff}, b + 1.3, vec2(dX.x, -dX.y), vec2(dY.x, -dY.y), ${photo("cliff")}, color2, bump2);
    vec3 rock = mix(color2.rgb, color.rgb, side) * (0.72 + 0.5 * landNoise(vec2(at.x + at.y, vLand.y) * vec2(0.14, 0.33)));
    float high = mix(bump2.b, bump.b, side);
    rock = mix(rock, vec3(0.15, 0.16, 0.05) * (0.5 + high), smoothstep(0.42, 0.24, steep + 0.3 * (high - 0.5)) * 0.7); // grass holds on to the ledges
    stony = smoothstep(0.25, 0.75, stony + 0.5 * (high - 0.5));
    land = mix(land, rock, stony);
    landLean = mix(landLean, vec3(bump2.x * (1.0 - side), -mix(bump2.y, bump.y, side), bump.x * side) * 1.15, stony);
    landRough = mix(landRough, mix(color2.a, color.a, side), stony);
    landOut = mix(landOut, mix(bump2.a, bump.a, side), stony);
  }

  float sandy = smoothstep(0.36, 0.64, nature.g + 0.25 * (fine - 0.5) - 0.16 * (turf - 0.4));
  sandy *= 1.0 - isFar * smoothstep(0.25, 0.42, steep);
  float tideMark = vLand.y + 0.08 * (fine - 0.5) + 0.17 * (wide - 0.5);
  float wet = 1.0 - smoothstep(0.04, 0.48, tideMark);
  if (sandy > 0.01) {
    vec4 skin = landSkin(${SAND}, at + 0.6 * vec2(wide, -wide), atX, atY, 1.0);
    vec3 sand = mix(vec3(0.56, 0.44, 0.28), vec3(0.74, 0.61, 0.42), 0.35 * wide + 0.65 * smoothstep(0.25, 0.75, skin.r));
    sand *= 1.0 - 0.3 * step(0.988, skin.g);
    skinAt(${STRAND}, at + 0.14 * vec2(wide, fine * 0.15), atX, atY, ${photo("strand")}, color, bump);
    sand = mix(sand, color.rgb * vec3(1.85, 1.96, 2.12), 0.76);
    land = mix(land, sand, sandy);
    landLean.xz = mix(landLean.xz, (leanOf(skin) * 0.38 + bump.xy * 0.9) * mix(1.0, 0.33, wet), sandy);
    landRough = mix(landRough, color.a, sandy);
    landOut = mix(landOut, bump.a, sandy);
  }

  float trodden = nature.r + 0.57 * (wide - 0.5) + 0.42 * (fine - 0.5) + 0.22 * (landNoise(at * 1.8) - 0.5);
  if (trodden > 0.12) {
    // Trampled smooth in the middle, loose stones along the edges, tufts that creep in from both sides
    skinAt(${SKIN.gravel}, at, atX, atY, ${photo("gravel")}, color, bump);
    float middle = smoothstep(0.55, 1.0, nature.r + 0.5 * (landNoise(at * 0.8 + 21.0) - 0.5));
    // Only the loose stones along the edges are worth it
    vec2 toStone = landDepth(${SKIN.stones}, at.yx + 0.7, atX.yx, atY.yx, ${photo("stones")}, slope.yx, 0.022, deepShare * smoothstep(0.75, 0.35, middle));
    skinAt(${SKIN.stones}, at.yx + 0.7 + toStone, atX.yx, atY.yx, ${photo("stones")}, color2, bump2);
    float loose = clamp(0.75 - 0.75 * middle + 1.1 * (bump2.b - bump.b), 0.0, 1.0);
    vec3 path = mix(color.rgb, color2.rgb * 1.25, loose);
    vec3 dust = vec3(0.36, 0.29, 0.205) * (0.72 + 0.5 * dot(color.rgb, vec3(1.3)));
    path = mix(path, dust, middle * (0.42 + 0.3 * landNoise(at * 0.5 + 60.0)));
    path = mix(path, vec3(dot(path, vec3(0.3, 0.6, 0.1))) * vec3(1.1, 1.0, 0.86), 0.45) * (0.97 + 0.65 * landNoise(at * vec2(0.45, 0.4) + 33.0));
    float share = smoothstep(0.31, 0.67, trodden + 0.3 * (mix(bump.b, bump2.b, loose) - 0.5) - 0.25 * (turf - 0.5)) * (1.0 - sandy * 0.55);
    land = mix(land, path, share);
    landLean.xz = mix(landLean.xz, mix(bump.xy, bump2.yx, loose) * mix(1.25, 0.8, middle), share);
    landRough = mix(landRough, mix(color.a, color2.a, loose), share);
    landOut = mix(landOut, mix(bump.a, bump2.a, loose), share);
    trodden = share;
  } else trodden = 0.0;

  // Sandstone setts wear to gravel at the edge of the village.
  float square = distance(at, vec2(6.0, 82.0));
  if (square < 12.0) {
    float paved = 1.0 - smoothstep(9.75, 11.2, square + 0.8 * (wide - 0.5) + 0.26 * fine);
    vec2 toJoint = landDepth(${PAVING}, at, atX, atY, ${photo("paving")}, slope, 0.034, deepShare);
    skinAt(${PAVING}, at + toJoint, atX, atY, ${photo("paving")}, color, bump);
    vec3 paving = color.rgb * vec3(1.83, 1.95, 2.08) * (0.78 + 0.38 * wide);
    float damp = 1.0 - smoothstep(2.5, 3.15, square + 0.32 * fine);
    // Everyone walks round the fountain, and has polished what stands out, but not the joints
    vec2 patches = wearPatches(vLand);
    float track = smoothstep(1.5, 0.3, abs(square - 4.7 - 1.6 * (patches.x - 0.5))) * smoothstep(0.38, 0.62, bump.a + 0.3 * (patches.y - 0.3));
    float paveRough = color.a - 0.2 * smoothstep(0.4, 0.7, bump.a) - 0.4 * damp;
    weatherSurface(paving, paveRough, vLand, up, bump.a, max(damp, 0.85 * smoothstep(2.6, 0.6, abs(square - 4.7))), 1.0);
    paving *= 1.0 + 0.1 * track;
    paveRough -= 0.1 * track;
    // Water that splashed out stands in the low places
    vec2 from = at - vec2(6.0, 82.0);
    float pool = max(1.0 - distance(from, vec2(-3.1, 2.4)) / 1.25, max(1.0 - distance(from, vec2(3.7, 1.7)) / 0.95, 1.0 - distance(from, vec2(-1.4, -3.9)) / 1.1));
    float puddle = smoothstep(0.0, 0.1, pool + 0.35 * (fine - 0.5) + 0.3 * (wide - 0.5) - 0.55 * (bump.b - 0.45));
    land = mix(land, paving * (1.0 - 0.39 * damp) * (1.0 - 0.45 * puddle), paved);
    landLean.xz = mix(landLean.xz, bump.xy * 1.15 * (1.0 - 0.97 * puddle), paved);
    landRough = mix(landRough, mix(paveRough, 0.05, puddle), paved);
    landOut = mix(landOut, mix(bump.a, 0.5, puddle), paved);
  }

  float snow = uSnow * smoothstep(0.55, 1.5, vLand.y + 0.5 * (fine - 0.5)) * (1.0 - 0.7 * trodden) * (1.0 - 0.45 * sandy) * smoothstep(0.4, 0.22, steep);
  snow *= smoothstep(0.05, 0.4, 0.55 + 0.6 * landNoise(at * 0.23) - 0.35 * nature.b);
  if (snow > 0.01) {
    vec4 skin = landSkin(${SNOW}, at, atX, atY, 1.0), more = landSkin(${SNOW}, at.yx, atX.yx, atY.yx, 4.3);
    snow = smoothstep(0.25, 0.7, snow + 0.5 * (skin.r - 0.5));
    land = mix(land, mix(vec3(0.7, 0.79, 0.92), vec3(0.93, 0.95, 0.98), smoothstep(0.3, 0.7, 0.5 * skin.r + 0.5 * more.r)), snow);
    landLean.xz = mix(landLean.xz, leanOf(skin) * 0.7 + leanOf(more).yx * 0.8, snow);
    landRough = mix(landRough, 0.72, snow);
    landOut = mix(landOut, 0.5, snow);
    float glint = step(0.996, skin.g) * step(0.6, fract(skin.g * 917.0 + dot(normalize(vViewPosition), vec3(9.0, 13.0, 7.0))));
    land += glint * snow * smoothstep(16.0, 5.0, away) * 1.6;
  }

  // Little light finds its way into cracks and between stones
  land *= 1.0 - 0.5 * smoothstep(0.42, 0.05, landOut);
  // Long patches of exposed, sun-dried ground between sheltered hollows.
  float exposure = landNoise(at * 0.081 + wide * 0.16);
  land *= mix(vec3(0.72, 0.78, 0.79), vec3(1.10, 1.04, 0.96), exposure) * (0.91 + 0.18 * fine);
  land *= mix(vec3(1.0), vec3(0.43, 0.51, 0.57), wet);
  landRough = mix(landRough, 0.19 + 0.24 * fine, wet * max(sandy, stony * 0.78));
  land = mix(land, vec3(0.1, 0.28, 0.32), smoothstep(-0.3, -4.0, vLand.y) * 0.8);
  // Sky occlusion directly under the belly and the four animated toes.
  vec3 under = (vLand - uBody.xyz) / uBody.w;
  if (dot(under, under) < 1.6) {
    land *= 1.0 - 0.28 * exp(-6.0 * dot(under, under));
    for (int i=0; i<4; i++) {
      vec3 gap = (vLand - uFeet[i]) / uBody.w;
      gap.y += 0.034;
      land *= 1.0 - 0.67 * exp(-115.0 * dot(gap, gap));
    }
  }
  diffuseColor.rgb = land;`;
