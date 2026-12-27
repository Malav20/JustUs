// The parts of the island that wake up as the story goes on: lanterns, fountain, fire, singing
// stones and the great lamp.

import * as THREE from "three";
import { GLASS_COLORS, spotsOf, type Awake } from "../rules/story";
import { LIGHTHOUSE_HEIGHT, PLACES, VILLAGE_HEIGHT, groundHeight } from "../rules/terrain";

const DROPS = 90;
const LAMP_HEIGHT = LIGHTHOUSE_HEIGHT + 16.1;

export interface Wonders {
  update(seconds: number, dark: number, awake: Awake): void;
  dispose(): void;
}

export function makeWonders(scene: THREE.Scene): Wonders {
  const group = new THREE.Group();
  scene.add(group);
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(thing: T): T => (trash.push(thing), thing);
  const add = <T extends THREE.Object3D>(object: T, x: number, y: number, z: number): T => {
    object.position.set(x, y, z);
    group.add(object);
    return object;
  };
  const glowing = (color: string, power: number) => keep(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: power, roughness: 0.3 }));

  // Glass in the forest lanterns: dull until lit
  const pane = keep(new THREE.BoxGeometry(0.27, 0.4, 0.27));
  const lanterns = spotsOf("lantern").map(({ x, z }) => {
    const material = keep(new THREE.MeshStandardMaterial({ color: "#8c8a78", emissive: "#ffb347", emissiveIntensity: 0, roughness: 0.4 }));
    add(new THREE.Mesh(pane, material), x + 0.55, groundHeight(x, z) + 1.67, z);
    return material;
  });

  // Stones: a rune that floats above each one
  const runeShape = keep(new THREE.TorusGeometry(0.26, 0.05, 8, 5));
  const runes = spotsOf("stone").map(({ x, z }, i) => add(new THREE.Mesh(runeShape, glowing(GLASS_COLORS[i], 1.1)), x, groundHeight(x, z) + 2.25, z));

  // Water that leaps from the fountain
  const water = new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(0.055, 0)), keep(new THREE.MeshStandardMaterial({ color: "#d8f1f6", emissive: "#7fd3e0", emissiveIntensity: 0.04, roughness: 0.08 })), DROPS);
  water.frustumCulled = false;
  add(water, PLACES.village.x, VILLAGE_HEIGHT, PLACES.village.z);
  const drop = new THREE.Object3D();

  // The fire on the beach
  const [fx, fz] = [PLACES.beach.x - 16, PLACES.beach.z + 9];
  const fire = add(new THREE.Group(), fx, groundHeight(fx, fz) + 0.15, fz);
  const flames = ([["#ff6a1e", 0.36, 1.05, 0.55], ["#ffb02e", 0.25, 0.78, 0.75], ["#fff3b0", 0.14, 0.48, 1]] as const).map(([color, radius, height, opacity], i) => {
    const flame = new THREE.Mesh(keep(new THREE.ConeGeometry(radius, height, 7).translate(0, height / 2, 0)), keep(new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false })));
    flame.renderOrder = 4 - i; // the bright heart is drawn first, and shines through
    fire.add(flame);
    return flame;
  });

  // Six panes of coloured glass round the great lamp
  const lamp = add(new THREE.Group(), PLACES.lighthouse.x, LAMP_HEIGHT, PLACES.lighthouse.z);
  const lampPane = keep(new THREE.BoxGeometry(1.42, 1.55, 0.08));
  const panes = GLASS_COLORS.map((color, i) => {
    const mesh = new THREE.Mesh(lampPane, glowing(color, 1));
    const turn = (i / 6) * Math.PI * 2;
    mesh.position.set(Math.sin(turn) * 1.28, 0, Math.cos(turn) * 1.28);
    mesh.rotation.y = turn;
    lamp.add(mesh);
    return mesh;
  });

  return {
    update(seconds, dark, awake) {
      lanterns.forEach((material, i) => { material.emissiveIntensity = awake.lanterns[i] ? 1.3 + 0.12 * Math.sin(seconds * 7 + i * 2) : 0; });
      runes.forEach((rune, i) => {
        rune.visible = awake.stones[i];
        rune.rotation.set(0.3 * Math.sin(seconds + i), seconds * 0.8 + i, 0);
        rune.position.y = groundHeight(rune.position.x, rune.position.z) + 2.25 + 0.12 * Math.sin(seconds * 1.6 + i);
      });
      fire.visible = awake.fire;
      if (fire.visible) flames.forEach((flame, i) => {
        flame.scale.set(1 + 0.12 * Math.sin(seconds * 9 + i), 1 + 0.22 * Math.sin(seconds * 13 + i * 2) * Math.sin(seconds * 5.3), 1 + 0.12 * Math.cos(seconds * 8 + i));
        flame.rotation.y = seconds * (i + 1);
      });
      lamp.visible = awake.light;
      panes.forEach((mesh, i) => { (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.45 + dark * 0.9 + 0.15 * Math.sin(seconds * 2 + i); });
      water.visible = awake.fountain;
      if (!water.visible) return;
      for (let i = 0; i < DROPS; i++) {
        // Half of them leap from the top, half fall from the bowl into the basin
        const t = (seconds * 0.75 + i * 0.618) % 1;
        const turn = i * 2.4;
        const fromTop = i % 2 === 0;
        const out = fromTop ? 0.12 + t * 0.7 : 1.02 + t * 0.6;
        const up = fromTop ? 2.4 + 2.6 * t - 3.7 * t * t : 1.58 - 1.35 * t * t;
        drop.position.set(Math.cos(turn) * out, up, Math.sin(turn) * out);
        drop.scale.setScalar(1.25 - 0.6 * t);
        drop.updateMatrix();
        water.setMatrixAt(i, drop.matrix);
      }
      water.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      water.dispose();
      trash.forEach((thing) => thing.dispose());
    },
  };
}
