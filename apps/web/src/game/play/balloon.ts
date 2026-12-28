// The two hot-air balloons. Whoever holds the ropes steers, and the others are drawn where that
// basket is. It comes down wherever they like (rules/flight.ts) and waits there; once everybody is
// far away, it floats back to its own place.

import * as THREE from "three";
import type { Partner } from "../net/partners";
import { dayOf } from "../rules/daily";
import { PADS, dateMark } from "../rules/date";
import { EVENING_S, PAD_HEADINGS, VIEWS, canGetOut, fly, landedText, leanAt, moodAt, restAt, stepDownAt, viewAt, type Craft, type Near, type Rest } from "../rules/flight";
import { box, post, type Solid } from "../rules/solids";
import { groundHeight } from "../rules/terrain";
import { STAY, type Seat, type Steering } from "../walker";
import { makeBuildingMaterials } from "../world/builder";
import { BASKET, BalloonKit, BalloonShape, FLOOR, PLACES } from "./balloon-shape";
import { LandingMark } from "./landing-mark";
import type { Offer } from "./quests";
import type { Frame, Part, Stage } from "./stage";

const REACH = 3.2;
const TELL_S = 1.5;
const TAKE_OFF_S = 2.4;
const BURN_S = 1.3;
const FAR_M = 90;
const HOME_AFTER_S = 120;
const REAL_FLIGHT_M = 60; // a hop over the fence is no flight yet
const STEEPEST_LOOK = 0.95; // from farther above, the balloon itself would be in the way
const PETALS = ["#ff9fb4", "#ffd0dc", "#fff0f3", "#f7738f"];

interface Air {
  id: number;
  craft: Craft;
  shape: BalloonShape;
  /** Who steers. The highest version is right, as with the boat. */
  pilot: string | null;
  version: number;
  /** Who tells the others about it, also while nobody is in it. */
  owner: string | null;
  rest: Rest;
  /** The basket, to bump into while it stands. */
  solid: Solid | null;
  shown: { y: number; rising: number; fire: number; pitch: number; roll: number };
  emptyFor: number;
}

/** What you have done since you climbed in. said has the views that you have passed. */
const newTrip = () => ({ seconds: 0, metres: 0, hadCrew: false, said: new Set<number>() });

export class Balloon implements Part {
  private readonly materials = makeBuildingMaterials();
  private readonly kit = new BalloonKit(this.materials);
  private readonly mark: LandingMark;
  private readonly airs: Air[];
  /** Where you stand: 0 is the place with the ropes. */
  private mine: { air: Air; place: number } | null = null;
  private readonly riders = new Map<string, { air: number; place: number }>();
  private trip = newTrip();
  private isLanding = false;
  private takingOff = 0;
  private wasUp = false;
  /** Nobody falls out only because they still steer as it lands. */
  private mayWalk = false;
  private untilTold = 0;
  private untilPetals = 0;
  private untilRoar = 0;
  private untilHint = 0;
  private restedFor = 0;
  private near = 0;
  private placedAt = 0;
  private seconds = 0;
  private dark = 0;
  private readonly spot = new THREE.Vector3();

  constructor(private readonly stage: Stage) {
    const { scene, partners } = stage;
    this.mark = new LandingMark(scene);
    this.airs = PADS.map(({ x, z }, id) => {
      const craft: Craft = { x, y: groundHeight(x, z), z, heading: PAD_HEADINGS[id], vx: 0, vy: 0, vz: 0, isUp: false };
      return {
        id, craft, shape: new BalloonShape(scene, this.kit), pilot: null, version: 0, owner: null, solid: null, emptyFor: 0,
        rest: restAt(() => [], x, z, craft.y), shown: { y: craft.y, rising: 0, fire: 0, pitch: 0, roll: 0 },
      };
    });
    partners.on("play", (partner, { part, what, n }) => {
      if (part !== "balloon") return;
      const [verb, id] = what.split("-");
      const air = this.airs[Number(id)];
      if (air) this.hear(partner, verb, air, n);
    });
    partners.afterMoving(() => this.place());
  }

  private get myId() { return this.stage.partners.myId; }

