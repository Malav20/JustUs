// The gorge: crystals that answer one after the other, and small ones in its walls that glow at night.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { randomFrom } from "../../rules/random";
import { SHORE_PLACES, SHORE_SPOTS } from "../../rules/shore";
import { groundHeight } from "../../rules/terrain";
import type { Site, WorldPart } from "../island";
import { softDot } from "../puffs";
import { bar } from "./ropes";

export const CRYSTAL_COLORS = ["#6fcbff", "#a58bff", "#ff8fce", "#7ff0bd", "#ffd76a"];
const FLOOR = 3.4;

/** Six-sided, with a point. Its foot is at 0. */
function prism(radius: number, height: number): THREE.BufferGeometry {
  const parts = [
    new THREE.CylinderGeometry(radius, radius * 0.82, height * 0.78, 6, 1).translate(0, height * 0.39, 0),
    new THREE.CylinderGeometry(0.001, radius, height * 0.22, 6, 1).translate(0, height * 0.89, 0),
  ].map((part) => {
    const plain = part.toNonIndexed();
    plain.deleteAttribute("uv");
    return plain;
  });
  const whole = mergeGeometries(parts);
  whole.computeVertexNormals();
  return whole;
}

/** Several that grow from one root. */
function cluster(): THREE.BufferGeometry {
  return mergeGeometries(([[0, 0, 0, 0.27, 1.95], [0.3, 0.1, -0.42, 0.18, 1.25], [-0.28, 0.16, 0.45, 0.17, 1.15], [0.05, -0.32, 0.1, 0.15, 0.85], [-0.12, 0.34, -0.12, 0.13, 0.7]] as const).map(([x, z, roll, radius, height], i) =>
    prism(radius, height).rotateZ(roll).rotateX(z * 0.9).rotateY(i * 0.4).translate(x, -0.08, z)));
}

