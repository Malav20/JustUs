// The sky through the day: colours, sun, moon, stars and clouds, and the light they give.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { randomFrom } from "../rules/random";
import { smoothShadows } from "./smooth-shadows";

const SHADOW_REACH = 26;

interface Hour {
  at: number;
  top: string;
  horizon: string;
  sun: string;
  sunPower: number;
  above: string;
  below: string;
  skyPower: number;
  /** 1 when lamps are lit and stars are out. */
  dark: number;
}

const NIGHT: Omit<Hour, "at"> = { top: "#0c1640", horizon: "#27386e", sun: "#a9bcff", sunPower: 0.75, above: "#6f86cf", below: "#2c3557", skyPower: 1.05, dark: 1 };
const HOURS: Hour[] = [
  { at: 0, ...NIGHT },
  { at: 0.2, ...NIGHT },
  { at: 0.232, top: "#2c4187", horizon: "#8f7ba6", sun: "#a9bcff", sunPower: 0, above: "#9c9fd2", below: "#574f6e", skyPower: 1.25, dark: 1 },
  { at: 0.268, top: "#5583c8", horizon: "#ffc199", sun: "#ffb27a", sunPower: 1.3, above: "#e2d3e6", below: "#b39a86", skyPower: 1.6, dark: 0.35 },
  { at: 0.33, top: "#5aa9e8", horizon: "#e8efe6", sun: "#ffe2b8", sunPower: 2.2, above: "#eaf2ff", below: "#d8c79a", skyPower: 2, dark: 0 },
  { at: 0.5, top: "#4c9fe6", horizon: "#cdeaf6", sun: "#fff0d6", sunPower: 2.45, above: "#eef6ff", below: "#d8c79a", skyPower: 2.1, dark: 0 },
  { at: 0.66, top: "#559fe0", horizon: "#f3e6c9", sun: "#ffe0a8", sunPower: 2.4, above: "#f2f0ee", below: "#d8bf90", skyPower: 2, dark: 0 },
  { at: 0.735, top: "#5a6bb5", horizon: "#ffa06e", sun: "#ff9a5c", sunPower: 1.9, above: "#edc4c0", below: "#b08a70", skyPower: 1.6, dark: 0.35 },
  { at: 0.775, top: "#2f3f86", horizon: "#d08497", sun: "#ff9a7c", sunPower: 0, above: "#a093cc", below: "#5c5272", skyPower: 1.3, dark: 0.95 },
  { at: 0.82, ...NIGHT },
  { at: 1, ...NIGHT },
];

export interface Sky {
  uniforms: { uTime: { value: number }; uHorizon: { value: THREE.Color }; uDark: { value: number }; uSnow: { value: number }; uAutumn: { value: number }; uSun: { value: THREE.Vector3 }; uDeep: { value: THREE.Color } };
  /** time is from clock.ts; seconds only keep counting; the light falls around the focus. */
  update(time: number, seconds: number, focus: THREE.Vector3, camera: THREE.Camera): void;
  dispose(): void;
}