  /** Everything in the way of this balloon, the other one included. */
  private nearFor(air: Air): Near {
    const others = this.airs.filter((other) => other !== air).map(({ craft: { x, y, z } }) => post(x, z, 4.2, y, y + 13));
    return (x, z, reach) => [
      ...this.stage.island.solids.around(x, z, reach).filter((solid) => !this.airs.some((other) => other.solid === solid)),
      ...others.filter((other) => Math.hypot(other.x - x, other.z - z) < reach + 4.2),
    ];
  }

  // ── what the others tell ──────────────────────────────────────────────────
  private send(verb: string, { id }: Air, n: number[] = []) {
    this.stage.partners.send({ type: "play", part: "balloon", what: `${verb}-${id}`, n });
  }

  private tell() {
    this.untilTold = TELL_S;
    const { mine } = this;
    if (mine && mine.air.pilot !== this.myId) this.send("ride", mine.air, [mine.place]);
    for (const air of this.airs) {
      if (air.owner !== this.myId) continue;
      const { x, y, z, heading, isUp } = air.craft;
      this.send(air.pilot ? "hold" : "idle", air, [air.version, x, y, z, heading, isUp ? 1 : 0].map((v) => Math.round(v * 1000) / 1000));
    }
  }

  private hear(partner: Partner, verb: string, air: Air, n: number[]) {
    const { mine } = this;
    if (verb === "hold" || verb === "idle") {
      const [version, x, y, z, heading, isUp] = n;
      if (n.length < 6 || Math.abs(x) > 400 || Math.abs(z) > 900 || y < -2 || y > 120) return;
      if (version < air.version || (version === air.version && air.owner === this.myId && this.myId < partner.id)) return;
      const wasMine = mine?.air === air && air.pilot === this.myId;
      const { craft } = air;
      const isPlaced = !isUp || !craft.isUp || verb === "idle" || !partner.hasArrived;
      Object.assign(air, { version, owner: partner.id, pilot: verb === "hold" ? partner.id : null });
      if (verb === "hold") this.riders.delete(partner.id);
      craft.isUp = isUp === 1;
      if (isPlaced) Object.assign(craft, { x, y, z, heading });
      if (!craft.isUp) air.rest = restAt(this.nearFor(air), craft.x, craft.z, craft.y + 0.1);
      if (wasMine && verb === "hold") {
        // Somebody else has the ropes now
        this.sit(air, this.freePlace(air));
        this.stage.quests.toast("🎈", `${partner.name} has the ropes now`);
      }
      return;
    }
    if (verb === "ride") {
      const place = Math.max(1, Math.min(PLACES.length - 1, Math.round(n[0] ?? 1)));
      const isNew = this.riders.get(partner.id)?.air !== air.id;
      this.riders.set(partner.id, { air: air.id, place });
      if (mine?.air !== air) return;
      if (isNew && air.pilot !== partner.id) this.stage.quests.toast("🎈", `${partner.name} has climbed in!`);
      // Both chose the same place at once: the same one moves over on both devices
      if (mine.place === place && partner.id < this.myId) this.sit(air, this.freePlace(air));
    }
    if (verb === "out") {
      this.riders.delete(partner.id);
      if (air.pilot === partner.id) this.passRopes(air);
    }
    if (verb === "petals") this.rain(air);
  }

  onGone(id: string) {
    this.riders.delete(id);
    for (const air of this.airs) {
      if (air.pilot === id) this.passRopes(air);
      if (air.owner !== id) continue;
      // Somebody has to look after it, the same one on every device
      const first = [this.myId, ...this.stage.partners.all.keys()].filter((other) => other !== id).sort()[0];
      air.owner = first;
      if (first === this.myId) air.version++;
    }
  }

  /** The next one aboard takes over, on every device the same. */
  private passRopes(air: Air) {
    air.pilot = null;
    const aboard = [...this.riders].filter(([, rider]) => rider.air === air.id).map(([id, { place }]) => ({ id, place }));
    if (this.mine?.air === air) aboard.push({ id: this.myId, place: this.mine.place });
    const next = aboard.sort((a, b) => a.place - b.place || (a.id < b.id ? -1 : 1))[0];
    if (next) air.owner = next.id;
    if (next?.id !== this.myId) return;
    this.takeRopes(air);
    this.stage.quests.toast("🎈", "You have the ropes now");
  }

