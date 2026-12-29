// The last step of the picture on a computer: the blur of what moves, contact shadows, glow, rays of the
// sun, and the colours of a screen.

import * as THREE from "three";
import { DEPTH_SHADER, Pass, setLens } from "@/game/render/pass";
import { TONE_CURVE } from "@/game/render/tone";
import type { Job } from "@/game/render/translate";

const OPEN_S = 1 / 75; // how long the shutter of the camera is open
const CARS = 2;

/** A car that moves by itself through the picture. */
export interface Moving {
  id: string;
  matrix: THREE.Matrix4;
  /** Half its size, and where its middle is. */
  half: THREE.Vector3;
  middle: THREE.Vector3;
}
/** The wheels of your own car: place, steering angle, and how far they have turned. */
export interface TurningWheel { x: number; y: number; z: number; steer: number; spin: number; radius: number }
export interface Motion { dt: number; cars: Moving[]; wheels: TurningWheel[] }

const FINISH = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uPicture, uGlow, uContact, uRays;
  uniform vec3 uShares; // contact shadows, glow, rays
  uniform vec3 uRayColor;
  uniform float uExposure;
  uniform mat4 uBack;               // from this view to the last picture
  uniform mat4 uToCar[${CARS}], uCarBack[${CARS}], uCarNow;
  uniform vec3 uHalf[${CARS}], uMiddle[${CARS}];
  uniform vec4 uHubs[4];            // place and steering
  uniform vec4 uSpins;              // how far each wheel turns while the shutter is open
  uniform vec4 uRadius;
  ${DEPTH_SHADER}
  #define toneMappingExposure uExposure
  ${TONE_CURVE}
  float noise(vec2 at) { return fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))); }
  vec3 seen(vec2 at) { return min(max(textureLod(uPicture, at, 0.0).rgb, vec3(0.0)), vec3(60.0)); }

  vec3 blurred() {
    float metres = metresAt(vUv);
    vec4 spot = vec4(spotAt(vUv, metres), 1.0), before = uBack * spot;
    float start = noise(gl_FragCoord.xy);
    for (int i = 0; i < ${CARS}; i++) {
      vec3 local = (uToCar[i] * spot).xyz, in0 = abs(local - uMiddle[i]);
      if (any(greaterThan(in0, uHalf[i]))) continue;
      before = uCarBack[i] * vec4(local, 1.0);
      if (i > 0) break;
      // On one of your wheels: it turns
      for (int w = 0; w < 4; w++) {
        vec4 hub = uHubs[w];
        float c = cos(hub.w), s = sin(hub.w), spin = uSpins[w];
        vec3 at = local - hub.xyz;
        at = vec3(c * at.x - s * at.z, at.y, s * at.x + c * at.z);
        if (abs(at.x) > 0.2 || length(at.yz) > uRadius[w] || abs(spin) < 0.05) continue;
        vec3 sum = vec3(0.0);
        for (int k = 0; k < 12; k++) {
          float a = spin * ((float(k) + start) / 12.0 - 0.5), ca = cos(a), sa = sin(a);
          vec3 p = vec3(at.x, ca * at.y - sa * at.z, sa * at.y + ca * at.z);
          p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) + hub.xyz;
          vec4 clip = uCarNow * vec4(p, 1.0);
          sum += seen(clip.xy / clip.w * 0.5 + 0.5);
        }
        return sum / 12.0;
      }
      break;
    }
    vec3 color = seen(vUv);
    if (before.w < 0.05) return color;
    vec2 go = vUv - (before.xy / before.w * 0.5 + 0.5);
    float far = length(go);
    if (far < 0.0009) return color;
    go *= min(1.0, 0.045 / far);
    float share = 1.0;
    for (int k = 0; k < 9; k++) {
      vec2 at = vUv + go * ((float(k) + start) / 9.0 - 0.5);
      // What is nearer, such as your car, doesn't smear over what is behind it
      float near = metresAt(at), use = smoothstep(0.45, 0.8, near / metres) * step(0.0, min(min(at.x, at.y), min(1.0 - at.x, 1.0 - at.y)));
      color += seen(at) * use;
      share += use;
    }
    return color / share;
  }

  void main() {
    vec2 out1 = vUv - vec2(0.5, 0.46);
    float far = dot(out1, out1);
    vec3 color = blurred();
    if (uShares.x > 0.0) {
      float open = mix(1.0, texture2D(uContact, vUv).r, uShares.x);
      float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color *= mix(open, 1.0, clamp(light * 0.5, 0.0, 0.6));
    }
    color += texture2D(uGlow, vUv).rgb * uShares.y + uRayColor * texture2D(uRays, vUv).r * uShares.z;
    color = CustomToneMapping(color);
    // Colours of a film: warm lights, a little more contrast
    float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(vec3(light), color, 1.13);
    color += mix(vec3(0.003, 0.002, 0.001), vec3(0.01, 0.003, -0.01), smoothstep(0.05, 0.6, light)) * (1.0 - light);
    color = max(color, vec3(0.0));
    color = mix(color, color * color * (3.0 - 2.0 * color), 0.06);
    color *= 1.0 - 0.36 * far * far * 1.8;
    gl_FragColor = linearToOutputTexel(vec4(color, 1.0));
    gl_FragColor.rgb += (noise(gl_FragCoord.xy + 7.0) - 0.5) / 255.0;
  }`;

/** Where the sky is seen between things, smeared away from the sun. */
const RAYS = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uSky;
  uniform vec2 uSun;
  uniform float uWide;
  float noise(vec2 at) { return fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))); }
  void main() {
    vec2 step0 = (uSun - vUv) / 28.0 * 0.85;
    vec2 at = vUv + step0 * noise(gl_FragCoord.xy);
    float sum = 0.0, fade = 1.0, all = 0.0;
    for (int i = 0; i < 28; i++) {
      float isSky = step(0.99999, textureLod(uSky, clamp(at, 0.0, 1.0), 0.0).r);
      vec2 away = (at - uSun) * vec2(uWide, 1.0);
      sum += isSky * fade * exp(-dot(away, away) * 9.0);
      all += fade;
      fade *= 0.965;
      at += step0;
    }
    gl_FragColor = vec4(sum / all, 0.0, 0.0, 1.0);
  }`;

