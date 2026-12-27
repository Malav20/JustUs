/** Lets snow lie on everything that faces the sky. The material needs the uniform uSnow. */
export function snowy(fragmentShader: string): string {
  return fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float uSnow;")
    .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
      float skyward = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.94, 1.0), uSnow * smoothstep(0.42, 0.72, skyward) * 0.94);`);
}
