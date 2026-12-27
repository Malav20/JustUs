// The sea and the pond: turquoise where it is shallow, with foam that rolls up to the shore. From
// below it is a bright, moving ceiling.

import * as THREE from "three";
import { TILES } from "../rules/terrain";
import { LAND_SHADER, type LandMaps } from "./maps";
import type { Sky } from "./sky";

export interface Sea {
  /** The sea goes wherever you go, so that it never ends. */
  update(focus: THREE.Vector3): void;
  dispose(): void;
}

const [north, south] = [TILES[0].z - TILES[0].size / 2, TILES[TILES.length - 1].z + TILES[TILES.length - 1].size / 2];

export function fillSea(scene: THREE.Scene, maps: LandMaps, sky: Sky): Sea {
  const geometry = new THREE.PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.22, transparent: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, maps.uniforms, { uTime: sky.uniforms.uTime, uHorizon: sky.uniforms.uHorizon, uDark: sky.uniforms.uDark, uDeep: sky.uniforms.uDeep, uSnow: sky.uniforms.uSnow, uAutumn: sky.uniforms.uAutumn });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSea;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSea = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        varying vec3 vSea;
        uniform float uTime;
        uniform vec3 uHorizon;
        uniform float uDark;
        uniform vec3 uDeep;
        ${LAND_SHADER}
        float swell(vec2 p) {
          return landNoise(p * 0.55 + vec2(uTime * 0.35, uTime * 0.2)) + 0.6 * landNoise(p * 1.3 - vec2(uTime * 0.5, uTime * 0.1)) + 0.3 * landNoise(p * 3.7 + uTime * 0.6);
        }`)
      .replace("#include <color_fragment>", /* glsl */ `
        vec2 at = vSea.xz;
        float offMap = smoothstep(27.0, 3.0, min(170.0 - abs(at.x), min(at.y - ${north.toFixed(1)}, ${south.toFixed(1)} - at.y)));
        float depth = mix(-landHeight(at), 7.0, offMap);
        float ripple = swell(at);
        vec3 water = mix(vec3(0.16, 0.66, 0.66), vec3(0.03, 0.33, 0.5), smoothstep(0.1, 2.6, depth + 0.3 * (ripple - 0.95)));
        water = mix(water, vec3(0.015, 0.17, 0.36), smoothstep(2.2, 6.5, depth));
        // Foam: a frayed edge at the shore, and lines that roll in
        float frayed = landNoise(at * 2.3 + uTime * 0.25);
        float edge = smoothstep(0.17 + 0.09 * sin(uTime * 0.7 + at.x * 0.15), 0.01, depth - 0.1 * frayed);
        float roll = depth * 0.95 + uTime * 0.16 + landNoise(at * 0.22) * 0.9;
        float lines = smoothstep(0.86, 0.95, fract(roll)) * smoothstep(1.9, 0.35, depth) * smoothstep(0.3, 0.55, frayed);
        float foam = clamp(edge + lines * 0.75, 0.0, 1.0);
        vec3 toEye = normalize(cameraPosition - vSea);
        float glance = pow(1.0 - clamp(toEye.y, 0.0, 1.0), 4.0);
        water = mix(water, uHorizon, glance * 0.62);
        diffuseColor.rgb = mix(water, vec3(0.96, 0.99, 1.0), foam * 0.9);
        diffuseColor.a = max(mix(0.5, 0.97, smoothstep(0.0, 2.4, depth)), max(foam * 0.95, glance));`)
      .replace("#include <normal_fragment_begin>", /* glsl */ `
        float near = 1.0 / (1.0 + 0.012 * length(vViewPosition));
        vec2 tilt = vec2(swell(at + vec2(0.25, 0.0)) - ripple, swell(at + vec2(0.0, 0.25)) - ripple) * 0.75 * near;
        vec3 normal = normalize((viewMatrix * vec4(normalize(vec3(-tilt.x, 1.0, -tilt.y)), 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;`)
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
  return {
    update(focus) { mesh.position.set(Math.round(focus.x), 0, Math.round(focus.z)); },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
