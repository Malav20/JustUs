// Whatever is brighter than white spills over its edges, as it does in an eye: lamps, windows, the
// sun, glitter on the sea. The picture is made smaller step by step and then put together again.

import * as THREE from "three";
import { Pass } from "./pass";
import type { Job } from "./translate";

const SIZES = 6;

const SMALLER = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uFrom;
  uniform vec2 uPixel;
  uniform float uFrom0;
  vec3 at(float x, float y) {
    vec3 c = clamp(texture2D(uFrom, vUv + vec2(x, y) * uPixel).rgb, vec3(0.0), vec3(60.0));
    if (uFrom0 < 0.0) return c;
    float light = max(c.r, max(c.g, c.b));
    // Only what is really bright, with a soft start; and no single pixel may outshine all others
    float over = max(0.0, light - uFrom0);
    return c * (over * over / (over + 0.6)) / max(light, 0.0001) / (1.0 + 0.06 * light);
  }
  void main() {
    vec3 sum = at(0.0, 0.0) * 0.125;
    sum += (at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0)) * 0.125;
    sum += (at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0)) * 0.0625;
    sum += (at(-2.0, -2.0) + at(2.0, -2.0) + at(-2.0, 2.0) + at(2.0, 2.0)) * 0.03125;
    gl_FragColor = vec4(sum, 1.0);
  }`;

const BIGGER = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uFrom, uSame;
  uniform vec2 uPixel;
  uniform float uShare;
  vec3 at(float x, float y) { return texture2D(uFrom, vUv + vec2(x, y) * uPixel).rgb; }
  void main() {
    vec3 sum = at(0.0, 0.0) * 0.25 + (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 0.125 + (at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0)) * 0.0625;
    gl_FragColor = vec4(mix(texture2D(uSame, vUv).rgb, sum, uShare), 1.0);
  }`;

export class Glow {
  private readonly smaller = new Pass({ uFrom: { value: null as THREE.Texture | null }, uPixel: { value: new THREE.Vector2() }, uFrom0: { value: 0 } }, SMALLER);
  private readonly bigger = new Pass({ uFrom: { value: null as THREE.Texture | null }, uSame: { value: null as THREE.Texture | null }, uPixel: { value: new THREE.Vector2() }, uShare: { value: 0.6 } }, BIGGER);
  private readonly down: THREE.WebGLRenderTarget[];
  private readonly up: THREE.WebGLRenderTarget[];

  constructor() {
    const make = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.down = Array.from({ length: SIZES }, make);
    this.up = Array.from({ length: SIZES - 1 }, make);
  }

  get texture(): THREE.Texture {
    return this.up[0].texture;
  }

  jobs(): Job[] {
    return [this.smaller.job(this.down[0]), this.bigger.job(this.up[0])];
  }

  setSize(width: number, height: number) {
    this.down.forEach((target, i) => {
      const [w, h] = [Math.max(2, Math.round(width / 2 ** (i + 1))), Math.max(2, Math.round(height / 2 ** (i + 1)))];
      target.setSize(w, h);
      this.up[i]?.setSize(w, h);
    });
  }

  /** from: how bright something has to be to glow. */
  draw(renderer: THREE.WebGLRenderer, picture: THREE.Texture, from: number) {
    const { smaller, bigger, down, up } = this;
    down.forEach((target, i) => {
      const source = i ? down[i - 1].texture : picture;
      smaller.uniforms.uFrom.value = source;
      const image = source.image as { width: number; height: number };
      smaller.uniforms.uPixel.value.set(1 / image.width, 1 / image.height);
      smaller.uniforms.uFrom0.value = i ? -1 : from;
      smaller.draw(renderer, target);
    });
    for (let i = SIZES - 2; i >= 0; i--) {
      const source = i === SIZES - 2 ? down[SIZES - 1] : up[i + 1];
      bigger.uniforms.uFrom.value = source.texture;
      bigger.uniforms.uSame.value = down[i].texture;
      bigger.uniforms.uPixel.value.set(1 / source.width, 1 / source.height);
      bigger.draw(renderer, up[i]);
    }
  }

  dispose() {
    [this.smaller, this.bigger, ...this.down, ...this.up].forEach((thing) => thing.dispose());
  }
}
