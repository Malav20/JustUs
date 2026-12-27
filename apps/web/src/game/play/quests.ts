// Runs the story, the villagers' favours, the finds and the daily surprises, and tells the
// screens in components/cats what to show.

import * as THREE from "three";
import { dayOf, presentOf, treatOf, wishMark, wishesOf } from "../rules/daily";
import { LEVEL_OUTFITS, findOutfit, ownedOutfits } from "../rules/outfits";
import { FISH_COUNT, YARN_COUNT, countHearts, countMarks, friendshipOf, joinMarks, type Marks } from "../rules/progress";
import { CHAPTERS, awakeOf, marksOf, storyPlace, type Chapter, type Spot } from "../rules/story";
import { groundHeight } from "../rules/terrain";
import type { NoteValue } from "../rules/records";
import { FISH, HIDDEN_PLACES, YARN } from "../rules/treasures";
import { VILLAGERS, favourMarks, favourState, hasMet, type Villager, type VillagerId } from "../rules/villagers";
import type { Sound } from "../sound";
import type { Walker } from "../walker";
import { makeBuildingMaterials } from "../world/builder";
import type { Island } from "../world/island";
import { Folk } from "./folk";
import { freeItem, makeItem, yarnColor, type ItemLook } from "./item-shapes";
import { Sparkles } from "./sparkles";
import { isWishTrue } from "./wishes";

export type Popup =
  | { kind: "talk"; villager: Villager; lines: string[]; onEnd?: () => void }
  | { kind: "letter"; chapter: Chapter; onEnd?: () => void }
  | { kind: "reward"; title: string; text: string; outfit: string; onEnd?: () => void }
  | { kind: "note"; id: string; note: NoteValue; isMine: boolean; onEnd?: () => void };

export interface Toast {
  id: number;
  icon: string;
  text: string;
}

export interface PlayState {
  marks: Marks;
  day: string;
  goal: { title: string; text: string; count: string | null };
  favours: { text: string; count: string | null }[];
  /** What the paw button does here, or null. */
  action: string | null;
  popup: Popup | null;
  toasts: Toast[];
}

/** Which way the goal is. Changes all the time, so it is read and not announced. */
export interface Compass {
  /** From straight ahead, positive to the right. */
  turn: number;
  metres: number;
}

interface Item {
  mark: string;
  look: ItemLook | null;
  at: THREE.Vector3;
  reach: number;
  /** Null for things that you pick up by walking over them. */
  action: string | null;
  object: THREE.Object3D | null;
  beacon: THREE.Mesh | null;
  isStill: boolean;
  isStory: boolean;
}

/** Something that the paw button could do right here. */
export interface Offer {
  distance: number;
  action: string;
  use: () => void;
}

export interface QuestHooks {
  onSave(marks: Marks): void;
  /** For the other devices. */
  onAdd(marks: string[]): void;
}

const AUTO_REACH = 1.15;
const SPARKLE = ["#ffe08a", "#ffffff", "#ffb7c5"];
const DRAWN_FROM = 65;

