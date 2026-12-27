// Food: gathering it, cooking it over a fire, and eating together.

import * as THREE from "three";
import { FIRES, findFire, plateSpot } from "../rules/camps";
import { COOK_S, DISHES, RESULT_WORDS, donenessAt, effectMinutes, findDish, missingFor, needsOf, resultOf, type Dish, type Done } from "../rules/food";
import { groundHeight } from "../rules/terrain";
import type { Seat, Steering } from "../walker";
import { Builder, makeBuildingMaterials } from "../world/builder";
import { Solids } from "../rules/solids";
import { freeObject } from "./campfire";
import { Effects } from "./effects";
import { buildDish } from "./food-shapes";
import { countOf, store } from "./pantry";
import { Patches } from "./patches";
import type { Offer } from "./quests";
import type { Frame, Part, Stage } from "./stage";

const EAT_S = 5.4;
const BITE_EVERY_S = 0.42;
const REACH = 6;
const KEEPS_S = 180; // then the birds have had it
const DONE: Done[] = ["raw", "golden", "burnt"];

/** A dish that stands on the ground, for one or for two. */
interface Plate {
  /** The same number on both devices. */
  id: number;
  dish: Dish;
  done: Done;
  object: THREE.Object3D;
  at: THREE.Vector3;
  isMine: boolean;
  age: number;
  /** Everybody who has taken a bite. */
  eaters: Set<string>;
  finished: Set<string>;
}

export class Meals implements Part {
  private readonly materials = makeBuildingMaterials();
  private readonly patches: Patches;
  private readonly effects: Effects;
  private plates: Plate[] = [];
  private eating: { plate: Plate; hold: Seat; age: number; untilBite: number } | null = null;

  constructor(private readonly stage: Stage) {
    this.patches = new Patches(stage, this.materials);
    this.effects = new Effects(stage);
    const { partners, quests, sound } = stage;
    partners.on("play", (partner, { part, what, n }) => {
      if (part !== "meal") return;
      if (what === "effect") this.effects.show(partner.id, n[0], n[1]);
      if (what === "plate" && DISHES[n[1]] && DONE[n[2]]) {
        const plate = this.serve(n[0], DISHES[n[1]], DONE[n[2]], n[3], n[4], false);
        if (stage.me.position.distanceTo(plate.at) < 25) quests.toast(plate.dish.icon, `${partner.name} has made ${lower(plate.dish.name)}. There is enough for two!`);
      }
      const plate = this.plates.find(({ id }) => id === n[0]);
      if (!plate) return;
      if (what === "bite") {
        plate.eaters.add(partner.id);
        // You had your half already: it was a shared meal after all
        if (plate.finished.has(partners.myId)) this.enjoy(plate, true);
        if (stage.me.position.distanceTo(plate.at) < 12) sound.crackle(0.05, 1300);
      }
      if (what === "eaten") plate.finished.add(partner.id);
    });
  }

  // ── cooking ───────────────────────────────────────────────────────────────
  /** Puts a dish on the fire you sit at. */
  cook(id: string) {
    const { shared, screen, partners, sound } = this.stage;
    const dish = findDish(id);
    const fire = findFire(screen.read().fireside?.fire);
    if (!dish || !fire || screen.read().cooking || missingFor(dish, (food) => countOf(shared.all, food)).length) return;
    for (const [food, n] of needsOf(dish)) store(shared, food, -n);
    screen.show({ cooking: { dish: id, since: performance.now() } });
    partners.send({ type: "play", part: "meal", what: "cook", n: [FIRES.indexOf(fire), DISHES.indexOf(dish)] });
    sound.sizzle(1.4);
  }

