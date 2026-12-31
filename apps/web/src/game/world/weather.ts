// What the season lets fall from the sky: snow, cherry petals or autumn leaves.

import * as THREE from "three";
import type { Season } from "../rules/seasons";
import { LAND_SHADER, type LandMaps } from "./maps";
import type { Sky } from "./sky";

const LOOKS: Partial<Record<Season, { colors: string[]; size: number; fall: number; drift: number; share: number }>> = {
  winter: { colors: ["#ffffff"], size: 0.085, fall: 1.25, drift: 0.7, share: 1 },
  spring: { colors: ["#ffc4d6", "#ffe0ea", "#ffb0c8"], size: 0.055, fall: 0.62, drift: 1.5, share: 0.19 },
  autumn: { colors: ["#e8842e", "#d9552b", "#f0b53a"], size: 0.105, fall: 0.85, drift: 1.4, share: 0.26 },
};
const SPAN = 46; // metres around the camera
const TALL = 20;

export function makeWeather(scene: THREE.Scene, sky: Sky, season: Season, most: number, maps: LandMaps): { update(camera: THREE.Camera, isOutside: boolean): void; dispose(): void } {
  const look = LOOKS[season];
  if (!look) return { update() {}, dispose() {} };
  const count = Math.round(most * look.share);
  const seeds = new Float32Array(count * 4), colors = new Float32Array(count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    seeds.set([Math.random() * SPAN, Math.random() * TALL, Math.random() * SPAN, Math.random()], i * 4);
    color.set(look.colors[i % look.colors.length]).toArray(colors, i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute("tint", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { ...maps.uniforms, uTime: sky.uniforms.uTime, uDark: sky.uniforms.uDark, uCenter: { value: new THREE.Vector3() }, uHigh: { value: 600 } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      ${season === "winter" ? "" : LAND_SHADER}
      attribute vec4 seed;
      attribute vec3 tint;
      uniform float uTime, uHigh;
      uniform vec3 uCenter;
      varying vec3 vTint;
      varying float vTurn;
      void main() {
        float sway = seed.w * 6.2832;
        vec3 p = seed.xyz;
        p.y -= uTime * ${look.fall.toFixed(2)} * (0.7 + 0.6 * seed.w);
        p.x += ${look.drift.toFixed(2)} * (sin(uTime * (0.5 + seed.w) + sway) + uTime * 0.25);
        p.z += ${look.drift.toFixed(2)} * 0.7 * cos(uTime * (0.4 + seed.w * 0.7) + sway);
        vec3 span = vec3(${SPAN.toFixed(1)}, ${TALL.toFixed(1)}, ${SPAN.toFixed(1)});
        p = uCenter + mod(p - uCenter + span * 0.5, span) - span * 0.5;
        vec4 view = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(${look.size.toFixed(3)} * uHigh / -view.z, 1.5, 26.0) * smoothstep(0.4, 1.4, -view.z);
        ${season === "winter" ? "" : "if (landHeight(p.xz) < 0.45) gl_Position.w = -1.0;"}
        vTint = tint;
        vTurn = sway + uTime * (1.0 + seed.w * 2.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDark;
      varying vec3 vTint;
      varying float vTurn;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        q = mat2(cos(vTurn), -sin(vTurn), sin(vTurn), cos(vTurn)) * q;
        ${season === "winter" ? "float shape = smoothstep(0.5, 0.15, length(q));" : "float shape = smoothstep(0.5, 0.42, length(q * vec2(1.0, 1.9)));"}
        if (shape < 0.05) discard;
        gl_FragColor = vec4(vTint * mix(1.0, 0.42, uDark), shape * 0.92);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  scene.add(points);
  return {
    update(camera, isOutside) {
      points.visible = isOutside;
      material.uniforms.uCenter.value.copy(camera.position);
      material.uniforms.uHigh.value = window.innerHeight;
    },
    dispose() {
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
