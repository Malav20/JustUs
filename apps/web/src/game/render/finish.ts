// The last step: puts the light of the scene, contact shadows, glow and sunbeams together, and
// turns it into the colours of a screen.

import * as THREE from "three";
import { AIR } from "./air";
import { DEPTH_SHADER, Pass, setLens } from "./pass";
import { TONE_CURVE } from "./tone";
import type { Job } from "./translate";

const FINISH = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uPicture, uGlow, uContact, uMist;
  uniform vec4 uMistLight; // its colour, and how strong it is
  uniform vec3 uMistSun; // where the sun is, as the camera sees it
  uniform vec2 uContactSize;
  uniform vec4 uShares; // contact shadows, glow, sunbeams, how dark it is
  uniform vec3 uSunAt; // on the screen, and how much of its light comes through
  uniform vec3 uBeam;
  uniform float toneMappingExposure0;
  #define toneMappingExposure toneMappingExposure0
  ${DEPTH_SHADER}
  ${THREE.ShaderChunk.tonemapping_pars_fragment
    .replace("uniform float toneMappingExposure;", "")
    .replace("vec3 CustomToneMapping( vec3 color ) { return color; }", TONE_CURVE)}
  /** The four nearest pixels of the smaller picture, but only those of the same thing. */
  float smallerAt(sampler2D small, float metres) {
    vec2 spot = vUv * uContactSize - 0.5, base = floor(spot), f = spot - base;
    float sum = 0.0, all = 0.0001;
    for (int i = 0; i < 4; i++) {
      vec2 step1 = vec2(float(i & 1), float(i >> 1));
      vec2 there = texture2D(small, (base + step1 + 0.5) / uContactSize).rg;
      vec2 w = mix(1.0 - f, f, step1);
      float share = (w.x * w.y + 0.02) / (0.03 + abs(there.g - metres) / metres * 8.0);
      sum += there.r * share;
      all += share;
    }
    return sum / all;
  }
  // Estimate one short diffuse bounce from nearby visible surfaces in view space.
  vec3 bounce(vec3 p, vec3 n, float metres) {
    vec3 sum = vec3(0.0);
    vec2 ray = vec2(1.0, 0.0);
    for (int i = 0; i < 7; ++i) {
      vec2 at = vUv + ray * ((0.045 + float(i) * 0.039) / metres) / uLens.zw;
      ray = mat2(-0.73737, 0.67549, -0.67549, -0.73737) * ray;
      if (any(lessThan(at, vec2(0.0))) || any(greaterThan(at, vec2(1.0)))) continue;
      vec3 delta = spotAt(at, metresAt(at)) - p;
      float d = max(0.001, length(delta));
      float weight = max(0.0, dot(n, delta) / d - 0.06) * (1.0 - smoothstep(0.18, 0.88, d));
      sum += min(texture2D(uPicture, at).rgb, vec3(1.8)) * weight;
    }
    return sum * (0.065 * (1.0 - smoothstep(15.0, 25.0, metres)));
  }
  void main() {
    vec3 color = max(texture2D(uPicture, vUv).rgb, vec3(0.0));
    float metres = metresAt(vUv);
    if (uShares.x > 0.0) {
      vec3 p = spotAt(vUv, metres);
      vec3 n = normalize(cross(dFdx(p), dFdy(p)));
      float open = mix(1.0, smallerAt(uContact, metres), uShares.x);
      // Things in the sun or lit by a lamp lose less than those in the shade, and light that
      // bounces about in a corner takes on its colour
      float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
      open = mix(open, 1.0, clamp(light * 0.32, 0.0, 0.6));
      vec3 tint = clamp(color / (light + 0.055), 0.0, 1.6);
      color *= open;
      if (metres < 25.0) color += bounce(p, n, metres) * tint * uShares.x;
    }
    if (uMistLight.a > 0.0) {
      // Mist throws most of the light on, and little of it back
      float ahead = dot(normalize(spotAt(vUv, 1.0)), uMistSun);
      float phase = 0.35 + 1.15 * pow(max(0.0, 0.5 + 0.5 * ahead), 6.0) + 1.3 * pow(max(0.0, ahead), 24.0);
      float lit = 1.0 - exp(-smallerAt(uMist, metres) * 0.0125 * uMistLight.a);
      color = color * (1.0 - 0.35 * lit) + uMistLight.rgb * lit * phase;
    }
    if (uSunAt.z > 0.0) {
      // Beams: how much bright sky lies between here and the sun
      vec2 way = (uSunAt.xy - vUv) / 14.0;
      float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float sum = 0.0;
      for (int i = 0; i < 14; i++) {
        vec2 at = vUv + way * (float(i) + start);
        if (any(greaterThan(abs(at - 0.5), vec2(0.5)))) break;
        sum += step(uLens.y * 0.97, metresAt(at)) * exp(-float(i) * 0.055);
      }
      vec2 off = (uSunAt.xy - vUv) * vec2(uLens.z / uLens.w, 1.0);
      color += uBeam * sum / 10.0 * (1.0 - exp(-metres * 0.16)) * exp(-dot(off, off) * 2.6) * uSunAt.z * uShares.z;
    }
    color += texture2D(uGlow, vUv).rgb * uShares.y;
    color = CustomToneMapping(color);
    // Nights a little cooler and softer, days a little warmer in the light
    float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(color, color * mix(vec3(0.985, 0.995, 1.02), vec3(1.02, 1.0, 0.975), light), 1.0 - uShares.w * 0.6);
    vec2 corner = vUv - 0.5;
    color *= 1.0 - 0.3 * pow(dot(corner, corner) * 1.75, 2.0);
    gl_FragColor = vec4(color, 1.0);
    gl_FragColor = linearToOutputTexel(gl_FragColor);
    // Smooth skies have more shades than a screen: a little noise hides the steps
    gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  }`;

export class Finish {
  private readonly pass = new Pass({
    uPicture: { value: null as THREE.Texture | null }, uGlow: { value: null as THREE.Texture | null }, uContact: { value: null as THREE.Texture | null }, uDepth: { value: null as THREE.Texture | null },
    uContactSize: { value: new THREE.Vector2(1, 1) }, uShares: { value: new THREE.Vector4() }, uSunAt: { value: new THREE.Vector3() }, uBeam: { value: new THREE.Color() },
    uMist: { value: null as THREE.Texture | null }, uMistLight: { value: new THREE.Vector4() }, uMistSun: { value: new THREE.Vector3() },
    uLens: { value: new THREE.Vector4() }, uShift: { value: new THREE.Vector2() }, toneMappingExposure0: { value: 1 },
  }, FINISH);
  private readonly sun = new THREE.Vector3();

  jobs(): Job[] {
    return [this.pass.job(null)];
  }

  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, from: { picture: THREE.Texture; depth: THREE.Texture; glow: THREE.Texture; contact: THREE.Texture; contactShare: number; mist: THREE.Texture; mistShare: number }) {
    const { uniforms } = this.pass;
    const mood = AIR.uAirMood.value;
    uniforms.uPicture.value = from.picture;
    uniforms.uDepth.value = from.depth;
    uniforms.uGlow.value = from.glow;
    uniforms.uContact.value = from.contact;
    const image = from.contact.image as { width: number; height: number };
    uniforms.uContactSize.value.set(image.width, image.height);
    setLens(uniforms.uLens.value, uniforms.uShift.value, camera);
    const isUnderSky = mood.w < 0.5 && camera.position.y < 190;
    uniforms.uShares.value.set(from.contactShare, 0.21 + 0.3 * mood.z, 1, mood.z);
    // Where the sun is on the screen. Beams come with a low sun, and fade before it leaves the picture
    const { sun } = this;
    sun.copy(AIR.uAirSun.value).multiplyScalar(400).add(camera.position).project(camera);
    const ahead = AIR.uAirSun.value.dot(camera.getWorldDirection(new THREE.Vector3()));
    const out = Math.max(Math.abs(sun.x), Math.abs(sun.y));
    const strength = isUnderSky && ahead > 0 ? Math.max(0, Math.min(1, (1.7 - out) / 0.7)) * (0.1 + 0.9 * mood.x) * (1 - mood.z) : 0;
    uniforms.uSunAt.value.set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5, strength);
    // With mist in the air, the beams between the trees are real ones
    uniforms.uBeam.value.copy(AIR.uAirGlow.value).multiplyScalar(0.16 - 0.07 * Math.min(1, from.mistShare));
    const glow = AIR.uAirGlow.value;
    uniforms.uMist.value = from.mist;
    uniforms.uMistLight.value.set(glow.r * 0.17, glow.g * 0.17, glow.b * 0.17, from.mistShare);
    uniforms.uMistSun.value.copy(AIR.uAirSun.value).transformDirection(camera.matrixWorldInverse);
    uniforms.toneMappingExposure0.value = renderer.toneMappingExposure;
    this.pass.draw(renderer, null);
  }

  dispose() {
    this.pass.dispose();
  }
}
