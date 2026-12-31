// What weather and years do to a surface: moss in damp corners, dust on whatever faces the sky, and
// edges that are rubbed lighter and smoother. Ground, houses and props all age by the same rules.

/** Needs AIR_SHADER, whose cloud picture is the noise. The sun never shines from the north (-z), so that is where it stays damp. */
export const WEAR = /* glsl */ `
  /** Patches a few metres wide (x), and spots of a hand's width (y). */
  vec2 wearPatches(vec3 at) {
    return vec2(texture2D(uAirCloudMap, at.xz * 0.043 + at.y * 0.031).r, texture2D(uAirCloudMap, at.xz * 0.61 + at.yy * vec2(0.53, 0.37)).g);
  }
  /**
   * at and facing: where it is and where it faces, in the world. hollow: 0 is a crack, 0.5 is flat, 1 stands
   * out. rubbed: how much hands and paws have worn it. share: how much of all this the surface shows.
   */
  void weatherSurface(inout vec3 color, inout float rough, vec3 at, vec3 facing, float hollow, float rubbed, float share) {
    vec2 patches = wearPatches(at);
    float crack = smoothstep(0.46, 0.16, hollow), up = smoothstep(0.35, 0.95, facing.y);
    float shaded = clamp(0.5 - 0.6 * facing.z, 0.0, 1.0);
    float damp = clamp(shaded * 0.75 + 0.55 * up + 0.9 * (patches.x - 0.5) + 0.7 * (patches.y - 0.5), 0.0, 1.0);
    float moss = share * (1.0 - rubbed) * damp * (0.2 * smoothstep(0.62, 0.95, damp) + 0.75 * crack);
    float dust = share * (1.0 - rubbed) * up * (0.1 + 0.3 * patches.y) * (1.0 - moss);
    color = mix(color, vec3(0.33, 0.28, 0.205), dust);
    color = mix(color, mix(vec3(0.045, 0.055, 0.016), vec3(0.12, 0.135, 0.035), patches.y), moss);
    color *= 1.0 + 0.22 * share * rubbed;
    rough = clamp(mix(rough, 1.0, max(moss, 0.6 * dust)) - 0.2 * share * rubbed, 0.05, 1.0);
  }`;

/** Where a pixel is, and where it faces, for weatherSurface. */
export const WEAR_PLACE = "- vViewPosition * mat3(viewMatrix) + cameraPosition, normal * mat3(viewMatrix)";
