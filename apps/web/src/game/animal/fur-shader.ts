// Draws the hairs. Each layer of the fur asks here whether a hair passes through this pixel.

/** Needs coat-shader.ts, vRest, vLayer and vFurLength. Leaves furTuft and furHair for the light. */
export const FUR_HAIRS = /* glsl */ `
  if (vFurLength < 0.0015) discard;
  // Hair grows in tufts: some stand a little higher, some lie closer
  float furTuft = blur3(vRest * 38.0);
  float length01 = vLayer / (0.66 + 0.5 * furTuft);
  // Long hairs, each with its own length, over a soft and dense wool
  // Turned and bent a little, so that they never stand in rows
  vec3 grown = mat3(0.71, 0.45, -0.54, -0.7, 0.45, -0.55, 0.0, 0.77, 0.63) * vRest + 0.004 * furTuft;
  vec3 q = grown * 215.0;
  float crowded = length(fwidth(q));
  vec3 furHair = hash33(floor(q));
  float strand = length(fract(q) - 0.5 - (furHair - 0.5) * 0.55);
  float thick = 0.68 * (1.0 - pow(min(1.0, length01 / (0.58 + 0.5 * furHair.x)), 1.7));
  float soft = max(fwidth(strand), 0.05);
  float alpha = ramp(thick + soft, thick - soft, strand);
  vec3 w = grown.zxy * 410.0;
  float woolLong = hash13(floor(w));
  float wool = 0.78 * (1.0 - pow(min(1.0, length01 / (0.32 + 0.34 * woolLong)), 1.4));
  strand = length(fract(w) - 0.5);
  soft = max(fwidth(strand), 0.07);
  alpha = max(alpha, ramp(wool + soft, wool - soft, strand));
  // Too far away to tell one hair from another: as see-through as all of them together
  alpha = mix(alpha, ramp(1.05, 0.25, length01), ramp(0.9, 2.2, crowded));
  if (alpha < 0.1) discard;
  diffuseColor.a = alpha;
  // Dark between the roots, bright at the tips, and no two hairs quite the same
  vec3 tone = mix(vec3(0.56, 0.47, 0.42), vec3(1.14, 1.11, 1.06), ramp(0.0, 0.85, vLayer));
  tone *= (0.88 + 0.24 * furHair.y) * (0.9 + 0.2 * furTuft);
  coat *= mix(vec3(1.0), tone, isFurry);`;

/** Hairs point every way, so light breaks up on them. */
export const FUR_NORMAL = /* glsl */ `
  normal = normalize(normal + (furHair - 0.5) * 0.55 * isFurry * ramp(2.2, 0.8, crowded) * vLayer);`;

/** Light that comes through the tips at the edge of the body, in the colour of the light itself. */
export const FUR_SHEEN = /* glsl */ `
  {
    float edge = 1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
    float sheen = edge * edge * (0.35 + 0.65 * vLayer) * ramp(0.003, 0.018, vFurLength);
    reflectedLight.directDiffuse *= 1.0 + 0.7 * sheen;
    reflectedLight.indirectDiffuse *= 1.0 + 1.1 * sheen;
  }`;
