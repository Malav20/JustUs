// Soft round dots: the glow round lamps, and the steam and mist that rise from water.

import * as THREE from "three";
import { randomFrom } from "../rules/random";

/** A light has a bright heart; a puff is full almost to its edge. */
export function softDot(isPuff = false): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  // Fades out ever more slowly, or one would see the edge of the disc
  for (let i = 0; i <= 16; i++) {
    const r = i / 16;
    glow.addColorStop(r, `rgba(255,255,255,${(isPuff ? 0.95 * (1 - r * r) ** 2.2 : (1 - r) ** 2.8).toFixed(4)})`);
  }
  g.fillStyle = glow;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export interface PuffLook {
  count: number;
  /** Where they rise: a circle round here. */
  x: number;
  y: number;
  z: number;
  radius: number;
  /** How high they get, how long that takes, and how big they are. */
  rise: number;
  seconds: number;
  size: number;
  opacity: number;
}

export interface Puffs {
  points: THREE.Points;
  update(seconds: number, dark: number): void;
  dispose(): void;
}

/** Steam or mist: it rises, drifts a little and fades. */
export function makePuffs(scene: THREE.Scene, { count, x, y, z, radius, rise, seconds: life, size, opacity }: PuffLook): Puffs {
  const random = randomFrom(count * 7 + Math.round(x));
  const seeds = Array.from({ length: count }, () => ({ turn: random() * Math.PI * 2, out: Math.sqrt(random()) * radius, start: random(), sway: random() * 6 }));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("share", new THREE.BufferAttribute(new Float32Array(count), 1));
  const map = softDot(true);
  const material = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uColor: { value: new THREE.Color() }, uSize: { value: size }, uOpacity: { value: opacity }, uHigh: { value: 700 } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float share;
      uniform float uSize, uHigh;
      varying float vFade;
      void main() {
        vec4 seen = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * seen;
        gl_PointSize = min(500.0, uSize * (0.55 + 0.9 * share) * uHigh / -seen.z);
        // Fades in and out, and right in front of the lens
        vFade = smoothstep(0.0, 0.2, share) * (1.0 - share) * smoothstep(1.5, 5.0, -seen.z) * smoothstep(130.0, 70.0, -seen.z);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vFade;
      void main() {
        gl_FragColor = vec4(uColor, texture2D(uMap, gl_PointCoord).a * uOpacity * vFade);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  points.onBeforeRender = (renderer, _, camera) => {
    material.uniforms.uHigh.value = (renderer.domElement.height / 2) * (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5];
  };
  scene.add(points);
  const [day, night] = [new THREE.Color("#ffffff"), new THREE.Color("#6f7fae")];
  return {
    points,
    update(seconds, dark) {
      material.uniforms.uColor.value.copy(day).lerp(night, dark);
      const position = geometry.getAttribute("position"), share = geometry.getAttribute("share");
      seeds.forEach(({ turn, out, start, sway }, i) => {
        const t = (start + seconds / life) % 1;
        const drift = t * 0.8 + 0.25 * Math.sin(seconds * 0.5 + sway);
        position.setXYZ(i, x + Math.cos(turn) * out + drift, y + t * rise, z + Math.sin(turn) * out + drift * 0.6);
        share.setX(i, t);
      });
      position.needsUpdate = share.needsUpdate = true;
    },
    dispose() {
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
