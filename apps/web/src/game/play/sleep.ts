// Beds, tents and hammocks: sleeping, dreaming, and waking up in the morning.

import * as THREE from "three";
import type { Partner } from "../net/partners";
import { BASKET, BEDS, bedSlot, isBedtime, untilMorning, withinDay, type Bed } from "../rules/camps";
import { timeOfDay } from "../rules/clock";
import { dayOf } from "../rules/daily";
import { dreamAt } from "../rules/fireside";
import { groundHeight } from "../rules/terrain";
import type { Seat, Steering } from "../walker";
import { Builder, makeBuildingMaterials } from "../world/builder";
import { HAMMOCK, TENT, TENT_COLORS, buildHammockCloth, buildHammockPosts, buildTent, hangAt } from "./camp-shapes";
import { freeObject } from "./campfire";
import { basketSpot } from "./home";
import type { Offer } from "./quests";
import type { Frame, Part, Stage } from "./stage";

const REACH = { tent: 2.8, hammock: 2.1, basket: 1.8 };
const ALL_ASLEEP_S = 2.5; // so that nobody is surprised by the morning
const PASSING_S = 6;
const STILL_THERE_S = 4; // how often a sleeper says so, for whoever comes late
const CLOCK = "clock"; // the record of how far ahead the island's time is

/** A place to lie down, with the height of what you lie on. */
interface Place extends Pick<Bed, "id" | "kind" | "name" | "x" | "z" | "turn"> {
  y: number;
}

export class Sleep implements Part {
  private readonly materials = makeBuildingMaterials();
  private readonly objects: THREE.Object3D[] = [];
  private readonly cloths = new Map<string, THREE.Object3D>();
  private readonly beds: Place[];
  private readonly zzz: Zzz;
  private asleep: { place: Place; slot: number; hold: Seat; since: number } | null = null;
  /** When each of the others last said that they sleep, in seconds. */
  private readonly sleepers = new Map<string, number>();
  private allFor = 0;
  private toldAt = 0;
  private passing: { from: number; by: number; age: number } | null = null;
  private seconds = 0;

  constructor(private readonly stage: Stage) {
    const { scene, island, partners, shared, clock } = stage;
    this.materials.glow.emissiveIntensity = 0.9;
    this.beds = BEDS.map((bed) => {
      const y = groundHeight(bed.x, bed.z);
      this.build(bed, y, island.solids);
      return { ...bed, y: y + (bed.kind === "tent" ? 0.16 : hangAt(0.48) + 0.02) };
    });
    this.zzz = new Zzz(scene);
    clock.ahead = withinDay(shared.read("state", CLOCK)?.n ?? 0);
    shared.watch(() => this.readClock());
    partners.on("play", (partner, { part, what }) => {
      if (part !== "sleep") return;
      if (what === "in") {
        if (!this.isSleeping(partner) && !this.asleep) stage.quests.toast("😴", `${partner.name} is going to sleep`);
        this.sleepers.set(partner.id, this.seconds);
      } else if (what === "out") this.sleepers.delete(partner.id);
    });
  }

  private build(bed: Bed, y: number, solids: Stage["island"]["solids"]) {
    const add = (build: (b: Builder) => void, at: number) => {
      const b = new Builder(solids);
      // Turned here and not afterwards, so that its walls are where they look
      b.at(bed.x, at, bed.z, bed.turn, () => build(b));
      const object = b.finish(this.materials);
      this.stage.scene.add(object);
      this.objects.push(object);
      return object;
    };
    if (bed.kind === "tent") return void add((b) => buildTent(b, TENT_COLORS[bed.id]), y);
    add(buildHammockPosts, y);
    const b = new Builder(solids);
    buildHammockCloth(b);
    const cloth = b.finish(this.materials);
    cloth.position.set(bed.x, y + HAMMOCK.high, bed.z);
    cloth.rotation.set(0, bed.turn, 0, "YXZ");
    this.stage.scene.add(cloth);
    this.objects.push(cloth);
    this.cloths.set(bed.id, cloth);
  }

  // ── lying down and getting up ─────────────────────────────────────────────
  private isSleeping(partner: Partner): boolean {
    const told = this.sleepers.get(partner.id);
    return partner.isAway || (told !== undefined && this.seconds - told < STILL_THERE_S * 3 && partner.motion.pose === "nap");
  }

  private get places(): Place[] {
    const basket = basketSpot(this.stage.shared);
    return basket ? [...this.beds, { ...BASKET, ...basket }] : this.beds;
  }

