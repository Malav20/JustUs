// The other players: tells them where your car is, and drives theirs on your screen.

import * as THREE from "three";
import { MessageJoiner, splitMessage } from "@/game/rules/messages";
import type { Wire } from "@/game/net/wire";
import { CarView, newPoses } from "../car/car-view";
import type { CarModels } from "../car/models";
import type { CarBody } from "../physics/car";
import { OtherCar } from "../physics/other-car";
import type { PhysicsWorld } from "../physics/world";
import { findCar } from "../rules/cars";
import { Guess } from "../rules/guess";
import type { Best } from "../rules/records";
import type { RaceNews } from "../rules/race";
import { LANGUAGE, isCar, packCar, readMessage, type CarState, type Choice, type Message } from "../rules/messages";

const MOVING_EVERY_MS = 48;
const STILL_EVERY_MS = 400;
const PING_EVERY_MS = 1500;
const PINGS_FIRST = 6; // quickly at the start, to know the clock
const GONE_QUIET_S = 6;
const APART_M = 5.6; // two cars that appear in one place can't touch until they are this far apart
const LEAP_M = 7;

const seenFrom = new THREE.Vector3(), turnBack = new THREE.Quaternion();

/** Another player's car. */
export class Driver {
  view: CarView;
  readonly guess = new Guess();
  body: OtherCar;
  readonly joiner = new MessageJoiner();
  isAway = false;
  hasArrived = false;
  brakeLight = 0;
  /** False while the two cars may stand inside each other. */
  isApart = false;
  private readonly lastPlace = new THREE.Vector3();
  private poses = newPoses();
  private readonly label: THREE.Sprite;

  constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld, readonly id: string, readonly name: string, readonly person: string, private choice: Choice, private readonly models: CarModels, private readonly isRich: boolean) {
    this.label = makeLabel(name);
    [this.view, this.body] = this.build();
    scene.add(this.label);
    this.label.visible = false;
  }

  private build(): [CarView, OtherCar] {
    const spec = findCar(this.choice.car);
    const view = new CarView(spec, this.models, this.choice.paint, this.isRich), body = new OtherCar(this.physics, spec);
    view.group.visible = false;
    body.aim = (ahead) => this.guess.at(performance.now() + ahead * 1000);
    this.scene.add(view.group);
    this.poses = newPoses();
    return [view, body];
  }

  get state(): CarState | null {
    return this.guess.last;
  }

  get position(): THREE.Vector3 {
    return this.view.group.position;
  }

  choose(choice: Choice) {
    const before = this.choice;
    this.choice = choice;
    if (choice.car === before.car) return this.view.repaint(choice.paint);
    this.view.dispose();
    this.body.dispose();
    [this.view, this.body] = this.build();
  }

  update(dt: number, me: THREE.Vector3, camera: THREE.Vector3, isGhost: boolean) {
    const { state, view, body } = this;
    if (!state) return;
    this.hasArrived = true;
    // Whoever is in another app stands there like a ghost, so that nobody crashes into an empty car
    const isQuiet = this.isAway || this.guess.age(performance.now()) > GONE_QUIET_S;
    // Put somewhere else, by "back to the road" or by coming in
    if (this.lastPlace.distanceTo(body.position) > LEAP_M) this.isApart = false;
    this.lastPlace.copy(body.position);
    this.isApart ||= body.position.distanceTo(me) > APART_M;
    body.setSolid(!isQuiet && !isGhost && !state.isGhost && this.isApart);
    const { group, spec } = view;
    body.show(group.position, group.quaternion);
    // Right behind you, your camera would sit in its roof and see little else
    const inside = seenFrom.copy(camera).sub(group.position).applyQuaternion(turnBack.copy(group.quaternion).invert());
    group.visible = !(Math.abs(inside.x) < spec.width / 2 + 0.25 && Math.abs(inside.z) < spec.length / 2 + 0.35 && inside.y < spec.height + 1.1);
    const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(group.quaternion), speed = body.velocity.dot(ahead);
    this.poses.forEach((pose, i) => {
      const axle = i < 2 ? spec.front : spec.rear;
      pose.spin += (speed / axle.tyreRadius) * dt;
      pose.height = axle.tyreRadius;
      if (i < 2) pose.steer += (state.steer - pose.steer) * Math.min(1, dt * 12);
    });
    this.brakeLight += ((state.isBraking ? 1 : 0) - this.brakeLight) * Math.min(1, dt * 22);
    view.update(this.poses, { lamps: isQuiet ? 0 : 1, brake: this.brakeLight, isFlying: false });
    const distance = camera.distanceTo(group.position), size = Math.max(0.3, distance * 0.034);
    this.label.visible = distance > 7 && distance < 900;
    this.label.position.copy(group.position).y += spec.height + 0.45 + size * 0.5;
    this.label.scale.set(size * 4, size, 1);
    this.label.material.opacity = isQuiet ? 0.5 : 1;
  }

  dispose() {
    this.view.dispose();
    this.body.dispose();
    this.label.removeFromParent();
    this.label.material.map?.dispose();
    this.label.material.dispose();
  }
}