export class Quests {
  readonly compass: { current: Compass | null } = { current: null };
  /** Points the arrow somewhere else for a while, such as at the next ring in a race. */
  target: { x: number; z: number } | null = null;
  private marks: Set<string>;
  private state: PlayState;
  private readonly watchers = new Set<() => void>();
  private readonly popups: Popup[] = [];
  private readonly items = new Map<string, Item>();
  private readonly folk: Folk[];
  readonly sparkles: Sparkles;
  private readonly materials = makeBuildingMaterials();
  private readonly beaconShape = makeBeaconShape();
  private readonly beaconMaterial = new THREE.MeshBasicMaterial({ color: "#ffd76a", vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  private readonly chatted = new Map<VillagerId, number>();
  private readonly chattedToday = new Set<VillagerId>();
  private toastCount = 0;
  private untilCheck = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly island: Island,
    private readonly me: Walker,
    private readonly sound: Sound,
    saved: Marks,
    private readonly hooks: QuestHooks,
  ) {
    this.marks = new Set(saved);
    this.sparkles = new Sparkles(scene);
    this.folk = VILLAGERS.map((villager) => new Folk(scene, island.solids, villager));
    this.state = { marks: this.marks, day: dayOf(new Date()), goal: { title: "", text: "", count: null }, favours: [], action: null, popup: null, toasts: [] };
    this.refresh();
  }

  // ── for the screens ───────────────────────────────────────────────────────
  readonly subscribe = (watcher: () => void) => {
    this.watchers.add(watcher);
    return () => { this.watchers.delete(watcher); };
  };
  readonly read = () => this.state;

  private show(changes: Partial<PlayState>) {
    this.state = { ...this.state, ...changes };
    this.watchers.forEach((watcher) => watcher());
  }

  closePopup() {
    const popup = this.popups.shift();
    popup?.onEnd?.(); // this may open the next one
    const next = this.popups[0] || null;
    if (next === this.state.popup) return;
    this.show({ popup: next });
    if (next) this.announce(next);
  }

  open(popup: Popup) {
    this.popups.push(popup);
    if (this.popups.length > 1) return;
    this.show({ popup });
    this.announce(popup);
  }

  private announce(popup: Popup) {
    if (popup.kind === "letter") this.sound.play("letter");
    if (popup.kind === "reward") this.sound.play("level");
  }

  toast(icon: string, text: string) {
    const id = ++this.toastCount;
    this.show({ toasts: [...this.state.toasts, { id, icon, text }].slice(-4) });
    setTimeout(() => this.show({ toasts: this.state.toasts.filter((toast) => toast.id !== id) }), 3800);
  }

  // ── progress ──────────────────────────────────────────────────────────────
  /** Takes over what was done on another device. */
  join(marks: Marks, who: string) {
    const news = [...marks].filter((mark) => !this.marks.has(mark));
    if (!news.length) return;
    const owned = ownedOutfits(this.marks);
    this.apply(news);
    this.sound.play("heart");
    // A handful of news is something that has just happened; more is catching up
    if (news.length > 4) this.toast("💞", `You and ${who} have put your adventures together`);
    else for (const text of news.map((mark) => tellNews(mark, who))) if (text) this.toast(...text);
    for (const id of ownedOutfits(this.marks)) {
      const outfit = owned.has(id) || news.length > 4 ? null : findOutfit(id);
      if (outfit && !news.some((mark) => mark.startsWith("chapter-"))) this.toast(outfit.icon, `New in your wardrobe: ${outfit.name}`);
    }
  }

  /** Something has been done here. */
  add(...marks: string[]) {
    const news = marks.filter((mark) => !this.marks.has(mark));
    if (!news.length) return;
    this.hooks.onAdd(news);
    this.apply(news);
  }

  has(mark: string): boolean {
    return this.marks.has(mark);
  }

  private apply(news: string[]) {
    const before = countHearts(this.marks);
    this.marks = joinMarks(this.marks, new Set(news));
    const after = countHearts(this.marks);
    this.hooks.onSave(this.marks);
    if (after > before) {
      const [from, to] = [friendshipOf(before).level, friendshipOf(after).level];
      for (let level = from + 1; level <= to; level++) {
        const outfit = LEVEL_OUTFITS[level];
        if (outfit) this.open({ kind: "reward", title: `Friendship level ${level}`, text: "Look what your hearts have grown into!", outfit });
        else { this.toast("💞", `Friendship level ${level}!`); this.sound.play("level"); }
      }
    }
    this.refresh();
  }

  /** Works out the goal, and puts things on the island or takes them away. */
  private refresh() {
    const { marks } = this;
    this.island.awake = awakeOf(marks);
    const place = storyPlace(marks);
    const wanted = new Map<string, Omit<Item, "object" | "beacon">>();
    const want = (mark: string, spot: Spot, look: ItemLook | null, options: { action?: string | null; isStory?: boolean; isStill?: boolean } = {}) => {
      if (marks.has(mark)) return;
      // Things in the water float
      const y = spot.y ?? (spot.onGround ? groundHeight(spot.x, spot.z) : Math.max(groundHeight(spot.x, spot.z), this.island.solids.floorAt(spot.x, spot.z, 500)));
      wanted.set(mark, { mark, look, at: new THREE.Vector3(spot.x, Math.max(-0.12, y), spot.z), reach: spot.reach ?? 2.1, action: options.action ?? null, isStory: Boolean(options.isStory), isStill: Boolean(options.isStill) });
    };

    const step = place?.step;
    if (place && step && step.kind !== "talk") {
      const look = step.look && !["none", "lantern", "stone"].includes(step.look) ? (step.look as ItemLook) : null;
      for (const { mark, spot } of place.open) want(mark, spot, look, { action: step.kind === "visit" ? null : step.action, isStory: true, isStill: look === "cross" });
    }
    for (const villager of VILLAGERS) {
      const { item, spots } = villager.favour;
      if (item === "tag" || favourState(villager, marks) !== "busy") continue;
      spots.forEach((spot, i) => want(`favour-${villager.id}-${i + 1}`, spot, item, { isStill: item === "mushroom" || item === "lily" }));
    }
    YARN.forEach((spot, i) => want(`yarn-${i + 1}`, spot, "yarn"));
    FISH.forEach((spot, i) => want(`fish-${i + 1}`, spot, "fish"));
    const present = presentOf(this.state.day);
    want(present.mark, present, "present", { action: "Open the present" });

    for (const [mark, item] of this.items) {
      if (wanted.has(mark)) continue;
      if (item.object) freeItem(item.object, this.materials);
      item.beacon?.removeFromParent();
      this.items.delete(mark);
    }
    for (const [mark, item] of wanted) if (!this.items.has(mark)) this.items.set(mark, this.putDown(item));

    for (const folk of this.folk) {
      const state = favourState(folk.villager, marks);
      const isInStory = step?.kind === "talk" && step.villager === folk.villager.id;
      folk.setSign(isInStory ? "story" : state === "ready" ? "thanks" : state === "none" ? "favour" : null);
      folk.isPlaying = folk.villager.favour.item === "tag" && state === "busy";
    }

    const parts = step?.spots ? marksOf(step) : [];
    this.show({
      marks,
      goal: place
        ? { title: `${place.number + 1}. ${place.chapter.title}`, text: step?.goal ?? "Read the letter", count: parts.length > 1 ? `${parts.filter((mark) => marks.has(mark)).length}/${parts.length}` : null }
        : { title: "Your island", text: this.leftToFind(), count: null },
      favours: VILLAGERS.filter((v) => ["busy", "ready"].includes(favourState(v, marks))).map((v) => {
        const all = favourMarks(v);
        const isReady = favourState(v, marks) === "ready";
        return { text: isReady ? `Go back to ${v.name}` : v.favour.goal, count: isReady || all.length < 2 ? null : `${all.filter((mark) => marks.has(mark)).length}/${all.length}` };
      }),
    });
    if (place && !step) this.finishChapter(place.chapter);
  }

  private leftToFind(): string {
    const yarn = YARN_COUNT - countMarks(this.marks, "yarn-"), fish = FISH_COUNT - countMarks(this.marks, "fish-");
    if (yarn + fish) return `Still hidden: ${yarn} yarn balls and ${fish} golden fish`;
    return "Every day brings new wishes and a present";
  }

  private finishChapter(chapter: Chapter) {
    if (this.popups.some((popup) => popup.kind === "letter")) return;
    const isLast = chapter === CHAPTERS[CHAPTERS.length - 1];
    if (isLast) this.celebrate();
    this.open({
      kind: "letter", chapter,
      onEnd: () => {
        this.open({
          kind: "reward", outfit: chapter.outfit,
          title: isLast ? "The light is back" : `Chapter ${CHAPTERS.indexOf(chapter) + 1} complete`,
          text: isLast ? "From tonight on, everyone at sea can see it: somebody is here." : "This was tucked in with the letter.",
        });
        this.add(`chapter-${chapter.id}`);
      },
    });
  }

  private celebrate() {
    this.sound.play("finale");
    this.sparkles.fireworks(116, 34, 6, 26);
  }

  private putDown(item: Omit<Item, "object" | "beacon">): Item {
    const { look, mark, at } = item;
    const number = Number(mark.split("-").pop());
    const color = look === "yarn" ? yarnColor(number) : look === "glass" ? storyPlace(this.marks)?.step?.color : undefined;
    const object = look && makeItem(look, this.materials, color);
    if (object) {
      object.position.copy(at);
      object.rotation.y = number * 1.3;
      this.scene.add(object);
    }
    let beacon: THREE.Mesh | null = null;
    if (item.isStory) {
      beacon = new THREE.Mesh(this.beaconShape, this.beaconMaterial);
      beacon.position.copy(at);
      beacon.renderOrder = 3;
      this.scene.add(beacon);
    }
    return { ...item, object, beacon };
  }

  // ── every frame ───────────────────────────────────────────────────────────
  update(dt: number, seconds: number, camera: THREE.Vector3, yaw: number, isUsing: boolean, isSpeaking: boolean, fur: number, offers: Offer[]) {
    const { me } = this;
    this.sparkles.update(dt);
    this.beaconMaterial.opacity = 0.2 + 0.06 * Math.sin(seconds * 2.4);
    for (const folk of this.folk) folk.update(dt, seconds, me.position, camera, fur);
    for (const item of this.items.values()) {
      const { object, at, look, isStill, beacon } = item;
      // Thinner as you come close, so that it never hides what it points at
      if (beacon) beacon.scale.x = beacon.scale.z = Math.max(0.001, Math.min(1.6, (camera.distanceTo(at) - 5) / 14));
      if (!object) continue;
      object.visible = camera.distanceTo(at) < DRAWN_FROM;
      if (!object.visible) continue;
      const lift = look === "cross" ? 0.05 : look === "chick" ? 0.23 + 0.16 * Math.abs(Math.sin(seconds * 5 + at.x)) : isStill ? 0.24 : 0.46 + 0.09 * Math.sin(seconds * 2 + at.x);
      object.position.y = at.y + lift;
      if (!isStill) object.rotation.y += dt * (look === "chick" ? 0.8 : 1.4);
    }

    // What the paw button would do: the nearest of everything in reach
    let best: Offer | null = null;
    const offer = (distance: number, action: string, use: () => void) => { if (!best || distance < best.distance) best = { distance, action, use }; };
    for (const { distance, action, use } of offers) offer(distance, action, use);
    for (const item of [...this.items.values()]) {
      const distance = me.position.distanceTo(item.at);
      if (item.action === null) {
        if (distance < (item.isStory ? 5 : AUTO_REACH * me.size + 0.3)) this.take(item);
      } else if (distance < item.reach) offer(distance, item.action, () => this.take(item));
    }
    for (const folk of this.folk) {
      const distance = me.position.distanceTo(folk.walker.position);
      if (folk.isPlaying) {
        if (distance < 1.25) this.tag(folk);
      } else if (distance < 2.5) offer(distance, `Talk to ${folk.villager.name}`, () => this.talk(folk));
    }
    const found = best as Offer | null;
    const action = this.popups.length ? null : found?.action ?? null;
    if (action !== this.state.action) this.show({ action });
    if (isUsing && action) found!.use();

    this.aim(yaw);
    this.untilCheck -= dt;
    if (this.untilCheck < 0 || isSpeaking) {
      this.untilCheck = 0.4;
      this.checkAround(isSpeaking);
    }
  }

  private aim(yaw: number) {
    const { position } = this.me;
    const step = storyPlace(this.marks)?.step;
    let target: THREE.Vector3 | null = this.target && new THREE.Vector3(this.target.x, position.y, this.target.z);
    if (!target && step?.kind === "talk") target = this.folk.find((folk) => folk.villager.id === step.villager)!.walker.position;
    if (!target) {
      let nearest = Infinity;
      for (const item of this.items.values()) {
        const distance = item.isStory ? position.distanceTo(item.at) : Infinity;
        if (distance < nearest) [nearest, target] = [distance, item.at];
      }
    }
    if (!target) {
      this.compass.current = null;
      return;
    }
    const towards = Math.atan2(target.x - position.x, target.z - position.z);
    this.compass.current = { turn: Math.atan2(Math.sin(yaw - towards), Math.cos(yaw - towards)), metres: Math.hypot(target.x - position.x, target.z - position.z) };
  }

  private take(item: Item) {
    const { mark, look, at } = item;
    if (this.marks.has(mark)) return;
    const step = item.isStory ? storyPlace(this.marks)?.step : null;
    this.sparkles.burst(at.x, at.y + 0.5, at.z, look === "glass" && step?.color ? [step.color, "#ffffff"] : SPARKLE);
    this.sound.play(item.isStory ? "wake" : "find");
    if (mark.startsWith("yarn-")) this.toast("🧶", `Yarn ball ${countMarks(this.marks, "yarn-") + 1} of ${YARN_COUNT}  +2 ❤`);
    else if (mark.startsWith("fish-")) this.toast("🐟", `Golden fish ${countMarks(this.marks, "fish-") + 1} of ${FISH_COUNT}  +2 ❤`);
    else if (mark.startsWith("present-")) this.toast("🎁", "Today's present is full of hearts!  +6 ❤");
    else if (step?.id === "dig") {
      const [icon, text] = [["🥾", "An old boot. Keep digging!"], ["🧅", "Another onion. Sunny will be proud."], ["🎶", "Something is singing down there!"]][countMarks(this.marks, "dig-")];
      this.toast(icon, text);
      this.me.animal.speak(0.3);
    }
    else if (mark.startsWith("favour-")) this.toast("🐾", "Got it!");
    this.add(mark);
    if (step?.after && storyPlace(this.marks)?.step !== step) this.toast("✨", step.after);
  }

  private tag(folk: Folk) {
    const next = favourMarks(folk.villager).find((mark) => !this.marks.has(mark));
    if (!next || !folk.canBeCaught) return;
    const { x, y, z } = folk.walker.position;
    this.sparkles.burst(x, y + 0.6, z, ["#8fd3ff", "#ffffff"]);
    this.sound.play("find");
    this.toast("🏃", ["Caught! Two more times!", "Caught again! One more!", "Three times! You're the champions!"][countMarks(this.marks, `favour-${folk.villager.id}-`)]);
    folk.rest(3.2);
    this.add(next);
  }

  private talk(folk: Folk) {
    const { villager } = folk;
    const { marks } = this;
    folk.face(this.me.position);
    this.me.faceTo(folk.walker.position);
    this.sound.speak(folk.walker.animal.coat.species, 0.8, villager.id === "pepper" ? 1.35 : villager.id === "captain" ? 0.75 : 1);
    folk.walker.animal.speak(0.5);
    this.chattedToday.add(villager.id);
    const say = (lines: string[], onEnd?: () => void) => this.open({ kind: "talk", villager, lines, onEnd });

    const step = storyPlace(marks)?.step;
    if (step?.kind === "talk" && step.villager === villager.id) return say(step.lines!, () => this.add(`${step.id}-1`));
    const { favour, id } = villager;
    const state = favourState(villager, marks);
    if (state === "ready") {
      return say(favour.thanks, () => {
        this.open({ kind: "reward", title: `A gift from ${villager.name}`, text: "For being such a help.  +8 ❤", outfit: favour.outfit });
        this.add(`favour-done-${id}`);
      });
    }
    if (state === "busy") return say([favour.hint]);
    if (!hasMet(id, marks)) return say([villager.chat[0]], () => this.add(`met-${id}`));
    if (state === "none") {
      return say(favour.ask, () => {
        this.toast("📌", favour.goal);
        this.add(`favour-asked-${id}`);
      });
    }

    const treat = treatOf(this.state.day, id, marks);
    if (treat) {
      const keepsake = villager.keepsakes.find((k) => k.id === treat.keepsake);
      return say([keepsake ? `I've been keeping this for you: ${keepsake.name.toLowerCase()}!` : "I don't have a present today. But I do have a hug!"], () => {
        this.sparkles.burst(this.me.position.x, this.me.position.y + 1, this.me.position.z, ["#ff8fa8", "#ffffff"]);
        this.sound.play("heart");
        this.toast(keepsake?.icon ?? "🤗", `${keepsake?.name ?? `A hug from ${villager.name}`}  +3 ❤`);
        this.add(treat.mark, ...(keepsake ? [`keep-${keepsake.id}`] : []));
      });
    }
    const lines = this.island.sky.uniforms.uDark.value > 0.6 ? villager.chatAtNight : storyPlace(marks) ? villager.chat : [villager.chatAfterStory, ...villager.chat];
    const turn = this.chatted.get(id) ?? 0;
    this.chatted.set(id, turn + 1);
    return say([lines[turn % lines.length]]);
  }

  /** Places, wishes and the date don't need a look at every frame. */
  private checkAround(isSpeaking: boolean) {
    const day = dayOf(new Date());
    if (day !== this.state.day) {
      this.chattedToday.clear();
      this.show({ day });
      this.refresh();
    }
    const { x, y, z } = this.me.position;
    for (const place of HIDDEN_PLACES) {
      if (this.marks.has(place.id) || Math.hypot(x - place.x, z - place.z) > place.reach || (place.above !== undefined && y < place.above)) continue;
      this.sound.play("find");
      this.toast("📍", `You found a secret place: ${place.name}  +5 ❤`);
      this.add(place.id);
    }
    const doings = { me: this.me, isSpeaking, chats: this.chattedToday.size };
    for (const wish of wishesOf(day)) {
      const mark = wishMark(day, wish);
      if (this.marks.has(mark) || !isWishTrue(wish.id, doings)) continue;
      this.sparkles.burst(x, y + 1, z, ["#ff8fa8", "#ffe08a", "#ffffff"], 34);
      this.sound.play("heart");
      this.toast(wish.icon, `A wish came true: ${wish.text}  +4 ❤`);
      this.add(mark);
    }
  }

  dispose() {
    this.folk.forEach((folk) => folk.dispose());
    this.items.forEach((item) => {
      if (item.object) freeItem(item.object, this.materials);
      item.beacon?.removeFromParent();
    });
    this.sparkles.dispose();
    this.beaconShape.dispose();
    this.beaconMaterial.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
    this.watchers.clear();
  }
}

/** What the other one has just done, or null when it isn't worth telling. */
function tellNews(mark: string, who: string): [icon: string, text: string] | null {
  const [start] = mark.split("-");
  const news: Record<string, [string, string]> = {
    yarn: ["🧶", `${who} found a yarn ball!  +2 ❤`],
    fish: ["🐟", `${who} found a golden fish!  +2 ❤`],
    place: ["📍", `${who} found a secret place!  +5 ❤`],
    present: ["🎁", `${who} opened today's present!  +6 ❤`],
    wish: ["💫", `${who} made a wish come true!  +4 ❤`],
    treat: ["🐾", `${who} got a treat from a villager!  +3 ❤`],
    catch: ["🎣", `${who} caught something new!  +3 ❤`],
  };
  if (mark.startsWith("favour-done-")) return ["💛", `${who} did a favour!  +8 ❤`];
  return news[start] ?? null;
}

/** A shaft of light that fades out towards the top. */
function makeBeaconShape(): THREE.BufferGeometry {
  const shape = new THREE.CylinderGeometry(0.34, 0.42, 16, 16, 6, true).translate(0, 8, 0);
  const position = shape.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) colors.fill(Math.max(0, 1 - position.getY(i) / 16) ** 1.5, i * 3, i * 3 + 3);
  shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return shape;
}
