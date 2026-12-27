// The hot-air balloon: a slow ride for two over both islands, at sunset. Where a balloon is
// follows from its pad and the time since it left (rules/flight.ts), so nobody has to steer it,
// and everybody aboard is drawn where their basket is.

import * as THREE from "three";
import type { Partner } from "../net/partners";
import { dayOf } from "../rules/daily";
import { PADS, dateMark } from "../rules/date";
import { PAD_HEADINGS, flightAt, flightSeconds, headingAt, moodAt, otherPad, remarkBetween } from "../rules/flight";
import { box, type Solid } from "../rules/solids";
import { groundHeight } from "../rules/terrain";
import { STAY, type Seat, type Steering } from "../walker";
import { makeBuildingMaterials } from "../world/builder";
import { BASKET, BalloonKit, BalloonShape, FLOOR, PLACES } from "./balloon-shape";
import type { Offer } from "./quests";
import type { Frame, Part, Stage } from "./stage";

const REACH = 3.2;
const CLEAR_OF_PAD = 25; // so near a pad, the flying balloon stands for the one that is moored
const TELL_S = 4;
const SAME_FLIGHT_S = 9; // left the same pad within this time: the same balloon
const BURN_S = 1.3;
const LIFT = 5.5;
const PETALS = ["#ff9fb4", "#ffd0dc", "#fff0f3", "#f7738f"];

/** A balloon in the air. Its age is the real time since it left. */
interface Flight {
  pad: number;
  leftAt: number;
  shape: BalloonShape;
  /** Extra height from the burner, and how fast that changes. */
  lift: number;
  rising: number;
  burning: number;
}

/** Somebody in a basket. Without a flight it is still moored. */
interface Rider {
  pad: number;
  place: number;
  flight: Flight | null;
}

export class Balloon implements Part {
  private readonly materials = makeBuildingMaterials();
  private readonly kit = new BalloonKit(this.materials);
  private readonly moored: { shape: BalloonShape; solid: Solid; isSolid: boolean }[];
  private readonly flights: Flight[] = [];
  private mine: Rider | null = null;
  private readonly riders = new Map<string, Rider>();
  private untilTold = 0;
  private untilPetals = 0;
  private remarkedAt = 0;
  private readonly spot = new THREE.Vector3();

  constructor(private readonly stage: Stage) {
    const { scene, partners } = stage;
    this.moored = PADS.map(({ x, z }, pad) => {
      const y = groundHeight(x, z);
      const shape = new BalloonShape(scene, this.kit);
      shape.object.position.set(x, y, z);
      return { shape, solid: box(x, z, BASKET.wide, BASKET.wide, y - 0.5, y + BASKET.high, PAD_HEADINGS[pad]), isSolid: false };
    });
    partners.on("play", (partner, { part, what, n }) => { if (part === "balloon") this.hear(partner, what, n); });
    partners.afterMoving(() => this.seatOthers());
  }

  // ── what the others tell ──────────────────────────────────────────────────
  private tell(what: string, n: number[] = []) {
    this.stage.partners.send({ type: "play", part: "balloon", what, n });
  }

  private tellMine() {
    const { mine } = this;
    this.untilTold = TELL_S;
    if (mine) this.tell("aboard", [mine.pad, mine.place, mine.flight ? Math.round(this.ageOf(mine.flight) * 1000) : -1]);
  }

  private hear(partner: Partner, what: string, n: number[]) {
    const known = this.riders.get(partner.id);
    if (what === "aboard") {
      const [pad, place, age] = n;
      if (!PADS[pad] || !PLACES[place] || !Number.isFinite(age)) return;
      const isNew = !known;
      const flight = age < 0 ? null : this.flightOf(pad, age / 1000);
      if (age >= 0 && !flight) return void this.riders.delete(partner.id); // landed in the meantime
      this.riders.set(partner.id, { pad, place, flight });
      const { mine } = this;
      if (!mine || mine.pad !== pad || mine.flight !== flight) return;
      if (isNew && !flight) {
        this.stage.quests.toast("🎈", `${partner.name} has climbed in!`);
        this.tellMine();
      }
      // Both chose the same place at once: one moves over, the same one on both devices
      if (mine.place === place && partner.id < this.stage.partners.myId) {
        mine.place = this.freePlace(pad, flight);
        this.tellMine();
      }
    }
    if (what === "out") this.riders.delete(partner.id);
    if (what === "go" && known && !known.flight) {
      // Everybody in that basket leaves with it
      const flight = this.flightOf(known.pad, Math.max(0, (n[0] ?? 0) / 1000));
      if (!flight) return;
      if (this.mine?.pad === known.pad && !this.mine.flight) this.leave(flight);
      this.riders.forEach((rider) => { if (rider.pad === known.pad && !rider.flight) rider.flight = flight; });
    }
    if (what === "burn" && known?.flight) this.burn(known.flight);
    if (what === "petals" && known?.flight) this.rain(known.flight);
  }