  // ── getting in and out ────────────────────────────────────────────────────
  private freePlace(air: Air): number {
    const taken = new Set([...this.riders].filter(([id, rider]) => rider.air === air.id && id !== this.myId).map(([, { place }]) => place));
    return [1, 2, 3].find((place) => !taken.has(place)) ?? 0;
  }

  private crewOf(air: Air): Partner[] {
    const { all } = this.stage.partners;
    return [...all.values()].filter(({ id }) => air.pilot === id || this.riders.get(id)?.air === air.id);
  }

  private sit(air: Air, place: number) {
    this.mine = { air, place };
    this.untilTold = 0;
    this.stage.me.motion.pose = "stand";
  }

  private takeRopes(air: Air) {
    if (air.pilot && this.mine) this.riders.set(air.pilot, { air: air.id, place: this.mine.place }); // you swap places
    air.pilot = air.owner = this.myId;
    air.version++;
    this.isLanding = false;
    this.takingOff = 0;
    this.sit(air, 0);
  }

  offers(): Offer[] {
    const { me, screen } = this.stage;
    const { mine } = this;
    if (mine) {
      const { air } = mine;
      if (air.pilot !== this.myId) return [air.craft.isUp ? { distance: -4, action: "Take the ropes", use: () => this.takeRopes(air) } : { distance: -4, action: "Climb out", use: () => this.getOut() }];
      if (!air.craft.isUp) return [{ distance: -4, action: "Take off!", use: () => { this.takingOff = TAKE_OFF_S; } }];
      return [{ distance: -4, action: this.isLanding ? "Stay up here" : "Land here", use: () => { this.isLanding = !this.isLanding; this.takingOff = 0; } }];
    }
    if (me.seat || me.isDiving || screen.read().pair) return [];
    return this.airs.flatMap((air) => {
      const { x, y, z, isUp } = air.craft;
      const distance = Math.hypot(me.position.x - x, me.position.z - z);
      if (isUp || distance > REACH || Math.abs(me.position.y - y) > 2) return [];
      const [waiting] = this.crewOf(air);
      return [{ distance: distance * 0.5, action: waiting ? `Climb in with ${waiting.name}` : "Climb into the balloon", use: () => this.climbIn(air) }];
    });
  }

  private climbIn(air: Air) {
    const { quests, sound, partners, view } = this.stage;
    const crew = this.crewOf(air);
    if (crew.length >= PLACES.length) return quests.toast("🎈", "The basket is full");
    this.trip = newTrip();
    this.wasUp = false;
    this.mayWalk = false;
    if (air.pilot) this.sit(air, this.freePlace(air));
    else this.takeRopes(air);
    // Look the same way as the two of you
    view.yaw = air.craft.heading;
    view.pitch = Math.max(0.12, Math.min(0.3, view.pitch));
    sound.play("wake");
    if (!crew.length) quests.toast("🎈", partners.all.size ? "Wait for your partner, or take off" : "Hold on to your hat! You have the ropes");
    else if (air.pilot !== this.myId) quests.toast("🌸", "Jump up there, and petals rain down on the world");
  }

  private getOut() {
    const { mine } = this;
    if (!mine) return;
    const { me, view, clock, screen, quests } = this.stage;
    const { air, place } = mine;
    const { craft } = air;
    if (!canGetOut(craft.x, craft.z)) {
      if (this.untilHint <= 0) quests.toast("🌊", "It's too far to swim from here. Fly a little closer to land");
      this.untilHint = 5;
      return;
    }
    // On the side where you stood
    const { x: px, z: pz } = PLACES[place];
    const spot = stepDownAt(craft, craft.heading + Math.atan2(px, pz), this.nearFor(air));
    this.mine = null;
    this.send("out", air);
    if (air.pilot === this.myId) {
      this.passRopes(air);
      if (air.owner === this.myId) air.version++;
      this.untilTold = 0;
    }
    me.seat = null;
    me.placeAt(spot.x, spot.z, spot.y);
    // Look back at the balloon; the basket would be in the way from the other side
    view.yaw = Math.atan2(craft.x - spot.x, craft.z - spot.z);
    view.ride = null;
    clock.mood = null;
    screen.show({ flying: null });
  }

