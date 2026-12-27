// Sailing between the islands, together in one boat. Whoever steers moves the boat, and tells the
// others; everybody aboard is drawn where the boat is, so nobody slides about in it.

import * as THREE from "three";
import type { Partner } from "../net/partners";
import { BAIL, DOCKS, FULL_SAIL, LEAK_S, SEATS, dockNear, sail, strayed, type Vessel } from "../rules/sailing";
import { groundHeight } from "../rules/terrain";
import { STAY, type Seat, type Steering } from "../walker";
import { DECK, Wake, makeBoat, type BoatShape } from "../world/boat-shape";
import { makeBuildingMaterials } from "../world/builder";
import type { Offer } from "./quests";
import { Moorings, SeaCompany } from "./sea-company";
import type { Frame, Part, Stage } from "./stage";

interface Afloat {
  id: string;
  /** Who steers, or null when it lies at anchor. */
  skipper: string | null;
  /** Counts up whenever somebody else takes the helm. The highest one is right. */
  version: number;
  vessel: Vessel;
  /** The dock where it waits for everybody to get in, or -1. */
  dock: number;
  /** This device tells the others about it. */
  isMine: boolean;
  /** Seconds since the last news of it. */
  heard: number;
  idleFor: number;
  shape: BoatShape;
  wake: Wake;
  lean: number;
  side: number;
  wind: number;
}

const HOP_REACH = 4.7;
const TELL_S = 1;
const LEAVING_S = 1.7;

export class Boat implements Part {
  private readonly materials = makeBuildingMaterials();
  private readonly boats = new Map<string, Afloat>();
  /** Everybody who sits in a boat without steering it. */
  private readonly riders = new Map<string, { boat: string; seat: number }>();
  private aboard: { boat: Afloat; seat: number; from: string } | null = null;
  private readonly moorings: Moorings;
  private readonly company: SeaCompany;
  private untilTold = 0;
  private leaving = 0;
  private hasStrayed = false;
  private wasFull = 0;
  private jumpedAt = -99;
  private now = 0;
  private dark = 0;

  constructor(private readonly stage: Stage) {
    const { partners } = stage;
    this.moorings = new Moorings(stage, this.materials);
    this.company = new SeaCompany(stage, this.materials);
    partners.on("play", (partner, { part, what, n }) => {
      if (part !== "boat") return;
      const [verb, id] = what.split("-");
      if (id) this.hear(partner, verb, id, n);
    });
    partners.afterMoving(() => this.place());
  }

  // ── what the others tell ──────────────────────────────────────────────────
  private send(verb: string, id: string, n: number[] = []) {
    this.stage.partners.send({ type: "play", part: "boat", what: `${verb}-${id}`, n });
  }

  private hear(partner: Partner, verb: string, id: string, n: number[]) {
    let boat = this.boats.get(id);
    if (verb === "hold" || verb === "idle") {
      const [version, x, z, heading, water, speed = 0, dock = -1, sailUp = 0] = n;
      if (n.length < 5 || Math.abs(x) > 400 || Math.abs(z) > 900) return;
      if (boat && (version < boat.version || (version === boat.version && boat.skipper === this.myId && this.myId < partner.id))) return;
      const isNew = !boat;
      boat ??= this.launch(id, { x, z, heading, speed, sail: 0, water });
      const wasMine = this.aboard?.boat === boat && this.aboard.seat === 0;
      Object.assign(boat, { version, skipper: verb === "hold" ? partner.id : null, isMine: false, heard: 0, dock });
      Object.assign(boat.vessel, { water, speed, sail: sailUp });
      this.riders.delete(partner.id);
      if (verb === "idle" || isNew) Object.assign(boat.vessel, { x, z, heading });
      if (wasMine && verb === "hold") this.sit(boat, this.freeSeat(boat)); // somebody else has the helm now
      // Both took a boat from the same dock in the same moment: one is enough
      const mine = this.aboard;
      if (isNew && dock >= 0 && mine?.seat === 0 && mine.boat !== boat && mine.boat.dock === dock && partner.id < this.myId) {
        this.send("gone", mine.boat.id, [-1]);
        this.sit(boat, 1);
        this.sink(mine.boat);
      }
      return;
    }
    if (!boat) return;
    if (verb === "ride") {
      const seat = Math.max(1, Math.min(SEATS.length - 1, Math.round(n[0] ?? 1)));
      const isNew = this.riders.get(partner.id)?.boat !== id;
      this.riders.set(partner.id, { boat: id, seat });
      if (this.aboard?.boat !== boat) return;
      if (isNew) this.stage.quests.toast("⛵", `${partner.name} has hopped aboard!`);
      if (this.aboard.seat === seat && partner.id < this.myId) this.sit(boat, this.freeSeat(boat));
    }
    if (verb === "bail" && this.aboard?.boat === boat) {
      if (this.aboard.seat === 0) boat.vessel.water = Math.max(0, boat.vessel.water - BAIL);
      this.stage.sound.play("splash");
      this.splash(boat, 10);
      this.untilTold = 0;
    }
    if (verb === "leave") {
      this.riders.delete(partner.id);
      if (boat.skipper === partner.id) this.passHelm(boat);
    }
    if (verb === "gone") {
      if (this.aboard?.boat === boat) this.stepOff(n[0] ?? -1, true);
      this.sink(boat);
    }
  }

