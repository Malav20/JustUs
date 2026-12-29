// The other players on the island: tells them where you are, and shows where they are.

import * as THREE from "three";
import { standingStill, type AnimalLook, type Creature, type Motion } from "../animal/animal";
import { makeAnimal } from "../animal/make";
import { LANGUAGE, MessageJoiner, packState, readMessage, splitMessage, type Message, type Outgoing, type SharedLook, type State } from "../rules/messages";
import type { Marks } from "../rules/progress";
import { packRecords, type Entry, type Records } from "../rules/records";
import { Smoother } from "../rules/smoothing";
import type { Solids } from "../rules/solids";
import { groundHeight } from "../rules/terrain";
import type { Seat, Walker } from "../walker";
import type { Wire } from "@/call/wire";

const MOVING_EVERY_MS = 66;
const STILL_EVERY_MS = 500;

const shareLook = ({ coat, collar, outfits }: AnimalLook): SharedLook => ({ coat, collar, outfits: outfits || [] });
const wholeLook = (look: SharedLook): AnimalLook => ({ ...look, eyes: null });

/** Another player's animal. It has what a Walker has, so that both can be used the same way. */
export class Partner {
  animal: Creature;
  readonly position = new THREE.Vector3(0, -50, 0);
  readonly motion: Motion = standingStill();
  heading = 0;
  isSwimming = false;
  isDiving = false;
  isAway = false;
  /** No name over its head, in hide and seek. */
  isShy = false;
  hasArrived = false;
  /** How fast it goes, also when something carries it. */
  pace = 0;
  readonly smoother = new Smoother<State>();
  readonly joiner = new MessageJoiner();
  private readonly label: THREE.Sprite;
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");

  constructor(private readonly scene: THREE.Scene, readonly id: string, readonly name: string, readonly person: string, look: SharedLook, solids: Solids) {
    this.motion.floor = (x, z) => Math.max(groundHeight(x, z), solids.floorAt(x, z, this.position.y));
    this.animal = makeAnimal(wholeLook(look));
    this.animal.group.visible = false;
    this.label = makeLabel(name);
    scene.add(this.animal.group, this.label);
  }

  get size(): number {
    return this.animal.group.scale.x;
  }

  setLook(look: SharedLook) {
    this.animal.dispose();
    this.animal = makeAnimal(wholeLook(look));
    this.scene.add(this.animal.group);
  }

  update(dt: number, now: number, camera: THREE.Vector3, fur: number) {
    const shown = this.smoother.at(now);
    if (!shown) return;
    this.hasArrived = true;
    const { motion } = this;
    this.position.set(shown.x, shown.y, shown.z);
    this.heading = shown.heading;
    this.isSwimming = shown.isSwimming;
    this.isDiving = shown.isDiving;
    Object.assign(motion, { speed: shown.speed, turning: shown.turning, isInAir: shown.isInAir, verticalSpeed: shown.verticalSpeed, isSwimming: shown.isSwimming || shown.isDiving, lookYaw: shown.lookYaw || 0.001 });
    // Whoever looks at another tab for a moment has fallen asleep on the island
    motion.pose = this.isAway ? "nap" : shown.pose;
    // Whoever sits and still moves is in a boat: the boat has the speed, and not the paws
    if (this.isAway || (shown.pose !== "stand" && shown.speed > 0.15)) motion.speed = 0;
    this.pace = shown.speed;
    const { group } = this.animal;
    const distance = camera.distanceTo(this.position);
    group.visible = distance < 220;
    group.position.copy(this.position);
    group.quaternion.setFromEuler(this.euler.set(-shown.slopeX - (shown.isSwimming ? 0.22 : 0), this.heading, shown.slopeY * 0.7));
    if (shown.isDiving) group.position.y += 0.04 * Math.sin(now * 0.0021);
    if (group.visible) {
      this.animal.setDistance(distance, fur);
      this.animal.update(dt, motion);
    }
    this.label.visible = group.visible && !this.isShy && distance > 2.5;
    this.placeLabel();
    const size = Math.max(0.42, distance * 0.045);
    this.label.scale.set(size * 4, size, 1);
  }

  private placeLabel() {
    this.label.position.set(this.position.x, this.position.y + 1.3 * this.size, this.position.z);
  }

  /** Puts it on something that this device moves, such as a boat, instead of where its own news says. */
  ride({ x, y, z, heading, pitch = 0, roll = 0 }: Seat) {
    const { group } = this.animal;
    this.position.set(x, y, z);
    this.heading = heading;
    group.position.copy(this.position);
    group.quaternion.setFromEuler(this.euler.set(-pitch, heading, roll * 0.7));
    this.placeLabel();
  }

  dispose() {
    this.animal.dispose();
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
  g.font = "bold 62px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 12;
  g.lineJoin = "round";
  g.strokeStyle = "rgba(20,24,40,0.75)";
  g.fillStyle = "#ffffff";
  g.strokeText(name, 256, 66, 490);
  g.fillText(name, 256, 66, 490);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
  label.renderOrder = 5;
  return label;
}

/** What everyone is told, and what happens with what they tell. */
export interface Sharing {
  name: string;
  person: string;
  look(): AnimalLook;
  marks(): Marks;
  records(): Records;
  onShared(marks: Marks, records: Map<string, Entry>, who: string): void;
  onArrive(partner: Partner): void;
  onLeave(partner: Partner): void;
  onOldVersion(): void;
}

type Listener<T extends Message["type"]> = (partner: Partner, message: Extract<Message, { type: T }>) => void;

export class Partners {
  readonly all = new Map<string, Partner>();
  private wire: Wire | null = null;
  private readonly listeners = new Map<string, Listener<never>[]>();
  private sentAt = 0;
  private sentPose = "";
  private count = 0;
  private readonly watching = new AbortController();
  private readonly movers: (() => void)[] = [];

