// Paints the coats. Patterns are worked out per pixel from where a point is on the resting
// body, so stripes and spots stay sharp up close.

/** p and n are the point and its direction on the resting body; region is set in body.ts. */
export const COAT_SHADER = /* glsl */ `
uniform int uPattern; // the order of PATTERNS in coats.ts
uniform vec3 uBase;
uniform vec3 uMark;
uniform vec3 uLight;
uniform float uWhite;
uniform float uMouth;
uniform float uLids;
uniform vec4 uEye; // position and radius
uniform vec2 uPaws; // how far front and hind paws are from the middle

float hash13(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
vec3 hash33(vec3 p) {
  return vec3(hash13(p), hash13(p + 17.3), hash13(p + 41.7));
}
/** Like smoothstep, which may not count down on every graphics chip. */
float ramp(float from, float to, float v) {
  float t = clamp((v - from) / (to - from), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
float blur3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float band(float v, float width) {
  return ramp(1.0 - width - 0.18, 1.0 - width + 0.18, 0.5 + 0.5 * sin(v));
}
/** Spots of different sizes: the nearest of a few scattered points. */
float spots(vec3 p, float size) {
  vec3 i = floor(p), f = fract(p);
  float nearest = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(x, y, z);
    vec3 o = 0.5 + 0.32 * (hash33(i + g) - 0.5) - f + g;
    nearest = min(nearest, length(o) - 0.1 * hash13(i + g + 7.0));
  }
  return ramp(size + 0.06, size - 0.06, nearest);
}

vec3 dogColor(vec3 p, vec3 n, vec4 region) {
  float head = region.x, leg = region.y, tail = region.z, inner = region.w;
  float side = abs(p.x);
  float wobble = blur3(p * 9.0);
  float ears = head * ramp(0.1, 0.125, side) * ramp(0.53, 0.5, p.z);
  float muzzle = head * ramp(0.53, 0.6, p.z);
  float brow = head * ramp(0.035, 0.02, length(vec2(side - 0.045, p.y - 0.848))) * step(0.48, p.z);
  // Long hair is lighter: chest, belly, trousers, the back of the legs and under the tail
  float feathers = (1.0 - head) * (1.0 - step(0.001, tail)) * max(
    ramp(-0.2, -0.75, n.y),
    max(ramp(0.25, 0.32, p.z) * ramp(0.62, 0.5, p.y) * ramp(0.1, 0.6, n.z), ramp(-0.3, -0.8, n.z) * mix(step(p.z, -0.28), 1.0, leg)));
  feathers = max(feathers, step(0.001, tail) * ramp(0.35, -0.4, n.y));
  float back = (1.0 - head) * ramp(0.4, 0.95, n.y) * (1.0 - leg);

  vec3 color = mix(uBase, uMark, 0.35 * ramp(0.35, 0.75, wobble) + 0.25 * back);
  color = mix(color, uMark, 0.8 * ears);
  color = mix(color, uLight, uWhite * max(feathers * 0.85, max(muzzle * 0.45, brow * 0.55)));
  color = mix(color, uLight, 0.3 * leg * ramp(0.2, 0.05, p.y));
  // Dark lips along the edge of the mouth, and dark red inside
  float lips = head * ramp(0.57, 0.62, p.z) * ramp(0.715, 0.7, p.y) * ramp(0.69, 0.7, p.y);
  color = mix(color, vec3(0.13, 0.08, 0.07), 0.75 * lips);
  return mix(color, vec3(0.33, 0.07, 0.08), inner);
}

vec3 catColor(vec3 p, vec3 n, vec4 region) {
  float head = region.x, leg = region.y, tail = region.z, innerEar = region.w;
  float onTail = step(0.001, tail);
  float side = abs(p.x);
  float body = (1.0 - head) * (1.0 - onTail);
  float wobble = blur3(p * 11.0);
  float fine = blur3(p * 45.0);

  // Where white (or cream) usually is
  float muzzle = ramp(1.05, 0.8, length((p - vec3(0.0, 0.556, 0.56)) / vec3(0.08, 0.052, 0.09)) + 0.15 * (fine - 0.5));
  float blaze = head * step(0.5, p.z) * ramp(0.02, 0.004, side - max(0.0, 0.02 - 0.16 * (p.y - 0.6)));
  float bib = ramp(0.2, 0.26, p.z + 0.05 * (wobble - 0.5)) * ramp(-0.1, 0.45, n.z) * ramp(0.1, 0.07, side) * ramp(0.56, 0.52, p.y);
  float belly = body * ramp(-0.25, -0.75, n.y) * step(0.2, p.y);
  float socks = ramp(0.095, 0.075, p.y + 0.03 * (wobble - 0.5));
  float white = max(max(muzzle, bib), max(belly, socks));

  vec3 color = uBase;
  float mark = 0.0;

  if (uPattern == 1) { // tabby
    float flank = band(p.z * 46.0 + 5.0 * (wobble - 0.5) + 14.0 * side, 0.36) * ramp(0.24, 0.33, p.y);
    float spine = ramp(0.03, 0.012, side) * ramp(0.5, 0.8, n.y);
    float rings = band(p.y * 88.0 + 3.0 * wobble, 0.34) * leg * ramp(0.07, 0.12, p.y);
    float brow = band(p.x * 105.0 + 1.57, 0.42) * ramp(0.685, 0.72, p.y) * ramp(0.075, 0.06, side) * ramp(0.38, 0.45, p.z);
    float cheek = band((p.y - 0.55 * side) * 125.0, 0.32) * ramp(0.095, 0.115, side) * ramp(0.7, 0.66, p.y);
    float nape = band(p.x * 95.0 + 1.57, 0.34) * ramp(0.68, 0.72, p.y) * ramp(0.44, 0.38, p.z) * ramp(0.09, 0.07, side);
    mark = body * max(max(flank * (1.0 - leg), spine), rings) + head * max(max(brow, cheek), nape);
    mark = mix(mark, max(band(tail * 40.0, 0.4), ramp(0.86, 0.93, tail)), onTail);
    color = mix(uBase, mix(uBase, uLight, 0.35), ramp(0.32, 0.22, p.y) * body);
  } else if (uPattern == 2) { // calico: light is the dark patch here
    float a = blur3(p * vec3(6.5, 5.0, 5.2) + 3.7);
    float b = blur3(p * vec3(6.0, 5.0, 4.6) + 19.4);
    float top = ramp(0.24, 0.36, p.y);
    float orange = ramp(0.52, 0.56, a + 0.06 * (fine - 0.5)) * top;
    float dark = ramp(0.56, 0.6, b + 0.06 * (fine - 0.5)) * top;
    // The face: one orange side, one dark side, white in the middle
    float mask = head * ramp(0.595, 0.62, p.y + 0.1 * side) * ramp(0.014, 0.024, side - 0.02 * wobble);
    orange = mix(orange, mask * step(0.0, p.x), head);
    dark = mix(dark, mask * step(p.x, 0.0), head);
    orange = mix(orange, step(0.0, sin(tail * 15.0)), onTail);
    dark = mix(dark, step(sin(tail * 15.0), 0.0), onTail);
    color = mix(mix(uBase, uMark, orange), uLight, dark);
  } else if (uPattern == 3) { // lion; the mane mirrors fur.ts
    float face = length(vec2(p.x / 0.128, (p.y - 0.612) / 0.118));
    float mane = ramp(0.19, 0.25, p.z) * ramp(0.35, 0.42, p.y) * max(ramp(0.46, 0.42, p.z), ramp(0.96, 1.12, face)) * (1.0 - innerEar);
    float earBack = head * step(0.745, p.y) * step(0.07, side);
    float forehead = spots(p * 26.0, 0.2) * ramp(0.68, 0.71, p.y) * 0.4;
    mark = max(mane * mix(1.0, 0.25, earBack) * (0.8 + 0.5 * (wobble - 0.5)), max(forehead, spots(p * 15.0, 0.2) * leg * 0.3));
    mark = mix(mark, ramp(0.8, 0.86, tail), onTail);
    white *= 1.0 - mane;
  } else if (uPattern == 4) { // cheetah
    float dots = spots(p * (head > 0.5 ? 30.0 : 19.0), head > 0.5 ? 0.24 : 0.29);
    float face = ramp(0.48, 0.52, p.z) * ramp(0.7, 0.67, p.y);
    float lineX = 0.034 + 0.55 * max(0.0, 0.6 - p.y) + 0.22 * max(0.0, p.y - 0.6);
    float tears = head * ramp(0.011, 0.006, abs(side - lineX)) * step(0.5, p.z) * step(p.y, 0.645) * step(0.555, p.y);
    mark = max(dots * (1.0 - face * head) * (1.0 - 0.75 * belly) * (1.0 - innerEar), tears);
    mark = mix(mark, max(dots * step(tail, 0.55), band(tail * 34.0, 0.5) * step(0.55, tail) * step(tail, 0.93)), onTail);
    // Cubs have a pale, fluffy back
    color = mix(color, uLight, body * 0.6 * ramp(0.5, 0.85, n.y));
    mark *= 1.0 - 0.45 * body * ramp(0.6, 0.9, n.y);
    white = max(white, step(0.93, tail));
  }

  mark = clamp(mark, 0.0, 1.0);
  if (uPattern != 2) {
    color = mix(color, uMark, mark);
    float amount = uPattern == 0 ? max(white, blaze) : white;
    color = mix(color, uLight, amount * uWhite * (uPattern == 4 ? 1.0 - mark : 1.0));
  }

  // Mouth: a line down from the nose, and two curves that end in a smile. It opens for a meow.
  vec2 lip = vec2(side - 0.0165, p.y - 0.582);
  float smile = ramp(0.0032, 0.0014, abs(length(lip) - 0.0165)) * step(lip.y, 0.001);
  smile = max(smile, ramp(0.0026, 0.0012, side) * step(0.58, p.y) * step(p.y, 0.6));
  color = mix(color, vec3(0.16, 0.08, 0.07), smile * head * step(0.53, p.z));
  float gape = length(vec2(p.x / 0.0165, (p.y - 0.562) / max(0.001, 0.02 * uMouth)));
  color = mix(color, vec3(0.28, 0.06, 0.07), ramp(1.1, 0.9, gape) * step(0.05, uMouth) * head * step(0.5, p.z));

  return mix(color, vec3(0.86, 0.5, 0.47), innerEar * 0.8);
}

vec3 coatColor(vec3 p, vec3 n, vec4 region) {
  vec3 color = uPattern == 5 ? dogColor(p, n, region) : catColor(p, n, region);
  float side = abs(p.x);
  // Eyeliner, pads under the paws, and lines between the toes
  vec3 eye = vec3(side, p.y, p.z) - uEye.xyz;
  float rim = uEye.w + (uPattern == 5 ? 0.0035 : 0.0055);
  color = mix(color, vec3(0.09, 0.06, 0.05), region.x * step(0.48, p.z) * ramp(rim + 0.003, rim - 0.003, length(eye * vec3(1.0, 1.0, 0.6))) * (1.0 - uLids * ramp(-0.4, 0.0, eye.y / uEye.w)));
  vec3 pads = uPattern == 5 ? vec3(0.12, 0.09, 0.09) : vec3(0.8, 0.45, 0.43);
  color = mix(color, pads, ramp(-0.8, -0.95, n.y) * step(p.y, 0.012));
  float paw = side - (p.z > 0.0 ? uPaws.x : uPaws.y);
  float toes = ramp(0.0035, 0.0015, abs(abs(paw) - 0.013)) * ramp(0.4, 0.6, n.z) * step(p.y, 0.055);
  return mix(color, color * 0.45, toes);
}
`;