  /** Off the fire, as it is now. */
  takeOff() {
    const { screen, quests, sound, partners, me } = this.stage;
    const { cooking, fireside } = screen.read();
    if (!cooking) return;
    const dish = findDish(cooking.dish)!;
    const done = resultOf(donenessAt((performance.now() - cooking.since) / 1000));
    const fire = findFire(fireside?.fire) ?? FIRES.reduce((best, f) => (me.position.distanceTo(new THREE.Vector3(f.x, me.position.y, f.z)) < Math.hypot(me.position.x - best.x, me.position.z - best.z) ? f : best));
    screen.show({ cooking: null, isCooking: false });
    const words = RESULT_WORDS[done];
    quests.toast(dish.icon, words[Math.floor(Math.random() * words.length)]);
    sound.play(done === "golden" ? "level" : "yum", done === "burnt" ? 0.75 : 1);
    const spot = plateSpot(fire, me.position);
    const id = Math.floor(Math.random() * 1e12);
    this.serve(id, dish, done, spot.x, spot.z, true);
    partners.send({ type: "play", part: "meal", what: "plate", n: [id, DISHES.indexOf(dish), DONE.indexOf(done), spot.x, spot.z] });
  }

  private serve(id: number, dish: Dish, done: Done, x: number, z: number, isMine: boolean): Plate {
    const { scene, quests } = this.stage;
    const b = new Builder(new Solids());
    buildDish(b, dish.id);
    const object = b.finish(this.materials);
    const at = new THREE.Vector3(x, groundHeight(x, z) + 0.02, z);
    // Not on top of the last one
    if (this.plates.some((plate) => plate.at.distanceTo(at) < 0.5)) at.x += 0.75;
    object.position.copy(at);
    object.rotation.y = id % 6;
    if (done === "burnt") object.traverse((o) => { if (o instanceof THREE.Mesh) darken(o.geometry); });
    scene.add(object);
    quests.sparkles.burst(at.x, at.y + 0.4, at.z, done === "golden" ? ["#ffd76a", "#ffffff"] : ["#d8d2c8"], done === "golden" ? 34 : 14, 2.2);
    const plate: Plate = { id, dish, done, object, at, isMine, age: 0, eaters: new Set(), finished: new Set() };
    this.plates.push(plate);
    return plate;
  }

  private clear(plate: Plate) {
    freeObject(plate.object);
    this.plates = this.plates.filter((other) => other !== plate);
  }

  // ── eating ────────────────────────────────────────────────────────────────
  private startEating(plate: Plate) {
    const { me, partners, screen } = this.stage;
    // Your nose reaches the plate from here; whoever is there already has the other side
    const towards = new THREE.Vector3().subVectors(me.position, plate.at).setY(0);
    const guest = [...partners.all.values()].find((p) => p.motion.pose === "eat" && p.position.distanceTo(plate.at) < 1.6);
    if (guest) towards.subVectors(plate.at, guest.position).setY(0);
    if (towards.lengthSq() < 0.01) towards.set(0, 0, 1);
    towards.normalize();
    const reach = REACH_OF_NOSE[me.animal.coat.species];
    const x = plate.at.x + towards.x * reach, z = plate.at.z + towards.z * reach;
    const hold: Seat = { x, y: groundHeight(x, z), z, heading: Math.atan2(-towards.x, -towards.z), pose: "eat" };
    me.seat = hold;
    this.eating = { plate, hold, age: 0, untilBite: 0.5 };
    plate.eaters.add(partners.myId);
    screen.show({ isCooking: false });
    partners.send({ type: "play", part: "meal", what: "bite", n: [plate.id] });
    this.stage.quests.toast(plate.dish.icon, plate.dish.taste);
  }

  private finishEating() {
    const { eating } = this;
    if (!eating) return;
    const { me, partners } = this.stage;
    this.eating = null;
    if (me.seat === eating.hold) {
      me.seat = null;
      me.motion.pose = "sit";
    }
    const { plate } = eating;
    plate.finished.add(partners.myId);
    partners.send({ type: "play", part: "meal", what: "eaten", n: [plate.id] });
    this.enjoy(plate, plate.eaters.size > 1);
  }