  constructor(private readonly scene: THREE.Scene, readonly solids: Solids, readonly myId: string, private readonly sharing: Sharing) {
    document.addEventListener("visibilitychange", () => this.send({ type: "away", isAway: document.hidden }), { signal: this.watching.signal });
  }

  connect(wire: Wire) {
    this.wire = wire;
    wire.onJoin = () => this.greet(true);
    wire.onLeave = (id) => this.remove(id);
    wire.onText = (from, text) => this.hear(from, text);
  }

  on<T extends Message["type"]>(type: T, listener: Listener<T>) {
    this.listeners.set(type, [...(this.listeners.get(type) || []), listener as unknown as Listener<never>]);
  }

  /** Runs in every frame right after everybody has moved, and before the camera looks. */
  afterMoving(mover: () => void) {
    this.movers.push(mover);
  }

  send(message: Outgoing) {
    if (!this.wire) return;
    for (const part of splitMessage(JSON.stringify(message), `${this.myId.slice(0, 6)}${(this.count++).toString(36)}`)) this.wire.send(part, true);
  }

  private greet(wantsReply: boolean) {
    const { sharing } = this;
    this.send({
      type: "hello", language: LANGUAGE, name: sharing.name, person: sharing.person, look: shareLook(sharing.look()),
      marks: [...sharing.marks()], records: packRecords(sharing.records()), wantsReply,
    });
    if (document.hidden) this.send({ type: "away", isAway: true });
    this.sentAt = 0; // and where you are, right away
  }

  private hear(from: string, text: string) {
    // Long hellos come in parts, before there is anybody to keep them for
    let joiner = this.all.get(from)?.joiner ?? this.strangers.get(from);
    if (!joiner) this.strangers.set(from, (joiner = new MessageJoiner()));
    const whole = joiner.add(text);
    const message = whole && readMessage(whole, Date.now());
    if (!message) return;
    if (message.type === "hello") return this.meet(from, message);
    const partner = this.all.get(from);
    if (!partner) return;
    if (message.type === "state") {
      partner.smoother.add(message, performance.now());
      return;
    }
    if (message.type === "look") partner.setLook(message.look);
    if (message.type === "away") partner.isAway = message.isAway;
    if (message.type === "marks") this.sharing.onShared(message.marks, new Map(), partner.name);
    if (message.type === "records") this.sharing.onShared(new Set(), message.records, partner.name);
    this.listeners.get(message.type)?.forEach((listener) => listener(partner, message as never));
  }

  private readonly strangers = new Map<string, MessageJoiner>();

  private meet(id: string, hello: Extract<Message, { type: "hello" }>) {
    if (hello.language !== LANGUAGE) return this.sharing.onOldVersion();
    if (hello.wantsReply) this.greet(false);
    const known = this.all.get(id);
    if (known && known.name === hello.name) known.setLook(hello.look);
    else {
      known?.dispose();
      const partner = new Partner(this.scene, id, hello.name || "Your friend", hello.person, hello.look, this.solids);
      this.all.set(id, partner);
      this.sharing.onArrive(partner);
    }
    this.sharing.onShared(hello.marks, hello.records, hello.name || "your friend");
  }

  private remove(id: string) {
    const partner = this.all.get(id);
    this.strangers.delete(id);
    if (!partner) return;
    this.all.delete(id);
    partner.dispose();
    this.sharing.onLeave(partner);
  }

  /** The nearest one who is here and awake. */
  nearest(from: THREE.Vector3): { partner: Partner; distance: number } | null {
    let best: { partner: Partner; distance: number } | null = null;
    for (const partner of this.all.values()) {
      if (!partner.hasArrived || partner.isAway) continue;
      const distance = partner.position.distanceTo(from);
      if (!best || distance < best.distance) best = { partner, distance };
    }
    return best;
  }

  update(dt: number, me: Walker, camera: THREE.Vector3, fur: number) {
    const now = performance.now();
    for (const partner of this.all.values()) partner.update(dt, now, camera, fur);
    this.movers.forEach((mover) => mover());
    if (!this.wire) return;
    const { motion, position } = me;
    const isMoving = motion.speed > 0.05 || motion.isInAir || me.isDiving || me.seat !== null || Math.abs(motion.turning) > 0.05;
    if (now - this.sentAt < (isMoving ? MOVING_EVERY_MS : STILL_EVERY_MS) && motion.pose === this.sentPose) return;
    this.sentAt = now;
    this.sentPose = motion.pose;
    this.wire.send(packState({
      t: now, x: position.x, y: position.y, z: position.z, heading: me.heading % (Math.PI * 2), speed: me.seat ? Math.max(0, me.seat.speed ?? 0) : motion.speed, turning: Math.max(-50, Math.min(50, motion.turning)),
      isInAir: motion.isInAir, isSwimming: me.isSwimming, isDiving: me.isDiving, verticalSpeed: Math.max(-50, motion.verticalSpeed), pose: motion.pose, lookYaw: motion.lookYaw, slopeX: me.tilt.x, slopeY: me.tilt.y,
    }), false);
  }

  shareLook() {
    this.send({ type: "look", look: shareLook(this.sharing.look()) });
  }

  dispose() {
    this.watching.abort();
    this.all.forEach((partner) => partner.dispose());
    this.all.clear();
    this.wire = null;
  }
}