  onGone(id: string) {
    this.riders.delete(id);
  }

  // ── getting in and out ────────────────────────────────────────────────────
  private ageOf(flight: Flight): number {
    return performance.now() / 1000 - flight.leftAt;
  }

  /** The balloon that left this pad so long ago. Null if that one has landed. */
  private flightOf(pad: number, age: number): Flight | null {
    if (age > flightSeconds(pad)) return null;
    const leftAt = performance.now() / 1000 - age;
    const known = this.flights.find((flight) => flight.pad === pad && Math.abs(flight.leftAt - leftAt) < SAME_FLIGHT_S);
    if (known) return known;
    const flight: Flight = { pad, leftAt, shape: new BalloonShape(this.stage.scene, this.kit), lift: 0, rising: 0, burning: 0 };
    this.flights.push(flight);
    this.move(flight);
    return flight;
  }

  private freePlace(pad: number, flight: Flight | null): number {
    const taken = new Set([...this.riders.values()].filter((rider) => rider.pad === pad && rider.flight === flight).map(({ place }) => place));
    return Math.max(0, PLACES.findIndex((_, i) => !taken.has(i)));
  }

  private crewAt(pad: number): Partner | null {
    const id = [...this.riders].find(([, rider]) => rider.pad === pad && !rider.flight)?.[0];
    return (id && this.stage.partners.all.get(id)) || null;
  }

  offers(): Offer[] {
    const { me, screen } = this.stage;
    const { mine } = this;
    if (mine?.flight) return [{ distance: -4, action: "Fire the burner", use: () => this.fire() }];
    if (mine) return [{ distance: -4, action: "Cast off!", use: () => this.castOff() }];
    if (me.seat || me.isSwimming || screen.read().pair) return [];
    return PADS.flatMap(({ x, z }, pad) => {
      const { shape } = this.moored[pad];
      const distance = Math.hypot(me.position.x - x, me.position.z - z);
      if (!shape.isShown || distance > REACH || Math.abs(me.position.y - shape.object.position.y) > 2) return [];
      const waiting = this.crewAt(pad);
      return [{ distance: distance * 0.5, action: waiting ? `Climb in with ${waiting.name}` : "Climb into the balloon", use: () => this.climbIn(pad) }];
    });
  }

  private climbIn(pad: number) {
    const { quests, sound, partners, me, view } = this.stage;
    const place = this.freePlace(pad, null);
    if (this.riders.size && [...this.riders.values()].filter((rider) => rider.pad === pad && !rider.flight).length >= PLACES.length) return quests.toast("🎈", "The basket is full");
    this.mine = { pad, place, flight: null };
    me.motion.pose = "stand";
    // Look the same way as the two of you
    view.yaw = PAD_HEADINGS[pad];
    view.pitch = Math.max(0.12, Math.min(0.3, view.pitch));
    sound.play("wake");
    if (!this.crewAt(pad)) quests.toast("🎈", partners.all.size ? "Wait for your partner, or cast off" : "Hold on to your hat, and cast off when you like");
    this.tellMine();
  }

  private getOut() {
    const { mine } = this;
    if (!mine) return;
    this.mine = null;
    this.tell("out");
    this.stepDown(mine.pad, mine.place);
  }

