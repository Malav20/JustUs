// Fires to light, and to sit around together.

import * as THREE from "three";
import type { Partner } from "../net/partners";
import { FIRES, FIRE_MS, LOW_MS, MORE_MS, WOOD_FOR_FIRE, findFire, seatsOf, type FirePlace, type FireSeat } from "../rules/camps";
import { questionAt } from "../rules/fireside";
import { groundHeight } from "../rules/terrain";
import type { Steering } from "../walker";
import { Builder, makeBuildingMaterials } from "../world/builder";
import { buildPot, buildRing, buildWoodpile } from "./camp-shapes";
import { FlameKit, Flames } from "./flames";
import { countOf, store } from "./pantry";
import type { Offer } from "./quests";
import type { Frame, Part, Stage } from "./stage";

const SEEN_FROM = 110;
const HEARD_FROM = 17;
const TOPIC = "fire-talk"; // the record with the number of the question
const LEAN = 0.17;

interface Burner {
  place: FirePlace;
  y: number;
  wood: THREE.Object3D;
  pot: THREE.Object3D;
  flames: Flames | null;
  /** Until when somebody cooks here, in seconds. */
  potUntil: number;
}

export class Campfire implements Part {
  private readonly kit = new FlameKit();
  private readonly materials = makeBuildingMaterials();
  private readonly camp: THREE.Object3D;
  private readonly burners: Burner[];
  /** One light for all: at the nearest fire, or round somebody who glows. */
  private readonly light = new THREE.PointLight("#ffa65c", 0, 18, 1.35);
  private seat: { fire: FirePlace; seat: FireSeat; hold: NonNullable<Stage["me"]["seat"]> } | null = null;
  private seconds = 0;
  private untilHeart = 0;
  private untilTune = 6;
  private wasTogether = false;

  constructor(private readonly stage: Stage) {
    const { scene, island, partners, quests } = stage;
    this.materials.glow.emissive.set("#ff6a1e");
    this.materials.glow.emissiveIntensity = 1.6;
    const home = findFire("home")!;
    const [hx, hy, hz] = [home.x, groundHeight(home.x, home.z), home.z];
    const ring = new Builder(island.solids);
    ring.at(hx, hy, hz, 0, () => buildRing(ring, home.logs, home.distance, (dx, dz) => groundHeight(hx + dx, hz + dz) - hy));
    this.camp = ring.finish(this.materials);
    scene.add(this.camp, this.light);
    this.burners = FIRES.map((place) => {
      const y = groundHeight(place.x, place.z) + 0.03;
      const make = (build: (b: Builder) => void) => {
        const b = new Builder(island.solids);
        build(b);
        const object = b.finish(this.materials);
        object.position.set(place.x, y, place.z);
        object.visible = false;
        scene.add(object);
        return object;
      };
      return { place, y, wood: make(buildWoodpile), pot: make(buildPot), flames: null, potUntil: 0 };
    });
    partners.on("play", (partner, { part, what, n }) => {
      if (part === "meal" && what === "cook" && FIRES[n[0]]) this.showPot(FIRES[n[0]].id);
      if (part !== "fire") return;
      if (what === "lit" && FIRES[n[0]]) quests.toast("🔥", `${partner.name} has lit a fire at ${FIRES[n[0]].name}. Come and sit!`);
      if (what === "wood") quests.toast("🪵", `${partner.name} put more wood on the fire`);
    });
  }

  // ── burning ───────────────────────────────────────────────────────────────
  private endOf(fire: FirePlace): number {
    return this.stage.shared.read("state", `fire-${fire.id}`)?.n ?? 0;
  }

  /** The one on the beach never goes out again once the story has lit it. */
  private isEternal(fire: FirePlace): boolean {
    return fire.id === "beach" && this.stage.island.awake.fire;
  }

  isBurning(fire: FirePlace): boolean {
    return this.isEternal(fire) || this.endOf(fire) > Date.now();
  }

