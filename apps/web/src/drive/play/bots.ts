// The computer drivers of a race. One device drives them, with the same cars and the same physics as yours,
// and tells the other one where they are. If that device leaves, the other one goes on from there.

import * as THREE from "three";
import { CarView, newPoses } from "../car/car-view";
import type { CarModels } from "../car/models";
import { Driver } from "../net/drivers";
import { NameTag, showTo, type SeenCar } from "../net/seen-car";
import { CarBody } from "../physics/car";
import type { PhysicsWorld } from "../physics/world";
import { findCar } from "../rules/cars";
import type { Ground } from "../rules/ground";
import type { ClockGap } from "../rules/guess";
import type { Entrant } from "../rules/line-up";
import type { CarState } from "../rules/messages";
import type { Strength } from "../rules/race";
import type { RacingLine } from "../rules/racing-line";
import type { Road } from "../rules/roads";
import { Pilot, type Neighbour } from "./pilot";

const TELL_EVERY_MS = 95;
const TAG_REACH = 130; // metres
const clamp = (x: number, most: number) => Math.max(-most, Math.min(most, x));

export interface BotHost {
  readonly scene: THREE.Scene;
  readonly physics: PhysicsWorld;
  readonly models: CarModels;
  readonly isRich: boolean;
  readonly ground: Ground;
  readonly road: Road;
  readonly line: RacingLine;
  /** The players' cars that can be touched. */
  players(): Iterable<Neighbour>;
  tell(state: CarState): void;
  /** Somebody put this one back on the road. */
  onMoved(number: number, x: number, z: number): void;
}

/** A computer driver that this device drives. */
class OwnBot implements SeenCar {
  readonly id: string;
  readonly view: CarView;
  readonly body: CarBody;
  readonly pilot: Pilot;
  readonly isAway = false;
  readonly hasArrived = true;
  private readonly poses = newPoses();
  private readonly tag: NameTag;
  private brakeLight = 0;

  constructor(private readonly host: BotHost, readonly entrant: Entrant, strength: Strength, at: { x: number; z: number; heading: number; speed: number }) {
    const { scene, physics, models, isRich, ground, road, line } = host, spec = findCar(entrant.car);
    this.id = `bot${entrant.number}`;
    this.view = new CarView(spec, models, entrant.paint, isRich);
    this.body = new CarBody(physics, spec, { x: at.x, y: ground.heightAt(at.x, at.z) + 0.03, z: at.z }, at.heading);
    if (at.speed > 1) this.put(at.x, at.z, at.heading, at.speed);
    this.tag = new NameTag(scene, entrant.name, TAG_REACH);
    this.pilot = new Pilot(road, line, spec, strength, entrant.character);
    this.pilot.body = this.body;
    this.pilot.onStuck = (along) => this.back(along);
    physics.join(this.pilot);
    scene.add(this.view.group);
  }

  get position(): THREE.Vector3 { return this.view.group.position; }
  get state() { return { rpm: this.body.rpm, gas: this.body.gas, hasHorn: false }; }

  put(x: number, z: number, heading: number, speed: number) {
    this.body.placeAt({ x, y: this.host.ground.heightAt(x, z) + 0.03, z }, heading, speed);
  }

  /** Back on the road, where nobody is. */
  private back(along: number) {
    const { road, line, onMoved } = this.host, others = [...this.pilot.neighbours()];
    for (let behind = 0; behind < 100; behind += 9) {
      const at = road.at(along - behind, line.across[road.step(Math.round((along - behind) / road.spacing), 0)]);
      if (others.some(({ x, z }) => Math.hypot(x - at.x, z - at.z) < 9)) continue;
      this.put(at.x, at.z, at.heading, 0);
      return onMoved(this.entrant.number, at.x, at.z);
    }
  }

  update(dt: number, camera: THREE.Vector3) {
    const { body, view, poses } = this;
    body.show(view.group.position, view.group.quaternion, poses);
    this.brakeLight += ((body.controls.brake > 0.04 ? 1 : 0) - this.brakeLight) * Math.min(1, dt * 22);
    showTo(camera, view);
    view.update(poses, { lamps: 1, brake: this.brakeLight, isFlying: body.up.y < 0.7 });
    this.tag.update(camera, view, body.isGhost ? 0.5 : 1);
  }

  pack(t: number): CarState {
    const { position: p, rotation: q, velocity: v, spin: w, wheels, controls } = this.body;
    return {
      t, x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w, vx: clamp(v.x, 149), vy: clamp(v.y, 149), vz: clamp(v.z, 149), wx: clamp(w.x, 39), wy: clamp(w.y, 39), wz: clamp(w.z, 39),
      steer: clamp(wheels[0].steer, 1.2), rpm: this.body.rpm, gas: controls.gas, isBraking: controls.brake > 0.04, hasHorn: false, isGhost: this.body.isGhost, bot: this.entrant.number,
    };
  }

