// Your own path: what lies there for you, who has something to say to you, and where you meet at
// the end. What the tasks are is in rules/adventures.ts, and what you do together in reunion.ts.

import * as THREE from "three";
import { dayOf } from "../rules/daily";
import { adventureNow, areBothDone, otherRole, pathPlace, roleOf, type Adventure, type PathPlace, type Role } from "../rules/paths";
import { DOCKS } from "../rules/sailing";
import { isStepDone } from "../rules/story";
import { groundHeight, landAt } from "../rules/terrain";
import { findVillager } from "../rules/villagers";
import type { Steering } from "../walker";
import { makeBuildingMaterials } from "../world/builder";
import { Beacons } from "./beacon";
import { freeItem, makeItem, type ItemLook } from "./item-shapes";
import type { Compass, Offer } from "./quests";
import { Reunion } from "./reunion";
import type { Frame, Part, PathView, Stage } from "./stage";

const COLOR = "#74f0b4";
const CHECK_S = 0.4;
const SEEN_FROM = 65;
const STANDS: ItemLook[] = ["mushroom", "lily", "plank", "leaf", "jar", "cloth"];

/** Both of you have swapped paths when this number is odd. */
export const SWAP = "paths";

interface Thing {
  mark: string;
  at: THREE.Vector3;
  reach: number;
  look: ItemLook | null;
  object: THREE.Object3D | null;
  beacon: THREE.Mesh;
}

export class Paths implements Part {
  readonly compass: { current: Compass | null } = { current: null };
  private readonly materials = makeBuildingMaterials();
  private readonly beacons: Beacons;
  private readonly reunion: Reunion;
  private adventure: Adventure | null = null;
  private place: PathPlace | null = null;
  private things: Thing[] = [];
  private meeting: THREE.Mesh | null = null;
  private goal: { x: number; z: number } | null = null;
  private untilCheck = 0;
  private key = "";
  private theirs = -1;

  constructor(private readonly stage: Stage) {
    this.beacons = new Beacons(stage.scene, COLOR);
    this.reunion = new Reunion(stage, (adventure, role) => this.reward(adventure, role));
    let swaps = this.swaps;
    stage.shared.watch(() => {
      if (swaps === this.swaps) return;
      swaps = this.swaps;
      this.untilCheck = 0;
      stage.quests.toast("🔄", "You have swapped paths");
    });
  }

  private get partner() {
    const [partner] = this.stage.partners.all.values();
    return partner ?? null;
  }

  private get swaps(): number {
    return this.stage.shared.read("state", SWAP)?.n ?? 0;
  }

  private get role(): Role {
    const { name, person } = this.stage;
    return roleOf({ name, person }, this.partner, this.swaps % 2 === 1);
  }

  // ── what is to be done ────────────────────────────────────────────────────
  private check() {
    if (this.reunion.isBusy) {
      this.key = ""; // the card comes back afterwards
      return;
    }
    const { quests, me } = this.stage;
    const { marks } = quests.read();
    const day = dayOf(new Date()), { role, partner } = this;
    const key = [marks.size, day, role, partner?.id, landAt(me.position.z)].join(" ");
    if (key === this.key) return;
    this.key = key;
    const before = this.adventure;
    this.adventure = adventureNow(marks, day);
    const { adventure } = this;
    if (adventure?.id !== before?.id) this.theirs = -1;
    this.place = adventure && pathPlace(adventure, role, marks);
    this.putThings(role);
    const step = this.place?.step;
    quests.setErrand(step?.kind === "talk" ? { id: step.id, villager: step.villager!, lines: step.lines!, onHeard: () => this.finishPart(`${step.id}-1`) } : null);
    this.reunion.prepare(adventure && areBothDone(adventure, marks) ? adventure : null, role);
    this.showView(role);
    if (adventure && before && adventure.id !== before.id) quests.toast("👣", `New paths for two: ${adventure.title}`);
    if (adventure) this.tellOfPartner(adventure, role);
  }

