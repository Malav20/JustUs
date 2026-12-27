// three.js scatters its five shadow samples with noise, which shows as a pattern of dots. Nine
// samples in a fixed square, the middle ones counting most, give an even edge instead.

import * as THREE from "three";

const NOISY = /float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;\s*shadow = \([\s\S]*?\) \* 0\.2;/;
const EVEN = /* glsl */ `
  shadow = 0.0;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      float share = float((2 - abs(i)) * (2 - abs(j))) / 16.0;
      shadow += share * texture(shadowMap, vec3(shadowCoord.xy + vec2(i, j) * radius, shadowCoord.z));
    }
  }`;

export function smoothShadows() {
  const chunks = THREE.ShaderChunk;
  if (NOISY.test(chunks.shadowmap_pars_fragment)) chunks.shadowmap_pars_fragment = chunks.shadowmap_pars_fragment.replace(NOISY, EVEN);
  else if (process.env.NODE_ENV === "development" && !chunks.shadowmap_pars_fragment.includes(EVEN)) console.warn("three.js filters its shadows differently now: see smooth-shadows.ts");
}