function makeLabel(name: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext("2d")!;
  g.font = "600 58px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const wide = Math.min(480, g.measureText(name).width + 60);
  g.fillStyle = "rgba(10,12,18,0.62)";
  g.beginPath();
  g.roundRect(256 - wide / 2, 20, wide, 88, 44);
  g.fill();
  g.fillStyle = "#ffffff";
  g.fillText(name, 256, 67, 440);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  label.renderOrder = 20;
  return label;
}

export interface Sharing {
  name: string;
  person: string;
  choice(): Choice;
  onArrive(driver: Driver): void;
  onLeave(driver: Driver): void;
  onOldVersion(): void;
  /** Races and best times, see play/play.ts. */
  onRace(driver: Driver, news: RaceNews): void;
  onBest(best: Best): void;
}

type Outgoing = Exclude<Message, { type: "hello" }> | (Omit<Extract<Message, { type: "hello" }>, "language">);

export class Drivers {
  readonly all = new Map<string, Driver>();
  /** You drive through the others, and they through you. */
  isGhostly = false;
  private wire: Wire | null = null;
  private readonly strangers = new Map<string, MessageJoiner>();
  private readonly watching = new AbortController();
  private sentAt = 0;
  private pingAt = 0;
  private pings = 0;
  private count = 0;

  constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld, readonly myId: string, private readonly sharing: Sharing, private readonly models: CarModels, private readonly isRich: boolean) {
    document.addEventListener("visibilitychange", () => {
      this.send({ type: "away", isAway: document.hidden });
      this.sentAt = 0;
    }, { signal: this.watching.signal });
  }

  connect(wire: Wire) {
    this.wire = wire;
    wire.onJoin = () => this.greet(true);
    wire.onLeave = (id) => this.remove(id);
    wire.onText = (from, text) => this.hear(from, text);
  }

  private send(message: Outgoing) {
    if (!this.wire) return;
    const text = JSON.stringify(message.type === "hello" ? { ...message, language: LANGUAGE } : message);
    // Clocks need the quick way, and a lost question doesn't matter
    const isReliable = message.type !== "ping" && message.type !== "pong";
    for (const part of splitMessage(text, `${this.myId.slice(0, 6)}${(this.count++).toString(36)}`)) this.wire.send(part, isReliable);
  }

  private greet(wantsReply: boolean) {
    const { name, person, choice } = this.sharing;
    this.send({ type: "hello", name, person, choice: choice(), wantsReply });
    if (document.hidden) this.send({ type: "away", isAway: true });
    this.sentAt = this.pings = this.pingAt = 0;
  }

  share(news: RaceNews | { type: "best"; best: Best }) {
    if (this.all.size) this.send(news);
  }

  shareChoice() {
    this.send({ type: "choice", choice: this.sharing.choice() });
  }

  private hear(from: string, text: string) {
    let joiner = this.all.get(from)?.joiner ?? this.strangers.get(from);
    if (!joiner) this.strangers.set(from, (joiner = new MessageJoiner()));
    const whole = joiner.add(text), message = whole ? readMessage(whole) : null;
    if (!message) return;
    const now = performance.now(), driver = this.all.get(from);
    if (isCar(message)) {
      driver?.guess.add(message, now);
      return;
    }
    if (message.type === "hello") return this.meet(from, message);
    // Everybody hears the answer, and those who didn't ask see that the question isn't theirs
    if (message.type === "ping") return this.send({ type: "pong", t: message.t, mine: now });
    if (!driver) return;
    if (message.type === "pong" && this.asked.has(message.t)) driver.guess.clock.answer(message.t, message.mine, now);
    if (message.type === "away") driver.isAway = message.isAway;
    if (message.type === "choice") driver.choose(message.choice);
    if (message.type === "race") this.sharing.onRace(driver, message);
    if (message.type === "best") this.sharing.onBest(message.best);
  }

  private readonly asked = new Set<number>();

  private meet(id: string, hello: Extract<Message, { type: "hello" }>) {
    if (hello.language !== LANGUAGE) return this.sharing.onOldVersion();
    if (hello.wantsReply) this.greet(false);
    const known = this.all.get(id);
    if (known?.name === hello.name) return known.choose(hello.choice);
    known?.dispose();
    const driver = new Driver(this.scene, this.physics, id, hello.name || "Your friend", hello.person, hello.choice, this.models, this.isRich);
    this.all.set(id, driver);
    this.sharing.onArrive(driver);
  }

  private remove(id: string) {
    const driver = this.all.get(id);
    this.strangers.delete(id);
    if (!driver) return;
    this.all.delete(id);
    driver.dispose();
    this.sharing.onLeave(driver);
  }

  update(dt: number, me: CarBody, camera: THREE.Vector3, hasHorn: boolean) {
    for (const driver of this.all.values()) driver.update(dt, me.position, camera, this.isGhostly);
    if (!this.wire || !this.all.size) return;
    const now = performance.now();
    if (now - this.pingAt > (this.pings < PINGS_FIRST ? 200 : PING_EVERY_MS)) {
      this.pingAt = now;
      this.pings++;
      const t = Math.round(now * 10) / 10 + parseInt(this.myId.slice(0, 2), 36) * 1e-5; // nobody else asks with this number
      this.asked.add(t);
      if (this.asked.size > 12) this.asked.delete(this.asked.values().next().value!);
      this.send({ type: "ping", t });
    }
    const { position: p, rotation: q, velocity: v, spin: w } = me;
    const isMoving = v.lengthSq() > 0.01 || w.lengthSq() > 0.01;
    if (now - this.sentAt < (isMoving ? MOVING_EVERY_MS : STILL_EVERY_MS)) return;
    this.sentAt = now;
    const clamp = (x: number, most: number) => Math.max(-most, Math.min(most, x));
    // The picture's moment is a little after the last step of the physics
    const late = this.physics.left * 1000;
    this.wire.send(packCar({
      t: now - late, x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w, vx: clamp(v.x, 149), vy: clamp(v.y, 149), vz: clamp(v.z, 149), wx: clamp(w.x, 39), wy: clamp(w.y, 39), wz: clamp(w.z, 39),
      steer: clamp(me.wheels[0].steer, 1.2), rpm: me.rpm, gas: me.controls.gas, isBraking: me.controls.brake > 0.04, hasHorn, isGhost: this.isGhostly,
    }), false);
  }

  /** You were put somewhere, perhaps into another car. */
  makeWay() {
    this.all.forEach((driver) => { driver.isApart = false; });
  }

  /** The nearest one who is here. */
  nearest(from: THREE.Vector3): { driver: Driver; distance: number } | null {
    let best: { driver: Driver; distance: number } | null = null;
    for (const driver of this.all.values()) {
      if (!driver.hasArrived || driver.isAway) continue;
      const distance = driver.position.distanceTo(from);
      if (!best || distance < best.distance) best = { driver, distance };
    }
    return best;
  }

  dispose() {
    this.watching.abort();
    this.all.forEach((driver) => driver.dispose());
    this.all.clear();
    this.wire = null;
  }
}