  offers(): Offer[] {
    const { me, screen } = this.stage;
    if (this.asleep) return [{ distance: 60, action: "Get up", use: () => this.getUp() }];
    if (me.seat || me.isSwimming || me.isDiving || screen.read().placing) return [];
    let best: Offer | null = null;
    for (const place of this.places) {
      if (Math.abs(place.y - me.position.y) > 1.2) continue;
      const distance = Math.hypot(place.x - me.position.x, place.z - me.position.z);
      if (distance < REACH[place.kind] && (!best || distance < best.distance)) best = { distance: distance * 0.6, action: `Curl up in the ${place.name}`, use: () => this.lieDown(place) };
    }
    return best ? [best] : [];
  }

  private lieDown(place: Place) {
    const { me, partners, sound, view } = this.stage;
    const gap = (slot: number, at: THREE.Vector3) => Math.hypot(bedSlot(place, slot).x - at.x, bedSlot(place, slot).z - at.z);
    const isTaken = (slot: number) => [...partners.all.values()].some((p) => p.hasArrived && p.motion.pose === "nap" && gap(slot, p.position) < 0.35 && Math.abs(p.position.y - place.y) < 1);
    const nearer = gap(0, me.position) < gap(1, me.position) ? 0 : 1;
    const slot = isTaken(nearer) ? 1 - nearer : nearer;
    const { x, z, heading } = bedSlot(place, slot);
    const hold: Seat = { x, y: place.y, z, heading, pose: "nap", roll: 0 };
    this.asleep = { place, slot, hold, since: this.seconds };
    me.seat = hold;
    this.allFor = 0;
    this.tell("in");
    sound.play("letter", 0.75);
    // Look in from the front, and through the opening of a tent
    const isTent = place.kind === "tent";
    view.yaw = place.turn + Math.PI + (isTent ? 0.06 : 0.45);
    view.pitch = isTent ? 0.12 : Math.max(view.pitch, 0.3);
    view.distance = Math.min(view.distance, 4);
  }

  private getUp(isMorning = false) {
    const { me, screen } = this.stage;
    if (!this.asleep) return;
    const { hold, place } = this.asleep;
    this.asleep = null;
    this.tell("out");
    screen.show({ dream: null });
    if (me.seat !== hold) return;
    me.seat = null;
    // Out in front, not through the cloth of a tent
    const out = place.kind === "tent" ? TENT.depth / 2 + 0.6 : place.kind === "hammock" ? 0.95 : 0;
    if (out) me.placeAt(place.x + Math.sin(place.turn) * out + (hold.x - place.x), place.z + Math.cos(place.turn) * out + (hold.z - place.z));
    if (isMorning) me.takePose("stretch");
    else me.motion.pose = "stand";
  }

  private tell(what: "in" | "out") {
    this.toldAt = this.seconds;
    this.stage.partners.send({ type: "play", part: "sleep", what, n: [] });
  }

  onGone(id: string) {
    this.sleepers.delete(id);
  }

  // ── the night ─────────────────────────────────────────────────────────────
  private get time(): number {
    return timeOfDay(Date.now() + this.stage.clock.ahead);
  }

  /** The time has been moved on, here or on the other device: let it run there. */
  private readClock() {
    const wanted = withinDay(this.stage.shared.read("state", CLOCK)?.n ?? 0);
    const from = this.stage.clock.ahead;
    const goal = this.passing ? withinDay(this.passing.from + this.passing.by) : withinDay(from);
    if (Math.abs(wanted - goal) < 1) return;
    // Who has only just arrived finds the time as it is, and doesn't watch the night go by
    if (!this.asleep) {
      this.passing = null;
      this.stage.clock.ahead = wanted;
      return;
    }
    this.passing = { from, by: withinDay(wanted - from), age: 0 };
  }

  private sleepOn(dt: number) {
    const { partners, shared, clock } = this.stage;
    const others = [...partners.all.values()].filter((p) => p.hasArrived);
    this.allFor = others.every((p) => this.isSleeping(p)) ? this.allFor + dt : 0;
    if (this.allFor < ALL_ASLEEP_S || this.passing || !isBedtime(this.time)) return;
    // Whoever has the first ID moves the clock for everybody
    if (others.some((p) => !p.isAway && p.id < partners.myId)) return;
    const by = untilMorning(Date.now() + clock.ahead);
    if (by > 0) shared.change("state", CLOCK, { n: Math.round(withinDay(clock.ahead + by)), text: "" });
  }

  private wakeUp() {
    const { quests, sound, me } = this.stage;
    if (!this.asleep) return;
    const mark = `slept-${dayOf(new Date())}`;
    const isFirst = !quests.has(mark);
    this.getUp(true);
    sound.play("birds");
    quests.sparkles.burst(me.position.x, me.position.y + 1, me.position.z, ["#ffe08a", "#ffffff", "#ffd0dc"], 30, 2.6, 1.3);
    quests.toast("🌅", `Good morning!${isFirst ? " You slept like stones  +5 ❤" : ""}`);
    quests.add(mark);
  }

