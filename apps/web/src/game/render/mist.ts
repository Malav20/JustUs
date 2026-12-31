// Thin mist that the sun shines into, so that you see its rays between trees and houses. For every
// pixel of a picture of half the size it walks from your eye towards what is there, and asks the wide
// shadow map at each step whether the sun gets that far. Strongest in the morning and the evening.

import * as THREE from "three";
import { AIR, SUN_SHADOW } from "./air";
import { SOFTEN } from "./contact";
import { DEPTH_SHADER, Pass, setLens } from "./pass";
import type { Job } from "./translate";

const FIND = /* glsl */ `
  varying vec2 vUv;
  uniform highp sampler2DShadow uShade;
  uniform sampler2D uAirCloudMap;
  uniform mat4 uToShade, uToWorld;
  uniform vec2 uDrift;
  ${DEPTH_SHADER}
  const float STEPS = 8.0;
  const float FAR = 75.0; // metres
  void main() {
    float metres = metresAt(vUv);
    vec3 way = (uToWorld * vec4(spotAt(vUv, 1.0), 0.0)).xyz; // for each metre into the picture
    vec3 eye = uToWorld[3].xyz;
    float far = min(metres, FAR), start = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
    float sum = 0.0;
    for (float i = 0.0; i < STEPS; i++) {
      // Closer steps near you, where a ray is wide on the screen
      float t = (i + start) / STEPS, along = far * t * t;
      vec3 at = eye + way * along;
      vec4 shade = uToShade * vec4(at, 1.0);
      float lit = textureLod(uShade, vec3(shade.xy, shade.z - 0.0015), 0.0);
      if (any(greaterThan(abs(shade.xy - 0.5), vec2(0.495)))) lit = 1.0;
      float thick = exp(-max(0.0, at.y - 2.0) * 0.075) * (0.35 + 1.3 * texture2D(uAirCloudMap, at.xz * 0.011 + uDrift).r);
      sum += lit * thick * 2.0 * t / STEPS;
    }
    gl_FragColor = vec4(sum * far * length(way) / FAR, metres, 0.0, 1.0);
  }`;

export class Mist {
  private readonly find = new Pass({
    uDepth: { value: null as THREE.Texture | null }, uShade: { value: null as THREE.Texture | null }, uAirCloudMap: AIR.uAirCloudMap,
    uToShade: { value: new THREE.Matrix4() }, uToWorld: { value: new THREE.Matrix4() }, uDrift: { value: new THREE.Vector2() },
    uLens: { value: new THREE.Vector4() }, uShift: { value: new THREE.Vector2() },
  }, FIND);
  private readonly soften = new Pass({ uFound: { value: null as THREE.Texture | null }, uStep: { value: new THREE.Vector2() } }, SOFTEN);
  private readonly found: THREE.WebGLRenderTarget;
  private readonly half: THREE.WebGLRenderTarget;

  constructor() {
    const make = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.found = make();
    this.half = make();
  }

  /** Red: how much sunlit mist lies in front of it. Green: metres. */
  get texture(): THREE.Texture {
    return this.found.texture;
  }

  /** How strong it is now: 0 under water, indoors, and as long as there is no shadow map. */
  shareAt(camera: THREE.Camera): number {
    const mood = AIR.uAirMood.value;
    if (!SUN_SHADOW.map || mood.w > 0.5 || camera.position.y > 190) return 0;
    return (0.12 + 0.88 * mood.x) * (1 - 0.75 * mood.z);
  }

  jobs(): Job[] {
    return [this.find.job(this.found), this.soften.job(this.half)];
  }

  setSize(width: number, height: number) {
    const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)];
    this.found.setSize(w, h);
    this.half.setSize(w, h);
  }

  draw(renderer: THREE.WebGLRenderer, depth: THREE.Texture, camera: THREE.PerspectiveCamera) {
    const { find, soften, found, half } = this;
    const { uniforms } = find;
    uniforms.uDepth.value = depth;
    uniforms.uShade.value = SUN_SHADOW.map;
    uniforms.uToShade.value.copy(SUN_SHADOW.matrix);
    uniforms.uToWorld.value.copy(camera.matrixWorld);
    uniforms.uDrift.value.set(AIR.uAirClouds.value.x * 4, AIR.uAirClouds.value.y * 4);
    setLens(uniforms.uLens.value, uniforms.uShift.value, camera);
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