  /** Hangs the pot over a fire while something cooks there. */
  showPot(id: string, seconds = 9) {
    const burner = this.burners.find(({ place }) => place.id === id);
    if (burner) burner.potUntil = this.seconds + seconds;
  }

  private kindle(fire: FirePlace) {
    const { shared, quests, sound, partners } = this.stage;
    store(shared, "wood", -WOOD_FOR_FIRE);
    shared.change("state", `fire-${fire.id}`, { n: Date.now() + FIRE_MS, text: "" });
    partners.send({ type: "play", part: "fire", what: "lit", n: [FIRES.indexOf(fire)] });
    quests.sparkles.burst(fire.x, groundHeight(fire.x, fire.z) + 0.6, fire.z, ["#ffb347", "#ff6a1e", "#fff3b0"], 60, 3.4, 1.4);
    sound.play("wake");
    quests.toast("🔥", quests.has("lit-first") ? "The fire is burning. Sit down and get warm" : "Your first fire! Sit down and get warm  +4 ❤");
    quests.add("lit-first");
  }

  private addWood(fire: FirePlace) {
    const { shared, quests, sound, partners } = this.stage;
    store(shared, "wood", -1);
    shared.change("state", `fire-${fire.id}`, { n: this.endOf(fire) + MORE_MS, text: "" });
    partners.send({ type: "play", part: "fire", what: "wood", n: [] });
    quests.sparkles.burst(fire.x, groundHeight(fire.x, fire.z) + 0.6, fire.z, ["#ffb347", "#fff3b0"], 24, 2.6, 1.2);
    sound.crackle(0.3);
  }

  // ── sitting ───────────────────────────────────────────────────────────────
  /** Who else sits at this fire. Seen from where they are, so it is right for late guests, too. */
  private companions(fire: FirePlace): { partner: Partner; seat: FireSeat }[] {
    const seats = seatsOf(fire);
    return [...this.stage.partners.all.values()].flatMap((partner) => {
      if (!partner.hasArrived || !["sit", "eat", "nap"].includes(partner.motion.pose)) return [];
      const seat = seats.find((s) => Math.hypot(s.x - partner.position.x, s.z - partner.position.z) < 0.4);
      return seat ? [{ partner, seat }] : [];
    });
  }

