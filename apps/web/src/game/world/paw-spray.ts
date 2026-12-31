// One instanced draw for grit, leaves, powder and spray. Never allocate during a burst.
import * as THREE from "three";
import { groundAt } from "../rules/materials";
import { groundHeight } from "../rules/terrain";
import type { Walker } from "../walker";

const colors = { grass: 0x909054, sand: 0xc7a679, wetSand: 0x947859, gravel: 0x948574, snow: 0xf4f9ff, water: 0xd3e2e4 };

export function pawSpray(scene: THREE.Scene, count: number) {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshStandardMaterial({ roughness: 0.36, transparent: true, opacity: 0.74, depthWrite: false }), count);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  scene.add(mesh);
  const spot = new THREE.Object3D();
  const pool = Array.from({ length: count }, () => ({
    p: new THREE.Vector3(), v: new THREE.Vector3(), color: new THREE.Color(), life: 0, radius: 0, floor: 0, drag: 0,
  }));
  let next = 0, distance = 0, side = 1, swimming = false;
  return {
    update(dt: number, animal: Walker, snow: number) {
      const { position: { x, y, z }, heading, motion, size, impact, isSwimming } = animal;
      const speed = motion.groundSpeed ?? motion.speed;
      const entry = isSwimming && !swimming;
      swimming = isSwimming;
      const active = !animal.seat && !animal.isDiving && !motion.isInAir;
      const stride = (0.28 + speed * 0.09) * size;
      distance = active ? distance + speed * dt : 0;
      if (active && (entry || impact > 2 || distance >= stride)) {
        distance %= stride;
        side *= -1;
        const wet = isSwimming || y < 0.035;
        const surface = wet ? "water" : groundAt(x, z, snow);
        const force = Math.min(1, Math.max(entry ? 0.65 : 0, impact / 7, speed / 5));
        const burst = entry || impact > 2;
        if (surface in colors && (wet || y < groundHeight(x, z) + 0.1)) {
          const sin = Math.sin(heading), cos = Math.cos(heading);
          const bits = Math.floor(force * (burst ? 42 : wet ? 16 : 8));
          for (let i = 0; i < bits; i++) {
            const bit = pool[next++ % count];
            const across = 0.14 * size * (burst ? (i % 2 ? 1 : -1) : side);
            const along = size * (burst ? Math.random() * 0.6 - 0.3 : wet ? 0.2 : -0.25);
            bit.floor = wet ? 0 : y;
            bit.p.set(x + cos * across + sin * along, bit.floor + 0.035, z - sin * across + cos * along);
            const angle = Math.random() * 6.283, out = (0.3 + Math.random()) * force;
            const kick = burst ? 0 : speed * 0.25;
            bit.v.set(Math.cos(angle) * out - sin * kick, (0.55 + Math.random() * (wet ? 3 : 1.8)) * force, Math.sin(angle) * out - cos * kick);
            bit.life = 0.38 + Math.random() * 0.32;
            bit.drag = wet ? 0.6 : surface === "grass" ? 4 : 1.9;
            bit.radius = (wet ? 0.009 : 0.006) * (0.48 + Math.random()) * force;
            bit.color.setHex(colors[surface as keyof typeof colors]).multiplyScalar(0.7 + Math.random() * 0.6);
          }
        }
      }
      mesh.count = 0;
      for (const bit of pool) {
        if (bit.life <= 0) continue;
        bit.life -= dt;
        bit.v.multiplyScalar(Math.exp(-bit.drag * dt));
        bit.v.y -= 9.81 * dt;
        bit.p.addScaledVector(bit.v, dt);
        if (bit.p.y < bit.floor || bit.life <= 0) {
          bit.life = 0;
          continue;
        }
        spot.position.copy(bit.p);
        spot.scale.set(1, 1.6, 0.72).multiplyScalar(bit.radius * Math.min(1, bit.life * 8));
        spot.rotation.set(Math.atan2(bit.v.z, Math.abs(bit.v.y)), 0, -Math.atan2(bit.v.x, Math.abs(bit.v.y)));
        spot.updateMatrix();
        mesh.setMatrixAt(mesh.count, spot.matrix);
        mesh.setColorAt(mesh.count++, bit.color);
      }
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
      }
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    },
  };
}
