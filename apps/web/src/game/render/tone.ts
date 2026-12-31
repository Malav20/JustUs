// Use the renderer's AgX transform for direct rendering and for the HDR composite.
export const TONE_CURVE = /* glsl */ `
vec3 CustomToneMapping(vec3 color) {
  vec3 film = AgXToneMapping(max(vec3(0.0), color) * 1.18);
  float luma = dot(film, vec3(0.2126, 0.7152, 0.0722));
  return pow(max(mix(vec3(luma), film, 1.12), vec3(0.0)), vec3(1.08));
}`;