  /** Next to the basket, on the side where you stood. */
  private stepDown(pad: number, place: number) {
    const { me, view, clock } = this.stage;
    const { x, z } = PADS[pad];
    const down = BASKET.wide / 2 + 0.75;
    this.spot.set(Math.sign(PLACES[place].x) * 0.6, 0, Math.sign(PLACES[place].z) * down).applyAxisAngle(THREE.Object3D.DEFAULT_UP, PAD_HEADINGS[pad]);
    me.seat = null;
    me.placeAt(x + this.spot.x, z + this.spot.z);
    // Look back at the balloon; the basket would be in the way from the other side
    view.yaw = Math.atan2(-this.spot.x, -this.spot.z);
    view.ride = null;
    clock.mood = null;
  }

  // ── in the air ────────────────────────────────────────────────────────────
  private castOff() {
    const { mine } = this;
    if (!mine || mine.flight) return;
    const flight = this.flightOf(mine.pad, 0);
    if (!flight) return;
    this.tell("go", [0]);
    this.riders.forEach((rider) => { if (rider.pad === mine.pad && !rider.flight) rider.flight = flight; });
    this.leave(flight);
  }

  private leave(flight: Flight) {
    this.mine!.flight = flight;
    this.remarkedAt = this.ageOf(flight);
    this.stage.sound.play("letter");
    this.stage.quests.toast("🌸", "Jump, and petals rain down on the world");
    this.burn(flight);
    this.tellMine();
  }

  private fire() {
    const flight = this.mine?.flight;
    if (!flight) return;
    this.tell("burn");
    this.burn(flight);
  }

  private burn(flight: Flight) {
    flight.burning = BURN_S;
    const near = this.mine?.flight === flight ? 1 : Math.max(0, 1 - flight.shape.object.position.distanceTo(this.stage.me.position) / 60);
    if (near > 0.1) this.stage.sound.roar(BURN_S * 1.2);
  }

  private rain(flight: Flight) {
    const { x, y, z } = flight.shape.object.position;
    const { sparkles } = this.stage.quests;
    for (let i = 0; i < 4; i++) sparkles.burst(x + Math.cos(i * 1.6) * 1.5, y + 0.5, z + Math.sin(i * 1.6) * 1.5, PETALS, 10, 1.7, 3.4);
  }

  /** Puts a flight where it is by now. */
  private move(flight: Flight) {
    const age = this.ageOf(flight), seconds = flightSeconds(flight.pad);
    const { object } = flight.shape;
    const { x, y, z } = flightAt(flight.pad, age);
    // Near the ground the burner has no say, or the basket would miss its pad
    const freely = Math.max(0, Math.min(1, (age - 12) / 10, (seconds - 26 - age) / 14));
    object.position.set(x, y + flight.lift * freely, z);
    const sway = Math.min(1, age / 12, Math.max(0.15, (seconds - age) / 12));
    object.rotation.set(0.022 * Math.sin(age * 0.52) * sway, headingAt(flight.pad, age), 0.026 * Math.sin(age * 0.41 + 1) * sway);
    object.updateMatrixWorld();
  }

  private seatAt(shape: BalloonShape, place: number): Seat {
    const { x, z, turn } = PLACES[place];
    const { object } = shape;
    this.spot.set(x, FLOOR, z).applyMatrix4(object.matrixWorld);
    // Front paws up on the rim, to look down
    return { x: this.spot.x, y: this.spot.y, z: this.spot.z, heading: object.rotation.y + turn, pose: "stand", pitch: 0.5, roll: 0, speed: 0 };
  }

  private shapeOf({ pad, flight }: Rider): BalloonShape {
    return flight ? flight.shape : this.moored[pad].shape;
  }

  private seatOthers() {
    const { partners } = this.stage;
    this.riders.forEach((rider, id) => partners.all.get(id)?.ride(this.seatAt(this.shapeOf(rider), rider.place)));
  }

