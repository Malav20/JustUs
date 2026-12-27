// What only two can do: nuzzle, wash each other, hold tails, and hide and seek. One asks, the
// other says yes. Each device then moves its own animal.

import * as THREE from "three";
import type { Partner } from "../net/partners";
import { dayOf, pairWishMark, pairWishOf } from "../rules/daily";
import type { PairKind } from "../rules/messages";
import { PLACES } from "../rules/terrain";
import { STAY, type Steering } from "../walker";
import { Dance } from "./dance";
import type { Offer } from "./quests";
import { stayClose, walkAlong, type Frame, type Part, type Stage } from "./stage";

export const PAIR_NAMES: Record<PairKind, { ask: string; doing: string; icon: string }> = {
  nuzzle: { ask: "nuzzle", doing: "Nuzzle", icon: "💞" },
  wash: { ask: "wash your ears", doing: "Wash each other", icon: "🛁" },
  tails: { ask: "hold tails", doing: "Hold tails", icon: "🐾" },
  hide: { ask: "play hide and seek", doing: "Hide and seek", icon: "🙈" },
  dance: { ask: "dance with you", doing: "Dance", icon: "💃" },
};

const ANSWER_S = 14;
const ASK_REACH = 9;
const COUNT_S = 20;
const SEEK_S = 150;
const FOUND_REACH = 2.1;

interface Pair {
  kind: PairKind;
  partner: Partner;
  /** Seconds since it began. */
  age: number;
  /** For nuzzling and washing: where to stand, and seconds since both stood there. */
  spot: THREE.Vector3 | null;
  heading: number;
  close: number;
  /** For hide and seek. */
  isHider: boolean;
}

export class Together implements Part {
  private pair: Pair | null = null;
  private invite: { partner: Partner; kind: PairKind; left: number } | null = null;
  private asked: { partner: Partner; kind: PairKind; left: number } | null = null;
  private walked = 0;
  private untilHeart = 0;
  readonly dance: Dance;
  /** Seconds left to ask for another dance with one key. */
  private again = 0;

  constructor(private readonly stage: Stage) {
    this.dance = new Dance(stage);
    const { partners, quests, sound } = stage;
    partners.on("ask", (partner, { kind }) => {
      if (this.pair) return partners.send({ type: "answer", kind, isYes: false });
      // Both had the same idea at the same time
      if (this.asked?.partner === partner && this.asked.kind === kind) return this.begin(kind, partner, stage.partners.myId < partner.id);
      this.invite = { partner, kind, left: ANSWER_S };
      sound.play("heart");
      this.showAsking();
    });
    partners.on("answer", (partner, { kind, isYes }) => {
      if (this.asked?.partner !== partner || this.asked.kind !== kind) return;
      this.asked = null;
      this.showAsking();
      if (isYes) this.begin(kind, partner, true);
      else quests.toast("🙃", `${partner.name} is busy right now`);
    });
    partners.on("stop", (partner) => { if (this.pair?.partner === partner) this.end(); });
    partners.on("found", (partner) => { if (this.pair?.partner === partner && this.pair.kind === "hide") this.finishHiding(true); });
    partners.on("speak", (partner) => {
      partner.animal.speak(0.45);
      const near = Math.max(0, 1 - partner.position.distanceTo(stage.me.position) / 40);
      sound.speak(partner.animal.coat.species, near * near);
    });
  }

  /** Whether there is somebody to ask right now. */
  get canAsk(): boolean {
    const nearest = this.stage.partners.nearest(this.stage.me.position);
    return !this.pair && nearest !== null && nearest.distance < ASK_REACH;
  }