  dispose() {
    this.host.physics.part(this.pilot);
    this.view.dispose();
    this.body.dispose();
    this.tag.dispose();
  }
}

type Bot = OwnBot | Driver;

export class Bots {
  private cars: Bot[];
  private readonly finished = new Set<number>();
  private toldAt = 0;
  private turn = 0;

  /** clock: of the device that drives them. Null if it is this one. */
  constructor(private readonly host: BotHost, readonly entrants: Entrant[], private readonly strength: Strength, places: { x: number; z: number; heading: number }[], clock: ClockGap | null) {
    this.cars = entrants.map((entrant, i) => (clock ? this.others(entrant, clock) : this.own(entrant, { ...places[i], speed: 0 })));
  }

  get isMine(): boolean { return this.cars[0] instanceof OwnBot; }
  get all(): readonly Bot[] { return this.cars; }
  of(number: number): Bot { return this.cars[number - 1]; }

  private own(entrant: Entrant, at: { x: number; z: number; heading: number; speed: number }): OwnBot {
    const bot = new OwnBot(this.host, entrant, this.strength, at);
    bot.pilot.neighbours = () => this.around(bot);
    return bot;
  }

  private others(entrant: Entrant, clock: ClockGap): Driver {
    const { scene, physics, models, isRich } = this.host;
    return new Driver(scene, physics, `bot${entrant.number}`, entrant.name, "", { car: entrant.car, paint: entrant.paint }, models, isRich, { clock, tagReach: TAG_REACH });
  }

  /** Everybody that one of them has to look out for. */
  private *around(me: OwnBot): Generator<Neighbour> {
    yield* this.host.players();
    for (const bot of this.cars) if (bot !== me && bot instanceof OwnBot && !bot.body.isGhost) yield { x: bot.body.position.x, z: bot.body.position.z, vx: bot.body.velocity.x, vz: bot.body.velocity.z };
  }

  /** now: seconds since the start. isGhost: you have finished, and they drive through you. */
  update(dt: number, now: number, me: THREE.Vector3, camera: THREE.Vector3, isGhost: boolean) {
    for (const bot of this.cars) {
      if (bot instanceof Driver) bot.update(dt, me, camera, isGhost);
      else {
        if (now >= 0) bot.pilot.sinceStart ??= now;
        bot.update(dt, camera);
      }
    }
    const at = performance.now();
    if (!this.isMine || at - this.toldAt < TELL_EVERY_MS / this.cars.length) return;
    // One after the other, so that the line is used evenly
    this.toldAt = at;
    this.turn = (this.turn + 1) % this.cars.length;
    this.host.tell((this.cars[this.turn] as OwnBot).pack(at - this.host.physics.left * 1000));
  }

  hear(number: number, state: CarState) {
    const bot = this.cars[number - 1];
    if (bot instanceof Driver) bot.guess.add(state, performance.now());
  }

  /** It rolls on, and nobody can run into it any more. */
  finish(number: number) {
    this.finished.add(number);
    const bot = this.cars[number - 1];
    if (!(bot instanceof OwnBot)) return;
    bot.pilot.hasFinished = true;
    bot.body.setGhost(true);
  }

  /** The device that drove them is gone: this one goes on. now: seconds since the start. */
  takeOver(now: number) {
    this.cars = this.cars.map((old, i) => {
      if (old instanceof OwnBot) return old;
      const entrant = this.entrants[i], { road } = this.host, motion = old.guess.at(performance.now());
      const { x, z } = motion ?? road.at(0), heading = motion ? Math.atan2(2 * (motion.qx * motion.qz + motion.qw * motion.qy), 1 - 2 * (motion.qx ** 2 + motion.qy ** 2)) : 0;
      old.dispose();
      const bot = this.own(entrant, { x, z, heading, speed: Math.hypot(old.state?.vx ?? 0, old.state?.vz ?? 0) });
      if (now >= 0) bot.pilot.sinceStart = now;
      return bot;
    });
    this.finished.forEach((number) => this.finish(number));
  }

  /** The other device drives them from now on. */
  follow(clock: ClockGap) {
    this.cars = this.cars.map((old, i) => {
      if (old instanceof Driver) return old;
      old.dispose();
      return this.others(this.entrants[i], clock);
    });
  }

  dispose() {
    this.cars.forEach((bot) => bot.dispose());
    this.cars = [];
  }
}