  /** What a meal does to you, and more of it when you have shared it. */
  private enjoy(plate: Plate, isShared: boolean) {
    const { quests, sound, me } = this.stage;
    this.effects.start(plate.dish.effect, effectMinutes(plate.done, isShared) * 60_000);
    sound.play("yum");
    quests.sparkles.burst(me.position.x, me.position.y + 1, me.position.z, isShared ? ["#ff8fa8", "#ffd0dc", "#ffffff"] : ["#ffe08a", "#ffffff"], isShared ? 30 : 16, 2.2, 1.2);
    const mark = `dish-${plate.dish.id}`;
    if (!quests.has(mark)) quests.toast("📖", `${plate.dish.name}: a new page in your recipe book  +3 ❤`);
    if (isShared && !quests.has("dish-together")) quests.toast("💞", "Everything tastes better with two  +3 ❤");
    quests.add(mark, ...(isShared ? ["dish-together"] : []));
  }

  offers(): Offer[] {
    const { me, screen, partners } = this.stage;
    if (screen.read().cooking) return [{ distance: -3, action: "Take it off the fire!", use: () => this.takeOff() }];
    if (this.eating) return [];
    const plate = this.plates.find((p) => !p.eaters.has(partners.myId) && me.position.distanceTo(p.at) < REACH && !me.isSwimming);
    if (plate && (!me.seat || screen.read().fireside)) {
      const isShared = !plate.isMine || plate.eaters.size > 0;
      return [{ distance: -0.5, action: `${isShared ? "Eat together" : "Eat"}: ${plate.dish.name}`, use: () => this.startEating(plate) }];
    }
    return this.patches.offers();
  }

  // ── every frame ───────────────────────────────────────────────────────────
  update(frame: Frame): Steering | void {
    const { dt, camera, steering } = frame;
    const { me, partners, screen, sound } = this.stage;
    this.patches.update(dt, camera);
    const { cooking } = screen.read();
    if (cooking && ((performance.now() - cooking.since) / 1000 > COOK_S + 0.6 || !screen.read().fireside)) this.takeOff();

    for (const plate of [...this.plates]) {
      plate.age += dt;
      const guests = [...partners.all.values()].filter((p) => p.hasArrived && !p.isAway && p.position.distanceTo(plate.at) < 30).length;
      const isEmpty = plate.finished.size >= Math.min(2, 1 + guests) && plate.finished.has(partners.myId);
      const bites = Math.max(plate.finished.size, plate.eaters.size * 0.5) / 2;
      plate.object.scale.setScalar(1 - 0.12 * bites);
      if (plate !== this.eating?.plate && (isEmpty || plate.finished.size >= 2 || plate.age > KEEPS_S)) this.clear(plate);
    }

    const { eating } = this;
    if (eating) {
      eating.age += dt;
      eating.untilBite -= dt;
      if (eating.untilBite < 0) {
        eating.untilBite = BITE_EVERY_S * (0.8 + Math.random() * 0.5);
        sound.crackle(0.12, 900 + Math.random() * 900);
      }
      const isLeaving = Math.hypot(steering.x, steering.z) > 0.3 || steering.isJumping || me.seat !== eating.hold;
      if (eating.age > EAT_S || (isLeaving && eating.age > 0.6)) this.finishEating();
    }
    return this.effects.update(frame);
  }

  onGone(id: string) {
    this.effects.forget(id);
  }

  dispose() {
    this.effects.dispose();
    this.plates.forEach(({ object }) => freeObject(object));
    this.patches.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}

/** How far the nose of a bowed head is from the middle of the body, in metres. */
const REACH_OF_NOSE = { cat: 0.63, dog: 0.86 };
const lower = (text: string) => text[0].toLowerCase() + text.slice(1);

function darken(geometry: THREE.BufferGeometry) {
  const color = geometry.getAttribute("color");
  for (let i = 0; i < color.count; i++) color.setXYZ(i, color.getX(i) * 0.55, color.getY(i) * 0.48, color.getZ(i) * 0.45);
}
