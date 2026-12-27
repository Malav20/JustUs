// One step of what is done to the finished picture: a small program that runs once for every pixel.

import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { Job } from "./translate";

const CAMERA = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

const VERTEX = "varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

/** For finding out how far away a pixel is, and where. */
export const DEPTH_SHADER = /* glsl */ `
  uniform sampler2D uDepth;
  /** near, far, and half the width and height of the view one metre ahead. */
  uniform vec4 uLens;
  uniform vec2 uShift;
  float metresAt(vec2 at) {
    float z = textureLod(uDepth, at, 0.0).r * 2.0 - 1.0;
    return 2.0 * uLens.x * uLens.y / (uLens.y + uLens.x - z * (uLens.y - uLens.x));
  }
  vec3 spotAt(vec2 at, float metres) { return vec3((at * 2.0 - 1.0 + uShift) * uLens.zw, -1.0) * metres; }`;

export class Pass<U extends Record<string, THREE.IUniform>> {
  private readonly quad: FullScreenQuad;
  private readonly material: THREE.ShaderMaterial;

  constructor(readonly uniforms: U, fragmentShader: string, look: { blending?: THREE.Blending; defines?: Record<string, number> } = {}) {
    this.material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...look });
    this.quad = new FullScreenQuad(this.material);
  }

  /** For translate.ts. */
  job(target: THREE.WebGLRenderTarget | null): Job {
    return { what: new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material), camera: CAMERA, target };
  }

  /** Null draws on the screen. */
  draw(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) {
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
  }

  dispose() {
    this.quad.dispose();
    this.material.dispose();
  }
}

/** Sets the numbers that DEPTH_SHADER needs. */
export function setLens(uLens: THREE.Vector4, uShift: THREE.Vector2, camera: THREE.PerspectiveCamera) {
  const e = camera.projectionMatrix.elements;
  uLens.set(camera.near, camera.far, 1 / e[0], 1 / e[5]);
  uShift.set(e[8], e[9]); // the view is moved aside while a panel is open
}
