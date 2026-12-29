// The sea: long waves that really move, small ones from a picture, the sky and the land mirrored in them, the ground
// shining through where it is shallow, breakers that roll onto the beach, and spray at the cliffs.

import * as THREE from "three";
import { NOISE } from "./ground-look";
import type { LandLight } from "./land-light";
import { SHORE_AT } from "./shore-look";
import { SKY_LIGHT, type Sky } from "./sky";

/** Metres that the picture of small waves covers, and the steepest slope in it, as in models/drive/wild/pictures.py. */
const WATER = 28, STEEPEST = 0.9;
const FAR = 3900; // metres, just before the camera's end

/** Long waves: which way they go (x, z), metres from crest to crest, how high (half of it), how pointed. */
const WAVES: [x: number, z: number, long: number, high: number, sharp: number][] = [
  [0.25, 0.97, 62, 0.34, 0.8], [-0.35, 0.94, 41, 0.2, 0.8], [0.62, 0.78, 27, 0.13, 0.75], [-0.08, 1, 17, 0.085, 0.7], [0.8, 0.6, 10.5, 0.05, 0.6],
];
/** Up to this far the beach is wet, metres above the sea. */
export const SWASH = 0.55;

const WAVE = /* glsl */ `
  uniform float uTime;
  ${SHORE_AT}
  /** The way, the size and the slope of all long waves at a place. calm: 0 to 1. */
  /** How far the wind gets there: it is quieter where it is shallow, and in the bay. */
  float openAt(vec2 xz, float deep) { return smoothstep(1.0, 11.0, deep) * mix(1.0, 0.3, smoothstep(-1880.0, -1660.0, xz.y)); }
  vec3 swell(vec2 xz, float calm, float away, out vec2 slope) {
    vec3 move = vec3(0.0);
    slope = vec2(0.0);
    ${WAVES.map(([x, z, long, high, sharp]) => {
      const n = Math.hypot(x, z), k = (2 * Math.PI) / long, speed = Math.sqrt(9.81 / k);
      return `{ float p = dot(xz, vec2(${(x / n).toFixed(4)}, ${(z / n).toFixed(4)})) * ${k.toFixed(5)} - uTime * ${(k * speed).toFixed(5)}, h = ${high.toFixed(3)} * calm * (1.0 - smoothstep(${(long * 12).toFixed(1)}, ${(long * 45).toFixed(1)}, away)), s = sin(p), c = cos(p);
        move += vec3(${((-x / n) * sharp).toFixed(4)} * s * h, h * c, ${((-z / n) * sharp).toFixed(4)} * s * h); slope -= vec2(${(x / n).toFixed(4)}, ${(z / n).toFixed(4)}) * ${k.toFixed(5)} * h * s; }`;
    }).join("\n")}
    return move;
  }
  /** How far the water has run up the beach: it comes and goes, and not everywhere at once. */
  float runUp(float x) { return 0.5 + 0.5 * sin(uTime * 0.62 + sin(x * 0.021) * 1.7 + sin(x * 0.067) * 0.6); }`;

const VERTEX = /* glsl */ `
  ${WAVE}
  varying vec3 vSpot;
  varying vec2 vRest;
  varying float vUp;
  void main() {
    vec2 rest = position.xz + cameraPosition.xz;
    vec3 shore = shoreAt(rest);
    float away = length(position.xz), calm = openAt(rest, SEA_LEVEL - shore.z);
    vec2 slope;
    vec3 move = swell(rest, calm, away, slope);
    vRest = rest;
    vUp = move.y;
    // Over the wet sand the water is a thin sheet that comes and goes
    float edge = (1.0 - smoothstep(2.0, 26.0, -shore.x)) * shore.y;
    vSpot = vec3(rest.x + move.x, SEA_LEVEL + move.y + edge * (runUp(rest.x) * ${SWASH.toFixed(2)} - 0.12), rest.y + move.z);
    gl_Position = projectionMatrix * viewMatrix * vec4(vSpot, 1.0);
  }`;