  private land(flight: Flight) {
    const { quests, sound } = this.stage;
    const mine = this.mine?.flight === flight ? this.mine : null;
    const crew = [...this.riders].filter(([, rider]) => rider.flight === flight).map(([id]) => id);
    crew.forEach((id) => this.riders.delete(id));
    if (!mine) return;
    this.mine = null;
    this.tell("out");
    const pad = otherPad(flight.pad);
    this.stepDown(pad, mine.place);
    sound.play("level");
    const { x, z } = PADS[pad];
    quests.sparkles.burst(x, groundHeight(x, z) + 2, z, [...PETALS, "#ffd76a"], 50, 3.6, 1.6);
    const isFirst = !quests.has("date-flown");
    quests.toast("🎈", `Welcome to ${PADS[pad].name}!${isFirst ? "  Your very first flight  +5 ❤" : ""}`);
    quests.add("date-flown");
    if (!crew.length) return;
    const mark = dateMark(dayOf(new Date()), "balloon");
    if (!quests.has(mark)) quests.toast("💞", "You've seen the whole world together  +5 ❤");
    quests.add(mark);
  }

  // ── every frame ───────────────────────────────────────────────────────────
  update({ dt, seconds, dark, steering }: Frame): Steering | void {
    const { me, view, clock, island, quests } = this.stage;
    this.materials.glow.emissiveIntensity = 0.15 + 1.1 * dark;
    for (const flight of [...this.flights]) {
      flight.burning -= dt;
      const isBurning = flight.burning > 0;
      // The burner lifts it a few metres, and it sinks back slowly
      flight.rising += ((isBurning ? 3 : -0.55 * Math.min(1, flight.lift)) - flight.rising) * (1 - Math.exp(-0.8 * dt));
      flight.lift = Math.max(0, Math.min(LIFT * 2, flight.lift + flight.rising * dt));
      this.move(flight);
      flight.shape.update(dt, seconds, isBurning ? 1 : 0, dark);
      if (this.ageOf(flight) < flightSeconds(flight.pad)) continue;
      this.land(flight);
      flight.shape.dispose();
      this.flights.splice(this.flights.indexOf(flight), 1);
    }
    this.moored.forEach((spot, pad) => {
      const { shape, solid } = spot;
      const isHidden = this.flights.some((flight) => flight.shape.object.position.distanceTo(shape.object.position) < CLEAR_OF_PAD);
      if (isHidden) shape.hide();
      else shape.show();
      const { rotation } = shape.object;
      rotation.set(0.008 * Math.sin(seconds * 0.7 + pad), PAD_HEADINGS[pad], 0.01 * Math.sin(seconds * 0.55 + pad * 2));
      shape.object.updateMatrixWorld();
      if (!isHidden) shape.update(dt, seconds, 0, dark);
      // Something to bump into, but not for whoever is inside
      const isSolid = !isHidden && this.mine?.pad !== pad;
      if (isSolid === spot.isSolid) return;
      spot.isSolid = isSolid;
      if (isSolid) island.solids.add(solid);
      else island.solids.remove(solid);
    });

    const { mine } = this;
    if (!mine) return;
    this.untilTold -= dt;
    if (this.untilTold < 0) this.tellMine();
    const { flight } = mine;
    if (!flight && (Math.hypot(steering.x, steering.z) > 0.3 || steering.isJumping)) return this.getOut();
    if (flight) {
      const age = this.ageOf(flight);
      clock.mood = moodAt(age / flightSeconds(flight.pad));
      const remark = remarkBetween(flight.pad, this.remarkedAt, age);
      this.remarkedAt = age;
      if (remark) quests.toast(remark.icon, remark.text);
      this.untilPetals -= dt;
      if (steering.isJumping && this.untilPetals < 0) {
        this.untilPetals = 0.8;
        this.tell("petals");
        this.rain(flight);
      }
    }
    me.seat = this.seatAt(this.shapeOf(mine), mine.place);
    // From farther away as it leaves and lands, so that you see all of it
    const age = flight ? this.ageOf(flight) : 0, left = flight ? flightSeconds(flight.pad) - age : 0;
    const wide = flight ? Math.max(0, Math.min(1, age / 3, (17 - age) / 9), Math.min(1, (13 - left) / 8)) : 0;
    view.ride = { heading: this.shapeOf(mine).object.rotation.y, speed: 0, metres: 8 + 10 * wide * wide * (3 - 2 * wide) };
    return STAY;
  }

  dispose() {
    const { island } = this.stage;
    this.moored.forEach(({ shape, solid, isSolid }) => {
      if (isSolid) island.solids.remove(solid);
      shape.dispose();
    });
    this.flights.forEach(({ shape }) => shape.dispose());
    this.kit.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}