  onGone(id: string) {
    this.riders.delete(id);
    for (const boat of this.boats.values()) if (boat.skipper === id) this.passHelm(boat);
  }

  /** The one who steered is gone. The next one aboard takes over, on every device the same. */
  private passHelm(boat: Afloat) {
    boat.skipper = null;
    const aboard = [...this.riders].filter(([, rider]) => rider.boat === boat.id).map(([id, { seat }]) => ({ id, seat }));
    if (this.aboard?.boat === boat) aboard.push({ id: this.myId, seat: this.aboard.seat });
    const next = aboard.sort((a, b) => a.seat - b.seat || (a.id < b.id ? -1 : 1))[0];
    if (next?.id === this.myId) {
      this.takeHelm(boat);
      this.stage.quests.toast("🧭", "You have the helm now, captain!");
    } else if (!next) boat.heard = Math.max(boat.heard, 8); // it drifts out of sight
  }

  private get myId(): string {
    return this.stage.partners.myId;
  }

  // ── getting in and out ────────────────────────────────────────────────────
  private launch(id: string, vessel: Vessel): Afloat {
    const boat: Afloat = {
      id, vessel, skipper: null, version: 1, dock: -1, isMine: false, heard: 0, idleFor: 0,
      shape: makeBoat(this.materials), wake: new Wake(this.stage.scene), lean: 0, side: 1, wind: 0,
    };
    this.stage.scene.add(boat.shape.object);
    this.boats.set(id, boat);
    return boat;
  }

  private sink(boat: Afloat) {
    boat.shape.dispose();
    boat.wake.dispose();
    this.boats.delete(boat.id);
    this.riders.forEach((rider, id) => { if (rider.boat === boat.id) this.riders.delete(id); });
  }

  private freeSeat(boat: Afloat): number {
    const taken = new Set([...this.riders].filter(([id, rider]) => rider.boat === boat.id && id !== this.myId).map(([, { seat }]) => seat));
    return [1, 2, 3].find((seat) => !taken.has(seat)) ?? 0;
  }

  private takeBoat(at: number) {
    const { x, z, heading, name } = DOCKS[at];
    const boat = this.launch(Math.random().toString(36).slice(2, 8), { x, z, heading, speed: 0, sail: 0, water: 0 });
    boat.dock = at;
    this.sit(boat, 0);
    this.takeHelm(boat);
    const { quests, sound, partners } = this.stage;
    sound.play("wake", 0.8);
    quests.toast("⛵", partners.all.size ? "All aboard! Wait for your partner, or set sail with W or the stick" : "Set sail with W or the stick. A and D steer, S slows you down");
    if (!quests.has("sailed-first")) quests.toast("🪣", `This is the Bucket. She leaks a little. ${name[0].toUpperCase()}${name.slice(1)} waves goodbye!`);
  }

  private takeHelm(boat: Afloat) {
    boat.skipper = this.myId;
    boat.version++;
    boat.isMine = true;
    boat.vessel.sail = Math.max(0, boat.vessel.speed / FULL_SAIL);
    this.riders.delete(this.myId);
    this.sit(boat, 0);
    this.untilTold = 0;
  }