  // ── in the air ────────────────────────────────────────────────────────────
  private rain(air: Air) {
    const { x, y, z } = air.shape.object.position;
    const { sparkles } = this.stage.quests;
    for (let i = 0; i < 4; i++) sparkles.burst(x + Math.cos(i * 1.6) * 1.5, y + 0.5, z + Math.sin(i * 1.6) * 1.5, PETALS, 10, 1.7, 3.4);
  }

  private steer(air: Air, dt: number, steering: Steering) {
    const { input, quests } = this.stage;
    const { climbing } = input;
    this.takingOff -= dt;
    if (climbing) this.takingOff = 0;
    if (climbing > 0) this.isLanding = false;
    const up = climbing || (this.takingOff > 0 ? 1 : 0);
    const { rest, isBlocked } = fly(air.craft, { x: steering.x, z: steering.z, up, isLanding: this.isLanding }, dt, this.nearFor(air));
    air.rest = rest;
    if (isBlocked && this.untilHint <= 0) {
      quests.toast("🎈", "There's no room to land here. Try a little to the side");
      this.untilHint = 6;
    }
    return isBlocked;
  }

  /** You have come down, whoever steered. */
  private land(air: Air) {
    const { quests, sound } = this.stage;
    const { x, y, z } = air.craft;
    this.isLanding = false;
    this.mayWalk = false;
    this.untilTold = 0;
    const { on } = restAt(this.nearFor(air), x, z, y + 0.1);
    const { icon, text } = landedText(x, z, on);
    sound.play(on === "water" ? "splash" : "wake");
    if (on === "water") quests.sparkles.burst(x, 0.3, z, ["#c8f1f7", "#ffffff"], 30, 3, 0.9);
    const { trip } = this;
    if (trip.metres < REAL_FLIGHT_M) return quests.toast(icon, text);
    const isFirst = !quests.has("date-flown");
    quests.toast(icon, `${text}${isFirst ? "  Your very first flight  +5 ❤" : ""}`);
    sound.play("level");
    quests.sparkles.burst(x, y + 2, z, [...PETALS, "#ffd76a"], 50, 3.6, 1.6);
    quests.add("date-flown");
    const { hadCrew } = trip;
    Object.assign(trip, { metres: 0, hadCrew: false });
    if (!hadCrew) return;
    const day = dateMark(dayOf(new Date()), "balloon");
    if (!quests.has(day)) quests.toast("💞", "You've seen the world from above, together  +5 ❤");
    quests.add(day);
  }

  /** What happens to you on the way: the evening, things to see, and the hearts. */
  private travel(air: Air, dt: number) {
    const { trip } = this;
    const { quests, clock } = this.stage;
    const { x, z, isUp } = air.craft;
    if (isUp) {
      trip.seconds += dt;
      if (this.wasUp) trip.metres += Math.min(1, Math.hypot(x - this.last.x, z - this.last.z));
      if (this.crewOf(air).length) trip.hadCrew = true;
      const view = viewAt(x, z);
      if (view >= 0 && trip.metres > 25 && !trip.said.has(view)) {
        trip.said.add(view);
        quests.toast(VIEWS[view].icon, VIEWS[view].text);
      }
    } else if (this.wasUp) this.land(air);
    this.wasUp = isUp;
    Object.assign(this.last, { x, z });
    if (trip.seconds > 0) clock.mood = moodAt(trip.seconds / EVENING_S);
  }

  private readonly last = { x: 0, z: 0 };

