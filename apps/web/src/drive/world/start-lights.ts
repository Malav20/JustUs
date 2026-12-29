// The lamps that start a race: the red ones over the line, and the tree of lamps for drag races.

import * as THREE from "three";
import type { Ground } from "../rules/ground";
import { DRAG_M } from "../rules/race";

const PAIRS = 5;
const DARK = new THREE.Color(0.05, 0.05, 0.055);

/** What shows: seconds to the start, below 0 after it. Null: nothing starts. */
export interface Starting { kind: "circuit" | "drag"; count: number | null }

export class StartLights {
  private readonly group = new THREE.Group();
  private readonly red: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly tree = new THREE.Group();
  private readonly lamps: { material: THREE.MeshBasicMaterial; color: THREE.Color }[] = [];
  private readonly things: { dispose(): void }[] = [];

  constructor(scene: THREE.Scene, ground: Ground, line: number) {
    const keep = <T extends { dispose(): void }>(thing: T): T => { this.things.push(thing); return thing; };
    const [road] = ground.roads, gantry = ground.place.things?.find(({ model }) => model === "gantry");
    if (gantry) {
      // Over the dark lamps of the model, which stand in these places
      const disc = keep(new THREE.CircleGeometry(0.16, 20).rotateY(Math.PI)), lit = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 0.25, 0.12) }));
      const over = new THREE.Group();
      over.position.set(gantry.x, ground.heightAt(gantry.x, gantry.z), gantry.z);
      over.rotation.y = gantry.heading;
      for (let i = 0; i < PAIRS; i++) for (let j = 0; j < 2; j++) {
        const lamp = new THREE.Mesh(disc, lit);
        lamp.position.set(-2 + i, 5.4 + j * 0.5, -0.69);
        lamp.visible = false;
        over.add(lamp);
        this.red.push(lamp);
      }
      this.group.add(over);
    }
    // The tree stands between the two lanes, a little behind the line, and looks at the drivers
    const at = road.at(line - DRAG_M + 7);
    this.tree.position.set(at.x, at.y, at.z);
    this.tree.rotation.y = at.heading;
    const metal = keep(new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5, metalness: 0.4 }));
    const box = (wide: number, high: number, deep: number, y: number) => {
      const mesh = new THREE.Mesh(keep(new THREE.BoxGeometry(wide, high, deep)), metal);
      mesh.position.y = y;
      mesh.castShadow = true;
      this.tree.add(mesh);
    };
    box(0.5, 0.12, 0.5, 0.06);
    box(0.09, 1.1, 0.09, 0.6);
    box(0.62, 1.42, 0.12, 1.75);
    const round = keep(new THREE.CircleGeometry(0.115, 20).rotateY(Math.PI));
    [0, 1, 2, 3].forEach((i) => {
      const material = keep(new THREE.MeshBasicMaterial({ color: DARK.clone() }));
      this.lamps.push({ material, color: i < 3 ? new THREE.Color(7, 2.6, 0.15) : new THREE.Color(0.2, 7, 0.8) });
      for (const side of [-0.15, 0.15]) {
        const lamp = new THREE.Mesh(round, material);
        lamp.position.set(side, 2.26 - i * 0.33, -0.07);
        this.tree.add(lamp);
      }
    });
    this.tree.visible = false;
    this.group.add(this.tree);
    scene.add(this.group);
  }

  show({ kind, count }: Starting, isDrag: boolean) {
    // One pair more each second, and all of them out: go
    const lit = kind === "circuit" && count !== null && count > 0 ? Math.max(0, Math.min(PAIRS, Math.floor(PAIRS + 1 - count))) : 0;
    this.red.forEach((lamp, i) => { lamp.visible = i >> 1 < lit; });
    this.tree.visible = isDrag;
    this.lamps.forEach(({ material, color }, i) => {
      const isLit = kind === "drag" && count !== null && (i < 3 ? count > 0 && count <= 3 - i : count <= 0);
      material.color.copy(isLit ? color : DARK);
    });
  }

  dispose() {
    this.group.removeFromParent();
    this.things.forEach((thing) => thing.dispose());
  }
}
