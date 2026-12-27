/** Leaves right in front of the lens thin out, so that a tree never hides what you look at. */
export function clearView(fragmentShader: string): string {
  return fragmentShader.replace("#include <clipping_planes_fragment>", /* glsl */ `#include <clipping_planes_fragment>
      float fromLens = length(vViewPosition);
      if (fromLens < 2.6 && fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(0.0671, 0.00584)))) > smoothstep(2.2, 2.6, fromLens)) discard;`);
}

/** Lets snow lie on everything that faces the sky. The material needs the uniform uSnow. */
export function snowy(fragmentShader: string): string {
  return fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float uSnow;")
    .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
      float skyward = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.94, 1.0), uSnow * smoothstep(0.42, 0.72, skyward) * 0.94);`);
}
