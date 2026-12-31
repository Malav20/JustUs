// Runs the story, the villagers' favours, the finds and the daily surprises, and tells the
// screens in components/cats what to show.

import * as THREE from "three";
import { realLook } from "../world/real/mode";
import { dayOf, treatOf, wishMark, wishesOf } from "../rules/daily";
import { LEVEL_OUTFITS, findOutfit, ownedOutfits } from "../rules/outfits";
import { FISH_COUNT, YARN_COUNT, countHearts, countMarks, friendshipOf, joinMarks, type Marks } from "../rules/progress";
import { BEACON_HEIGHT, SHORE_PLACES } from "../rules/shore";
import { BOOKS, BOTH_LIGHTS, BOTH_MARK, awakeOf, isBothOver, marksOf, storyPlace, type Chapter } from "../rules/story";
import { groundHeight, landAt, type LandId } from "../rules/terrain";
import { BELLS, HIDDEN_PLACES } from "../rules/treasures";
import { VILLAGERS, favourMarks, favourState, hasMet, landOf, type Villager, type VillagerId } from "../rules/villagers";
import type { Sound } from "../sound";
import type { Walker } from "../walker";
import { makeBuildingMaterials } from "../world/builder";
import type { Island } from "../world/island";
import { Beacons } from "./beacon";
import { Folk } from "./folk";
import { freeItem, makeItem, yarnColor } from "./item-shapes";
import { thingsToFind, type Lying } from "./quest-items";
import { tellFind, tellNews } from "./quest-news";
import type { Compass, Errand, Offer, PlayState, Popup } from "./quest-types";
import { Sparkles } from "./sparkles";
import { isWishTrue } from "./wishes";

export type { Compass, Offer, PlayState, Popup, Toast } from "./quest-types";

interface Item extends Omit<Lying, "spot"> {
  at: THREE.Vector3;
  reach: number;
  object: THREE.Object3D | null;
  beacon: THREE.Mesh | null;
  rest?: number;
}

export interface QuestHooks {
  onSave(marks: Marks): void;
  /** For the other devices. */
  onAdd(marks: string[]): void;
}

const AUTO_REACH = 1.15;
const SPARKLE = ["#ffe08a", "#ffffff", "#ffb7c5"];
const DRAWN_FROM = 65;
const MANY = 4; // so much at once is not told one by one