  private sit(boat: Afloat, seat: number) {
    const { me } = this.stage;
    const from = this.aboard?.boat === boat ? this.aboard.from : me.position.z < 240 ? "home" : "shore";
    this.aboard = { boat, seat, from };
    this.untilTold = 0;
    me.motion.pose = "sit";
  }

  private hopIn(boat: Afloat) {
    this.stage.sound.play("jump");
    if (!boat.skipper) return this.takeHelm(boat);
    this.sit(boat, this.freeSeat(boat));
    this.stage.quests.toast("🪣", "Hello, sailor! Whoever doesn't steer looks after the bucket");
  }

  /** Everybody walks onto the pier. */
  private stepOff(at: number, isTold = false) {
    const { aboard } = this;
    if (!aboard) return;
    const { me, quests, sound, screen } = this.stage;
    const { boat, seat, from } = aboard;
    const crew = 1 + [...this.riders].filter(([id, rider]) => rider.boat === boat.id && id !== this.myId).length + (boat.skipper && boat.skipper !== this.myId ? 1 : 0);
    if (!isTold) this.send("gone", boat.id, [at]);
    this.aboard = null;
    me.seat = null;
    this.stage.view.ride = null;
    screen.show({ gauge: null });
    const dock = DOCKS[at];
    if (dock) {
      me.placeAt(dock.deck.x, dock.deck.z + (seat % 2 ? 1 : -1) * Math.ceil(seat / 2) * 1.1, dock.deck.y);
      me.heading = dock.land === "shore" ? 0 : Math.PI; // to the island, not back to the sea
      if (dock.land !== from) this.stage.view.reset(me.heading);
    } else this.jumpFrom(boat);
    sound.play("jump");
    if (!dock || dock.land === from) return;
    sound.play("level");
    quests.toast("⚓", `Land ahoy! Welcome to ${dock.name}`);
    if (!quests.has("sailed-first")) quests.toast("🌊", "Your very first crossing!  +6 ❤");
    if (crew > 1 && !quests.has("sailed-together")) quests.toast("💞", "You crossed the sea together!  +6 ❤");
    quests.add("sailed-first", ...(crew > 1 ? ["sailed-together"] : []));
  }

  private jumpFrom({ vessel }: Afloat) {
    const { x, z, heading } = vessel;
    this.stage.me.placeAt(x + Math.cos(heading) * 2.1, z - Math.sin(heading) * 2.1, -0.36);
  }

  private jump() {
    const { boat, seat } = this.aboard!;
    this.aboard = null;
    this.stage.me.seat = null;
    this.stage.view.ride = null;
    this.stage.screen.show({ gauge: null });
    this.jumpFrom(boat);
    this.jumpedAt = this.now;
    this.stage.sound.play("splash");
    this.send("leave", boat.id);
    if (seat > 0) return;
    boat.skipper = null;
    const hasCrew = [...this.riders.values()].some((rider) => rider.boat === boat.id);
    boat.isMine = !hasCrew;
    boat.version += hasCrew ? 0 : 1;
    Object.assign(boat.vessel, { speed: 0, sail: 0 });
    boat.idleFor = 0;
    this.untilTold = 0;
    if (!hasCrew) this.stage.quests.toast("⚓", "The Bucket waits here for you");
  }

  private bail() {
    const { boat } = this.aboard!;
    boat.vessel.water = Math.max(0, boat.vessel.water - BAIL);
    this.stage.sound.play("splash");
    this.splash(boat, 16);
    this.send("bail", boat.id);
    if (boat.vessel.water < 0.02) this.stage.quests.toast("✨", "All dry! Well, for now");
  }

  private splash({ vessel: { x, z, heading } }: Afloat, count: number) {
    this.stage.quests.sparkles.burst(x + Math.cos(heading) * 1.4, 0.9, z - Math.sin(heading) * 1.4, ["#c8f1f7", "#ffffff"], count, 2.4, 0.7);
  }

