// Fishing: sit down at the water, wait, and pull at the right moment.

import * as THREE from "three";
import { FROM_CATCH, SET_FREE } from "../rules/food";
import { FISHING_SPOTS, catchFish } from "../rules/pastimes";
import { Solids } from "../rules/solids";
import { STAY, type Steering } from "../walker";
import { Builder, makeBuildingMaterials } from "../world/builder";
import { freeItem } from "./item-shapes";
import { store } from "./pantry";
import type { Offer } from "./quests";
import type { Frame, Part, Stage } from "./stage";

const REACH = 1.7;
const BITE_S = 1.15;
const CAST = 3.6; // metres from the edge to the float

type Spot = (typeof FISHING_SPOTS)[number];

interface Cast {
  spot: Spot;
  age: number;
  /** When a fish bites, and until when it can be caught. */
  biteAt: number;
  hasBitten: boolean;
}

export class Fishing implements Part {
  private cast: Cast | null = null;
  private readonly materials = makeBuildingMaterials();
  private readonly rod: THREE.Object3D;
  private readonly float: THREE.Object3D;
  private readonly line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;

  constructor(private readonly stage: Stage) {
    const rod = new Builder(new Solids());
    rod.tube(0, 0, 0, 0.035, 0.012, 2.5, "#a87546", {}, 6);
    rod.tube(0, 0.1, 0, 0.05, 0.05, 0.4, "#5d5f66", {}, 8);
    this.rod = rod.finish(this.materials);
    const float = new Builder(new Solids());
    float.ball(0, 0, 0, 0.11, "#e4483f");
    float.ball(0, 0.055, 0, 0.09, "#fff6e6");
    float.tube(0, 0.1, 0, 0.012, 0.012, 0.14, "#7a5233", {}, 5);
    this.float = float.finish(this.materials);
    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.7 }));
    this.line.frustumCulled = false;
    stage.scene.add(this.rod, this.float, this.line);
    this.setVisible(false);
  }

  private setVisible(isVisible: boolean) {
    this.rod.visible = this.float.visible = this.line.visible = isVisible;
  }

  offers(): Offer[] {
    const { me } = this.stage;
    if (this.cast) {
      const isBiting = this.stage.screen.read().fishing === "bite";
      return [{ distance: -1, action: isBiting ? "Pull!" : "Reel in", use: () => (isBiting ? this.pull() : this.stop()) }];
    }
    return FISHING_SPOTS.flatMap((spot) => {
      const distance = Math.hypot(me.position.x - spot.x, me.position.z - spot.z);
      return distance < REACH && me.position.y > 0.1 && !me.isSwimming ? [{ distance: distance + 0.4, action: "Go fishing", use: () => this.start(spot) }] : [];
    });
  }

  private start(spot: Spot) {
    const { me, sound, screen, quests } = this.stage;
    me.placeAt(spot.x, spot.z, me.position.y);
    me.heading = spot.heading;
    me.motion.pose = "sit";
    this.cast = { spot, age: 0, biteAt: nextBite(), hasBitten: false };
    screen.show({ fishing: "waiting" });
    sound.play("splash");
    if (!quests.has("fished-once")) quests.toast("🎣", "Wait until the float goes under. Then pull!");
    this.setVisible(true);
  }

  private stop() {
    if (!this.cast) return;
    this.cast = null;
    this.stage.screen.show({ fishing: null });
    this.setVisible(false);
  }

  private pull() {
    const { quests, sound, shared, name } = this.stage;
    const { water } = this.cast!.spot;
    const { kind, size } = catchFish(water, Math.random(), Math.random());
    const at = this.float.position;
    quests.sparkles.burst(at.x, at.y + 0.4, at.z, ["#c8f1f7", "#ffffff"], 30, 3);
    sound.play("splash");
    sound.play("find");
    const isNew = !quests.has(`catch-${kind.id}`);
    const best = shared.read("best", `fish-${kind.id}`);
    const isRecord = !best || size > best.score;
    if (isRecord) shared.change("best", `fish-${kind.id}`, { score: size, who: name });
    quests.toast(kind.icon, `${kind.name}, ${size} cm!${isNew ? "  A new kind  +3 ❤" : isRecord ? "  Your biggest yet!" : ""}`);
    quests.add(`catch-${kind.id}`, "fished-once");
    const food = FROM_CATCH[kind.id];
    if (food) quests.toast("🧺", `Into the pantry with it! You have ${store(shared, food, 1)}`);
    else if (SET_FREE[kind.id]) quests.toast("💙", SET_FREE[kind.id]);
    // Straight on to the next one; walking off ends it
    this.cast = { ...this.cast!, age: 0, biteAt: nextBite() + 1, hasBitten: false };
    this.stage.screen.show({ fishing: "waiting" });
  }

  update({ dt, seconds, steering }: Frame): Steering | void {
    const { cast } = this;
    if (!cast) return;
    const { me, screen, sound, quests } = this.stage;
    if (Math.hypot(steering.x, steering.z) > 0.3 || steering.isJumping || me.motion.isInAir) return this.stop();
    cast.age += dt;
    const isBiting = cast.age > cast.biteAt && cast.age < cast.biteAt + BITE_S;
    if (isBiting && !cast.hasBitten) {
      cast.hasBitten = true;
      sound.play("splash");
      screen.show({ fishing: "bite" });
    } else if (cast.hasBitten && !isBiting) {
      quests.toast("💨", "It got away!");
      screen.show({ fishing: "waiting" });
      Object.assign(cast, { age: 0, biteAt: nextBite(), hasBitten: false });
    }

    const [sin, cos] = [Math.sin(cast.spot.heading), Math.cos(cast.spot.heading)];
    const flight = Math.min(1, cast.age / 0.7);
    // Now and then a nibble, so that you can't just wait for the first twitch
    const isNibbling = !isBiting && Math.sin(cast.age * 2.1 + cast.biteAt) > 0.93;
    const y = isBiting ? -0.2 : 0.05 + 0.03 * Math.sin(seconds * 2.4) - (isNibbling ? 0.07 : 0) + (1 - flight) * 2;
    const far = 0.8 + CAST * flight;
    this.float.position.set(cast.spot.x + sin * far, y, cast.spot.z + cos * far);
    const base = new THREE.Vector3(cast.spot.x + cos * 0.42 + sin * 0.25, me.position.y, cast.spot.z - sin * 0.42 + cos * 0.25);
    const bend = isBiting ? 0.95 + 0.06 * Math.sin(seconds * 40) : 0.6;
    this.rod.position.copy(base);
    this.rod.rotation.set(bend, cast.spot.heading, 0, "YXZ");
    const tip = new THREE.Vector3(0, 2.5, 0).applyEuler(this.rod.rotation).add(base);
    const middle = tip.clone().lerp(this.float.position, 0.55);
    middle.y -= isBiting ? 0 : 0.35;
    this.line.geometry.setFromPoints([tip, middle, this.float.position]);
    return STAY;
  }

  dispose() {
    freeItem(this.rod, this.materials);
    freeItem(this.float, this.materials);
    this.line.removeFromParent();
    this.line.geometry.dispose();
    this.line.material.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}

const nextBite = () => 2.6 + Math.random() * 5.5;
