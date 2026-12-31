// What shiny and rough things mirror: the sky of this moment with its clouds, and the ground below
// it. Painted small, and blurred for every roughness. The soft light from all sides doesn't come from
// here but from hours.ts (uAirAround), so that nothing is lit twice.

import * as THREE from "three";
import { AIR, AIR_SHADER } from "./air";
import { CLOUDS_AT } from "./sky-map";

/** Not more often than this, and only when the light has changed. */
const WAIT_S = 1.5;
const CHANGE = 0.035;
/** Under the sky, and in the cottage or under water. */
const SHARE = { outside: 0.85, inside: 0.02 };

export interface Reflections {
  update(renderer: THREE.WebGLRenderer, eye: THREE.Vector3): void;
  dispose(): void;
}

export function makeReflections(scene: THREE.Scene): Reflections {
  const all = new THREE.Scene();
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(10, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false,
      vertexShader: "varying vec3 vDirection;\nvoid main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        varying vec3 vDirection;
        ${AIR_SHADER}
        ${CLOUDS_AT}
        void main() {
          vec3 d = normalize(vDirection), above = normalize(vec3(d.x, max(0.004, d.y), d.z));
          vec3 sky = airSkySoft(above, 1.5);
          vec4 clouds = cloudsAt(above, 2.0) * (1.0 - uAirGold) * (1.0 - uDayShare);
          sky = sky * (1.0 - clouds.a) + clouds.rgb;
          // Grass and earth, with the light that falls on them
          vec3 ground = (airAround(vec3(0.0, 1.0, 0.0)) + uAirGlow * max(0.12, uAirSun.y)) * vec3(0.2, 0.175, 0.105) * 0.3183;
          // The sun itself is a light of its own
          gl_FragColor = vec4(min(vec3(5.0), mix(ground, sky, smoothstep(-0.07, 0.03, d.y))), 1.0);
        }`,
    }),
  );
  ball.frustumCulled = false;
  all.add(ball);

  let maker: THREE.PMREMGenerator | null = null, target: THREE.WebGLRenderTarget | null = null;
  let madeAt = -Infinity;
  const sun = new THREE.Vector3(), glow = new THREE.Color(), horizon = new THREE.Color();
  const change = (a: THREE.Color, b: THREE.Color) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
  return {
    update(renderer, eye) {
      const isOutside = eye.y > 0 && eye.y < 190;
      scene.environmentIntensity = isOutside ? SHARE.outside : SHARE.inside;
      const now = performance.now() / 1000;
      if (target && (now - madeAt < WAIT_S || (sun.distanceTo(AIR.uAirSun.value) < CHANGE && change(glow, AIR.uAirGlow.value) < 0.25 && change(horizon, AIR.uAirHorizon.value) < 0.06))) return;
      madeAt = now;
      sun.copy(AIR.uAirSun.value);
      glow.copy(AIR.uAirGlow.value);
      horizon.copy(AIR.uAirHorizon.value);
      maker ??= new THREE.PMREMGenerator(renderer);
      const before = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      const next = maker.fromScene(all, 0, 0.1, 20);
      renderer.shadowMap.autoUpdate = shadows;
      renderer.setRenderTarget(before);
      scene.environment = next.texture;
      target?.dispose();
      target = next;
    },
    dispose() {
      scene.environment = null;
      target?.dispose();
      maker?.dispose();
      ball.geometry.dispose();
      ball.material.dispose();
    },
  };
}
