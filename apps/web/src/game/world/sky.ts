// The sky through the day: colours, sun, moon, stars and clouds, and the light they give.

import * as THREE from "three";
import { AIR, SHADOW_DEPTH, SUN_SHADOW, installAir } from "../render/air";
import { makeDome } from "./dome";
import { gatherSky, lightAt, makeLight } from "./hours";
import { gild, goldAt, photoAt } from "./real/light";
import { smoothShadows } from "./smooth-shadows";

const NEAR_REACH = 24; // metres of crisp shadows round you
const FAR_REACH = 170; // and of soft ones beyond
/** Seconds from one drawing of the crisp shadows to the next: every second picture of 60 a second, or each of 30. */
const NEAR_EVERY = 0.024;
const LIGHT_AWAY = 120;

export interface Sky {
  uniforms: typeof AIR & { uTime: { value: number }; uHorizon: { value: THREE.Color }; uDark: { value: number }; uSnow: { value: number }; uAutumn: { value: number }; uSun: { value: THREE.Vector3 }; uDeep: { value: THREE.Color } };
  /** time is from clock.ts; seconds only keep counting; the light falls around the focus. */
  update(time: number, seconds: number, focus: THREE.Vector3, camera: THREE.Camera): void;
  dispose(): void;
}

/** photo is the sky of real/assets.ts, or nothing for the one that is drawn. */
export function makeSky(scene: THREE.Scene, shadowSize = 2048, isRich = true, photo: THREE.Texture | null = null, daylight: THREE.Texture | null = null): Sky {
  installAir();
  AIR.uAirPhoto.value = photo;
  AIR.uDayPhoto.value = daylight;
  AIR.uAirGold.value = 0;
  AIR.uAirOwn.value = 1;
  smoothShadows();
  const uniforms = {
    ...AIR,
    uTime: { value: 0 },
    uHorizon: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uDark: { value: 0 },
    // From 0 to 1; set once, from the season
    uSnow: { value: 0 },
    uAutumn: { value: 0 },
    /** The colour of the haze under water. */
    uDeep: { value: new THREE.Color() },
  };
  // Only under water does it look like three.js has it; above, air.ts draws the haze
  const fog = new THREE.Fog("#ffffff", 75, 430);
  scene.fog = fog;

  const around = AIR.uAirAround.value;
  const makeSun = (size: number, reach: number) => {
    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    sun.shadow.mapSize.set(size, size);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, bottom: -reach, top: reach, near: 1, far: 1 + SHADOW_DEPTH });
    scene.add(sun, sun.target);
    return sun;
  };
  const sun = makeSun(shadowSize, NEAR_REACH);
  sun.shadow.bias = -0.00016;
  sun.shadow.normalBias = 0.016;
  sun.shadow.radius = 1.4; // the distance between samples, in pixels of the shadow
  sun.shadow.autoUpdate = false; // see NEAR_EVERY
  // Drawn only now and then, because everything that far away hardly moves
  const farSun = makeSun(2048, FAR_REACH);
  farSun.shadow.bias = -0.0012;
  farSun.shadow.normalBias = 0.25;
  farSun.shadow.radius = 1;
  farSun.shadow.autoUpdate = false;
  const farAt = new THREE.Vector3(0, -999, 0), farLight = new THREE.Vector3();
  let farAge = Infinity, nearAge = Infinity, farWaits = 0;
  const dome = makeDome(uniforms);
  scene.add(dome);

  const light = makeLight();
  const colorA = new THREE.Color(), colorB = new THREE.Color();
  const toLight = new THREE.Vector3();
  const [side, up] = [new THREE.Vector3(), new THREE.Vector3()];
  /** Puts a light over a place, in whole pixels of its shadow, or the edges crawl as you walk. */
  const aim = (lamp: THREE.DirectionalLight, focus: THREE.Vector3, reach: number) => {
    const pixel = (reach * 2) / lamp.shadow.mapSize.x;
    side.set(0, 1, 0).cross(toLight).normalize();
    up.copy(toLight).cross(side);
    const across = Math.round(focus.dot(side) / pixel) * pixel, along = Math.round(focus.dot(up) / pixel) * pixel;
    lamp.target.position.copy(side).multiplyScalar(across).addScaledVector(up, along).addScaledVector(toLight, focus.dot(toLight));
    lamp.position.copy(lamp.target.position).addScaledVector(toLight, LIGHT_AWAY);
    lamp.target.updateMatrixWorld();
    lamp.updateMatrixWorld();
  };
  let lastSeconds = 0;

  return {
    uniforms,
    update(time, seconds, focus, camera) {
      lightAt(time, light);
      const gold = photo ? goldAt(time) : 0;
      gild(light, gold);
      AIR.uAirGold.value = gold;
      AIR.uDayShare.value = daylight ? 0.83 * THREE.MathUtils.smoothstep(uniforms.uSun.value.y, 0.08, 0.32) : 0;
      const angle = (time - 0.25) * Math.PI * 2;
      uniforms.uSun.value.set(Math.cos(angle), Math.sin(angle) * 0.92, 0.42).normalize();
      // Light comes from the sun by day and the moon by night, and never quite level
      const isDay = time > 0.232 && time < 0.775;
      toLight.copy(uniforms.uSun.value).multiplyScalar(isDay ? 1 : -1);
      AIR.uAirSun.value.copy(toLight).normalize();
      toLight.y = Math.max(0.2, toLight.y);
      toLight.normalize();

      const isInside = focus.y > 190;
      const isUnder = camera.position.y < 0 && !isInside;
      AIR.uAirTop.value.copy(light.top);
      AIR.uAirHorizon.value.copy(light.horizon);
      AIR.uAirGlow.value.copy(light.sun).multiplyScalar(light.sunPower * (isDay ? 1 : 0.22));
      AIR.uAirMood.value.set(light.warm, light.haze, light.dark, isUnder ? 1 : 0);
      AIR.uAirClouds.value.set(seconds * 0.0011, seconds * 0.0006, 0.5 - 0.1 * light.dark, 0.5 * (1 - 0.6 * light.dark));
      uniforms.uHorizon.value.copy(light.horizon);
      uniforms.uDark.value = light.dark;
      uniforms.uTime.value = seconds;
      sun.color.copy(light.sun);
      sun.intensity = light.sunPower;
      gatherSky(around, light, AIR.uAirSun.value, uniforms.uSnow.value, gold, photoAt);
      if (isInside) lightRoom(around, sun, light.dark);

      dome.visible = !isUnder;
      scene.background = isUnder ? uniforms.uDeep.value : null;
      if (isUnder) {
        // Greener near the waves, dark blue in the deep, and there is less light the deeper you go
        const deep = Math.min(1, -camera.position.y / 17), { dark } = light;
        const water = uniforms.uDeep.value;
        water.copy(colorA.set("#2fb3b8")).lerp(colorB.set("#0b4a7c"), deep ** 0.8);
        water.lerp(colorA.set("#0f3d66").lerp(colorB.set("#071c3c"), deep), dark * 0.92);
        fog.color.copy(water);
        fog.near = 1;
        fog.far = 46 - 12 * deep - 6 * dark;
        tint(around, colorA.set("#9fe6e4"), 1.15 - 0.45 * deep);
        sun.intensity *= 0.55 * (1 - 0.6 * deep);
      }

      aim(sun, focus, NEAR_REACH);
      const passed = Math.max(0, seconds - lastSeconds);
      farAge += passed;
      nearAge += passed;
      lastSeconds = seconds;
      const isNearDue = nearAge > NEAR_EVERY || passed === 0;
      if (isNearDue) {
        nearAge = 0;
        sun.shadow.needsUpdate = true;
      }
      const hasMoved = farAt.distanceTo(focus) > 22 || farLight.angleTo(toLight) > 0.035;
      const isFarDue = hasMoved || farAge > (isRich ? 1.2 : 20);
      farWaits = isFarDue ? farWaits + 1 : 0;
      // Not both in one picture, if this one can wait a moment
      if (isFarDue && (!isNearDue || farWaits > 2 || farAge === Infinity)) {
        farWaits = 0;
        farAge = 0;
        farAt.copy(focus);
        farLight.copy(toLight);
        aim(farSun, focus, FAR_REACH);
        farSun.shadow.needsUpdate = true;
      }
      SUN_SHADOW.map = farSun.shadow.map?.depthTexture ?? null;
      SUN_SHADOW.matrix.copy(farSun.shadow.matrix);
      dome.position.copy(camera.position);
    },
    dispose() {
      AIR.uAirPhoto.value = AIR.uDayPhoto.value = null;
      AIR.uDayShare.value = 0;
      AIR.uAirGold.value = 0;
      AIR.uAirOwn.value = 0;
      SUN_SHADOW.map = null;
      dome.removeFromParent();
      dome.geometry.dispose();
      dome.material.dispose();
      for (const lamp of [sun, farSun]) {
        lamp.removeFromParent();
        lamp.target.removeFromParent();
        lamp.dispose();
      }
      scene.fog = null;
      scene.background = null;
    },
  };
}

function tint(around: THREE.Vector3[], color: THREE.Color, strength: number) {
  around.forEach((c) => c.set(c.x * color.r, c.y * color.g, c.z * color.b).multiplyScalar(strength));
}

/** Indoors: warm light from the lamp and the walls, whatever the weather. */
function lightRoom(around: THREE.Vector3[], sun: THREE.DirectionalLight, dark: number) {
  around.forEach((c) => c.set(0, 0, 0));
  around[0].set(2.05, 1.72, 1.36).multiplyScalar(1 - 0.32 * dark);
  around[1].set(0.42, 0.36, 0.3);
  sun.color.set("#ffd9a8");
  sun.intensity = 1.7 - 0.5 * dark;
}
