// Lying on a blanket under the night sky: stars to join into constellations, and shooting stars.

import * as THREE from "three";
import type { Partner } from "../net/partners";
import { BLANKETS, dateMark } from "../rules/date";
import { dayOf } from "../rules/daily";
import { MOST_LINES, MOST_SKIES, SKY, STARS, WISH_MS, addLine, deckHeight, dropLine, finish, hasLine, keyOf, namePlace, readLines, shootingStarAt, wordsAt, type Line } from "../rules/stars";
import type { Seat, Steering } from "../walker";
import { Builder, makeBuildingMaterials } from "../world/builder";
import { freeObject } from "./campfire";
import type { Offer } from "./quests";
import type { Frame, Part, ScreenState, Stage } from "./stage";
import { NightSky, buildBlanket, skyPoint } from "./star-shapes";

const REACH = 2.7;
const BESIDE = 0.36; // metres from the middle of the blanket to each of you
const LEAN = 0.15;
const LOOK_UP = 0.55;
const NIGHT = 0.93;
const TOGETHER_S = 25;
const SEEN_FROM = 90;
const COLORS: [string, string][] = [["#b8485a", "#8f3346"], ["#3f7f8c", "#2f6270"]];
const RAD = Math.PI / 180;

type Blanket = (typeof BLANKETS)[number];

/** Where something is on the screen, as shares of its width and height. Null behind you. */
export interface OnScreen {
  x: number;
  y: number;
}

export class Stars implements Part {
  private readonly sky: NightSky;
  private readonly materials = makeBuildingMaterials();
  private readonly blankets: { place: Blanket; y: number; object: THREE.Object3D }[];
  private lying: { place: Blanket; side: number; hold: Seat; pitch: number; distance: number } | null = null;
  private draft: Line[] = [];
  /** The star you go on drawing from, and the one of your partner. */
  private pencil: number | null = null;
  private theirs: number | null = null;
  private skies: { id: string; name: string; lines: Line[] }[] = [];
  /** The shooting stars that somebody has wished on, by their number. */
  private myWish = -1;
  private theirWish = -1;
  private togetherFor = 0;
  private untilTune = 4;
  private heardStar = -1;

  constructor(private readonly stage: Stage) {
    const { scene, island, partners, shared } = stage;
    this.sky = new NightSky(scene);
    this.blankets = BLANKETS.map((place, i) => {
      const y = deckHeight(place);
      const b = new Builder(island.solids);
      b.at(place.x, y, place.z, 0, () => buildBlanket(b, COLORS[i]));
      const object = b.finish(this.materials);
      scene.add(object);
      return { place, y, object };
    });
    shared.watch(() => this.readSkies());
    this.readSkies();
    partners.on("play", (partner, { part, what, n }) => { if (part === "stars") this.hear(partner, what, n); });
  }

  private tell(what: string, ...n: number[]) {
    this.stage.partners.send({ type: "play", part: "stars", what, n });
  }

  private hear(partner: Partner, what: string, n: number[]) {
    const { sound } = this.stage;
    const line: Line = [n[0], n[1]];
    if (what === "in") {
      // Whoever comes later gets to see what has been drawn so far
      this.draft.forEach((drawn) => this.tell("line", ...drawn));
      if (this.lying) this.tell("pencil", this.pencil ?? -1);
    } else if (what === "line") {
      const next = addLine(this.draft, line);
      if (next !== this.draft && this.lying) sound.play("twinkle", 0.84);
      this.draft = next;
    } else if (what === "drop") this.draft = dropLine(this.draft, line);
    else if (what === "clear") this.startAnew();
    else if (what === "pencil") this.theirs = STARS[n[0]] ? n[0] : null;
    else if (what === "out") this.theirs = null;
    else if (what === "wish") {
      this.theirWish = n[0];
      if (!this.shareWish() && this.lying) this.stage.quests.toast("🌠", `${partner.name} makes a wish. Quick, you too!`);
    }
    this.sky.showDraft(this.draft);
  }

