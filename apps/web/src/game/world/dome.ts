// The dome of the sky: its colours, the sun, the moon, the stars and the clouds.

import * as THREE from "three";
import { AIR_SHADER } from "../render/air";
import { CLOUDS_AT } from "../render/sky-map";

export function makeDome(uniforms: Record<string, THREE.IUniform>): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 20),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      defines: { AIR_LIT: "" },
      depthWrite: false,
      vertexShader: "varying vec3 vDirection;\nvoid main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        varying vec3 vDirection;
        uniform vec3 uSun;
        uniform float uDark, uTime;
        ${AIR_SHADER}
        ${CLOUDS_AT}
        float hash(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.zyx + 31.32);
          return fract((p.x + p.y) * p.z);
        }
        /** Stars of one size: rare, sharp, and each with a colour and a rhythm of its own. */
        vec3 stars(vec3 d, float cells, float rare, float size) {
          vec3 cell = floor(d * cells);
          float luck = hash(cell);
          if (luck < rare) return vec3(0.0);
          vec3 middle = 0.5 + 0.26 * (vec3(hash(cell + 3.1), hash(cell + 7.7), hash(cell + 11.3)) - 0.5);
          float away = length(fract(d * cells) - middle);
          float glow = exp(-away * away * size);
          float beat = 0.72 + 0.28 * sin(uTime * (0.8 + 2.6 * hash(cell + 5.0)) + luck * 900.0);
          vec3 tint = mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.86, 0.66), step(0.72, hash(cell + 9.0)));
          return tint * glow * beat * (0.35 + 1.5 * pow(hash(cell + 13.0), 3.0));
        }
        void main() {
          vec3 d = normalize(vDirection);
          vec3 sky = airSky(d);
          float toSun = dot(d, uSun);
          float isUp = smoothstep(-0.02, 0.01, d.y);
          // The sun's disc is much brighter than white, so that it glows
          sky += uAirGlow * smoothstep(0.99993, 0.999985, toSun) * 24.0 * isUp * (1.0 - uDark) * smoothstep(-0.06, 0.0, uSun.y);
          if (uDark > 0.01) {
            // A faint band of far away stars across the north
            float band = exp(-pow(dot(d, normalize(vec3(0.32, 0.55, 0.77))) * 3.6, 2.0));
            vec4 dust = texture2D(uAirCloudMap, d.xy * 0.6 + d.z * 0.35);
            vec3 night = vec3(0.16, 0.2, 0.36) * band * (0.25 + 0.95 * dust.r * dust.b) * 0.85;
            night += stars(d, 118.0, 0.985 - 0.02 * band, 46.0) * 0.75 + stars(d, 61.0, 0.992, 60.0) * 1.7;
            // The moon stands opposite the sun, round and lit from one side
            float toMoon = -toSun;
            vec3 across = normalize(cross(vec3(0.0, 1.0, 0.0), -uSun)), over = cross(-uSun, across);
            vec2 face = vec2(dot(d, across), dot(d, over)) / 0.034;
            float disc = smoothstep(1.0, 0.94, length(face)) * step(0.0, toMoon);
            float ball = sqrt(max(0.0, 1.0 - dot(face, face)));
            float seas = texture2D(uAirCloudMap, face * 0.16 + 0.37).r * 0.7 + texture2D(uAirCloudMap, face * 0.55 + 0.1).g * 0.3;
            vec3 moon = vec3(1.0, 0.97, 0.88) * (0.62 + 0.75 * smoothstep(0.66, 0.36, seas)) * (0.55 + 0.45 * ball) * 1.9;
            night *= 1.0 - disc;
            sky += (night * smoothstep(0.02, 0.24, d.y) + moon * disc + vec3(0.3, 0.38, 0.62) * (pow(max(0.0, toMoon), 220.0) * 0.55 + pow(max(0.0, toMoon), 24.0) * 0.12)) * uDark * isUp;
          }
          vec4 clouds = cloudsAt(d, 0.0) * (1.0 - uAirGold) * (1.0 - uDayShare); // the photo has its own
          sky = sky * (1.0 - clouds.a) + clouds.rgb;
          gl_FragColor = vec4(sky, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  return dome;
}
