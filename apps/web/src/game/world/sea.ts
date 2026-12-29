// The sea and the pond: turquoise where it is shallow, with foam that rolls up to the shore. From
// below it is a bright, moving ceiling.

import * as THREE from "three";
import { CLOUDS_AT } from "../render/sky-map";
import { TILES } from "../rules/terrain";
import { LAND_SHADER, type LandMaps } from "./maps";
import type { Sky } from "./sky";
import { WAVES, seaNet } from "./waves";

export interface Sea {
  /** The sea goes wherever you look from, so that it never ends, and it is calm round you. */
  update(focus: THREE.Vector3, camera: THREE.Camera): void;
  dispose(): void;
}

const [north, south] = [TILES[0].z - TILES[0].size / 2, TILES[TILES.length - 1].z + TILES[TILES.length - 1].size / 2];

export function fillSea(scene: THREE.Scene, maps: LandMaps, sky: Sky, isRich: boolean): Sea {
  const geometry = seaNet(isRich);
  const calm = { value: new THREE.Vector3() };
  const material = new THREE.MeshStandardMaterial({ roughness: 0.09, transparent: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, maps.uniforms, { uTime: sky.uniforms.uTime, uHorizon: sky.uniforms.uHorizon, uDark: sky.uniforms.uDark, uDeep: sky.uniforms.uDeep, uSnow: sky.uniforms.uSnow, uAutumn: sky.uniforms.uAutumn, uCalm: calm });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        varying vec3 vSea; // where this water is when the sea is still
        varying float vLift, vWild;
        uniform float uTime;
        uniform vec3 uCalm;
        ${LAND_SHADER}
        ${WAVES}`)
      .replace("#include <begin_vertex>", /* glsl */ `
        vec3 transformed = position;
        vSea = (modelMatrix * vec4(position, 1.0)).xyz;
        // Waves grow out at sea, and die down at the shore and round whoever swims or sails
        float deepHere = -landHeight(vSea.xz);
        vWild = smoothstep(0.4, 4.5, deepHere) * mix(0.16, 1.0, smoothstep(5.0, 34.0, distance(vSea.xz, uCalm.xz)));
        vec2 lean;
        vec3 lifted = seaWaves(vSea.xz, uTime, vWild, max(0.05, length(position.xz) * 0.07), lean);
        transformed += lifted;
        vLift = lifted.y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        varying vec3 vSea;
        varying float vLift, vWild;
        uniform float uTime, uDark;
        uniform vec3 uHorizon, uDeep;
        ${LAND_SHADER}
        ${WAVES}
        ${CLOUDS_AT}
        float swell(vec2 p) {
          return landNoise(p * 0.55 + vec2(uTime * 0.35, uTime * 0.2)) + 0.6 * landNoise(p * 1.3 - vec2(uTime * 0.5, uTime * 0.1)) + 0.3 * landNoise(p * 3.7 + uTime * 0.6);
        }
        /** Small waves in three sizes that run through each other. */
        float ripples(vec2 p) {
          return texture2D(uAirCloudMap, p * 0.031 + vec2(uTime * 0.011, uTime * 0.004)).g * 1.5
            + texture2D(uAirCloudMap, p * 0.083 - vec2(uTime * 0.006, uTime * 0.019)).g * 0.62
            + texture2D(uAirCloudMap, p * vec2(0.19, 0.16) + vec2(-uTime * 0.03, uTime * 0.021)).r * 0.4
            + texture2D(uAirCloudMap, p * 0.27 + vec2(uTime * 0.05, uTime * 0.012)).a * 0.075;
        }`)
      .replace("#include <color_fragment>", /* glsl */ `
        vec2 at = vSea.xz;
        float offMap = smoothstep(27.0, 3.0, min(170.0 - abs(at.x), min(at.y - ${north.toFixed(1)}, ${south.toFixed(1)} - at.y)));
        float depth = max(0.0, mix(-landHeight(at), 7.0, offMap) + vLift * 0.6);
        vec3 toEye = normalize(cameraPosition - vSea);
        // How the water leans here: the long waves, and the ripples on them
        vec2 bend;
        seaWaves(at, uTime, vWild, 0.0, bend);
        float r0 = ripples(at);
        const float STEP = 0.11;
        vec2 fineBend = vec2(ripples(at + vec2(STEP, 0.0)) - r0, ripples(at + vec2(0.0, STEP)) - r0) / STEP;
        float seaFar = length(cameraPosition - vSea);
        fineBend *= (0.32 + 0.4 * vWild) / (1.0 + seaFar * 0.012) * smoothstep(-0.02, 0.5, depth);
        vec3 seaNormal = normalize(vec3(-bend.x - fineBend.x, 1.0, -bend.y - fineBend.y));
        // The colour of the water itself: sand shines through where it is shallow
        float through = depth / max(0.3, toEye.y * 0.7 + 0.3);
        vec3 water = mix(vec3(0.12, 0.6, 0.55), vec3(0.022, 0.27, 0.36), smoothstep(0.15, 2.6, depth));
        water = mix(water, vec3(0.006, 0.075, 0.15), 1.0 - exp(-max(0.0, depth - 1.2) * 0.42));
        water += vec3(0.02, 0.1, 0.09) * smoothstep(0.02, 0.3, vLift) * 1.6; // light through the crests
        // Foam: a frayed edge at the shore, lines that roll in, and a few white crests far out
        float lace = texture2D(uAirCloudMap, at * 0.16 + uTime * 0.012).b * 0.6 + texture2D(uAirCloudMap, at * 0.47 - uTime * 0.017).a * 0.4;
        float edge = smoothstep(0.2 + 0.09 * sin(uTime * 0.7 + at.x * 0.15), 0.015, depth - 0.16 * lace);
        float roll = depth * 0.95 + uTime * 0.16 + landNoise(at * 0.22) * 0.9;
        float crest = fract(roll);
        float lines = smoothstep(0.72, 0.95, crest) * smoothstep(1.0, 0.965, crest) * smoothstep(1.9, 0.35, depth) * smoothstep(0.36, 0.62, lace);
        // Only some crests break, here and there
        float breaks = smoothstep(0.52, 0.7, texture2D(uAirCloudMap, at * 0.0046 + uTime * 0.0021).r);
        float caps = smoothstep(0.15, 0.27, vLift + 0.12 * lace) * smoothstep(0.52, 0.72, lace) * vWild * breaks * 0.6;
        float foam = clamp(edge * smoothstep(0.2, 0.52, lace + edge * 0.35) + lines * 0.85 + caps, 0.0, 1.0);
        diffuseColor.rgb = mix(water, vec3(0.9, 0.95, 0.97), foam);
        float glance = 0.02 + 0.98 * pow(1.0 - max(0.0, dot(toEye, normalize(seaNormal + toEye * 0.12))), 5.0);
        glance = min(glance, 0.72) * (1.0 - foam);
        diffuseColor.a = max(1.0 - exp(-through * 1.25) * 0.86, max(foam * 0.96, glance));`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness + min(0.16, seaFar * 0.0011), 0.8, foam);")
      .replace("#include <normal_fragment_begin>", /* glsl */ `
        vec3 normal = normalize((viewMatrix * vec4(seaNormal, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `
        if (cameraPosition.y >= 0.0) {
          // The sky and its clouds in the mirror of the waves, softer the farther away they are
          vec3 mirrored = reflect(-toEye, normalize(mix(seaNormal, vec3(0.0, 1.0, 0.0), 0.35)));
          mirrored.y = max(0.02, abs(mirrored.y));
          mirrored = normalize(mirrored);
          vec4 clouds = cloudsAt(mirrored, 2.5) * (1.0 - uAirGold);
          totalEmissiveRadiance = (airSkySoft(mirrored, 2.5) * (1.0 - clouds.a) + clouds.rgb) * glance;
          diffuseColor.rgb *= 1.0 - glance;
          if (uAirGold > 0.0) {
            // The low sun on thousands of small waves: a glittering lane that leads towards it
            vec2 sunward = normalize(uAirSun.xz);
            float aside = abs(dot(-toEye.xz, vec2(-sunward.y, sunward.x))) / max(0.001, length(toEye.xz)), facing = step(0.0, dot(-toEye.xz, sunward));
            float flicker = ripples(at * vec2(1.7, 1.3) + 40.0) * 0.55 + ripples(at.yx * 3.1 - uTime * 0.02) * 0.45;
            float sparks = smoothstep(1.32, 1.75, flicker + 0.35 * exp(-aside * 14.0)), wideLane = exp(-aside * aside * 160.0);
            sparks = mix(sparks, 0.42, smoothstep(120.0, 420.0, seaFar)); // too small to tell apart far away
            totalEmissiveRadiance += mix(vec3(1.0, 0.93, 0.82), uAirGlow * 0.4, 0.25) * sparks * wideLane * facing * uAirGold * (1.0 - foam) * 2.1 * smoothstep(-0.01, 0.05, uAirSun.y);
          }
        }`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        if (cameraPosition.y < 0.0) {
          // Straight up you see the sky through the waves; farther off the water mirrors the deep
          float up = clamp(-toEye.y, 0.0, 1.0);
          float wave = swell(at * 1.5);
          float window = smoothstep(0.42, 0.8, up + 0.34 * (wave - 0.95));
          float web = pow(1.0 - abs(2.0 * fract(wave * 1.25) - 1.0), 7.0);
          outgoingLight = mix(vec3(0.03, 0.3, 0.37), mix(vec3(0.24, 0.66, 0.7), uHorizon, 0.4), window * 0.85);
          outgoingLight += web * vec3(0.3, 0.5, 0.46) * (0.3 + 0.7 * window);
          outgoingLight *= mix(1.0, 0.24, uDark);
          outgoingLight = mix(uDeep, outgoingLight, smoothstep(0.0, 0.16, up));
          diffuseColor.a = 1.0;
        }
        #include <opaque_fragment>`);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  scene.add(mesh);
  mesh.frustumCulled = false;
  return {
    update(focus, camera) {
      mesh.position.set(camera.position.x, 0, camera.position.z);
      calm.value.copy(focus);
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