  private startAnew() {
    this.draft = [];
    this.pencil = this.theirs = null;
    this.sky.showDraft(this.draft);
  }

  /** What has been saved here or on the other device. */
  private readSkies() {
    const known = new Set(this.skies.map(({ id }) => id));
    this.skies = this.stage.shared.list("sky").map(([id, { name, lines }]) => ({ id, name, lines: readLines(lines) }))
      .sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, MOST_SKIES);
    this.sky.showSaved(this.skies);
    // The drawing has just been given a name on the other device
    if (this.draft.length && this.skies.some(({ id, lines }) => !known.has(id) && this.draft.every((line) => hasLine(lines, line)))) this.startAnew();
  }

  // ── lying down and getting up ─────────────────────────────────────────────
  private spotOf({ x, z }: Blanket, side: number) {
    return { x: x + (side ? BESIDE : -BESIDE), z: z - 0.1 };
  }

  /** Who else is on a blanket. Seen from where they are, so it is right for late guests, too. */
  private companions(place: Blanket): { partner: Partner; side: number }[] {
    return [...this.stage.partners.all.values()].flatMap((partner) => {
      if (!partner.hasArrived || !["sit", "nap"].includes(partner.motion.pose)) return [];
      const side = [0, 1].find((s) => Math.hypot(this.spotOf(place, s).x - partner.position.x, this.spotOf(place, s).z - partner.position.z) < 0.3);
      return side === undefined ? [] : [{ partner, side }];
    });
  }

  offers(): Offer[] {
    const { me } = this.stage;
    if (this.lying || me.seat || me.isSwimming || me.isDiving) return [];
    return this.blankets.flatMap(({ place, y }) => {
      const distance = Math.hypot(me.position.x - place.x, me.position.z - place.z);
      return distance < REACH && Math.abs(me.position.y - y) < 1.5 ? [{ distance: distance * 0.8, action: "Sit down and look at the stars", use: () => this.lieDown(place) }] : [];
    });
  }

  private lieDown(place: Blanket) {
    const { me, view, clock, sound } = this.stage;
    const taken = this.companions(place).map(({ side }) => side);
    const nearer = me.position.x > place.x ? 1 : 0;
    const side = taken.includes(nearer) ? 1 - nearer : nearer;
    const hold: Seat = { ...this.spotOf(place, side), y: deckHeight(place) + 0.05, heading: 0, pose: "sit", roll: 0 };
    this.lying = { place, side, hold, pitch: view.pitch, distance: view.distance };
    me.seat = hold;
    this.togetherFor = 0;
    this.untilTune = 4;
    // From low behind you, with the two of you at the lower edge and the stars above
    view.yaw = 0;
    view.pitch = -0.2;
    view.distance = 1.9;
    view.focus = new THREE.Vector3(place.x, hold.y, place.z);
    view.gaze = this.gazeFor();
    clock.mood = NIGHT;
    this.tell("in");
    sound.play("letter", 0.75);
    this.show(null, null, false);
  }

  /** How far the view has to tilt up so that its lower edge just holds your two heads. */
  private gazeFor(up = 8.5): number {
    return (up + this.stage.view.camera.fov / 2 - 11.5) * RAD;
  }

  getUp() {
    const { lying } = this;
    if (!lying) return;
    const { me, view, clock, screen, partners } = this.stage;
    this.lying = null;
    this.pencil = null;
    if (me.seat === lying.hold) {
      me.seat = null;
      me.motion.pose = "stand";
    }
    me.motion.lookPitch = 0;
    partners.all.forEach((partner) => { partner.motion.lookPitch = 0; });
    view.gaze = view.focus = null;
    view.pitch = Math.max(0.2, lying.pitch);
    view.distance = lying.distance;
    clock.mood = null;
    screen.show({ gazing: null });
    this.tell("out");
  }

  // ── drawing ───────────────────────────────────────────────────────────────
  /** A star has been tapped: a line from the last one, and on from here. The same one again lifts the pencil. */
  tap(star: number) {
    if (!this.lying || !STARS[star]) return;
    const { quests, sound } = this.stage;
    const from = this.pencil;
    if (from !== null && from !== star) {
      const next = addLine(this.draft, [from, star]);
      if (next !== this.draft) {
        this.draft = next;
        this.tell("line", from, star);
        this.sky.showDraft(next);
      } else if (this.draft.length >= MOST_LINES) quests.toast("✏️", "That's a big one! There is no room for more lines");
    }
    this.pencil = from === star ? null : star;
    this.tell("pencil", this.pencil ?? -1);
    sound.play("twinkle", 0.9 + STARS[star].up / 120);
    this.refresh();
  }

  undo() {
    const line = this.draft[this.draft.length - 1];
    if (line) {
      this.draft = dropLine(this.draft, line);
      this.tell("drop", ...line);
      this.sky.showDraft(this.draft);
    }
    this.pencil = line?.[0] ?? null;
    this.tell("pencil", this.pencil ?? -1);
    this.refresh();
  }

  /** Gives the drawing a name, and keeps it in the sky. False when that isn't possible. */
  keep(name: string): boolean {
    const { shared, quests, sound, me } = this.stage;
    const value = finish(this.draft, name);
    if (!value || !this.lying) return false;
    const id = keyOf(this.draft);
    if (this.skies.length >= MOST_SKIES && !this.skies.some((sky) => sky.id === id)) {
      quests.toast("🌌", `Your sky is full with ${MOST_SKIES} of them. Take one down in the journal, under Us`);
      return false;
    }
    shared.change("sky", id, value);
    this.startAnew();
    this.tell("clear");
    sound.play("level", 0.75);
    quests.sparkles.burst(me.position.x, me.position.y + 1.1, me.position.z + 1.5, ["#ffe08a", "#ffffff", "#9fd0ff"], 40, 2.4, 1.6);
    quests.toast("🌌", `${value.name} shines over both islands now, every night`);
    if (this.companions(this.lying.place).some(({ partner }) => !partner.isAway)) this.reward();
    this.refresh();
    return true;
  }

  // ── shooting stars ────────────────────────────────────────────────────────
  private get canWish(): boolean {
    const now = Date.now(), star = shootingStarAt(now);
    return this.lying !== null && now > star.at && now < star.at + WISH_MS && this.myWish !== star.id && this.stage.island.sky.uniforms.uDark.value > 0.6;
  }

  wish() {
    if (!this.canWish) return;
    const { quests, sound, me } = this.stage;
    this.myWish = shootingStarAt(Date.now()).id;
    this.tell("wish", this.myWish);
    sound.play("heart", 1.2);
    quests.sparkles.burst(me.position.x, me.position.y + 1, me.position.z + 0.8, ["#ffe9b0", "#ffffff"], 18, 1.4, 1.4);
    if (!this.shareWish()) quests.toast("🌠", "You made a wish. Don't tell!");
    this.refresh();
  }

  /** Whether you both wished on the same one, and what comes of it. */
  private shareWish(): boolean {
    if (this.myWish !== this.theirWish || this.myWish < 0) return false;
    const { quests, sound, me } = this.stage;
    const mark = `date-wish-${dayOf(new Date())}`;
    quests.toast("💫", `You both wished on the same star${quests.has(mark) ? "" : "  +5 ❤"}`);
    quests.sparkles.burst(me.position.x, me.position.y + 1.1, me.position.z + 1, ["#ff8fa8", "#ffe08a", "#ffffff"], 46, 2.6, 1.8);
    sound.play("wake", 1.2);
    quests.add(mark);
    return true;
  }

  private reward() {
    const { quests } = this.stage;
    const mark = dateMark(dayOf(new Date()), "stars");
    if (quests.has(mark)) return;
    quests.toast("🌌", "A night under the stars, side by side  +5 ❤");
    quests.add(mark);
  }

  // ── for the screens ───────────────────────────────────────────────────────
  private show(others: string | null, words: string | null, canWish: boolean) {
    const now = this.stage.screen.read().gazing;
    const next: NonNullable<ScreenState["gazing"]> = { draft: this.draft, last: this.pencil, theirs: others ? this.theirs : null, with: others, words, canWish };
    if (now && (Object.keys(next) as (keyof typeof next)[]).every((key) => now[key] === next[key])) return;
    this.stage.screen.show({ gazing: next });
  }

  private refresh() {
    const now = this.stage.screen.read().gazing;
    if (now) this.show(now.with, now.words, this.canWish);
  }

  /** Where every star and every name is on the screen right now. */
  onScreen(): { stars: (OnScreen | null)[]; names: ({ id: string; name: string } & OnScreen)[] } {
    const { camera } = this.stage.view;
    const find = (at: { side: number; up: number }): OnScreen | null => {
      const p = skyPoint(at).add(camera.position).project(camera);
      return p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05 ? null : { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
    };
    return {
      stars: STARS.map(find),
      names: this.skies.flatMap(({ id, name, lines }) => {
        const at = lines.length ? find(namePlace(lines)) : null;
        return at ? [{ id, name, ...at }] : [];
      }),
    };
  }

  // ── every frame ───────────────────────────────────────────────────────────
  update({ dt, seconds, dark, camera, steering }: Frame): Steering | void {
    const { me, partners, view, sound } = this.stage;
    const now = Date.now(), star = shootingStarAt(now);
    this.materials.glow.emissiveIntensity = 0.15 + dark * 1.1;
    this.sky.update(seconds, dark, camera, this.lying !== null, star, now);
    for (const { place, object } of this.blankets) object.visible = Math.hypot(camera.x - place.x, camera.z - place.z) < SEEN_FROM && camera.y < 200;
    const { lying } = this;
    if (!lying) return;
    if (Math.hypot(steering.x, steering.z) > 0.3 || steering.isJumping || me.seat !== lying.hold) return this.getUp();

    const others = this.companions(lying.place);
    if (others.some(({ side, partner }) => side === lying.side && partners.myId > partner.id)) {
      // Both sat down in the same place
      lying.side = 1 - lying.side;
      Object.assign(lying.hold, this.spotOf(lying.place, lying.side));
    }
    const beside = others.find(({ side }) => side !== lying.side)?.partner ?? null;
    const awake = beside && !beside.isAway ? beside : null;
    // Heads up to the sky, and close together
    me.motion.lookPitch = LOOK_UP;
    if (beside) beside.motion.lookPitch = beside.isAway ? 0 : LOOK_UP;
    const roll = lying.hold.roll ?? 0;
    lying.hold.roll = roll + ((beside ? (lying.side ? LEAN : -LEAN) / 0.7 : 0) - roll) * (1 - Math.exp(-3 * dt));

    // Dragging the sky moves it, but no farther than there are stars
    const { fov, aspect } = view.camera;
    const half = Math.atan(Math.tan((fov / 2) * RAD) * aspect) / RAD;
    const turn = Math.max(4, SKY.side + 7 - half) * RAD;
    view.yaw = Math.max(-turn, Math.min(turn, Math.atan2(Math.sin(view.yaw), Math.cos(view.yaw))));
    view.gaze = Math.max(this.gazeFor(6), Math.min(this.gazeFor(Math.max(9, SKY.high + 7 - fov)), view.gaze ?? this.gazeFor()));

    this.togetherFor = awake ? this.togetherFor + dt : 0;
    if (this.togetherFor > TOGETHER_S) this.reward();
    if (now > star.at && now < star.at + 900 && this.heardStar !== star.id) {
      this.heardStar = star.id;
      sound.play("twinkle", 1.5);
    }
    this.untilTune -= dt;
    if (this.untilTune < 0) {
      this.untilTune = 34 + Math.random() * 22;
      sound.play("night", [1, 0.84, 1.12][Math.floor(Math.random() * 3)]);
    }
    this.show(awake?.name ?? null, wordsAt(now), this.canWish);
  }

  onGone() {
    this.theirs = null;
  }

  dispose() {
    this.sky.dispose();
    this.blankets.forEach(({ object }) => freeObject(object));
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}
