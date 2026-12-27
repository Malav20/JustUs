// The clouds, painted into a round picture of the whole sky: its middle is straight up and its rim
// the horizon. They drift so slowly that a strip of it in every frame is enough. The sky itself
// and the mirror of the sea both read it.

import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { AIR, AIR_SHADER } from "./air";
import type { Job } from "./translate";

/** Clouds in this direction: their light, and how much of the sky they hide. Needs AIR's uniforms. */
export const CLOUDS_AT = /* glsl */ `
uniform sampler2D uAirSkyMap;
vec4 cloudsAt(vec3 d, float blur) {
  float down = acos(clamp(d.y, 0.0, 1.0)) / 1.5707963;
  vec2 at = d.xz / max(0.0001, length(d.xz)) * down * 0.5 + 0.5;
  return textureLod(uAirSkyMap, at, blur) * smoothstep(0.0, 0.1, d.y);
}`;

const PAINT = /* glsl */ `
#include <common>
varying vec2 vUv;
const float LOW = 230.0, TALL = 62.0;
/** How much cloud there is at a height from 0 (flat base) to 1 (top). */
float thick(vec2 at, float up, float fine) {
  vec2 p = at * 0.00115 + uAirClouds.xy * 0.55;
  vec4 a = texture2D(uAirCloudMap, p);
  float heap = a.r * 0.62 + texture2D(uAirCloudMap, p * 2.9 + 0.17).b * 0.38;
  float wanted = 1.0 - uAirClouds.z + 0.3 * up * up + 0.1 * smoothstep(0.14, 0.0, up);
  float body = heap - wanted;
  if (fine > 0.5) body -= 0.13 * texture2D(uAirCloudMap, p * 9.0 + vec2(0.0, up * 0.35)).g + 0.055 * texture2D(uAirCloudMap, p * 23.0 - up * 0.5).a - 0.07;
  return clamp(body * 6.5, 0.0, 1.0);
}
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float out1 = length(q);
  if (out1 > 1.0) { gl_FragColor = vec4(0.0); return; }
  float tilt = out1 * 1.5707963;
  vec3 d = vec3(q / max(0.0001, out1) * sin(tilt), 0.0).xzy;
  d.y = cos(tilt);
  // A slightly round earth keeps the clouds near the horizon from getting infinitely small
  vec2 slope = d.xz / (d.y + 0.11);
  float toSun = max(0.0, dot(d, uAirSun));
  vec3 sunLight = uAirGlow * (0.5 + 0.9 * pow(toSun, 6.0) + 2.2 * pow(toSun, 60.0));
  vec3 skyLight = mix(uAirHorizon, uAirTop, 0.42) * 1.15;
  vec3 color = vec3(0.0);
  float seen = 1.0;
  // Nights have fewer and thinner clouds, and hardly any in the south, where the constellations are
  float starry = uAirMood.z * mix(0.35, 0.93, smoothstep(-0.25, 0.3, d.z / max(0.0001, length(d.xz))) * smoothstep(0.1, 0.3, d.y));
  float start = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))));
  for (int i = 0; i < STEPS; i++) {
    float up = (float(i) + start) / float(STEPS);
    // Leaning only a little with their height: from far below, heaps look like heaps and not like curtains
    vec2 at = slope * (LOW + TALL * up * 0.22);
    float here = thick(at, up, 1.0);
    if (here < 0.01) continue;
    // What still lies between here and the sun
    vec2 lean = uAirSun.xz / max(0.3, uAirSun.y);
    float above = thick(at + lean * 26.0, min(1.0, up + 0.2), 0.0) + 0.8 * thick(at + lean * 70.0, min(1.0, up + 0.5), 0.0);
    float lit = exp(-above * 1.5) * (1.0 - 0.35 * exp(-here * 3.0));
    vec3 light = sunLight * (0.12 + 0.88 * lit) * 0.42 + skyLight * (0.42 + 0.58 * up);
    float share = (1.0 - starry) * (1.0 - exp(-here * 11.0 / float(STEPS) * (1.0 + 0.5 * out1)));
    color += seen * share * light;
    seen *= 1.0 - share;
    if (seen < 0.03) break;
  }
  // Thin veils, much higher up
  vec2 high = slope * 0.00042 + uAirClouds.xy * 0.3;
  float veil = texture2D(uAirCloudMap, high * vec2(1.0, 2.6)).g * texture2D(uAirCloudMap, high * vec2(3.1, 7.0) + 0.4).r;
  veil = smoothstep(0.2, 0.62, veil) * 0.3 * (1.0 - uAirMood.z * 0.7);
  color += seen * veil * (skyLight * 0.75 + sunLight * 0.26);
  seen *= 1.0 - veil;
  // Far away they fade into the haze
  float far = smoothstep(0.72, 1.0, out1);
  color = mix(color, airHaze(d) * (1.0 - seen), far * 0.75);
  gl_FragColor = vec4(color, 1.0 - seen);
}`;

export interface SkyMap {
  job(): Job;
  /** Paints the next strip. */
  update(renderer: THREE.WebGLRenderer): void;
  dispose(): void;
}

export function makeSkyMap(isRich: boolean): SkyMap {
  const size = isRich ? 2048 : 1024, strips = isRich ? 20 : 32;
  const target = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true,
  });
  const material = new THREE.ShaderMaterial({
    defines: { STEPS: isRich ? 18 : 10 }, depthTest: false, depthWrite: false,
    vertexShader: "varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: PAINT,
  });
  const quad = new FullScreenQuad(material);
  AIR.uAirSkyMap.value = target.texture;
  let strip = 0, isFresh = false;
  const light = new THREE.Color();
  const paint = (renderer: THREE.WebGLRenderer, from: number, count: number) => {
    const before = renderer.getRenderTarget(), wasClearing = renderer.autoClear;
    renderer.autoClear = false;
    const high = Math.ceil(size / strips);
    target.scissorTest = true;
    target.scissor.set(0, from * high, size, count * high);
    // The small copies for blurred looks are made anew once all strips are done
    target.texture.generateMipmaps = from + count >= strips;
    renderer.setRenderTarget(target);
    quad.render(renderer);
    renderer.setRenderTarget(before);
    renderer.autoClear = wasClearing;
  };
  return {
    job: () => ({ what: new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material), camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), target }),
    update(renderer) {
      // All at once at the start, and when the light has changed a lot, as when a mood begins
      const { r, g, b } = AIR.uAirHorizon.value;
      const jump = Math.abs(light.r - r) + Math.abs(light.g - g) + Math.abs(light.b - b);
      if (!isFresh || jump > 0.5) {
        paint(renderer, 0, strips);
        isFresh = true;
        strip = 0;
        light.setRGB(r, g, b);
        return;
      }
      paint(renderer, strip, 1);
      strip = (strip + 1) % strips;
      if (!strip) light.setRGB(r, g, b);
    },
    dispose() {
      if (AIR.uAirSkyMap.value === target.texture) AIR.uAirSkyMap.value = null;
      target.dispose();
      material.dispose();
      quad.dispose();
    },
  };
}