  offers(): Offer[] {
    const { me, partners } = this.stage;
    if (this.aboard) {
      const { boat, seat } = this.aboard;
      const { x, z, speed, water } = boat.vessel;
      const near = dockNear(x, z);
      const isSlow = Math.abs(speed) < 3;
      if (boat.dock >= 0) return [{ distance: 40, action: "Step off again", use: () => (seat ? this.leaveDock(boat) : this.stepOffAll(boat.dock, boat)) }];
      if (seat === 0 && near >= 0 && isSlow && this.leaving <= 0) return [{ distance: -4, action: "Tie up the boat", use: () => this.stepOffAll(near, boat) }];
      if (seat > 0 && boat.skipper && partners.all.get(boat.skipper)?.isAway) return [{ distance: -4, action: "Take the helm", use: () => this.takeHelm(boat) }];
      const canJump = groundHeight(x, z) < -2 && isSlow;
      if (water > (canJump ? 0.3 : 0.08)) return [{ distance: -3, action: "Bail out the water", use: () => this.bail() }];
      return canJump ? [{ distance: 40, action: seat ? "Jump in!" : "Drop anchor and jump in!", use: () => this.jump() }] : [];
    }
    if (me.isDiving) this.jumpedAt = -99;
    if (me.isDiving || me.motion.isInAir) return [];
    const offers: Offer[] = [];
    for (const boat of this.boats.values()) {
      const distance = Math.hypot(me.position.x - boat.vessel.x, me.position.z - boat.vessel.z);
      if (distance > HOP_REACH || Math.abs(boat.vessel.speed) > 4 || (boat.skipper && !this.freeSeat(boat))) continue;
      // Whoever has just jumped in wants to dive first, and not to climb back at once
      offers.push({ distance: this.now - this.jumpedAt < 9 ? 3 : distance * 0.3, action: boat.skipper ? "Hop aboard" : "Climb aboard", use: () => this.hopIn(boat) });
    }
    if (offers.length) return offers;
    this.moorings.slips.forEach(({ dock, isThere }, i) => {
      const distance = Math.hypot(me.position.x - dock.deck.x, me.position.z - dock.deck.z);
      if (isThere && distance < 2.6 && Math.abs(me.position.y - dock.deck.y) < 1.6) offers.push({ distance: distance * 0.6, action: "Take the boat", use: () => this.takeBoat(i) });
    });
    return offers;
  }

  private stepOffAll(at: number, boat: Afloat) {
    this.stepOff(at);
    this.sink(boat);
  }

  private leaveDock(boat: Afloat) {
    const at = boat.dock;
    this.send("leave", boat.id);
    const { me } = this.stage;
    this.aboard = null;
    me.seat = null;
    this.stage.view.ride = null;
    me.placeAt(DOCKS[at].deck.x, DOCKS[at].deck.z + 1.2, DOCKS[at].deck.y);
  }

  get target(): { x: number; z: number } | null {
    if (!this.aboard || this.aboard.boat.dock >= 0) return null;
    return DOCKS.find((dock) => dock.land !== this.aboard!.from)!;
  }

