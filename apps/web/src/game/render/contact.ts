// Contact shadows: corners, and places where things touch, get less light from the sky. Found by
// looking round every pixel for things that rise above it (ambient occlusion), at half size.

import * as THREE from "three";
import { DEPTH_SHADER, Pass, setLens } from "./pass";
import type { Job } from "./translate";

const FIND = /* glsl */ `
  varying vec2 vUv;
  uniform vec2 uPixel;
  ${DEPTH_SHADER}
  const float REACH = 0.85; // metres
  void main() {
    float metres = metresAt(vUv);
    if (metres > 95.0) { gl_FragColor = vec4(1.0, metres, 0.0, 1.0); return; }
    vec3 here = spotAt(vUv, metres);
    // Which way the surface faces, from the closer neighbour on each axis
    vec3 r = spotAt(vUv + vec2(uPixel.x, 0.0), metresAt(vUv + vec2(uPixel.x, 0.0))) - here, l = here - spotAt(vUv - vec2(uPixel.x, 0.0), metresAt(vUv - vec2(uPixel.x, 0.0)));
    vec3 u = spotAt(vUv + vec2(0.0, uPixel.y), metresAt(vUv + vec2(0.0, uPixel.y))) - here, d = here - spotAt(vUv - vec2(0.0, uPixel.y), metresAt(vUv - vec2(0.0, uPixel.y)));
    vec3 normal = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
    float reach = REACH * (1.0 + metres * 0.025);
    vec2 wide = min(vec2(0.16), reach / (metres * uLens.zw) * 0.5);
    float turn = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) * 3.14159265;
    float jump = fract(dot(floor(gl_FragCoord.xy), vec2(0.754877, 0.569840)));
    float hidden = 0.0;
    for (int i = 0; i < SIDES; i++) {
      float a = turn + float(i) * 6.2831853 / float(SIDES);
      vec2 way = vec2(cos(a), sin(a)) * wide;
      float highest = 0.0;
      for (int k = 0; k < STEPS; k++) {
        float t = (float(k) + 0.35 + 0.65 * jump) / float(STEPS);
        vec2 at = vUv + way * t * t + sign(way) * uPixel;
        vec3 to = spotAt(at, metresAt(at)) - here;
        float away = length(to);
        float rise = dot(to, normal) / away - 0.1 - 0.0016 * metres;
        highest = max(highest, rise * smoothstep(reach * 1.6, reach * 0.35, away));
      }
      hidden += highest;
    }
    float open = 1.0 - clamp(hidden / float(SIDES) * 1.55, 0.0, 1.0);
    gl_FragColor = vec4(mix(open, 1.0, smoothstep(60.0, 95.0, metres)), metres, 0.0, 1.0);
  }`;

/** Blurs a picture whose green is how many metres away it is, but not across edges. */
export const SOFTEN = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uFound;
  uniform vec2 uStep;
  void main() {
    vec2 here = texture2D(uFound, vUv).rg;
    float sum = here.r, all = 1.0;
    for (int i = -3; i <= 3; i++) {
      if (i == 0) continue;
      vec2 there = texture2D(uFound, vUv + uStep * float(i)).rg;
      // Not across an edge to something nearer or farther
      float share = exp(-0.11 * float(i * i)) * smoothstep(0.045 * here.g + 0.05, 0.0, abs(there.g - here.g));
      sum += there.r * share;
      all += share;
    }
    gl_FragColor = vec4(sum / all, here.g, 0.0, 1.0);
  }`;

export class Contact {
  private readonly find: Pass<{ uDepth: THREE.IUniform; uPixel: THREE.IUniform; uLens: THREE.IUniform; uShift: THREE.IUniform }>;
  private readonly soften: Pass<{ uFound: THREE.IUniform; uStep: THREE.IUniform }>;
  private readonly found: THREE.WebGLRenderTarget;
  private readonly half: THREE.WebGLRenderTarget;

  constructor() {
    this.find = new Pass({ uDepth: { value: null }, uPixel: { value: new THREE.Vector2() }, uLens: { value: new THREE.Vector4() }, uShift: { value: new THREE.Vector2() } }, FIND, { defines: { SIDES: 5, STEPS: 4 } });
    this.soften = new Pass({ uFound: { value: null }, uStep: { value: new THREE.Vector2() } }, SOFTEN);
    const make = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.found = make();
    this.half = make();
  }

  /** Red: how open it is, from 0 to 1. Green: metres. */
  get texture(): THREE.Texture {
    return this.found.texture;
  }

  jobs(): Job[] {
    return [this.find.job(this.found), this.soften.job(this.half)];
  }

  setSize(width: number, height: number) {
    const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)];
    this.found.setSize(w, h);
    this.half.setSize(w, h);
    this.find.uniforms.uPixel.value.set(1 / w, 1 / h);
  }

  draw(renderer: THREE.WebGLRenderer, depth: THREE.Texture, camera: THREE.PerspectiveCamera) {
    const { find, soften, found, half } = this;
    find.uniforms.uDepth.value = depth;
    setLens(find.uniforms.uLens.value, find.uniforms.uShift.value, camera);
    find.draw(renderer, found);
    soften.uniforms.uFound.value = found.texture;
    soften.uniforms.uStep.value.set(1 / found.width, 0);
    soften.draw(renderer, half);
    soften.uniforms.uFound.value = half.texture;
    soften.uniforms.uStep.value.set(0, 1 / found.height);
    soften.draw(renderer, found);
  }

  dispose() {
    [this.find, this.soften, this.found, this.half].forEach((thing) => thing.dispose());
  }
}