  ask(kind: PairKind) {
    const { partners, me, quests } = this.stage;
    const nearest = partners.nearest(me.position);
    if (this.pair) return;
    if (!nearest) return quests.toast("🐾", "You need two for this. Ask your partner to come over!");
    if (nearest.distance > ASK_REACH) return quests.toast("🐾", `Go to ${nearest.partner.name} first`);
    if (kind === "dance" && !this.dance.canDance) return quests.toast("💃", "You need firm ground under your paws to dance. Get up first!");
    if (this.invite?.partner === nearest.partner && this.invite.kind === kind) return this.answer(true);
    this.asked = { partner: nearest.partner, kind, left: ANSWER_S };
    partners.send({ type: "ask", kind });
    this.showAsking();
  }

  answer(isYes: boolean) {
    const { invite } = this;
    if (!invite) return;
    if (isYes && invite.kind === "dance" && !this.dance.canDance) return this.stage.quests.toast("💃", "Get up first, and then dance!");
    this.invite = null;
    this.showAsking();
    this.stage.partners.send({ type: "answer", kind: invite.kind, isYes });
    if (isYes) this.begin(invite.kind, invite.partner, false);
  }

  /** Whoever wants to stop, tells the other one. */
  stop() {
    if (!this.pair) return;
    this.stage.partners.send({ type: "stop", kind: this.pair.kind });
    this.end();
  }

  leave(partner: Partner) {
    if (this.invite?.partner === partner) this.invite = null;
    if (this.asked?.partner === partner) this.asked = null;
    if (this.pair?.partner === partner) this.end();
    this.showAsking();
  }

  private showAsking() {
    const { invite, asked } = this;
    this.stage.screen.show({
      invite: invite && { name: invite.partner.name, kind: invite.kind },
      asked: asked && { name: asked.partner.name, kind: asked.kind },
    });
  }

  private begin(kind: PairKind, partner: Partner, isAsker: boolean) {
    const { me, quests, sound, screen } = this.stage;
    this.invite = this.asked = null;
    this.walked = this.again = 0;
    this.pair = { kind, partner, age: 0, spot: null, heading: 0, close: 0, isHider: kind === "hide" && isAsker };
    screen.show({ pair: kind });
    this.showAsking();
    sound.play("wake");
    if (kind === "nuzzle" || kind === "wash") {
      // Meet in the middle, face to face. For a nuzzle each keeps to its right, so that cheeks touch
      const toOther = new THREE.Vector3().subVectors(partner.position, me.position).setY(0);
      if (toOther.lengthSq() < 0.01) toOther.set(0, 0, this.stage.partners.myId < partner.id ? 1 : -1);
      toOther.normalize();
      const reach = (me.size + partner.size) / 2;
      const gap = kind === "nuzzle" ? 0.96 * reach : 1.14 * reach;
      const share = (gap * me.size) / (me.size + partner.size);
      this.pair.spot = me.position.clone().lerp(partner.position, 0.5).addScaledVector(toOther, -share);
      if (kind === "nuzzle") this.pair.spot.add(new THREE.Vector3(-toOther.z, 0, toOther.x).multiplyScalar(0.11 * me.size));
      this.pair.heading = Math.atan2(toOther.x, toOther.z);
    }
    if (kind === "dance") this.dance.start(partner, isAsker);
    if (kind === "tails") quests.toast("🐾", "You're holding tails. Go for a walk!");
    if (kind === "hide") {
      partner.isShy = true;
      if (!this.pair.isHider) screen.show({ cover: { title: "No peeking!", text: `${partner.name} is hiding…`, seconds: COUNT_S } });
    }
  }

  private end() {
    const { pair } = this;
    if (!pair) return;
    const { me, screen } = this.stage;
    this.pair = null;
    if (pair.kind === "dance") this.dance.end();
    me.motion.tailTo = null;
    pair.partner.motion.tailTo = null;
    pair.partner.isShy = false;
    if (me.motion.pose === "nuzzle" || me.motion.pose === "wash") me.motion.pose = "stand";
    screen.show({ pair: null, clock: null, cover: null });
  }