  // ── every frame ───────────────────────────────────────────────────────────
  update({ dt, seconds, dark, steering }: Frame): Steering | void {
    this.now = seconds;
    this.dark = dark;
    const { me, partners, screen, view, quests } = this.stage;
    this.materials.glow.emissiveIntensity = 0.1 + dark * 1.3;
    for (const boat of [...this.boats.values()]) {
      boat.heard += dt;
      const skipper = boat.skipper ? partners.all.get(boat.skipper) : null;
      if (boat.isMine && !boat.skipper) {
        boat.idleFor = me.position.distanceTo(boat.shape.object.position) > 80 || this.aboard ? boat.idleFor + dt : 0;
        if (boat.idleFor > 25) {
          this.send("gone", boat.id, [-1]);
          this.sink(boat);
        }
      } else if (!boat.isMine && boat.heard > 12 && !skipper?.isAway && this.aboard?.boat !== boat) this.sink(boat);
    }
    this.moorings.update(seconds, [...this.boats.values()].map(({ vessel }) => vessel));

    const { aboard } = this;
    this.company.update(dt, seconds, dark, aboard && aboard.boat.dock < 0 ? aboard.boat.vessel : null);
    this.untilTold -= dt;
    if (this.untilTold < 0) this.tell();
    if (!aboard) return;
    const { boat, seat } = aboard;
    const { vessel } = boat;
    if (seat === 0) this.steer(dt, boat);
    if (boat.dock < 0) {
      const leak = (dt / LEAK_S) * (0.55 + (0.45 * Math.abs(vessel.speed)) / FULL_SAIL);
      vessel.water = Math.min(1, vessel.water + leak);
      if (vessel.water > 0.35 && this.wasFull < 0.35) quests.toast("🪣", "There's water in the boat! Quick, the bucket!");
      if (vessel.water > 0.97 && this.wasFull < 0.97) quests.toast("🐟", "A small fish has moved in. Time to bail!");
      this.wasFull = vessel.water;
      const share = Math.round(vessel.water * 50) / 50;
      if (screen.read().gauge?.share !== share) screen.show({ gauge: { icon: "🪣", text: "Water in the boat", share } });
    }
    view.ride = { heading: vessel.heading, speed: Math.abs(vessel.speed), metres: DOCKS[boat.dock]?.land === "home" ? 4.4 : boat.dock >= 0 ? 8 : 10.5 };
    if (seat === 0) {
      this.draw(boat, dt);
      me.seat = this.seatOf(boat, 0);
    } else if (!me.seat) me.seat = this.seatOf(boat, seat);
    void steering;
    return STAY;
  }

  private steer(dt: number, boat: Afloat) {
    const { input, sound, quests, island } = this.stage;
    const { move } = input;
    const { vessel } = boat;
    if (boat.dock >= 0) {
      if (move.y < 0.3) return;
      // Off we go: away from the pier first
      this.leaving = LEAVING_S;
      boat.dock = -1;
      vessel.sail = 0.4;
      this.wasFull = 0;
      sound.play("splash");
      this.untilTold = 0;
    }
    if (this.leaving > 0) {
      this.leaving -= dt;
      const dock = DOCKS[dockNear(vessel.x, vessel.z, 14)];
      if (dock) {
        const out = Math.sign(dock.x - dock.deck.x) * 2.1 * dt;
        vessel.x += out;
        vessel.heading += Math.atan2(Math.sin(dock.leaving - vessel.heading), Math.cos(dock.leaving - vessel.heading)) * (1 - Math.exp(-1.6 * dt));
        vessel.speed = 0.8;
        return;
      }
    }
    const { solids } = island;
    const bump = sail(vessel, { sail: Math.abs(move.y) > 0.25 ? move.y : 0, turn: move.x }, dt, (x, z, heading) => {
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      let [dx, dz] = [0, 0];
      for (const along of [-1.6, 0, 1.6]) {
        const at = [x + sin * along + dx, z + cos * along + dz] as const;
        const [px, pz] = solids.pushOut(at[0], at[1], -0.25, 1.05, 1.5);
        dx += px - at[0];
        dz += pz - at[1];
      }
      return [x + dx, z + dz];
    });
    if (bump > 0.6 && Math.abs(vessel.speed) > 2) sound.play("talk", 0.4);
    const isAstray = strayed(vessel.x, vessel.z).share > 0;
    if (isAstray && !this.hasStrayed) quests.toast("🌬️", "Out there is only more sea. The wind turns you round");
    this.hasStrayed = isAstray;
  }

  private tell() {
    this.untilTold = TELL_S;
    const { aboard } = this;
    if (aboard && aboard.seat > 0) this.send("ride", aboard.boat.id, [aboard.seat]);
    for (const { id, isMine, skipper, version, dock, vessel: { x, z, heading, water, speed, sail: up } } of this.boats.values()) {
      if (isMine) this.send(skipper ? "hold" : "idle", id, [version, x, z, heading, water, speed, dock, up].map((v) => Math.round(v * 1000) / 1000));
    }
  }