const FRAGMENT = /* glsl */ `
  #include <common>
  ${WAVE}
  ${NOISE}
  ${SKY_LIGHT}
  varying vec3 vSpot;
  varying vec2 vRest;
  varying float vUp;
  uniform sampler2D uWater;
  uniform sampler2D uSunA, uSunB;
  uniform vec4 uLandA, uLandB; // x, z, half the width
  uniform vec3 uSunColor, uShade, uHaze;
  uniform float uHazeDensity;

  vec3 waterAt(vec2 at) { vec3 w = texture2D(uWater, at / ${WATER.toFixed(1)}).rgb; return vec3((w.rg * 2.0 - 1.0) * ${STEEPEST.toFixed(2)}, w.b); }
  float sunOn(sampler2D map, vec4 land) {
    vec2 at = vec2(vSpot.x - land.x, land.y - vSpot.z) / (2.0 * land.z) + 0.5, rim = min(at, 1.0 - at);
    return mix(1.0, texture2D(map, at).r, smoothstep(0.0, 0.01, min(rim.x, rim.y)));
  }

  void main() {
    vec3 shore = shoreAt(vRest);
    if (shore.x > 45.0 || vRest.y > -1060.0) discard;
    vec3 toEye = cameraPosition - vSpot;
    float away = length(toEye);
    toEye /= away;
    float deep = SEA_LEVEL - shore.z, calm = openAt(vRest, deep);

    // ── the surface ──
    vec2 slope;
    swell(vRest, calm, away, slope);
    float nearTo = 1.0 - smoothstep(60.0, 420.0, away), midTo = 1.0 - smoothstep(500.0, 2200.0, away);
    // Gusts: areas where the wind makes more small waves than elsewhere
    float gust = softNoise(vRest * 0.006 + vec2(uTime * 0.012, 0.0)) * 0.6 + softNoise(vRest * 0.023 - vec2(0.0, uTime * 0.03)) * 0.4;
    float strong = mix(0.7, 1.15, gust) * mix(0.45, 1.0, calm);
    vec3 small = waterAt(vRest + vec2(0.35, 1.15) * uTime), wide0 = waterAt(mat2(0.8, 0.6, -0.6, 0.8) * vRest * 0.27 + vec2(-0.2, 0.75) * uTime), fine0 = waterAt(mat2(0.6, -0.8, 0.8, 0.6) * vRest * 2.7 + vec2(0.5, 1.4) * uTime);
    vec2 lean = slope + (small.xy * nearTo * 0.36 + (mat2(0.8, -0.6, 0.6, 0.8) * wide0.xy) * midTo * 0.3 + fine0.xy * (1.0 - smoothstep(15.0, 90.0, away)) * 0.24) * strong;
    vec3 way = normalize(vec3(-lean.x, 1.0, -lean.y));
    // Seen from far away, you only see the sides of the waves that face you
    way = normalize(way + vec3(toEye.x, 0.0, toEye.z) * 0.13 * smoothstep(80.0, 900.0, away));
    float facing = max(dot(way, toEye), 0.02);

    // ── what it mirrors ──
    vec3 back = reflect(-toEye, way);
    back.y = abs(back.y) + 0.015;
    back = normalize(back);
    float sunny = min(sunOn(uSunA, uLandA), sunOn(uSunB, uLandB));
    vec3 sky0 = skyLight(back, 0.35);
    #ifdef HAS_LAND_MIRROR
      // Cliffs and hills: along the way of the mirrored ray, is there land that is higher?
      float hidden = 0.0;
      vec2 flat0 = back.xz / max(length(back.xz), 0.001);
      float rise = back.y / max(length(back.xz), 0.05);
      for (int i = 0; i < 6; i++) {
        float far0 = 8.0 * pow(1.85, float(i));
        vec3 there = shoreAt(vRest + flat0 * far0);
        hidden = max(hidden, smoothstep(-3.0, 9.0, there.z + 3.0 - SEA_LEVEL - rise * far0) * smoothstep(-3.0, 3.0, there.x));
      }
      sky0 = mix(sky0, vec3(0.055, 0.058, 0.04) * (0.6 + uShade), hidden * 0.85);
    #endif
    float mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0) * mix(1.0, 0.72, smoothstep(100.0, 1500.0, away));

    // The sun, broken into sparks by waves too small to be drawn
    float rough = mix(0.075, 0.2, smoothstep(20.0, 900.0, away));
    vec3 middle = normalize(uSun + toEye);
    float nh = max(dot(way, middle), 0.0), a2 = rough * rough * rough * rough, d0 = nh * nh * (a2 - 1.0) + 1.0;
    float spark = a2 / (3.14159 * d0 * d0) * 0.25 / max(0.12, facing) * (0.02 + 0.98 * pow(1.0 - max(dot(middle, toEye), 0.0), 5.0));
    vec3 glitter = uSunColor * min(spark, 14.0) * max(dot(way, uSun), 0.0) * sunny;

    // ── the water itself ──
    float light0 = 0.35 + 0.65 * sunny;
    vec3 lit = uSunColor * 0.4 * light0 + uShade * 0.9;
    // From the bright ground: turquoise over sand, dark green over rock
    vec3 body0 = mix(vec3(0.0035, 0.021, 0.032), mix(vec3(0.007, 0.046, 0.05), vec3(0.018, 0.105, 0.1), shore.y), exp(-max(deep, 0.0) * 0.16));
    // Light that shines through the crests
    float through = max(0.0, vUp + 0.25) * pow(max(dot(-toEye, normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0), 3.0) + max(0.0, vUp) * 0.35;
    vec3 water = (body0 + vec3(0.008, 0.055, 0.045) * through * calm) * lit;
    float over = max(deep, 0.0) + max(vSpot.y - SEA_LEVEL, 0.0);
    // How much of the ground you still see: less, the longer the way through the water
    float cover = 1.0 - exp(-over * mix(0.42, 0.2, shore.y) / max(0.3, toEye.y + 0.25));

    // ── foam ──
    float lace = small.z, lace2 = wide0.z;
    // Lines of breakers roll in, closer together in shallow water
    float out0 = max(-shore.x, 0.0), bent = softNoise(vRest * 0.035) * 9.0 + softNoise(vRest * 0.11) * 3.0;
    float roll = fract((out0 + bent) / 17.0 + uTime * 0.085 + sin(vRest.x * 0.013) * 0.4), zone = shore.y * (1.0 - smoothstep(26.0, 52.0, out0 + bent));
    float strength = softNoise(vec2(vRest.x * 0.03, floor((out0 + bent) / 17.0 + uTime * 0.085 + sin(vRest.x * 0.013) * 0.4) * 7.3));
    // A steep front, and foam that stays behind it and gets thinner
    float front = smoothstep(0.0, 0.05, roll) * (1.0 - smoothstep(0.05, 0.2 + 0.5 * strength, roll)) * smoothstep(0.25, 0.6, strength);
    float foam = zone * front * smoothstep(0.75 - front * 0.75, 1.0 - front * 0.5, lace * 0.8 + 0.35);
    // Where it runs out on the sand
    float swash = shore.y * (1.0 - smoothstep(0.0, 0.22, over)) + shore.y * (1.0 - smoothstep(0.02, 0.09, over));
    foam = max(foam, swash * smoothstep(0.12, 0.55, lace + lace2 * 0.5 + 0.2 * swash) * 0.9);
    // White water at the rocks, more when a wave comes in
    float surge = 0.5 + 0.5 * sin(uTime * 0.8 + vRest.x * 0.09 + vRest.y * 0.07), rocky = (1.0 - shore.y) * (1.0 - smoothstep(0.0, 4.5 + 5.5 * surge, out0 + (softNoise(vRest * 0.35) - 0.5) * 6.0)) + (1.0 - shore.y) * (1.0 - smoothstep(0.4, 3.0, deep));
    foam = max(foam, min(rocky, 1.0) * smoothstep(0.08, 0.5, lace * 0.8 + lace2 * 0.6 + rocky * 0.25));
    // Few white crests in the open, where the wind is strong
    float crest = smoothstep(0.3, 0.62, vUp + small.z * 0.1) * smoothstep(0.55, 0.8, gust);
    foam = max(foam, crest * smoothstep(0.3, 0.8, lace2) * midTo * 0.8);
    foam = clamp(foam, 0.0, 1.0) * (1.0 - smoothstep(900.0, 2500.0, away));

    vec3 bright = sky0 * mirror + glitter * (1.0 - foam);
    // Thin water mirrors less, and the picture below shines through: what comes out is already multiplied
    float edge0 = smoothstep(0.0, 0.05, over);
    vec3 color = water * cover * (1.0 - mirror) + bright * edge0;
    float solid = (cover + (1.0 - cover) * mirror) * edge0;
    vec3 white = vec3(0.74, 0.77, 0.77) * (uSunColor * max(uSun.y, 0.0) * 0.32 * sunny + uShade * 0.85);
    color = mix(color, white, foam * 0.92);
    solid = mix(solid, 1.0, foam * 0.92);
    float haze = 1.0 - exp(-uHazeDensity * uHazeDensity * away * away);
    color = mix(color, uHaze * solid, haze);
    gl_FragColor = vec4(color, solid);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export interface SeaPictures { water: THREE.Texture; shore: THREE.Texture }

export class Sea {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly time = { value: 0 };

  constructor(level: number, { water, shore }: SeaPictures, sky: Sky, [a, b]: LandLight[], { rings, sectors, isRich }: { rings: number; sectors: number; isRich: boolean }) {
    // A round net that moves along with the eye: fine close by, coarse at the horizon
    const position = new Float32Array((rings + 1) * (sectors + 1) * 3), index: number[] = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= sectors; j++) {
      const r = i ? 1.6 * (FAR / 1.6) ** ((i - 1) / (rings - 1)) : 0, turn = (j / sectors) * 2 * Math.PI;
      position.set([Math.cos(turn) * r, 0, Math.sin(turn) * r], (i * (sectors + 1) + j) * 3);
      if (i === rings || j === sectors) continue;
      const k = i * (sectors + 1) + j;
      index.push(k, k + 1, k + sectors + 1, k + 1, k + sectors + 2, k + sectors + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setIndex(index);
    const { color, density } = sky.haze;
    const sun = sky.light.color.clone().multiplyScalar(sky.light.intensity);
    const setLevel = (code: string) => code.replaceAll("SEA_LEVEL", `(${level.toFixed(2)})`);
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: {
        ...sky.uniforms, uTime: this.time, uShore: { value: shore }, uWater: { value: water }, uSunA: { value: a.pictures.sun }, uSunB: { value: b.pictures.sun }, uLandA: { value: new THREE.Vector4(a.x, a.z, a.reach) }, uLandB: { value: new THREE.Vector4(b.x, b.z, b.reach) },
        uSunColor: { value: sun }, uShade: { value: sky.shade }, uHaze: { value: color }, uHazeDensity: { value: density },
      },
      defines: isRich ? { HAS_LAND_MIRROR: "" } : {},
      vertexShader: setLevel(VERTEX), fragmentShader: setLevel(FRAGMENT),
      transparent: true, premultipliedAlpha: true, side: THREE.DoubleSide,
    }));
    this.mesh.material.blending = THREE.CustomBlending;
    this.mesh.material.blendSrc = THREE.OneFactor;
    this.mesh.material.blendDst = THREE.OneMinusSrcAlphaFactor;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 5; // after the ground, before smoke
  }

  update(eye: THREE.Vector3) {
    // The same moment on both devices, so that both see the same waves
    this.time.value = (Date.now() / 1000) % 7200;
    this.mesh.visible = eye.z < 700;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
