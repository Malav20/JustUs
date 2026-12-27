// The end of two paths: you meet, and do something that takes both of you. This part seats you,
// counts what each of you does, and notices when you have made it.

import * as THREE from "three";
import type { Partner } from "../net/partners";
import type { Activity, Adventure, Role } from "../rules/paths";
import { LANTERNS_FLY, LANTERN_S, isMyTurn, seatOf, shareDone } from "../rules/reunions";
import { groundHeight } from "../rules/terrain";
import { STAY, type Seat, type Steering } from "../walker";
import type { Offer } from "./quests";
import { setUp, type Setting } from "./reunion-settings";
import type { Frame, Stage } from "./stage";

const REACH = 5.5;
const TELL_EVERY_S = 1;
const SILENT_S = 4; // then the other one has gone
const SEEN_FROM = 120;

const ACTIVITIES: Record<Activity, { icon: string; join: string; mood: number | null; lasts: number; pause: number; look: number }> = {
  // look: which way the camera looks, so that it sees you both. pause: seconds between two of your turns
  picnic: { icon: "🧺", join: "Sit down for the picnic", mood: 0.735, lasts: 8.5, pause: 1.1, look: Math.PI },
  treasure: { icon: "⛏️", join: "Get ready to dig", mood: null, lasts: 7.5, pause: 0.26, look: Math.PI },
  song: { icon: "🎶", join: "Stand by your bells", mood: 0.755, lasts: 8.5, pause: 0.22, look: Math.PI },
  lanterns: { icon: "🏮", join: "Take a lantern", mood: 0.875, lasts: 15, pause: 1.7, look: LANTERNS_FLY },
};
const NUMBERS = Object.keys(ACTIVITIES) as Activity[];
const FOOD = ["Try the apple pie", "Have a honey roll", "Share the last apple"];

export class Reunion {
  private adventure: Adventure | null = null;
  private role: Role = "lion";
  private setting: Setting | null = null;
  private seat: Seat | null = null;
  private mine = 0;
  private actedAt = -99;
  /** When I last let my lantern go. */
  private letGoAt = -99;
  private theirs: { id: string; count: number; heardAt: number; letGoAt: number } | null = null;
  private over: number | null = null;
  private wasTogether = false;
  private untilTell = 0;
  private now = 0;
  private turned = 0;

  constructor(private readonly stage: Stage, private readonly onOver: (adventure: Adventure, role: Role) => void) {
    stage.partners.on("play", (partner, { part, what, n }) => {
      if (part !== "paths" || !this.adventure || NUMBERS[n[0]] !== this.adventure.activity) return;
      if (what === "gone") this.theirs = null;
      if (what === "here") this.hear(partner, n[1]);
      if (what === "over" && this.seat && this.over === null) this.finish();
    });
  }

  /** You are in the middle of it, so nothing may change under your paws. */
  get isBusy(): boolean {
    return this.seat !== null;
  }

  /** Puts everything there once both paths are done. */
  prepare(adventure: Adventure | null, role: Role) {
    if (this.isBusy || (adventure === this.adventure && role === this.role)) return;
    this.setting?.dispose();
    this.setting = null;
    if (adventure?.id !== this.adventure?.id) {
      this.mine = 0;
      this.theirs = null;
    }
    this.adventure = adventure;
    this.role = role;
    if (adventure) this.setting = setUp(adventure.activity, this.stage, adventure.meet.x, adventure.meet.z);
  }

  private get partner(): Partner | null {
    return (this.theirs && this.stage.partners.all.get(this.theirs.id)) || null;
  }

  private hear(partner: Partner, count: number) {
    if (!Number.isInteger(count) || count < 0) return;
    const isNew = this.theirs?.id !== partner.id;
    const hasActed = !isNew && count > this.theirs!.count;
    this.theirs = { id: partner.id, count, heardAt: this.now, letGoAt: hasActed ? this.now : isNew ? -99 : this.theirs!.letGoAt };
    if (isNew) this.untilTell = 0; // and they hear of me at once
    this.judge();
  }