  /** Puts the boat where it is now, with its sail and its wake. */
  private draw(boat: Afloat, dt: number) {
    const { vessel, shape } = boat;
    const { x, z, heading, speed, water } = vessel;
    const { object } = shape;
    const before = object.rotation.y;
    const turning = dt > 0 ? Math.max(-1.2, Math.min(1.2, Math.atan2(Math.sin(heading - before), Math.cos(heading - before)) / dt)) : 0;
    const pace = Math.min(1, Math.abs(speed) / FULL_SAIL);
    const t = this.now;
    boat.lean += (turning * 0.13 * pace - boat.lean) * (1 - Math.exp(-3 * dt));
    boat.wind += (pace - boat.wind) * (1 - Math.exp(-1.5 * dt));
    if (Math.abs(turning) > 0.25) boat.side += (Math.sign(turning) - boat.side) * (1 - Math.exp(-1.2 * dt));
    else if (Math.abs(boat.side) < 0.95) boat.side += (Math.sign(boat.side || 1) - boat.side) * (1 - Math.exp(-1.5 * dt));
    object.position.set(x, 0.07 * Math.sin(t * 1.25 + x * 0.05) + 0.03 * Math.sin(t * 2.1) - water * 0.2, z);
    object.rotation.set(-0.05 * pace + (0.022 + 0.03 * pace) * Math.sin(t * 1.6), heading, (0.03 + 0.02 * pace) * Math.sin(t * 1.05) + boat.lean + 0.05 * boat.side * boat.wind);
    object.updateMatrixWorld(true);
    shape.update(t, boat.dock >= 0 ? 0 : Math.max(0, vessel.sail), boat.wind, boat.side, water);
    const light = 1 - 0.75 * this.dark;
    boat.wake.update(dt, x, z, heading, Math.abs(speed), light);
    if (Math.abs(speed) > 5 && Math.random() < dt * speed * 0.9) {
      const [sin, cos, s] = [Math.sin(heading), Math.cos(heading), Math.random() < 0.5 ? -1 : 1];
      this.stage.quests.sparkles.burst(x + sin * 2.3 + cos * s * 0.7, 0.25, z + cos * 2.3 - sin * s * 0.7, ["#dff6fb"], 2, 1.6, 0.5);
    }
  }

  private readonly spot = new THREE.Vector3();

  private seatOf(boat: Afloat, seat: number): Seat {
    const { object } = boat.shape;
    const { x, z } = SEATS[seat];
    this.spot.set(x, DECK + (seat < 2 ? 0.12 : 0), z).applyMatrix4(object.matrixWorld);
    return {
      x: this.spot.x, y: this.spot.y, z: this.spot.z, heading: boat.vessel.heading + (seat < 2 ? 0 : seat === 2 ? 0.7 : -0.7), pose: "sit",
      pitch: -object.rotation.x, roll: object.rotation.z / 0.7, speed: Math.abs(boat.vessel.speed),
    };
  }

  /** Once everybody has moved: the others' boats go where their skippers are, and take their crews along. */
  private place() {
    const { partners, me } = this.stage;
    const t = this.now;
    for (const boat of this.boats.values()) {
      const skipper = boat.skipper ? partners.all.get(boat.skipper) : null;
      const isSteering = boat.skipper === this.myId;
      const dt = Math.max(0.001, Math.min(0.05, t - (this.placedAt || t)));
      if (skipper?.hasArrived && (skipper.motion.pose === "sit" || skipper.isAway)) {
        const { position, heading } = skipper;
        const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
        const x = position.x - sin * SEATS[0].z, z = position.z - cos * SEATS[0].z;
        // Before the news of getting in has arrived, they are still on the pier
        if (Math.hypot(x - boat.vessel.x, z - boat.vessel.z) < 30 && position.y < 0.95) Object.assign(boat.vessel, { x, z, heading, speed: skipper.pace });
      }
      if (!isSteering) this.draw(boat, dt);
      if (skipper?.hasArrived && boat.dock < 0) skipper.ride(this.seatOf(boat, 0));
      this.riders.forEach((rider, id) => { if (rider.boat === boat.id) partners.all.get(id)?.ride(this.seatOf(boat, rider.seat)); });
      if (this.aboard?.boat === boat && this.aboard.seat > 0) {
        me.seat = this.seatOf(boat, this.aboard.seat);
        me.settle();
      }
    }
    this.placedAt = t;
  }

  private placedAt = 0;

  dispose() {
    [...this.boats.values()].forEach((boat) => this.sink(boat));
    this.moorings.dispose();
    this.company.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}
