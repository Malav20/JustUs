// From the light of the scene to the colours of a screen: bright things roll off softly like on
// film, and colours stay full. The island has a curve of its own (game/render/tone.ts).

export const TONE_CURVE = /* glsl */ `
vec3 filmCurve(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 CustomToneMapping(vec3 color) {
  color = max(vec3(0.0), color * toneMappingExposure * 0.62);
  float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
  // By brightness alone keeps the hue, each colour by itself fades to white as film does
  vec3 hue = color * (filmCurve(vec3(light)).r / max(light, 0.0001));
  float over = max(hue.r, max(hue.g, hue.b));
  hue = over > 1.0 ? mix(hue / over, vec3(1.0), 1.0 - 1.0 / over) : hue;
  return mix(filmCurve(color), hue, 0.42);
}`;
