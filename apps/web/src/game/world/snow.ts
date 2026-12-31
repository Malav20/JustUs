import * as THREE from "three";

/** Fades evenly near the lens (see clearView): pixels are covered in part, without a pattern of dots. */
export const FADES = {
  alphaToCoverage: true,
  // The picture itself has to stay opaque, or the page would show through
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
} as const;

/** For leaves and grass: matt light without reflections, which nobody misses there and which cost much. AIR_LIT: see air.ts. */
export function mattMaterial(defines: Record<string, string> = {}): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...FADES });
  material.defines = { AIR_LIT: "", ...defines };
  return material;
}
export const withoutReflections = (fragmentShader: string) => fragmentShader.replace("#include <lights_fragment_maps>", "");

/** Whatever is right in front of the lens fades away, so that a tree never hides what you look at. The material needs FADES. */
export function clearView(fragmentShader: string): string {
  return fragmentShader
    .replace("#include <clipping_planes_fragment>", /* glsl */ `#include <clipping_planes_fragment>
      float inView = smoothstep(2.1, 2.8, length(vViewPosition));
      if (inView < 0.12) discard;`)
    .replace("#include <opaque_fragment>", "diffuseColor.a *= inView;\n#include <opaque_fragment>");
}

/** Lets snow lie on everything that faces the sky. The material needs the uniform uSnow. */
export function snowy(fragmentShader: string): string {
  return fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float uSnow;")
    .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
      float skyward = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.94, 1.0), uSnow * smoothstep(0.42, 0.72, skyward) * 0.94);`);
}