export function makeSky(scene: THREE.Scene, shadowSize = 2048): Sky {
  const uniforms = {
    uTime: { value: 0 },
    uHorizon: { value: new THREE.Color() },
    uTop: { value: new THREE.Color() },
    uSunColor: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uDark: { value: 0 },
    // From 0 to 1; set once, from the season
    uSnow: { value: 0 },
    uAutumn: { value: 0 },
    /** The colour of the haze under water. */
    uDeep: { value: new THREE.Color() },
  };
  const [HAZE_FROM, HAZE_TO] = [75, 430];
  const fog = new THREE.Fog("#ffffff", HAZE_FROM, HAZE_TO);
  scene.fog = fog;

  smoothShadows();
  const around = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 1.3; // the distance between samples, in pixels of the shadow
  Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, bottom: -SHADOW_REACH, top: SHADOW_REACH, near: 1, far: 130 });
  scene.add(around, sun, sun.target);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 20),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: "varying vec3 vDirection;\nvoid main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        varying vec3 vDirection;
        uniform vec3 uTop, uHorizon, uSunColor, uSun;
        uniform float uDark, uTime;
        float hash(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.zyx + 31.32);
          return fract((p.x + p.y) * p.z);
        }
        void main() {
          vec3 d = normalize(vDirection);
          float up = max(0.0, d.y);
          vec3 sky = mix(uHorizon, uTop, pow(smoothstep(0.0, 0.6, up), 0.75));
          float toSun = max(0.0, dot(d, uSun));
          sky += uSunColor * (pow(toSun, 9.0) * 0.16 + pow(toSun, 90.0) * 0.22) * (1.0 - uDark) * smoothstep(-0.25, 0.1, uSun.y);
          sky = mix(sky, vec3(1.0, 0.97, 0.86), smoothstep(0.99905, 0.99935, toSun));
          // The moon is opposite the sun
          float toMoon = dot(d, -uSun);
          float moon = smoothstep(0.99885, 0.9992, toMoon) * smoothstep(-0.1, 0.1, d.y);
          float crater = 0.88 + 0.12 * step(0.5, hash(floor(d * 90.0)));
          sky = mix(sky, vec3(0.97, 0.96, 0.86) * crater, moon * uDark);
          sky += vec3(0.55, 0.62, 0.9) * pow(max(0.0, toMoon), 60.0) * 0.22 * uDark;
          vec3 cell = floor(d * 130.0);
          float star = step(0.991, hash(cell)) * smoothstep(0.42, 0.1, length(fract(d * 130.0) - 0.5));
          star *= 0.65 + 0.35 * sin(uTime * (1.0 + 3.0 * hash(cell + 5.0)) + hash(cell + 9.0) * 6.28);
          sky += star * uDark * smoothstep(0.02, 0.25, up) * (1.0 - moon);
          gl_FragColor = vec4(sky, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  scene.add(dome);

  const clouds = makeClouds();
  scene.add(clouds.mesh);

  const [colorA, colorB] = [new THREE.Color(), new THREE.Color()];
  const blend = (into: THREE.Color, a: string, b: string, t: number) => into.copy(colorA.set(a)).lerp(colorB.set(b), t);
  const toLight = new THREE.Vector3();
  const [side, up] = [new THREE.Vector3(), new THREE.Vector3()];

  return {
    uniforms,
    update(time, seconds, focus, camera) {
      const next = HOURS.findIndex((hour) => hour.at > time);
      const a = HOURS[Math.max(0, next - 1)], b = HOURS[next < 0 ? HOURS.length - 1 : next];
      const t = (time - a.at) / (b.at - a.at || 1);
      blend(uniforms.uTop.value, a.top, b.top, t);
      blend(uniforms.uHorizon.value, a.horizon, b.horizon, t);
      blend(uniforms.uSunColor.value, a.sun, b.sun, t);
      blend(around.color, a.above, b.above, t);
      blend(around.groundColor, a.below, b.below, t);
      around.intensity = a.skyPower + (b.skyPower - a.skyPower) * t;
      sun.color.copy(uniforms.uSunColor.value);
      sun.intensity = a.sunPower + (b.sunPower - a.sunPower) * t;
      uniforms.uDark.value = a.dark + (b.dark - a.dark) * t;
      uniforms.uTime.value = seconds;
      fog.color.copy(uniforms.uHorizon.value);
      fog.near = HAZE_FROM;
      fog.far = HAZE_TO;
      const isUnder = camera.position.y < 0 && focus.y < 100;
      dome.visible = clouds.mesh.visible = !isUnder;
      scene.background = isUnder ? uniforms.uDeep.value : null;
      if (isUnder) {
        // Greener near the waves, dark blue in the deep, and there is less light the deeper you go
        const deep = Math.min(1, -camera.position.y / 17), dark = uniforms.uDark.value;
        const water = uniforms.uDeep.value;
        water.copy(colorA.set("#2fb3b8")).lerp(colorB.set("#0b4a7c"), deep ** 0.8);
        water.lerp(colorA.set("#0f3d66").lerp(colorB.set("#071c3c"), deep), dark * 0.92);
        fog.color.copy(water);
        fog.near = 1;
        fog.far = 46 - 12 * deep - 6 * dark;
        around.color.lerp(colorA.set("#8fe8ea"), 0.65);
        around.groundColor.lerp(colorA.set("#2f7f8c"), 0.6);
        around.intensity *= 1 - 0.35 * deep;
        sun.intensity *= 1 - 0.6 * deep;
      }

      const angle = (time - 0.25) * Math.PI * 2;
      uniforms.uSun.value.set(Math.cos(angle), Math.sin(angle) * 0.92, 0.42).normalize();
      // Light comes from the sun by day and the moon by night, and never quite level
      const isDay = time > 0.232 && time < 0.775;
      toLight.copy(uniforms.uSun.value).multiplyScalar(isDay ? 1 : -1);
      toLight.y = Math.max(0.3, toLight.y);
      toLight.normalize();
      // Move the shadows in whole pixels, or their edges crawl as you walk
      const pixel = (SHADOW_REACH * 2) / shadowSize;
      side.set(0, 1, 0).cross(toLight).normalize();
      up.copy(toLight).cross(side);
      const across = Math.round(focus.dot(side) / pixel) * pixel, along = Math.round(focus.dot(up) / pixel) * pixel;
      sun.target.position.copy(side).multiplyScalar(across).addScaledVector(up, along).addScaledVector(toLight, focus.dot(toLight));
      sun.position.copy(sun.target.position).addScaledVector(toLight, 62);

      dome.position.copy(camera.position);
      clouds.mesh.position.set(camera.position.x * 0.6, 0, camera.position.z * 0.6);
      clouds.mesh.rotation.y = seconds * 0.0025;
      clouds.material.color.set("#ffffff").lerp(uniforms.uHorizon.value, 0.25 + 0.6 * uniforms.uDark.value);
    },
    dispose() {
      for (const mesh of [dome, clouds.mesh]) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      around.removeFromParent();
      sun.removeFromParent();
      sun.target.removeFromParent();
      sun.dispose();
      scene.fog = null;
      scene.background = null;
    },
  };
}

function makeClouds() {
  const random = randomFrom(11);
  const puffs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 + random() * 0.3;
    const distance = 190 + random() * 210;
    const [x, y, z] = [Math.cos(angle) * distance, 75 + random() * 55, Math.sin(angle) * distance];
    const size = 9 + random() * 10;
    for (let k = 0; k < 6; k++) {
      const spread = (k - 2.5) / 2.5;
      const puff = new THREE.IcosahedronGeometry(size * (1 - 0.55 * Math.abs(spread)) * (0.75 + random() * 0.4), 2);
      puff.scale(1.25, 0.62, 1).translate(spread * size * 1.9, (1 - Math.abs(spread)) * size * 0.25, (random() - 0.5) * size * 0.9);
      puff.rotateY(-angle + Math.PI / 2).translate(x, y, z);
      // Darker undersides
      const colors = new Float32Array(puff.getAttribute("position").count * 3);
      for (let v = 0; v < colors.length / 3; v++) {
        const shade = 0.84 + 0.16 * Math.max(0, Math.min(1, (puff.getAttribute("position").getY(v) - y) / (size * 0.55) + 0.4));
        colors.set([shade, shade, Math.min(1, shade * 1.02)], v * 3);
      }
      puff.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      puffs.push(puff);
    }
  }
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const mesh = new THREE.Mesh(mergeGeometries(puffs), material);
  puffs.forEach((puff) => puff.dispose());
  mesh.frustumCulled = false;
  return { mesh, material };
}
