// Bushes, hives and sacks where you gather food, and driftwood on the shore.

import * as THREE from "three";
import { GROWS_BACK_MS, PATCHES, WOOD_NAME, findFood, type Patch, type StoreId } from "../rules/food";
import { groundHeight } from "../rules/terrain";
import { Builder, type BuildingMaterials } from "../world/builder";
import { freeObject } from "./campfire";
import { FRUITS, PLANTS } from "./food-shapes";
import { store } from "./pantry";
import type { Offer } from "./quests";
import type { Stage } from "./stage";

const REACH = 1.75;
const SEEN_FROM = 70;

interface Grown {
  patch: Patch;
  at: THREE.Vector3;
  fruit: THREE.Object3D;
  /** When there is something to take again (Date.now). */
  ripeAt: number;
  /** From 0 to 1, while it grows back. */
  size: number;
}

export class Patches {
  private readonly plants: THREE.Object3D;
  private readonly shapes = new Map<StoreId, THREE.Object3D>();
  private readonly grown: Grown[];

  constructor(private readonly stage: Stage, materials: BuildingMaterials) {
    const { scene, island } = stage;
    const all = new Builder(island.solids);
    this.grown = PATCHES.map((patch, i) => {
      const { food, x, z } = patch;
      const ground = groundHeight(x, z);
      const y = Math.max(ground, Math.min(ground + 0.6, island.solids.floorAt(x, z, ground)));
      const turn = i * 1.9;
      const plant = PLANTS[food];
      if (plant) all.at(x, y, z, turn, () => plant(all));
      let shape = this.shapes.get(food);
      if (!shape) {
        const b = new Builder(island.solids);
        FRUITS[food]?.(b);
        this.shapes.set(food, (shape = b.finish(materials)));
      }
      const fruit = shape.clone();
      fruit.position.set(x, y, z);
      fruit.rotation.y = turn;
      scene.add(fruit);
      return { patch, at: new THREE.Vector3(x, y, z), fruit, ripeAt: 0, size: 1 };
    });
    this.plants = all.finish(materials);
    scene.add(this.plants);
  }

  offers(): Offer[] {
    const { me } = this.stage;
    if (me.seat || me.isDiving) return [];
    return this.grown.flatMap((grown) => {
      const distance = me.position.distanceTo(grown.at);
      if (distance > REACH || grown.ripeAt > Date.now()) return [];
      return [{ distance, action: findFood(grown.patch.food)!.pick, use: () => this.take(grown) }];
    });
  }

  private take(grown: Grown) {
    const { shared, quests, sound } = this.stage;
    const { food, gives } = grown.patch;
    grown.ripeAt = Date.now() + GROWS_BACK_MS * (0.8 + Math.random() * 0.5);
    const now = store(shared, food, gives);
    const { icon, some, name } = findFood(food)!;
    quests.sparkles.burst(grown.at.x, grown.at.y + 0.5, grown.at.z, ["#d9f2a0", "#ffffff"], 16, 2);
    sound.play("find", 0.84);
    if (food === "wood") quests.toast(icon, now < 3 ? `${WOOD_NAME}: ${now} of 3 for a fire` : `${WOOD_NAME}: ${now}. Enough for a fire!`);
    else quests.toast(icon, `${gives > 1 ? `${gives} ${some}` : name} for the pantry. You have ${now}`);
  }

  update(dt: number, camera: THREE.Vector3) {
    const now = Date.now();
    this.plants.visible = camera.y < 200;
    for (const grown of this.grown) {
      const { fruit, at } = grown;
      const isRipe = grown.ripeAt <= now;
      // Gone at once when you take it, and back little by little
      grown.size = isRipe ? Math.min(1, grown.size + dt * 0.7) : Math.max(0, grown.size - dt * 5);
      fruit.visible = grown.size > 0.02 && camera.distanceTo(at) < SEEN_FROM;
      if (fruit.visible) fruit.scale.setScalar(grown.size);
    }
  }

  dispose() {
    freeObject(this.plants);
    this.grown.forEach(({ fruit }) => fruit.removeFromParent());
    this.shapes.forEach(freeObject);
  }
}
