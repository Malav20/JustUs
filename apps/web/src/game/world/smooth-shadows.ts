// three.js scatters its five shadow samples with noise, which shows as a pattern of dots. Nine
// samples in a fixed square, the middle ones counting most, give an even edge instead. Materials that
// define FEW_SHADOWS make do with four: in the restless meadow nobody sees the difference.
// textureLod and not texture, so that graphics cards may skip all of this where nothing asks for it.

import * as THREE from "three";

const NOISY = /float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;\s*shadow = \([\s\S]*?\) \* 0\.2;/;
const EVEN = /* glsl */ `
  shadow = 0.0;
  #ifdef FEW_SHADOWS
  for (int i = 0; i < 4; i++) {
    vec2 corner = vec2(i % 2, i / 2) * 1.3 - 0.65;
    shadow += 0.25 * textureLod(shadowMap, vec3(shadowCoord.xy + corner * radius, shadowCoord.z), 0.0);
  }
  #else
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      float share = float((2 - abs(i)) * (2 - abs(j))) / 16.0;
      shadow += share * textureLod(shadowMap, vec3(shadowCoord.xy + vec2(i, j) * radius, shadowCoord.z), 0.0);
    }
  }
  #endif`;

export function smoothShadows() {
  const chunks = THREE.ShaderChunk;
  if (NOISY.test(chunks.shadowmap_pars_fragment)) chunks.shadowmap_pars_fragment = chunks.shadowmap_pars_fragment.replace(NOISY, EVEN);
  else if (process.env.NODE_ENV === "development" && !chunks.shadowmap_pars_fragment.includes(EVEN)) console.warn("three.js filters its shadows differently now: see smooth-shadows.ts");
}