  private sit(fire: FirePlace, near: { x: number; z: number } = this.stage.me.position) {
    const { me, island, sound } = this.stage;
    const taken = this.companions(fire).map(({ seat }) => seat);
    const free = seatsOf(fire).filter((s) => !taken.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < 0.5));
    // Next to somebody who already sits there
    const to = taken[0] ?? near;
    const gap = (s: FireSeat) => Math.hypot(s.x - to.x, s.z - to.z);
    const seat = free.reduce((best, s) => (gap(s) < gap(best) ? s : best), free[0]);
    if (!seat) return;
    const y = Math.max(groundHeight(seat.x, seat.z), island.solids.floorAt(seat.x, seat.z, groundHeight(seat.x, seat.z) + 0.4));
    const hold = { x: seat.x, y, z: seat.z, heading: seat.heading, pose: "sit" as const, roll: 0 };
    this.seat = { fire, seat, hold };
    me.seat = hold;
    sound.play("heart");
  }

  /** Off the log. Whoever sits somewhere else by now has already left. */
  private getUp() {
    const { me, screen } = this.stage;
    if (this.seat && me.seat === this.seat.hold) {
      me.seat = null;
      me.motion.pose = "stand";
    }
    this.seat = null;
    if (screen.read().fireside) screen.show({ fireside: null, isCooking: false });
  }

  /** The next question, for both of you. */
  askAnother() {
    const { shared, sound } = this.stage;
    shared.change("state", TOPIC, { n: ((shared.read("state", TOPIC)?.n ?? 0) + 1) % 1e6, text: "" });
    sound.play("talk", 1.2);
  }

  offers(): Offer[] {
    const { me, screen, shared, quests } = this.stage;
    if (screen.read().cooking) return [];
    const wood = countOf(shared.all, "wood");
    if (this.seat) {
      const { fire } = this.seat;
      if (!this.isBurning(fire)) return [this.toLight(fire, 30, wood)];
      const left = this.endOf(fire) - Date.now();
      if (!this.isEternal(fire) && left < LOW_MS && wood > 0) return [{ distance: 29, action: "Put more wood on the fire", use: () => this.addWood(fire) }];
      if (screen.read().fireside?.with) return [{ distance: 30, action: "Another question", use: () => this.askAnother() }];
      return [{ distance: 30, action: "Cook something", use: () => screen.show({ isCooking: true }) }];
    }
    if (me.seat || me.isSwimming || me.isDiving) return [];
    for (const fire of FIRES) {
      const distance = Math.hypot(me.position.x - fire.x, me.position.z - fire.z);
      if (distance > fire.distance + 1.6 || Math.abs(me.position.y - groundHeight(fire.x, fire.z)) > 2) continue;
      if (this.isBurning(fire)) return [{ distance, action: "Sit by the fire", use: () => this.sit(fire) }];
      if (!quests.has("lit-first") || wood >= WOOD_FOR_FIRE || distance < fire.distance) return [this.toLight(fire, distance, wood)];
    }
    return [];
  }

  private toLight(fire: FirePlace, distance: number, wood: number): Offer {
    if (wood >= WOOD_FOR_FIRE) return { distance, action: "Light the fire", use: () => this.kindle(fire) };
    return {
      distance, action: `Driftwood for the fire: ${wood} of ${WOOD_FOR_FIRE}`,
      use: () => this.stage.quests.toast("🪵", "It takes three pieces of driftwood. Look along the shore, and round the camp"),
    };
  }

  // ── every frame ───────────────────────────────────────────────────────────
  update({ dt, seconds, dark, camera, steering }: Frame): Steering | void {
    const { me, sound, screen } = this.stage;
    this.seconds = seconds;
    const { cooking, fireside } = screen.read();
    if (cooking && fireside) this.showPot(fireside.fire, 0.4);
    let nearest: Burner | null = null, near = Infinity;
    for (const burner of this.burners) {
      const { place, y, wood, pot } = burner;
      const isBurning = this.isBurning(place);
      const distance = Math.hypot(camera.x - place.x, camera.z - place.z);
      const isSeen = isBurning && camera.y < 200 && distance < SEEN_FROM;
      const isOurs = isSeen && !this.isEternal(place); // the story draws its own fire on the beach
      wood.visible = isOurs;
      pot.visible = isSeen && burner.potUntil > seconds;
      if (isOurs && !burner.flames) {
        burner.flames = new Flames(this.kit, place.x, y + 0.08, place.z);
        this.stage.scene.add(burner.flames.group);
      } else if (!isOurs && burner.flames) {
        burner.flames.dispose();
        burner.flames = null;
      }
      burner.flames?.update(seconds, Math.min(1, (this.endOf(place) - Date.now()) / LOW_MS), dark);
      const mine = Math.hypot(me.position.x - place.x, me.position.z - place.z);
      if (isBurning && me.position.y < 200 && mine < near) [nearest, near] = [burner, mine];
    }
    this.shine(nearest, near, seconds, dark);
    const loud = nearest ? Math.max(0, 1 - near / HEARD_FROM) ** 1.5 : 0;
    sound.setFire(loud);
    if (loud > 0 && Math.random() < dt * 5 * loud) sound.crackle(0.05 + 0.2 * Math.random() * loud);

    if (!this.seat) return;
    if (Math.hypot(steering.x, steering.z) > 0.3 || steering.isJumping || me.seat !== this.seat.hold) return this.getUp();
    this.warmUp(dt);
  }

  private shine(burner: Burner | null, near: number, seconds: number, dark: number) {
    const { me, screen } = this.stage;
    const flicker = 1 + 0.1 * Math.sin(seconds * 11.3) * Math.sin(seconds * 4.1) + 0.06 * Math.sin(seconds * 23);
    const { light } = this;
    if (burner && near < 45) {
      light.color.set("#ffa65c");
      light.position.set(burner.place.x, burner.y + 0.95, burner.place.z);
      light.intensity = (3 + 15 * dark) * flicker;
    } else if (screen.read().effect?.id === "glow") {
      light.color.set("#ffe3a0");
      light.position.set(me.position.x, me.position.y + 0.9, me.position.z);
      light.intensity = 1 + 13 * dark;
    } else light.intensity = 0;
  }

  /** What happens while you sit there, and more of it with two. */
  private warmUp(dt: number) {
    const { me, screen, shared, quests, sound, partners } = this.stage;
    const { fire, seat, hold } = this.seat!;
    const others = this.companions(fire);
    const close = others.reduce<(typeof others)[number] | null>((best, o) => (!best || Math.hypot(o.seat.x - seat.x, o.seat.z - seat.z) < Math.hypot(best.seat.x - seat.x, best.seat.z - seat.z) ? o : best), null);
    if (close && Math.hypot(close.seat.x - seat.x, close.seat.z - seat.z) < 0.2 && partners.myId > close.partner.id) return this.sit(fire); // both took the same place
    const isAwake = close !== null && !close.partner.isAway && this.isBurning(fire);
    // On one log you lean against each other
    let lean = 0;
    if (close && close.seat.log === seat.log) {
      const toLeft = (close.seat.x - seat.x) * Math.cos(seat.heading) - (close.seat.z - seat.z) * Math.sin(seat.heading);
      lean = toLeft > 0 ? -LEAN : LEAN;
    }
    const roll = hold.roll ?? 0;
    hold.roll = roll + (lean / 0.7 - roll) * (1 - Math.exp(-3 * dt));
    me.motion.lookYaw = 0;

    const number = shared.read("state", TOPIC)?.n ?? 0;
    const now = screen.read().fireside;
    const next = { fire: fire.id, with: isAwake ? close!.partner.name : null, question: isAwake ? questionAt(number) : null };
    if (!now || now.fire !== next.fire || now.with !== next.with || now.question !== next.question) screen.show({ fireside: next });
    if (isAwake && !this.wasTogether) {
      this.untilTune = 3;
      // A new evening starts with a new question. One of you turns the page for both
      const asked = shared.all.get(`state-${TOPIC}`)?.at ?? 0;
      if (partners.myId < close!.partner.id && Date.now() - asked > 60_000) this.askAnother();
      if (!quests.has("lit-together")) quests.toast("💞", "The two of you by the fire. This is what it's for  +4 ❤");
      quests.add("lit-together");
    }
    this.wasTogether = isAwake;
    if (!isAwake) return;
    this.untilHeart -= dt;
    this.untilTune -= dt;
    if (this.untilHeart < 0) {
      this.untilHeart = 3.6;
      const middle = me.position.clone().lerp(close!.partner.position, 0.5);
      quests.sparkles.burst(middle.x, middle.y + 1.05, middle.z, ["#ff7f9f", "#ffd0dc"], 4, 0.7, 1.4);
    }
    if (this.untilTune < 0) {
      this.untilTune = 38 + Math.random() * 20;
      sound.play("fireside", [1, 0.89, 1.12][Math.floor(Math.random() * 3)]);
    }
  }

  dispose() {
    this.stage.sound.setFire(0);
    for (const { wood, pot, flames } of this.burners) {
      flames?.dispose();
      for (const object of [wood, pot]) freeObject(object);
    }
    freeObject(this.camp);
    this.light.removeFromParent();
    this.light.dispose();
    this.kit.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}

/** Takes something out of the scene and frees its shapes. */
export function freeObject(object: THREE.Object3D) {
  object.removeFromParent();
  object.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
}