  offers(): Offer[] {
    const { invite, pair } = this;
    if (invite) return [{ distance: -2, action: `${PAIR_NAMES[invite.kind].doing} with ${invite.partner.name}`, use: () => this.answer(true) }];
    if (pair?.kind === "tails") return [{ distance: 50, action: "Let go", use: () => this.stop() }];
    if (!pair && !this.asked && this.again > 0 && this.canAsk) return [{ distance: 3, action: "Dance once more", use: () => this.ask("dance") }];
    return [];
  }

  update(frame: Frame): Steering | void {
    const { dt } = frame;
    this.dance.shine(frame);
    this.again = Math.max(0, this.again - dt);
    for (const waiting of [this.invite, this.asked]) {
      if (waiting && (waiting.left -= dt) < 0) {
        if (waiting === this.asked) this.stage.quests.toast("🙃", `${waiting.partner.name} didn't notice. Try again!`);
        if (waiting === this.invite) this.invite = null;
        else this.asked = null;
        this.showAsking();
      }
    }
    const { me, partners } = this.stage;
    const nearest = partners.nearest(me.position);
    if (nearest) this.checkWishes(nearest.partner, nearest.distance);
    if (!this.pair) return;
    this.pair.age += dt;
    if (this.pair.kind === "tails") return this.walkTogether(this.pair, frame);
    if (this.pair.kind === "hide") return this.playHiding(this.pair, frame);
    if (this.pair.kind === "dance") {
      const steering = this.dance.update(this.pair.partner, frame);
      if (typeof steering === "object") return steering;
      if (steering === "left") return this.stop();
      this.again = 14;
      return this.end();
    }
    return this.cuddle(this.pair, frame);
  }

  private cuddle(pair: Pair, { dt }: Frame): Steering {
    const { me } = this.stage;
    const spot = pair.spot!;
    const dx = spot.x - me.position.x, dz = spot.z - me.position.z;
    const gap = Math.hypot(dx, dz);
    if (pair.close === 0 && gap > 0.07 && pair.age < 5) {
      const pace = Math.min(1, gap * 1.4 + 0.12);
      return { x: (dx / gap) * pace, z: (dz / gap) * pace, isRunning: gap > 4, isJumping: false };
    }
    pair.close += dt;
    const away = Math.atan2(Math.sin(pair.heading - me.heading), Math.cos(pair.heading - me.heading));
    me.heading += away * (1 - Math.exp(-7 * dt));
    if (Math.abs(away) < 0.4) me.motion.pose = pair.kind as "nuzzle" | "wash";
    if (pair.close > 0.6) this.dropHearts(dt, pair.partner, 0.45);
    if (pair.close > 5.2) {
      this.stage.grant(pair.kind);
      this.stage.quests.toast(PAIR_NAMES[pair.kind].icon, pair.kind === "nuzzle" ? "That was a good one" : "Squeaky clean, both of you");
      this.end();
    }
    return STAY;
  }

  private walkTogether({ partner }: Pair, { dt, steering }: Frame): Steering | void {
    const { me } = this.stage;
    const gap = me.position.distanceTo(partner.position);
    if (gap > 8 || partner.isAway) {
      this.stage.quests.toast("🐾", "Your tails slipped apart");
      return this.stop();
    }
    const towards = (from: { position: THREE.Vector3; heading: number }, to: THREE.Vector3) => {
      const turn = Math.atan2(to.x - from.position.x, to.z - from.position.z) - from.heading;
      return Math.atan2(Math.sin(turn), Math.cos(turn));
    };
    me.motion.tailTo = towards(me, partner.position);
    partner.motion.tailTo = towards(partner, me.position);
    if (gap < 3) this.walked += me.motion.speed * dt;
    if (this.walked > 60) this.stage.grant("tails");
    if (me.motion.speed > 0.5) this.dropHearts(dt, partner, 2.2);
    const isLed = Math.hypot(steering.x, steering.z) < 0.1 && !steering.isJumping;
    return (isLed && walkAlong(me.position, partner, 0.85)) || stayClose(steering, me.position, partner.position, 1.7, 3.6);
  }

