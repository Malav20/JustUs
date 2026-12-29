// Smoke from tyres that slide, and dust and dirt from the grass and gravel. Blender made the billows
// (models/drive/world/smoke.py), lit from three sides, so that here the sun can light them from anywhere.

import * as THREE from "three";
import type { Surface } from "../rules/surfaces.ts";

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; grow: number; turn: number; spin: number; dense: number; shape: number; floor: number; r: number; g: number; b: number; away: number }

/** What a wheel does, as far as smoke needs to know. */
export interface Rubbing { x: number; y: number; z: number; vx: number; vz: number; /** From 0 to 1. */ much: number; surface: Surface }

const COLORS: Record<Surface["id"], [number, number, number]> = {
  asphalt: [0.86, 0.87, 0.9], concrete: [0.86, 0.87, 0.9], kerb: [0.86, 0.87, 0.9], grass: [0.36, 0.3, 0.17], gravel: [0.62, 0.54, 0.41], sand: [0.68, 0.58, 0.42],
};
const EVERY_M = 0.45; // metres between two puffs of one wheel
const WIND = { x: 0.9, z: 0.5 };

const VERTEX = /* glsl */ `
  attribute vec4 spot;   // place and size
  attribute vec4 look;   // turn, how dense, which billow, height above the ground
  attribute vec3 tint;
  uniform vec3 uSun;
  varying vec2 vAt;
  varying vec4 vLight;   // from the right, above, left, and from behind
  varying float vDense, vFar, vHigh;
  varying vec3 vTint;
  void main() {
    vec4 eye = viewMatrix * vec4(spot.xyz, 1.0);
    float c = cos(look.x), s = sin(look.x);
    vec2 corner = position.xy, turned = vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y);
    eye.xy += turned * spot.w;
    // Towards the eye, so that it doesn't end in the car's body like a sheet of paper
    eye.z += min(0.35 * spot.w, 0.5);
    vec3 sun = mat3(viewMatrix) * uSun;
    // The sun as the turned picture sees it
    vec2 flat0 = vec2(c * sun.x + s * sun.y, -s * sun.x + c * sun.y);
    vLight = vec4(max(flat0.x, 0.0), max(flat0.y, 0.0), max(-flat0.x, 0.0), max(-sun.z, 0.0));
    vAt = (vec2(mod(look.z, 2.0), floor(look.z / 2.0)) + vec2(corner.x, -corner.y) + 0.5) * 0.5;
    vDense = look.y;
    vFar = -eye.z;
    vHigh = look.w + turned.y * spot.w;
    vTint = tint;
    gl_Position = projectionMatrix * eye;
  }`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uPicture;
  uniform vec3 uSunColor, uSkyColor;
  varying vec2 vAt;
  varying vec4 vLight;
  varying float vDense, vFar, vHigh;
  varying vec3 vTint;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    vec4 billow = texture2D(uPicture, vAt);
    float dense = billow.a * vDense * smoothstep(1.0, 7.5, vFar) * smoothstep(0.0, 0.35, vHigh);
    if (dense < 0.004) discard;
    float lit = dot(vec4(billow.rgb, (1.0 - billow.a) * 0.9 + 0.12), vLight) / max(0.7, dot(vLight, vec4(1.0)));
    vec3 color = vTint * (uSunColor * (0.04 + 0.5 * lit * lit + 0.12 * lit) + uSkyColor * (0.45 + 0.55 * billow.g));
    float fogDepth = vFar;
    gl_FragColor = vec4(color, dense);
    float haze = 1.0 - exp(-fogDensity * fogDensity * fogDepth * fogDepth);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, haze);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class Smoke {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly puffs: Puff[] = [];
  private readonly spots: THREE.InstancedBufferAttribute;
  private readonly looks: THREE.InstancedBufferAttribute;
  private readonly tints: THREE.InstancedBufferAttribute;
  private readonly owed = new Map<string, number>();

  constructor(picture: THREE.Texture, sun: THREE.Vector3, sunColor: THREE.Color, skyColor: THREE.Color, private readonly most: number) {
    picture.colorSpace = THREE.NoColorSpace;
    picture.flipY = false;
    const shape = new THREE.InstancedBufferGeometry();
    shape.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    shape.setIndex([0, 1, 2, 0, 2, 3]);
    const list = (size: number) => { const data = new THREE.InstancedBufferAttribute(new Float32Array(most * size), size); data.setUsage(THREE.DynamicDrawUsage); return data; };
    shape.setAttribute("spot", (this.spots = list(4)));
    shape.setAttribute("look", (this.looks = list(4)));
    shape.setAttribute("tint", (this.tints = list(3)));
    shape.instanceCount = 0;
    const look = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uPicture: { value: picture }, uSun: { value: sun }, uSunColor: { value: sunColor }, uSkyColor: { value: skyColor } },
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, fog: true,
    });
    this.mesh = new THREE.Mesh(shape, look);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }

  /** Once a frame for each wheel. key tells the wheels apart. */
  rub(dt: number, key: string, { x, y, z, vx, vz, much, surface }: Rubbing) {
    if (much < 0.03) return void this.owed.delete(key);
    const speed = Math.hypot(vx, vz), isHard = surface.dry > 0.8;
    // Some for every metre, and some for a wheel that spins on the spot
    let owed = (this.owed.get(key) ?? Math.random()) + dt * Math.min(48, speed / EVERY_M + 14) * (0.35 + 0.65 * much) * (this.most < 200 ? 0.35 : 1);
    const count = Math.floor(owed);
    for (let i = 0; i < count; i++) {
      if (this.puffs.length >= this.most) this.puffs.shift();
      const back = Math.random() * dt, wild = () => Math.random() - 0.5, [r, g, b] = COLORS[surface.id];
      this.puffs.push({
        x: x - vx * back + wild() * 0.25, y: y + 0.12 + Math.random() * 0.12, z: z - vz * back + wild() * 0.25,
        vx: vx * 0.22 + wild() * 1.6, vy: 0.5 + Math.random() * 0.9 * much, vz: vz * 0.22 + wild() * 1.6,
        age: 0, life: (isHard ? 1.5 + 2.6 * much : 1 + much) * (0.75 + Math.random() * 0.5), size: 0.55 + 0.5 * much, grow: (isHard ? 2.6 : 1.9) * (0.5 + 0.7 * much),
        turn: Math.random() * 6.28, spin: wild() * 0.9, dense: (isHard ? 0.2 + 0.5 * much : 0.5) * (0.75 + Math.random() * 0.5), shape: Math.floor(Math.random() * 4), floor: y, r, g, b, away: 0,
      });
    }
    owed -= count;
    this.owed.set(key, owed);
  }

  update(dt: number, camera: THREE.Camera) {
    const { puffs, spots, looks, tints, mesh } = this;
    const slow = Math.exp(-1.7 * dt), eye = camera.position;
    let kept = 0;
    for (const puff of puffs) {
      puff.age += dt;
      if (puff.age >= puff.life) continue;
      puff.vx = WIND.x + (puff.vx - WIND.x) * slow;
      puff.vz = WIND.z + (puff.vz - WIND.z) * slow;
      puff.vy = 0.28 + (puff.vy - 0.28) * slow;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      puff.z += puff.vz * dt;
      puff.turn += puff.spin * dt;
      puff.size += (puff.grow / (1 + puff.age * 0.9)) * dt;
      puff.away = (puff.x - eye.x) ** 2 + (puff.y - eye.y) ** 2 + (puff.z - eye.z) ** 2;
      puffs[kept++] = puff;
    }
    puffs.length = kept;
    mesh.visible = kept > 0;
    mesh.geometry.instanceCount = kept;
    if (!kept) return;
    // From the back to the front
    const inOrder = [...puffs].sort((a, b) => b.away - a.away);
    inOrder.forEach((puff, i) => {
      const t = puff.age / puff.life, dense = puff.dense * Math.min(1, puff.age * 9) * (1 - t) ** 1.4;
      spots.array.set([puff.x, puff.y + puff.size * 0.25, puff.z, puff.size * 1.5], i * 4);
      looks.array.set([puff.turn, dense, puff.shape, puff.y + puff.size * 0.25 - puff.floor], i * 4);
      tints.array.set([puff.r, puff.g, puff.b], i * 3);
    });
    for (const data of [spots, looks, tints]) {
      data.clearUpdateRanges();
      data.addUpdateRange(0, kept * data.itemSize);
      data.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.uniforms.uPicture.value.dispose();
    this.mesh.material.dispose();
  }
}
