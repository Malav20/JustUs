// What makes water look like water from inside: a sandy floor with dancing light, rays that fall
// through the waves, and tiny things that drift. It goes wherever the camera dives.

import * as THREE from "three";
import { LAND_SHADER, type LandMaps } from "../maps";
import type { Sky } from "../sky";
import { CAUSTICS } from "./material";

const REACH = 48; // metres to each side; the haze ends before that
const RAYS = 15;
const SPECKS = 260;
const SPAN = 26;

export function makeWater(maps: LandMaps, sky: Sky): { group: THREE.Group; update(camera: THREE.Camera): void; dispose(): void } {
  const group = new THREE.Group();
  const center = { value: new THREE.Vector3() };
  const { uTime, uDark, uSnow, uAutumn, uDeep } = sky.uniforms;

  // PlaneGeometry cuts its squares the same way as ground.ts, so this lies right on top of it
  const sheet = new THREE.PlaneGeometry(REACH * 2, REACH * 2, REACH * 2, REACH * 2).rotateX(-Math.PI / 2);
  const sand = new THREE.MeshStandardMaterial({ roughness: 1 });
  sand.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, maps.uniforms, { uTime, uDark, uSnow, uAutumn, uCenter: center });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uCenter;\nvarying vec3 vFloor;\n${LAND_SHADER}`)
      .replace("#include <beginnormal_vertex>", /* glsl */ `
        vec2 spot = position.xz + uCenter.xz;
        vec3 objectNormal = normalize(vec3(landHeight(spot - vec2(1.0, 0.0)) - landHeight(spot + vec2(1.0, 0.0)), 2.0, landHeight(spot - vec2(0.0, 1.0)) - landHeight(spot + vec2(0.0, 1.0))));`)
      .replace("#include <begin_vertex>", "vec3 transformed = vec3(spot.x, landHeight(spot) + 0.02, spot.y);\nvFloor = transformed;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uTime;\nuniform float uDark;\nvarying vec3 vFloor;\n${LAND_SHADER}\n${CAUSTICS}`)
      .replace("#include <color_fragment>", /* glsl */ `
        if (vFloor.y > -0.35) discard;
        vec2 at = vFloor.xz;
        // Ripples in the sand, with stones and patches of weed between them
        float bend = landNoise(at * 0.23) * 5.0;
        float ripple = sin((at.x * 0.55 + at.y * 1.1 + bend) * 4.2 + landNoise(at * 1.3) * 2.0);
        float patches = landNoise(at * 0.12 + 7.0), fine = landNoise(at * 7.0);
        vec3 floorColor = mix(vec3(0.62, 0.55, 0.4), vec3(0.82, 0.74, 0.56), 0.5 + 0.22 * ripple + 0.28 * (fine - 0.5));
        floorColor = mix(floorColor, vec3(0.2, 0.36, 0.3), smoothstep(0.55, 0.8, patches) * (0.55 + 0.25 * fine));
        floorColor = mix(floorColor, vec3(0.1, 0.2, 0.32), smoothstep(-12.0, -18.0, vFloor.y) * 0.8);
        diffuseColor.rgb = floorColor;`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
        float reach = exp(vFloor.y * 0.1) * (1.0 - 0.9 * uDark);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.8, 1.0, 1.0) * caustics(at, uTime) * 1.25 * reach;`);
  };
  const floor = new THREE.Mesh(sheet, sand);
  floor.frustumCulled = false;
  floor.receiveShadow = true;
  group.add(floor);

  const ray = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
  const rays = new THREE.InstancedBufferGeometry();
  rays.index = ray.index;
  rays.setAttribute("position", ray.getAttribute("position"));
  rays.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: RAYS * 4 }, () => Math.random()), 4));
  rays.instanceCount = RAYS;
  const rayMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime, uDark, uCenter: center, uSun: { value: new THREE.Vector3() } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime;
      uniform vec3 uCenter, uSun;
      varying vec2 vRay;
      varying float vStrong;
      void main() {
        vec2 at = seed.xy * 34.0 + vec2(uTime * 0.12, 0.0);
        at = uCenter.xz + mod(at - uCenter.xz + 17.0, 34.0) - 17.0;
        float wide = 0.7 + 1.9 * seed.z, long = 9.0 + 9.0 * seed.w;
        vec3 down = -normalize(vec3(uSun.x, max(0.55, abs(uSun.y)), uSun.z));
        vec3 top = vec3(at.x, -0.1, at.y);
        vec3 across = normalize(cross(down, top - down * 4.0 - cameraPosition));
        vec3 p = top - down * position.y * long + across * position.x * wide * (1.0 - 0.7 * position.y);
        vRay = vec2(position.x * 2.0, -position.y);
        float far = distance(cameraPosition.xz, at);
        vStrong = smoothstep(17.0, 9.0, far) * smoothstep(1.0, 4.0, far) * (0.45 + 0.55 * sin(uTime * (0.35 + seed.z * 0.5) + seed.w * 40.0));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDark;
      varying vec2 vRay;
      varying float vStrong;
      void main() {
        float a = pow(max(0.0, 1.0 - vRay.x * vRay.x), 2.0) * smoothstep(1.0, 0.1, vRay.y) * max(0.0, vStrong) * 0.17 * (1.0 - 0.8 * uDark);
        gl_FragColor = vec4(vec3(0.62, 0.95, 0.92) * a, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const beams = new THREE.Mesh(rays, rayMaterial);
  beams.frustumCulled = false;
  beams.renderOrder = 3;
  group.add(beams);

  const dots = new THREE.BufferGeometry();
  dots.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPECKS * 3), 3));
  dots.setAttribute("seed", new THREE.BufferAttribute(Float32Array.from({ length: SPECKS * 4 }, () => Math.random()), 4));
  const dotMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime, uDark, uDeep, uHigh: { value: 600 } },
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime, uHigh;
      varying float vLight;
      void main() {
        vec3 p = seed.xyz * ${SPAN.toFixed(1)} + vec3(sin(uTime * 0.2 + seed.w * 30.0), -uTime * (0.05 + 0.08 * seed.w), cos(uTime * 0.17 + seed.w * 20.0));
        p = cameraPosition + mod(p - cameraPosition + ${(SPAN / 2).toFixed(1)}, ${SPAN.toFixed(1)}) - ${(SPAN / 2).toFixed(1)};
        vec4 view = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp((0.012 + 0.022 * seed.w) * uHigh / -view.z, 1.0, 7.0);
        vLight = smoothstep(13.0, 5.0, -view.z) * smoothstep(0.5, 1.6, -view.z) * smoothstep(-0.1, -0.7, p.y) * (0.5 + 0.5 * sin(uTime * 0.9 + seed.w * 50.0));
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDark;
      varying float vLight;
      void main() {
        float shape = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(mix(vec3(0.85, 1.0, 0.95), vec3(0.4, 0.95, 1.0), uDark), shape * vLight * 0.55);
        #include <colorspace_fragment>
      }`,
  });
  const specks = new THREE.Points(dots, dotMaterial);
  specks.frustumCulled = false;
  specks.renderOrder = 4;
  group.add(specks);

  return {
    group,
    update(camera) {
      center.value.set(Math.round(camera.position.x), 0, Math.round(camera.position.z));
      rayMaterial.uniforms.uSun.value.copy(sky.uniforms.uSun.value);
      dotMaterial.uniforms.uHigh.value = window.innerHeight;
    },
    dispose() {
      sheet.dispose();
      sand.dispose();
      ray.dispose();
      rays.dispose();
      rayMaterial.dispose();
      dots.dispose();
      dotMaterial.dispose();
    },
  };
}