  /** Puts down what is still to be found on your path, and a light over the meeting point. */
  private putThings(role: Role) {
    const { adventure, place, stage } = this;
    const { scene, island, quests } = stage;
    this.clear();
    const step = place?.step;
    if (step && step.kind !== "talk") {
      const look = step.look && !["none", "lantern", "stone"].includes(step.look) ? (step.look as ItemLook) : null;
      this.things = place.open.map(({ mark, spot }, i) => {
        const ground = groundHeight(spot.x, spot.z);
        const at = new THREE.Vector3(spot.x, spot.onGround ? ground : Math.max(ground, island.solids.floorAt(spot.x, spot.z, ground + 1.5)), spot.z);
        const object = look && makeItem(look, this.materials, step.color);
        if (object) {
          object.position.copy(at);
          object.rotation.y = i * 1.9;
          scene.add(object);
        }
        return { mark, at, look, object, reach: spot.reach ?? 2.1, beacon: this.beacons.put(at) };
      });
    }
    const isOpen = adventure !== null && areBothDone(adventure, quests.read().marks);
    if (adventure && !step && (isOpen || !adventure.meet.isSecret)) {
      const { x, z } = adventure.meet;
      this.meeting = this.beacons.put(new THREE.Vector3(x, groundHeight(x, z), z));
    }
    this.goal = this.goalOf(role);
  }

  private goalOf(role: Role): { x: number; z: number } | null {
    const { adventure, place } = this;
    if (!adventure || !place) return null;
    if (place.step?.kind === "talk") return findVillager(place.step.villager!).at;
    if (place.step) return null; // the nearest thing, see aim()
    const isOpen = pathPlace(adventure, otherRole(role), this.stage.quests.read().marks).step === null;
    return isOpen || !adventure.meet.isSecret ? adventure.meet : null;
  }

  private clear() {
    for (const { object, beacon } of this.things) {
      if (object) freeItem(object, this.materials);
      beacon.removeFromParent();
    }
    this.things = [];
    this.meeting?.removeFromParent();
    this.meeting = null;
  }

  private showView(role: Role) {
    const { adventure, place, stage } = this;
    if (!adventure || !place) return stage.screen.show({ path: null });
    const other = pathPlace(adventure, otherRole(role), stage.quests.read().marks);
    const partner = this.partner?.name ?? null;
    const isElsewhere = landAt(stage.me.position.z) !== adventure.land;
    let text = place.step?.goal ?? "";
    if (!place.step) {
      const { meet } = adventure;
      if (!other.step) text = `Meet ${partner ?? "each other"} ${meet.place}`;
      else if (meet.isSecret) text = `Your half is complete. Without ${partner ? `${partner}'s` : "the other"} half it is only paper`;
      else text = partner ? `Your part is done! Wait for ${partner} ${meet.place}` : "Your part is done! The rest is for the two of you";
    }
    if (isElsewhere) text = `Take the boat to ${adventure.land === "shore" ? "Bramble's island" : "your island"}: ${text[0].toLowerCase()}${text.slice(1)}`;
    const view: PathView = {
      role,
      icon: adventure.icon, title: adventure.title, text, count: isElsewhere ? null : place.count, partner,
      mine: { done: place.done, all: place.all }, theirs: { done: other.done, all: other.all },
    };
    stage.screen.show({ path: view });
  }

  private tellOfPartner(adventure: Adventure, role: Role) {
    const { quests, sound } = this.stage;
    const { done, all } = pathPlace(adventure, otherRole(role), quests.read().marks);
    const before = this.theirs;
    this.theirs = done;
    const { partner } = this;
    if (before < 0 || done <= before || !partner) return;
    const { name } = partner;
    if (done < all) return quests.toast("👣", `${name}: ${done} of ${all} done`);
    sound.play("heart");
    quests.toast("👣", this.place?.step ? `${name}'s part is done. Now you!` : `Both paths are done! Meet ${name} ${adventure.meet.place}`);
  }

  // ── doing it ──────────────────────────────────────────────────────────────
  private take({ mark, at, look }: Thing) {
    const { quests, sound } = this.stage;
    quests.sparkles.burst(at.x, at.y + 0.5, at.z, [COLOR, "#ffffff", "#ffe08a"]);
    if (look === "note") sound.play("bell", this.role === "lion" ? 0.5 : 1);
    else sound.play("find");
    this.finishPart(mark);
  }