  private tell(what: "here" | "gone" | "over") {
    const { adventure } = this;
    if (adventure) this.stage.partners.send({ type: "play", part: "paths", what, n: [NUMBERS.indexOf(adventure.activity), this.mine] });
  }

  // ── taking part ───────────────────────────────────────────────────────────
  offers(): Offer[] {
    const { adventure, stage, theirs } = this;
    if (!adventure) return [];
    const { me } = stage;
    const { activity, meet } = adventure;
    const { join, pause } = ACTIVITIES[activity];
    if (!this.seat) {
      const distance = Math.hypot(me.position.x - meet.x, me.position.z - meet.z);
      if (distance > REACH || me.seat || me.isSwimming || me.isDiving || Math.abs(me.position.y - groundHeight(meet.x, meet.z)) > 2.5) return [];
      return [{ distance: 0.2, action: join, use: () => this.join() }];
    }
    if (!theirs || this.over !== null || this.now - this.actedAt < pause || !isMyTurn(activity, this.role, this.mine, theirs.count)) return [];
    const action = { picnic: FOOD[this.mine], treasure: "Dig!", song: "Ring your bell", lanterns: "Let go!" }[activity];
    return [{ distance: -9, action, use: () => this.act() }];
  }

  private join() {
    const { me, sound, view, screen } = this.stage;
    const { activity, meet } = this.adventure!;
    const { dx, dz, heading } = seatOf(activity, this.role);
    const x = meet.x + dx, z = meet.z + dz;
    this.seat = { x, y: groundHeight(x, z) + (activity === "picnic" ? 0.08 : 0), z, heading, pose: activity === "treasure" || activity === "song" ? "stand" : "sit" };
    me.seat = this.seat;
    this.wasTogether = false;
    this.untilTell = 0;
    this.turned = 0;
    view.focus = new THREE.Vector3(meet.x, groundHeight(meet.x, meet.z) + 0.75, meet.z);
    view.distance = Math.max(4.6, Math.min(6, view.distance));
    if (screen.read().asked) this.stage.quests.toast("🐾", "One thing at a time!");
    screen.show({ path: null });
    sound.play("heart");
  }

  /** You step away, or it is over. */
  private leave() {
    const { me, view, clock, screen } = this.stage;
    if (this.seat && me.seat === this.seat) {
      me.seat = null;
      me.motion.pose = "stand";
    }
    this.seat = null;
    this.over = null;
    view.focus = view.gaze = null;
    clock.mood = null;
    screen.show({ gauge: null });
    this.tell("gone");
  }

  private act() {
    this.mine++;
    this.actedAt = this.now;
    this.letGoAt = this.now;
    this.tell("here");
    this.untilTell = TELL_EVERY_S;
    this.judge();
  }

  private judge() {
    const { theirs, adventure } = this;
    if (!this.seat || !theirs || !adventure || this.over !== null) return;
    const { activity } = adventure;
    const isDone = activity === "lanterns"
      ? Math.abs(this.letGoAt - theirs.letGoAt) < LANTERN_S && this.now - this.letGoAt < LANTERN_S
      : shareDone(activity, this.mine, theirs.count) >= 1;
    if (!isDone) return;
    this.tell("over");
    this.finish();
  }

  private finish() {
    this.over = 0;
    const { sound, quests, screen } = this.stage;
    screen.show({ gauge: null });
    sound.play("finale");
    if (this.adventure!.activity === "lanterns") quests.toast("🏮", "There they go!");
  }