  /** The balloon and everything on it, where it is now. */
  private draw(air: Air, dt: number) {
    const { seconds, dark } = this;
    const { craft, shape, shown } = air;
    const { object } = shape;
    const soft = (rate: number) => 1 - Math.exp(-rate * dt);
    if (dt > 0) shown.rising += (Math.max(-6, Math.min(6, (craft.y - shown.y) / dt)) - shown.rising) * soft(4);
    shown.y = craft.y;
    const lean = craft.isUp ? { pitch: 0, roll: 0 } : leanAt(air.rest, craft.heading);
    shown.pitch += (lean.pitch - shown.pitch) * soft(3);
    shown.roll += (lean.roll - shown.roll) * soft(3);
    const sway = craft.isUp ? 1 : air.rest.on === "water" ? 1.6 : 0.35;
    const bob = air.rest.on === "water" && !craft.isUp ? 0.05 * Math.sin(seconds * 1.1 + air.id) : 0;
    object.position.set(craft.x, craft.y + bob, craft.z);
    object.rotation.set(shown.pitch + 0.022 * Math.sin(seconds * 0.52 + air.id) * sway, craft.heading, shown.roll + 0.026 * Math.sin(seconds * 0.41 + 1) * sway);
    object.updateMatrixWorld();
    const isBurning = craft.isUp && shown.rising > 0.7;
    shape.update(dt, seconds, isBurning ? 1 : 0, dark);
    if (!isBurning || this.untilRoar > 0) return;
    const near = Math.max(0, 1 - object.position.distanceTo(this.stage.me.position) / 60);
    this.untilRoar = BURN_S;
    if (near > 0.1) this.stage.sound.roar(BURN_S * 1.2);
  }

  private seatAt({ shape: { object } }: Air, place: number): Seat {
    const { x, z, turn } = PLACES[place];
    this.spot.set(x, FLOOR, z).applyMatrix4(object.matrixWorld);
    // Front paws up on the rim, to look down
    return { x: this.spot.x, y: this.spot.y, z: this.spot.z, heading: object.rotation.y + turn, pose: "stand", pitch: 0.5, roll: 0, speed: 0 };
  }

  /** Once everybody has moved: balloons go where their pilots are, and take the others along. */
  private place() {
    const { partners, me } = this.stage;
    const now = performance.now() / 1000;
    const dt = Math.max(0, Math.min(0.05, now - (this.placedAt || now)));
    this.placedAt = now;
    for (const air of this.airs) {
      if (air.pilot === this.myId) continue;
      const pilot = air.pilot ? partners.all.get(air.pilot) : null;
      if (pilot?.hasArrived && air.craft.isUp && !pilot.isAway) {
        const { x, z, turn } = PLACES[0];
        const heading = pilot.heading - turn;
        this.spot.set(x, FLOOR, z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, heading);
        const to = { x: pilot.position.x - this.spot.x, y: pilot.position.y - this.spot.y, z: pilot.position.z - this.spot.z };
        // Before the news of getting in has arrived, they are still outside
        if (Math.hypot(to.x - air.craft.x, to.y - air.craft.y, to.z - air.craft.z) < 40) Object.assign(air.craft, to, { heading });
      }
      this.draw(air, dt);
      if (pilot) pilot.ride(this.seatAt(air, 0));
    }
    this.riders.forEach((rider, id) => partners.all.get(id)?.ride(this.seatAt(this.airs[rider.air], rider.place)));
    const { mine } = this;
    if (!mine || mine.air.pilot === this.myId) return;
    me.seat = this.seatAt(mine.air, mine.place);
    me.settle();
  }