  private finishPart(mark: string) {
    const { quests, sound } = this.stage;
    const { adventure } = this;
    const step = this.place?.step;
    if (!adventure || !step || quests.has(mark)) return;
    quests.add(mark);
    const { marks } = quests.read();
    if (isStepDone(step, marks)) {
      if (step.after) quests.toast(adventure.icon, step.after);
      sound.play("wake");
    }
    this.check();
    if (this.place?.count && !isStepDone(step, marks)) quests.toast(adventure.icon, `${this.place.count.replace("/", " of ")}`);
    if (this.adventure === adventure && !this.place?.step) {
      sound.play("level");
      if (areBothDone(adventure, marks)) quests.toast("👣", `Both paths are done! Meet ${adventure.meet.place}`);
    }
  }

  private reward(adventure: Adventure, role: Role) {
    const { quests } = this.stage;
    const hearts = `+${adventure.hearts} ❤`;
    if (adventure.outfits) quests.open({ kind: "reward", outfit: adventure.outfits[role], title: adventure.title, text: `${adventure.end}  ${hearts}` });
    else quests.toast(adventure.icon, `${adventure.end}  ${hearts}`);
    quests.add(adventure.mark);
    this.check();
  }

  offers(): Offer[] {
    if (this.reunion.isBusy) return this.reunion.offers();
    const step = this.place?.step;
    const { me } = this.stage;
    const offers = this.reunion.offers();
    if (!step?.action) return offers;
    for (const thing of this.things) {
      const distance = me.position.distanceTo(thing.at);
      if (distance < thing.reach) offers.push({ distance: distance * 0.9, action: step.action, use: () => this.take(thing) });
    }
    return offers;
  }

  // ── every frame ───────────────────────────────────────────────────────────
  update(frame: Frame): Steering | void {
    const { dt, seconds, camera } = frame;
    const { me, view } = this.stage;
    this.untilCheck -= dt;
    if (this.untilCheck < 0) {
      this.untilCheck = CHECK_S;
      this.check();
    }
    this.beacons.shimmer(seconds);
    this.materials.glow.emissiveIntensity = 0.7 + 0.3 * Math.sin(seconds * 4);
    if (this.meeting) {
      Beacons.thin(this.meeting, camera);
      this.meeting.visible = !this.reunion.isBusy;
    }
    for (const { object, beacon, at, look } of this.things) {
      Beacons.thin(beacon, camera);
      if (!object) continue;
      object.visible = camera.distanceTo(at) < SEEN_FROM;
      const isStill = look !== null && STANDS.includes(look);
      object.position.y = at.y + (look === "firefly" ? 0.95 + 0.2 * Math.sin(seconds * 1.7 + at.x) : isStill ? 0.24 : 0.46 + 0.09 * Math.sin(seconds * 2 + at.x));
      if (look === "firefly") object.position.x = at.x + 0.35 * Math.sin(seconds * 1.1 + at.z);
      if (!isStill) object.rotation.y += dt * 1.4;
    }
    if (this.place?.step?.kind === "visit") {
      const thing = this.things.find(({ at }) => me.position.distanceTo(at) < 4.5);
      if (thing) this.take(thing);
    }
    this.aim(view.yaw);
    return this.reunion.update(frame);
  }

  private aim(yaw: number) {
    const { position } = this.stage.me;
    const { adventure } = this;
    let to = this.goal;
    if (!to) {
      let nearest = Infinity;
      for (const { at } of this.things) {
        const distance = Math.hypot(at.x - position.x, at.z - position.z);
        if (distance < nearest) [nearest, to] = [distance, at];
      }
    }
    // On the wrong island: to the boat first
    const land = landAt(position.z);
    if (adventure && adventure.land !== land) to = DOCKS.find((dock) => dock.land === land)?.deck ?? to;
    if (!to || !adventure) {
      this.compass.current = null;
      return;
    }
    const towards = Math.atan2(to.x - position.x, to.z - position.z);
    this.compass.current = { turn: Math.atan2(Math.sin(yaw - towards), Math.cos(yaw - towards)), metres: Math.hypot(to.x - position.x, to.z - position.z) };
  }

  onGone(id: string) {
    this.reunion.gone(id);
  }

  dispose() {
    this.clear();
    this.reunion.dispose();
    this.beacons.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}