export class Finish {
  private readonly list = <T>(make: () => T) => ({ value: Array.from({ length: CARS }, make) });
  private readonly pass = new Pass({
    uPicture: { value: null as THREE.Texture | null }, uGlow: { value: null as THREE.Texture | null }, uContact: { value: null as THREE.Texture | null }, uRays: { value: null as THREE.Texture | null },
    uShares: { value: new THREE.Vector3() }, uExposure: { value: 1 }, uRayColor: { value: new THREE.Color(1, 0.8, 0.52) },
    uDepth: { value: null as THREE.Texture | null }, uLens: { value: new THREE.Vector4() }, uShift: { value: new THREE.Vector2() },
    uBack: { value: new THREE.Matrix4() }, uToCar: this.list(() => new THREE.Matrix4()), uCarBack: this.list(() => new THREE.Matrix4()), uCarNow: { value: new THREE.Matrix4() },
    uHalf: this.list(() => new THREE.Vector3()), uMiddle: this.list(() => new THREE.Vector3()),
    uHubs: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uSpins: { value: new THREE.Vector4() }, uRadius: { value: new THREE.Vector4() },
  }, FINISH);
  private readonly rays = new Pass({ uSky: { value: null as THREE.Texture | null }, uSun: { value: new THREE.Vector2() }, uWide: { value: 1 } }, RAYS);
  private readonly rayTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false });
  private readonly before = new THREE.Matrix4();
  private readonly carsBefore = new Map<string, THREE.Matrix4>();
  private readonly spinsBefore: number[] = [];
  private hasBefore = false;
  private readonly spot = new THREE.Vector3();

  jobs(): Job[] {
    return [this.pass.job(null), this.rays.job(this.rayTarget)];
  }

  setSize(width: number, height: number) {
    this.rayTarget.setSize(Math.max(1, width >> 2), Math.max(1, height >> 2));
  }

  /** What moved since the last picture. */
  private follow(camera: THREE.PerspectiveCamera, { dt, cars, wheels }: Motion) {
    const { uniforms: u } = this.pass, now = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const open = Math.min(1, OPEN_S / Math.max(1e-3, dt));
    if (!this.hasBefore) this.before.copy(now);
    this.hasBefore = true;
    // The shutter is open for a part of the time between two pictures, so the last place is moved closer
    const between = (last: THREE.Matrix4, current: THREE.Matrix4) => { const e = last.clone(); e.elements.forEach((value, i) => { e.elements[i] = current.elements[i] + (value - current.elements[i]) * open; }); return e; };
    const before = between(this.before, now);
    u.uBack.value.multiplyMatrices(before, camera.matrixWorld);
    for (let i = 0; i < CARS; i++) {
      const car = cars[i];
      if (!car) { u.uHalf.value[i].setScalar(-1); continue; }
      const last = this.carsBefore.get(car.id) ?? car.matrix;
      u.uHalf.value[i].copy(car.half);
      u.uMiddle.value[i].copy(car.middle);
      u.uToCar.value[i].copy(car.matrix).invert().multiply(camera.matrixWorld);
      u.uCarBack.value[i].multiplyMatrices(before, between(last, car.matrix));
      if (i === 0) u.uCarNow.value.multiplyMatrices(now, car.matrix);
    }
    this.carsBefore.clear();
    for (const { id, matrix } of cars) this.carsBefore.set(id, matrix.clone());
    wheels.forEach(({ x, y, z, steer, spin, radius }, i) => {
      u.uHubs.value[i].set(x, y, z, steer);
      u.uSpins.value.setComponent(i, THREE.MathUtils.clamp((spin - (this.spinsBefore[i] ?? spin)) * open, -2.4, 2.4));
      u.uRadius.value.setComponent(i, radius);
      this.spinsBefore[i] = spin;
    });
    this.before.copy(now);
  }

  /** How much of the sun's rays there is: none when it is behind you. */
  private drawRays(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, sun: THREE.Vector3, depth: THREE.Texture): number {
    const { spot } = this, facing = camera.getWorldDirection(spot).dot(sun);
    if (facing < 0.35) return 0;
    spot.copy(sun).multiplyScalar(1000).add(camera.position).project(camera);
    const { uniforms } = this.rays;
    uniforms.uSun.value.set(spot.x * 0.5 + 0.5, spot.y * 0.5 + 0.5);
    uniforms.uSky.value = depth;
    uniforms.uWide.value = camera.aspect;
    this.rays.draw(renderer, this.rayTarget);
    return THREE.MathUtils.smoothstep(facing, 0.35, 0.8);
  }

  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, sun: THREE.Vector3, motion: Motion, from: { picture: THREE.Texture; depth: THREE.Texture; glow: THREE.Texture; contact: THREE.Texture; contactShare: number }) {
    const { uniforms } = this.pass;
    this.follow(camera, motion);
    const rays = this.drawRays(renderer, camera, sun, from.depth);
    setLens(uniforms.uLens.value, uniforms.uShift.value, camera);
    uniforms.uDepth.value = from.depth;
    uniforms.uPicture.value = from.picture;
    uniforms.uGlow.value = from.glow;
    uniforms.uContact.value = from.contact;
    uniforms.uRays.value = this.rayTarget.texture;
    uniforms.uShares.value.set(from.contactShare, 0.22, rays * 0.85);
    uniforms.uExposure.value = renderer.toneMappingExposure;
    this.pass.draw(renderer, null);
  }

  dispose() {
    this.pass.dispose();
    this.rays.dispose();
    this.rayTarget.dispose();
  }
}