  // ── every frame ───────────────────────────────────────────────────────────
  update({ dt, seconds, dark, steering, isSpeaking }: Frame): Steering | void {
    this.seconds = seconds;
    this.dark = dark;
    this.materials.glow.emissiveIntensity = 0.15 + 1.1 * dark;
    this.untilTold -= dt;
    this.untilPetals -= dt;
    this.untilRoar -= dt;
    this.untilHint -= dt;
    this.airs.forEach((air) => this.lookAfter(air, dt));
    if (this.untilTold < 0) this.tell();

    const { mine } = this;
    if (!mine) return this.mark.update(dt, seconds, null);
    const { air } = mine;
    const { me, view, screen, input } = this.stage;
    const isPilot = air.pilot === this.myId;
    const isSteering = Math.hypot(steering.x, steering.z) > 0.3;
    if (!air.craft.isUp) {
      if (!isSteering) this.mayWalk = true;
      if ((isSteering && this.mayWalk) || (!isPilot && steering.isJumping && !this.wasUp)) this.getOut();
      if (!this.mine) return;
    }
    const wasUp = air.craft.isUp;
    const isBlocked = isPilot && this.steer(air, dt, wasUp ? steering : STAY);
    if (isPilot && wasUp !== air.craft.isUp) this.untilTold = 0;
    this.travel(air, dt);
    if (air.craft.isUp && (isSpeaking || (!isPilot && steering.isJumping)) && this.untilPetals < 0) {
      this.untilPetals = 0.8;
      this.send("petals", air);
      this.rain(air);
    }
    if (isPilot) {
      this.draw(air, dt);
      me.seat = this.seatAt(air, 0);
    } else me.seat ??= this.seatAt(air, mine.place);

    const { x, y, z, heading, isUp, vx, vz } = air.craft;
    const floor = isPilot ? air.rest.y : Math.max(0, groundHeight(x, z));
    this.mark.update(dt, seconds, isPilot && isUp ? { x, y, z, floor, isGood: !isBlocked } : null);
    const metres = Math.max(0, Math.round(y - floor));
    const { flying } = screen.read();
    if (flying?.metres !== metres || flying.isPilot !== isPilot || flying.isUp !== isUp) screen.show({ flying: { isPilot, isUp, metres } });

    // From farther away near the ground, so that you see where it comes down
    const wanted = !isUp ? 0 : metres < 14 || this.isLanding ? 1 : 0.45;
    this.near += (wanted - this.near) * (1 - Math.exp(-0.9 * dt));
    // Whoever steers looks where they like, and the view follows the wind; the others turn with the basket
    view.ride = { heading: isPilot ? 0 : heading, speed: 0, metres: 8 + 10 * this.near };
    this.restedFor = input.isAiming ? 0 : this.restedFor + dt;
    // Look down at the ring where it will land
    if (isPilot && isUp && this.isLanding && this.restedFor > 0.6) view.pitch += Math.max(0, 0.5 - view.pitch) * (1 - Math.exp(-1.2 * dt));
    view.pitch = Math.min(view.pitch, STEEPEST_LOOK);
    if (isPilot && isUp && this.restedFor > 1.4 && isSteering && Math.hypot(vx, vz) > 1.5) {
      const away = Math.atan2(Math.sin(Math.atan2(vx, vz) - view.yaw), Math.cos(Math.atan2(vx, vz) - view.yaw));
      if (Math.abs(away) < 2.3) view.yaw += away * (1 - Math.exp(-0.5 * dt));
    }
    return STAY;
  }

  /** Lands by itself if nobody holds the ropes, stands in the way of paws, and goes home in the end. */
  private lookAfter(air: Air, dt: number) {
    const { me, partners, island } = this.stage;
    const { craft } = air;
    const isOurs = air.owner === this.myId;
    if (isOurs && !air.pilot && craft.isUp) air.rest = fly(craft, { x: 0, z: 0, up: 0, isLanding: true }, dt, this.nearFor(air)).rest;
    const isStill = !craft.isUp && this.mine?.air !== air;
    const { solid } = air;
    if (solid && (!isStill || Math.hypot(solid.x - craft.x, solid.z - craft.z) > 0.02)) {
      island.solids.remove(solid);
      air.solid = null;
    }
    if (isStill && !air.solid) {
      air.rest = restAt(this.nearFor(air), craft.x, craft.z, craft.y + 0.1);
      air.solid = box(craft.x, craft.z, BASKET.wide, BASKET.wide, craft.y - 0.5, craft.y + BASKET.high, craft.heading);
      island.solids.add(air.solid);
    }
    const pad = PADS[air.id];
    const isAway = Math.hypot(craft.x - pad.x, craft.z - pad.z) > 0.5;
    const isLeft = isOurs && isAway && isStill && !this.crewOf(air).length;
    const isNobodyNear = isLeft && [me, ...partners.all.values()].every(({ position }) => Math.hypot(position.x - craft.x, position.z - craft.z) > FAR_M || position.y > 200);
    air.emptyFor = isNobodyNear ? air.emptyFor + dt : 0;
    if (air.emptyFor < HOME_AFTER_S) return;
    air.emptyFor = 0;
    air.version++;
    Object.assign(craft, { x: pad.x, y: groundHeight(pad.x, pad.z), z: pad.z, heading: PAD_HEADINGS[air.id] });
    this.untilTold = 0;
  }

  dispose() {
    this.airs.forEach(({ shape, solid }) => {
      if (solid) this.stage.island.solids.remove(solid);
      shape.dispose();
    });
    this.mark.dispose();
    this.kit.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}