  // ── every frame ───────────────────────────────────────────────────────────
  update({ dt, seconds, dark, camera, steering }: Frame): Steering | void {
    this.now += dt;
    const { adventure, setting, stage } = this;
    if (this.theirs && this.now - this.theirs.heardAt > SILENT_S) this.theirs = null;
    if (!adventure || !setting) return;
    const { me, screen, clock, sound, quests, view } = stage;
    const { activity, meet, mark } = adventure;
    const { icon, mood, lasts } = ACTIVITIES[activity];
    const partner = this.partner;
    const isClose = Math.hypot(camera.x - meet.x, camera.z - meet.z) < SEEN_FROM;
    if (isClose || this.seat) {
      setting.update({
        dt, seconds, dark, role: this.role, mine: this.mine, theirs: this.theirs?.count ?? 0, over: this.over,
        me: this.seat ? me.position : null, partner: partner?.position ?? null,
      });
    }
    if (!this.seat) return;

    if (this.over !== null) {
      this.over += dt;
      if (this.over > lasts) {
        const { role } = this;
        this.leave();
        this.onOver(adventure, role);
        return STAY;
      }
      // Up they go, and you look after them
      if (activity === "lanterns") view.gaze = Math.min(0.15, this.over * 0.06);
      this.hold(dt);
      return STAY;
    }
    if (Math.hypot(steering.x, steering.z) > 0.3 || steering.isJumping || me.seat !== this.seat) {
      this.leave();
      return;
    }
    if (quests.has(mark)) this.finish(); // the other device was quicker
    this.untilTell -= dt;
    if (this.untilTell <= 0) {
      this.untilTell = TELL_EVERY_S;
      this.tell("here");
    }
    const isTogether = partner !== null;
    if (isTogether && !this.wasTogether) sound.play("wake");
    if (isTogether !== this.wasTogether) clock.mood = isTogether ? mood : null;
    this.wasTogether = isTogether;
    const share = activity === "lanterns" || !isTogether ? null : shareDone(activity, this.mine, this.theirs!.count);
    const text = this.words(activity, partner);
    const { gauge } = screen.read();
    if (gauge?.text !== text || gauge.share !== share) screen.show({ gauge: { icon, text, share } });
    this.hold(dt);
    return STAY;
  }

  private words(activity: Activity, partner: Partner | null): string {
    if (!partner) {
      const [someone] = this.stage.partners.all.values();
      return `Waiting for ${someone?.name ?? "your partner"}`;
    }
    const isMine = isMyTurn(activity, this.role, this.mine, this.theirs!.count);
    const { name } = partner;
    if (activity === "picnic") return isMine ? "Enjoy your picnic" : `Wait until ${name} is full, too`;
    if (activity === "treasure") return isMine ? "Dig, both of you!" : `Your side is done. Dig, ${name}!`;
    if (activity === "song") return isMine ? "Your note!" : `Listen, it's ${name}'s note`;
    return this.mine > 0 && this.now - this.letGoAt < 4 ? "Almost! Both at the same moment" : "Count to three together, then let go";
  }

  /** Your pose, and a camera that comes round so that you see each other. */
  private hold(dt: number) {
    const { seat } = this;
    const { activity } = this.adventure!;
    const { view, me } = this.stage;
    if (!seat) return;
    const since = this.now - this.actedAt;
    if (activity === "treasure") seat.pose = this.over === null && since < 0.24 ? "paw" : this.over === null ? "crouch" : "sit";
    if (activity === "song") seat.pose = since < 0.3 ? "paw" : "stand";
    if (activity === "picnic") seat.pose = since < 0.9 ? "eat" : "sit";
    if (activity === "lanterns") seat.pose = since < 0.5 ? "paw" : "sit";
    me.motion.lookYaw = 0;
    this.turned += dt;
    if (this.turned > 1.6) return;
    const { look } = ACTIVITIES[activity];
    view.yaw += Math.atan2(Math.sin(look - view.yaw), Math.cos(look - view.yaw)) * (1 - Math.exp(-3.4 * dt));
    view.pitch += ((activity === "lanterns" ? 0.1 : 0.34) - view.pitch) * (1 - Math.exp(-3.4 * dt));
  }

  gone(id: string) {
    if (this.theirs?.id === id) this.theirs = null;
  }

  dispose() {
    this.setting?.dispose();
  }
}