  private dropHearts(dt: number, partner: Partner, every: number) {
    this.untilHeart -= dt;
    if (this.untilHeart > 0) return;
    this.untilHeart = every;
    const { me, quests } = this.stage;
    const middle = me.position.clone().lerp(partner.position, 0.5);
    quests.sparkles.burst(middle.x, middle.y + 0.95 * Math.min(me.size, partner.size), middle.z, ["#ff7f9f", "#ffd0dc"], 5, 0.8, 1.2);
  }

  // ── hide and seek ─────────────────────────────────────────────────────────
  private playHiding(pair: Pair, _frame: Frame): Steering | void {
    const { me, screen, partners, sound } = this.stage;
    const counting = COUNT_S - pair.age;
    if (counting > 0) {
      const seconds = Math.ceil(counting);
      if (pair.isHider) screen.show({ clock: clockOf(screen.read().clock, "🙈", "Hide! They're counting", seconds) });
      else if (screen.read().cover?.seconds !== seconds) {
        screen.show({ cover: { title: "No peeking!", text: `${pair.partner.name} is hiding…`, seconds } });
        sound.play("talk", 0.8);
      }
      return pair.isHider ? undefined : STAY;
    }
    const left = Math.ceil(COUNT_S + SEEK_S - pair.age);
    screen.show({ cover: null, clock: clockOf(screen.read().clock, pair.isHider ? "🤫" : "🔍", pair.isHider ? "Stay hidden" : `Find ${pair.partner.name}`, left) });
    if (!pair.isHider && me.position.distanceTo(pair.partner.position) < FOUND_REACH) {
      partners.send({ type: "found" });
      this.finishHiding(true);
    } else if (left <= 0) this.finishHiding(false);
  }

  private finishHiding(isFound: boolean) {
    const { pair } = this;
    if (!pair) return;
    const { quests, sound } = this.stage;
    const { name } = pair.partner;
    this.end();
    this.stage.grant("hide");
    sound.play("level");
    if (isFound) quests.toast("🔍", pair.isHider ? `${name} found you!` : `You found ${name}!`);
    else quests.toast("🤫", pair.isHider ? "Nobody found you. You win!" : `${name} was too well hidden. Next time!`);
  }

  // ── wishes that take two ──────────────────────────────────────────────────
  private checkWishes(partner: Partner, gap: number) {
    const { me, grant, screen } = this.stage;
    if (gap < 2.4 && me.motion.pose === "nap" && partner.motion.pose === "nap") grant("nap");
    const { hill } = PLACES;
    const isOnHill = Math.hypot(me.position.x - hill.x, me.position.z - hill.z) < 9;
    if (isOnHill && gap < 4 && me.motion.pose === "sit" && partner.motion.pose === "sit") grant("hill");
    if (screen.read().isHome && gap < 12 && Math.abs(me.position.y - partner.position.y) < 3) grant("home");
  }

  dispose() {
    this.dance.dispose();
  }
}

const clockOf = (old: { icon: string; text: string; seconds: number } | null, icon: string, text: string, seconds: number) =>
  old && old.seconds === seconds && old.text === text ? old : { icon, text, seconds };

/** Makes today's wish for two come true, once a day, whoever notices first. */
export function makeGrant(stage: Omit<Stage, "grant">): (id: string) => void {
  return (id) => {
    const day = dayOf(new Date());
    const wish = pairWishOf(day);
    const { quests, me } = stage;
    if (wish.id !== id || quests.has(pairWishMark(day))) return;
    quests.sparkles.burst(me.position.x, me.position.y + 1, me.position.z, ["#ff8fa8", "#ffe08a", "#ffffff"], 44, 3.4, 1.3);
    quests.toast(wish.icon, `Your wish for two came true!  +8 ❤`);
    quests.add(pairWishMark(day));
  };
}
