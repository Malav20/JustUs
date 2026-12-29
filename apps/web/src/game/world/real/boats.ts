// Sailboats far out in the bay. They go round in wide, slow circles, out of anyone's reach.

import * as THREE from "three";
import type { RealWorld } from "./assets";
import { realLook } from "./mode";

/** Where each circle lies: degrees from the east over the south, metres from the middle of the island, and its size. */
const ROUNDS = [[150, 270, 34], [136, 330, 45], [158, 420, 50], [123, 450, 40], [143, 480, 60], [40, 300, 45], [22, 380, 55], [55, 430, 50], [6, 260, 40], [170, 360, 45]] as const;
const SPEED = 1.1; // metres a second

export function sailBoats(scene: THREE.Scene, real: RealWorld) {
  const material = new THREE.MeshStandardMaterial({ map: real.boat, roughness: 0.75, side: THREE.DoubleSide });
  // Sails glow with the sun behind them
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", /* glsl */ `#include <map_fragment>
      vec3 look = normalize(vViewPosition) * mat3(viewMatrix);
      diffuseColor.rgb *= 1.35 + 1.2 * pow(max(0.0, dot(-look, uAirSun)), 2.0);`);
  };
  // On phones every third one
  const rounds = ROUNDS.filter((_, i) => !realLook.isLight || i % 3 === 0);
  const boats = new THREE.InstancedMesh(real.shapes.get("boat")!, material, rounds.length);
  boats.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  boats.frustumCulled = false;
  scene.add(boats);
  const spot = new THREE.Object3D();
  spot.rotation.order = "YXZ";
  return {
    update(seconds: number) {
      rounds.forEach(([deg, away, radius], i) => {
        const a = (deg * Math.PI) / 180, way = i % 2 ? 1 : -1, t = i * 2.1 + (way * seconds * SPEED) / radius;
        spot.position.set(Math.cos(a) * away + Math.cos(t) * radius, 0.12 * Math.sin(seconds * 0.8 + i), Math.sin(a) * away + Math.sin(t) * radius);
        spot.rotation.set(0.02 * Math.sin(seconds * 0.9 + i * 2), way > 0 ? -t : Math.PI - t, 0.13 + 0.03 * Math.sin(seconds * 0.6 + i));
        spot.scale.setScalar(0.62 + 0.14 * (i % 3));
        spot.updateMatrix();
        boats.setMatrixAt(i, spot.matrix);
      });
      boats.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      boats.removeFromParent();
      boats.dispose();
      material.dispose();
    },
  };
}