export class Quests {
  readonly compass: { current: Compass | null } = { current: null };
  /** Points the arrow somewhere else for a while, such as at the next ring in a race. */
  target: { x: number; z: number } | null = null;
  /** Somebody on the island has something to say for your own path, see paths.ts. */
  private errand: Errand | null = null;
  private marks: Set<string>;
  private state: PlayState;
  private readonly watchers = new Set<() => void>();
  private readonly popups: Popup[] = [];
  private readonly items = new Map<string, Item>();
  private readonly folk: Folk[];
  readonly sparkles: Sparkles;
  private readonly materials = makeBuildingMaterials();
  private readonly beacons: Beacons;
  private readonly chatted = new Map<VillagerId, number>();
  private readonly chattedToday = new Set<VillagerId>();
  private toastCount = 0;
  /** Where the bee was last, so that it flies on from there. */
  private readonly beeFrom = new THREE.Vector3();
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
    this.beacons = new Beacons(scene, "#ffd76a");
    this.folk = VILLAGERS.map((villager) => new Folk(scene, island.solids, villager));
    this.state = { marks: this.marks, day: dayOf(new Date()), land: landAt(me.position.z), goal: { title: "", text: "", count: null }, favours: [], action: null, popup: null, toasts: [] };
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
    if (news.length > MANY) this.toast("💞", `You and ${who} have put your adventures together`);
    else for (const text of news.map((mark) => tellNews(mark, who))) if (text) this.toast(...text);
    for (const id of ownedOutfits(this.marks)) {
      const outfit = owned.has(id) || news.length > MANY ? null : findOutfit(id);
      if (outfit && !news.some((mark) => mark.startsWith("chapter-"))) this.toast(outfit.icon, `New in your wardrobe: ${outfit.name}`);
    }
  }

  /** Takes over what was kept online: things you know about, so without a fuss. */
  catchUp(marks: Marks) {
    const news = [...marks].filter((mark) => !this.marks.has(mark));
    if (!news.length) return;
    this.apply(news, true);
    if (news.length > MANY) this.toast("💞", "You go on where you stopped last time");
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

  private apply(news: string[], isQuiet = false) {
    const before = countHearts(this.marks);
    this.marks = joinMarks(this.marks, new Set(news));
    const after = countHearts(this.marks);
    this.hooks.onSave(this.marks);
    if (after > before && !isQuiet) {
      const [from, to] = [friendshipOf(before).level, friendshipOf(after).level];
      for (let level = from + 1; level <= to; level++) {
        const outfit = LEVEL_OUTFITS[level];
        if (outfit) this.open({ kind: "reward", title: `Friendship level ${level}`, text: "Look what your hearts have grown into!", outfit });
        else { this.toast("💞", `Friendship level ${level}!`); this.sound.play("level"); }
      }
    }
    this.refresh();
  }

  setErrand(errand: Errand | null) {
    if (errand?.id === this.errand?.id) return;
    this.errand = errand;
    this.refresh();
  }

  /** Works out the goal, and puts things on the islands or takes them away. */
  private refresh() {
    const { marks } = this;
    const { land } = this.state;
    this.island.awake = awakeOf(marks);
    const place = storyPlace(marks, land);
    const step = place?.step;
    const wanted = new Map<string, Omit<Item, "object" | "beacon">>();
    for (const { spot, ...thing } of thingsToFind(marks, place, this.state.day)) {
      // Things in the water float
      const y = spot.y ?? (spot.onGround ? groundHeight(spot.x, spot.z) : Math.max(groundHeight(spot.x, spot.z), this.island.solids.floorAt(spot.x, spot.z, 500)));
      wanted.set(thing.mark, { ...thing, at: new THREE.Vector3(spot.x, Math.max(-0.12, y), spot.z), reach: spot.reach ?? 2.1 });
    }

    for (const [mark, item] of this.items) {
      if (wanted.has(mark)) continue;
      if (item.object) freeItem(item.object, this.materials);
      item.beacon?.removeFromParent();
      this.items.delete(mark);
    }
    for (const [mark, item] of wanted) if (!this.items.has(mark)) this.items.set(mark, this.putDown(item));

    for (const folk of this.folk) {
      const state = favourState(folk.villager, marks);
      const { id } = folk.villager;
      const isInStory = (step?.kind === "talk" && step.villager === id) || this.errand?.villager === id;
      folk.setSign(isInStory ? "story" : state === "ready" ? "thanks" : state === "none" ? "favour" : null);
      folk.isPlaying = folk.villager.favour.item === "tag" && state === "busy";
    }

    const parts = step?.spots ? marksOf(step) : [];
    this.show({
      marks,
      goal: place
        ? { title: `${place.number + 1}. ${place.chapter.title}`, text: step?.goal ?? "Read the letter", count: parts.length > 1 ? `${parts.filter((mark) => marks.has(mark)).length}/${parts.length}` : null }
        : { title: land === "home" ? "Your island" : "Bramble's island", text: this.leftToFind(land), count: null },
      favours: VILLAGERS.filter((v) => ["busy", "ready"].includes(favourState(v, marks))).map((v) => {
        const all = favourMarks(v);
        const isReady = favourState(v, marks) === "ready";
        return { text: isReady ? `Go back to ${v.name}` : v.favour.goal, count: isReady || all.length < 2 ? null : `${all.filter((mark) => marks.has(mark)).length}/${all.length}` };
      }),
    });
    if (place && !step) this.finishChapter(place.chapter);
    if (isBothOver(marks) && !marks.has(BOTH_MARK)) this.tellOfBothLights();
  }

  private leftToFind(land: LandId): string {
    if (land === "shore") {
      const bells = BELLS.length - countMarks(this.marks, "bell-");
      return bells ? `Still hidden: ${bells} little bell${bells > 1 ? "s" : ""}` : "The lamp is lit, and there is always room in the spring";
    }
    const yarn = YARN_COUNT - countMarks(this.marks, "yarn-"), fish = FISH_COUNT - countMarks(this.marks, "fish-");
    if (yarn + fish) return `Still hidden: ${yarn} yarn balls and ${fish} golden fish`;
    return "Every day brings new wishes and a present";
  }

  private finishChapter(chapter: Chapter) {
    if (this.popups.some((popup) => popup.kind === "letter")) return;
    const { land, chapters } = BOOKS[this.state.land];
    const isLast = chapter === chapters[chapters.length - 1];
    const atHome = land === "home";
    if (isLast) this.celebrate(land);
    this.open({
      kind: "letter", chapter,
      onEnd: () => {
        this.open({
          kind: "reward", outfit: chapter.outfit,
          title: !isLast ? `Chapter ${chapters.indexOf(chapter) + 1} complete` : atHome ? "The light is back" : "The Answer is ready",
          text: !isLast ? `This was tucked in with the ${atHome ? "letter" : "page"}.` : atHome ? "From tonight on, everyone at sea can see it: somebody is here." : "Two seats, one sail, and a lamp that knows where home is.",
        });
        this.add(`chapter-${chapter.id}`);
      },
    });
  }

  private celebrate(land: LandId) {
    this.sound.play("finale");
    if (land === "home") this.sparkles.fireworks(116, 34, 6, 26);
    else this.sparkles.fireworks(SHORE_PLACES.beacon.x, BEACON_HEIGHT + 22, SHORE_PLACES.beacon.z, 26);
  }

  /** Once the lamps on both islands burn, whichever story was over first. */
  private tellOfBothLights() {
    if (this.popups.some((popup) => popup.kind === "letter")) return;
    this.open({
      kind: "letter", chapter: BOTH_LIGHTS,
      onEnd: () => {
        this.celebrate("home");
        this.celebrate("shore");
        this.open({ kind: "reward", outfit: BOTH_LIGHTS.outfit, title: "Two lights", text: "From now on the two lamps answer each other, every single night.  +20 ❤" });
        this.add(BOTH_MARK);
      },
    });
  }

  private putDown(item: Omit<Item, "object" | "beacon">): Item {
    const { look, mark, at } = item;
    const number = Number(mark.split("-").pop());
    const color = look === "yarn" ? yarnColor(number) : look === "glass" ? storyPlace(this.marks, this.state.land)?.step?.color : undefined;
    const object = look && makeItem(look, this.materials, color);
    if (object) {
      object.position.copy(look === "bee" && this.beeFrom.distanceTo(at) < 60 ? this.beeFrom : at);
      object.rotation.y = Number.isFinite(number) ? number * 1.3 : 0;
      if (realLook.isOn && at.y > 0 && look !== "bee" && look !== "chick") {
        // Place each find on its own lowest point, including slanted tools.
        if (look === "fish") object.rotation.z = Math.PI / 2;
        item.rest = -new THREE.Box3().setFromObject(object, true).min.y;
      }
      this.scene.add(object);
    }
    return { ...item, object, beacon: item.isStory ? this.beacons.put(at) : null };
  }

  // ── every frame ───────────────────────────────────────────────────────────
  update(dt: number, seconds: number, camera: THREE.Vector3, yaw: number, isUsing: boolean, isSpeaking: boolean, fur: number, offers: Offer[]) {
    const { me } = this;
    const land = landAt(me.position.z);
    if (land !== this.state.land) {
      this.show({ land });
      this.refresh();
      this.toast("📖", `${BOOKS[land].title}: ${this.state.goal.text}`);
    }
    this.sparkles.update(dt);
    this.beacons.shimmer(seconds);
    for (const folk of this.folk) folk.update(dt, seconds, me.position, camera, fur);
    for (const item of this.items.values()) {
      const { object, at, look, isStill, beacon } = item;
      if (beacon) Beacons.thin(beacon, camera);
      if (!object) continue;
      object.visible = camera.distanceTo(at) < DRAWN_FROM;
      if (!object.visible) continue;
      if (look === "bee") {
        this.buzz(object, at, dt, seconds);
        continue;
      }
      if (item.rest !== undefined) {
        object.position.y = at.y + item.rest;
        continue;
      }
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

  /** The bee flies over from the last blossom, and then goes round and round the next one. */
  private buzz(bee: THREE.Object3D, at: THREE.Vector3, dt: number, seconds: number) {
    const { x, z } = bee.position;
    const goal = new THREE.Vector3(at.x + Math.cos(seconds * 2.2) * 0.45, at.y + 1.05 + 0.12 * Math.sin(seconds * 7), at.z + Math.sin(seconds * 2.2) * 0.45);
    const gap = goal.distanceTo(bee.position);
    bee.position.lerp(goal, Math.min(1, (5.5 * dt) / Math.max(0.05, gap))); // she never hurries
    bee.position.y = Math.max(bee.position.y, groundHeight(bee.position.x, bee.position.z) + 0.7);
    if (Math.hypot(bee.position.x - x, bee.position.z - z) > 1e-4) bee.rotation.y = Math.atan2(bee.position.x - x, bee.position.z - z);
    this.beeFrom.copy(bee.position);
  }

  private aim(yaw: number) {
    const { position } = this.me;
    const step = storyPlace(this.marks, this.state.land)?.step;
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
    const step = item.isStory ? storyPlace(this.marks, this.state.land)?.step : null;
    this.sparkles.burst(at.x, at.y + 0.5, at.z, look === "glass" && step?.color ? [step.color, "#ffffff"] : SPARKLE);
    if (step?.id === "crystal") this.sound.play("bell", 0.6 * 1.16 ** countMarks(this.marks, "crystal-")); // each a little higher
    else this.sound.play(item.isStory ? "wake" : mark.startsWith("bell-") ? "bell" : "find");
    if (step?.id === "dig") this.me.animal.speak(0.3);
    const news = tellFind(mark, step, this.marks);
    if (news) this.toast(...news);
    this.add(mark);
    if (step?.after && storyPlace(this.marks, this.state.land)?.step !== step) this.toast("✨", step.after);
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
    this.sound.speak(folk.walker.animal.coat.species, 0.8, villager.voice ?? 1);
    folk.walker.animal.speak(0.5);
    this.chattedToday.add(villager.id);
    const say = (lines: string[], onEnd?: () => void) => this.open({ kind: "talk", villager, lines, onEnd });

    const step = storyPlace(marks, this.state.land)?.step;
    if (step?.kind === "talk" && step.villager === villager.id) return say(step.lines!, () => this.add(`${step.id}-1`));
    const { errand } = this;
    if (errand?.villager === villager.id) return say(errand.lines, errand.onHeard);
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
    const lines = this.island.sky.uniforms.uDark.value > 0.6 ? villager.chatAtNight : storyPlace(marks, landOf(villager)) ? villager.chat : [villager.chatAfterStory, ...villager.chat];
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
    const shoreChats = VILLAGERS.filter((v) => this.chattedToday.has(v.id) && landOf(v) === "shore").length;
    const doings = { me: this.me, isSpeaking, chats: this.chattedToday.size, shoreChats };
    for (const wish of wishesOf(day, this.state.land)) {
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
    this.beacons.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
    this.watchers.clear();
  }
}