export function buildGorge(site: Site): WorldPart {
  const { gorge } = SHORE_PLACES;
  const { crystals, heart } = SHORE_SPOTS;
  const { scene } = site;
  site.build((b) => {
    crystals.forEach(({ x, z }, i) => {
      const y = groundHeight(x, z);
      for (let k = 0; k < 6; k++) b.ball(x + Math.cos(k * 1.05) * 0.62, y + 0.05, z + Math.sin(k * 1.05) * 0.62, 0.2 + (k % 3) * 0.06, k % 2 ? "#6d7380" : "#8a909b", [1.1, 0.7, 1], { yaw: k + i });
      b.post(x, z, 0.4, y - 0.2, y + 1.5);
    });
    // Two leaning rocks and a slab make a gate
    for (const s of [-1, 1]) {
      const [x, z] = [gorge.x + s * 5.1, 539.6];
      if (b.masons) for (const [up, wide] of [[0.4, 1.75], [2.4, 1.45], [4.1, 1.25]]) b.ball(x - s * up * 0.09, groundHeight(x, z) + up, z, wide, "#8f8a82", [1, 1.05, 0.95], { yaw: up * 2 + s, of: "stone" });
      else b.box(x, groundHeight(x, z) - 0.8, z, 2.1, 6.4, 2, s > 0 ? "#737a86" : "#7f8591", { yaw: s * 0.3, roll: s * 0.09 });
      b.solid(x, z, 2, 1.9, groundHeight(x, z) - 0.8, groundHeight(x, z) + 5.2, s * 0.3);
    }
    if (b.masons) for (let i = 0; i < 6; i++) b.ball(gorge.x - 5.4 + i * 2.15, FLOOR + 5.4 + 0.12 * Math.sin(i * 2.1), 539.6 + 0.2 * Math.sin(i * 3), 1.5, "#8f8a82", [1.05, 0.52, 0.85], { yaw: i * 3.14 + 0.2, of: "stone" });
    else b.box(gorge.x, FLOOR + 4.9, 539.6, 12.6, 1.2, 2.3, "#858b96", { yaw: 0.05, roll: 0.03 });
    b.solid(gorge.x, 539.6, 12.6, 2.3, FLOOR + 4.95, FLOOR + 6.05, 0.05);
    b.ball(gorge.x - 3.2, FLOOR + 6.3, 539.7, 0.8, "#6f9a5a", [1.6, 0.5, 1.1]);
    // The cradle: claws that hold something the size of a heart
    b.at(heart.x, groundHeight(heart.x, heart.z), heart.z, 0, () => {
      b.tube(0, -0.2, 0, 1.75, 1.65, 0.45, "#7f8591", { solid: true }, 9);
      b.tube(0, 0.25, 0, 1.05, 0.9, 0.3, "#969ba4", { solid: true }, 9);
      for (let i = 0; i < 5; i++) {
        const turn = (i / 5) * Math.PI * 2 + 0.3;
        const at = (out: number, up: number) => new THREE.Vector3(Math.sin(turn) * out, up, Math.cos(turn) * out);
        bar(b, at(0.8, 0.5), at(1.05, 1.15), 0.09, "#5f6570", 6);
        bar(b, at(1.05, 1.15), at(0.72, 1.75), 0.065, "#5f6570", 6);
      }
    });
  });

  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(thing: T): T => (trash.push(thing), thing);
  const group = new THREE.Group();
  scene.add(group);
  const glowing = (color: string) => keep(new THREE.MeshStandardMaterial({
    // Clouded quartz with a hint of its colour, which only its light shows in full
    color: site.real ? new THREE.Color(color).lerp(new THREE.Color("#b3b1aa"), 0.8).multiplyScalar(0.72) : color,
    emissive: color, emissiveIntensity: 0, roughness: site.real ? 0.12 : 0.18, flatShading: true, transparent: true, opacity: site.real ? 0.86 : 0.92,
  }));

  const shape = keep(cluster());
  const answers = crystals.map(({ x, z }, i) => {
    const mesh = new THREE.Mesh(shape, glowing(CRYSTAL_COLORS[i]));
    mesh.position.set(x, groundHeight(x, z), z);
    // They lean a little towards the middle
    mesh.rotation.set(0, i * 1.9, x < gorge.x ? -0.12 : 0.12, "ZYX");
    mesh.castShadow = true;
    group.add(mesh);
    return mesh.material as THREE.MeshStandardMaterial;
  });
  const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(1.32, 0.05, 8, 40).rotateX(-Math.PI / 2)), glowing("#ffe9b8"));
  ring.position.set(heart.x, groundHeight(heart.x, heart.z) + 0.27, heart.z);
  group.add(ring);

  // Small ones all along the walls
  const random = randomFrom(77);
  const small = keep(prism(0.13, 0.95));
  const spots = CRYSTAL_COLORS.map((): THREE.Matrix4[] => []);
  const helper = new THREE.Object3D();
  for (let i = 0; i < 50; i++) {
    const [z, s, up] = [541.5 + random() * 38, i % 2 ? 1 : -1, FLOOR + 0.6 + random() ** 1.5 * 8];
    let x: number = gorge.x + s * 3.5;
    while (Math.abs(x - gorge.x) < 9 && groundHeight(x, z) < up) x += s * 0.12;
    const [size, lean, tilt] = [(0.45 + random() ** 2 * 1.25) * (site.real ? 0.72 : 1), 0.7 + random() * 0.6, (random() - 0.5) * 0.9];
    if (Math.abs(x - gorge.x) >= 9 || Math.abs(z - heart.z) < 1) continue;
    helper.position.set(x + s * 0.12, up - 0.1, z);
    helper.rotation.set(tilt, 0, s * lean);
    helper.scale.setScalar(size);
    helper.updateMatrix();
    spots[i % CRYSTAL_COLORS.length].push(helper.matrix.clone());
  }
  const walls = spots.map((matrices, i) => {
    const mesh = new THREE.InstancedMesh(small, glowing(CRYSTAL_COLORS[i]), matrices.length);
    matrices.forEach((matrix, k) => mesh.setMatrixAt(k, matrix));
    group.add(mesh);
    trash.push(mesh);
    return mesh.material as THREE.MeshStandardMaterial;
  });

  // A shine round each big one
  const map = keep(softDot());
  const halos = [...crystals, heart].map(({ x, z }, i) => {
    const halo = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map, color: CRYSTAL_COLORS[i] ?? "#ffe9b8", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })));
    halo.position.set(x, groundHeight(x, z) + 1.1, z);
    halo.scale.setScalar(4.6);
    halo.renderOrder = 3;
    group.add(halo);
    return halo.material;
  });

  return {
    update({ seconds, dark, awake, focus }) {
      group.visible = Math.hypot(focus.x - gorge.x, focus.z - gorge.z) < 150 && focus.y < 200;
      if (!group.visible) return;
      const lit = awake.shore.crystals;
      answers.forEach((material, i) => {
        material.emissiveIntensity = lit[i] ? 0.75 + 0.45 * dark + 0.12 * Math.sin(seconds * 1.7 + i) : 0.05 + 0.1 * dark;
        halos[i].opacity = lit[i] ? 0.28 + 0.3 * dark : 0;
      });
      const isWhole = lit.every(Boolean);
      (ring.material as THREE.MeshStandardMaterial).emissiveIntensity = isWhole ? 1.2 + 0.2 * Math.sin(seconds * 2) : 0.05;
      halos[crystals.length].opacity = isWhole ? 0.4 + 0.25 * dark : 0;
      walls.forEach((material, i) => { material.emissiveIntensity = (site.real ? 0.015 : 0.12) + dark * (0.75 + 0.2 * Math.sin(seconds * 0.9 + i * 1.3)); });
    },
    dispose() {
      group.removeFromParent();
      trash.forEach((thing) => thing.dispose());
    },
  };
}