  update({ dt, seconds, steering }: Frame): Steering | void {
    const { me, screen, partners, clock } = this.stage;
    this.seconds = seconds;
    this.cloths.forEach((cloth, id) => { cloth.rotation.x = swingOf(id, seconds); });
    const { passing } = this;
    if (passing) {
      passing.age += dt;
      const t = Math.min(1, passing.age / PASSING_S);
      clock.ahead = passing.from + passing.by * t * t * (3 - 2 * t);
      if (t === 1) {
        clock.ahead = withinDay(clock.ahead);
        this.passing = null;
        this.wakeUp();
      }
    }
    const nappers = [...partners.all.values()].filter((p) => p.hasArrived && !p.isAway && p.motion.pose === "nap" && p.position.distanceTo(me.position) < 40);
    this.zzz.update(seconds, [...(this.asleep ? [me] : []), ...nappers]);
    if (!this.asleep) return;
    const { hold, place, slot, since } = this.asleep;
    if ((!passing && (Math.hypot(steering.x, steering.z) > 0.3 || steering.isJumping)) || me.seat !== hold) return this.getUp();
    if (seconds - this.toldAt > STILL_THERE_S) this.tell("in");
    // Both chose the same side: one of you rolls over
    const twin = nappers.find((p) => Math.hypot(p.position.x - hold.x, p.position.z - hold.z) < 0.25);
    if (twin && partners.myId > twin.id) {
      Object.assign(hold, bedSlot(place, 1 - slot));
      this.asleep.slot = 1 - slot;
    }
    if (place.kind === "hammock") {
      const swing = swingOf(place.id, seconds);
      const home = bedSlot(place, this.asleep.slot);
      const out = -Math.sin(swing) * (HAMMOCK.high - HAMMOCK.low);
      Object.assign(hold, { x: home.x + Math.sin(place.turn) * out, z: home.z + Math.cos(place.turn) * out, pitch: -swing });
    }
    this.sleepOn(dt);
    const isNight = isBedtime(this.time) || Boolean(passing);
    const isTogether = nappers.some((p) => p.position.distanceTo(me.position) < 1.4);
    const awake = [...partners.all.values()].find((p) => p.hasArrived && !this.isSleeping(p));
    const words = passing ? "The night goes by…"
      : isNight && awake && Math.floor(Date.now() / 9000) % 3 === 0 ? `The morning comes when ${awake.name} sleeps, too.`
        : dreamAt(Date.now(), seconds - since, isNight, isTogether);
    if (screen.read().dream !== words) screen.show({ dream: words });
  }

  dispose() {
    this.objects.forEach(freeObject);
    this.zzz.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}

/** The wind rocks a hammock, very gently. */
const swingOf = (id: string, seconds: number) => 0.075 * Math.sin(seconds * 1.05 + id.length);

/** Little letters that rise from whoever sleeps. */
class Zzz {
  private readonly sprites: THREE.Sprite[];
  private readonly map: THREE.CanvasTexture;

  constructor(scene: THREE.Scene) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const g = canvas.getContext("2d")!;
    g.font = "bold 52px Georgia, serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = 7;
    g.strokeStyle = "rgba(30,34,70,0.55)";
    g.fillStyle = "#ffffff";
    g.strokeText("z", 32, 30);
    g.fillText("z", 32, 30);
    this.map = new THREE.CanvasTexture(canvas);
    this.sprites = Array.from({ length: 6 }, () => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.map, transparent: true, depthWrite: false, fog: false }));
      sprite.renderOrder = 6;
      sprite.visible = false;
      scene.add(sprite);
      return sprite;
    });
  }

  update(seconds: number, sleepers: { position: THREE.Vector3; size: number; heading: number }[]) {
    this.sprites.forEach((sprite, i) => {
      const who = sleepers[i % 2];
      sprite.visible = Boolean(who);
      if (!who) return;
      const life = (seconds * 0.24 + Math.floor(i / 2) / 3 + (i % 2) * 0.15) % 1;
      sprite.position.set(who.position.x + Math.sin(life * 5 + i) * 0.12 + life * 0.3, who.position.y + (0.42 + life * 0.95) * who.size, who.position.z + Math.sin(life * 4) * 0.08);
      sprite.scale.setScalar(0.13 + life * 0.2);
      sprite.material.opacity = Math.sin(Math.PI * life) * 0.95;
    });
  }

  dispose() {
    this.sprites.forEach((sprite) => { sprite.removeFromParent(); sprite.material.dispose(); });
    this.map.dispose();
  }
}
