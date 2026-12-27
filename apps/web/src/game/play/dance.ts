// Dancing: music, steps in time with it, and lanterns round the two of you. Together (which asks
// and answers) starts and ends it. Both devices know the song, where it began and who changed to
// which step when, so each works out both dancers by itself.

import * as THREE from "three";
import type { Partner } from "../net/partners";
import { dayOf } from "../rules/daily";
import { BOW, DANCE_STEPS, FIGURE, bodyAt, callFor, figuresOf, introOf, isInStep, lengthOf, nextStart, pulseAt, withChange, type Change } from "../rules/dancing";
import { dateMark } from "../rules/date";
import { SONGS, type Song } from "../rules/songs";
import { groundHeight } from "../rules/terrain";
import { STAY, type Seat, type Steering } from "../walker";
import { DanceFloor } from "./dance-floor";
import type { Frame, Stage } from "./stage";

const APART = 1.16; // metres between two cats
const CIRCLE = 0.13; // how far they go round each other with every pulse
const WAIT_S = 6; // for the other one to say which song it is
const LOOK_UP = -0.62; // looks a little below them, so that the steps to choose from don't hide their paws
const LEAVE_S = 0.3; // how long you have to walk off for it to count

interface Turn {
  index: number;
  song: Song;
  startedAt: number;
  center: THREE.Vector3;
  /** Where whoever asked stands, as an angle round the middle. */
  turn: number;
  /** 1 for whoever asked, -1 for the other. */
  hand: number;
  mine: Change[];
  theirs: Change[];
  /** Figures that have been looked at, and those in step. */
  figure: number;
  inStep: number;
  streak: number;
}

/** From walking to dancing: where somebody was, and since when they dance. */
interface Glide {
  x: number;
  z: number;
  heading: number;
  at: number;
}

const near = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class Dance {
  private readonly floor: DanceFloor;
  private turn: Turn | null = null;
  private partner: Partner | null = null;
  private waited = 0;
  private answeredAt = 0;
  private leavingFor = 0;
  private napFor = 0;
  private myGlide: Glide | null = null;
  private theirGlide: Glide | null = null;
  private lastYaw = 0;
  private restedFor = 9;
  private wasDistance = 4.8;
  private last = -1;

  constructor(private readonly stage: Stage) {
    this.floor = new DanceFloor(stage.scene);
    const { partners } = stage;
    partners.on("play", (partner, { part, what, n }) => {
      if (part !== "dance" || partner !== this.partner) return;
      if (what === "song" && SONGS[n[0]] && n.length >= 5 && !this.turn) this.open(n[0], new THREE.Vector3(n[1], n[2], n[3]), n[4], -1, Math.min(250, (performance.now() - this.answeredAt) / 2));
      if (what === "step" && this.turn && DANCE_STEPS[n[0]] && Number.isFinite(n[1])) this.turn.theirs = withChange(this.turn.theirs, { step: n[0], from: n[1] });
    });
    partners.afterMoving(() => this.placePartner());
  }

  /** Dancing takes firm ground under your own paws. */
  get canDance(): boolean {
    const { me } = this.stage;
    return !me.seat && !me.isSwimming && !me.isDiving;
  }

  start(partner: Partner, isAsker: boolean) {
    const { me, partners } = this.stage;
    this.partner = partner;
    this.turn = null;
    this.waited = this.leavingFor = this.napFor = 0;
    this.answeredAt = performance.now();
    if (!isAsker) return;
    let index = Math.floor(Math.random() * SONGS.length);
    if (index === this.last) index = (index + 1) % SONGS.length;
    const center = this.findFloor(me.position.clone().lerp(partner.position, 0.5));
    const turn = Math.atan2(me.position.x - center.x, me.position.z - center.z);
    partners.send({ type: "play", part: "dance", what: "song", n: [index, center.x, center.y, center.z, turn] });
    this.open(index, center, turn, 1);
  }

  /** The most level place without anything in the way, near the middle between you. */
  private findFloor(middle: THREE.Vector3): THREE.Vector3 {
    const { solids } = this.stage.island;
    let best = middle.clone(), least = Infinity;
    for (let ring = 0; ring <= 4; ring++) {
      for (let k = 0; k < (ring ? 8 : 1); k++) {
        const x = middle.x + Math.sin((k * Math.PI) / 4) * ring, z = middle.z + Math.cos((k * Math.PI) / 4) * ring;
        const y = this.floorAt(x, z, middle.y);
        const around = Array.from({ length: 8 }, (_, i) => this.floorAt(x + Math.sin((i * Math.PI) / 4), z + Math.cos((i * Math.PI) / 4), y));
        const [px, pz] = solids.pushOut(x, z, y, 1.3, 1);
        const bad = (Math.max(...around) - Math.min(...around)) * 4 + Math.hypot(px - x, pz - z) * 5 + (y < 0.1 ? 50 : 0) + Math.abs(y - middle.y) * 2 + ring * 0.25;
        if (bad < least) [least, best] = [bad, new THREE.Vector3(x, y, z)];
      }
    }
    return best;
  }

  private floorAt(x: number, z: number, near: number): number {
    return Math.max(near > 200 ? -Infinity : groundHeight(x, z), this.stage.island.solids.floorAt(x, z, near + 0.4));
  }

  /** late: how long the news of it was on its way, about half of the time since the answer went out. */
  private open(index: number, center: THREE.Vector3, turn: number, hand: number, late = 0) {
    const { view, clock, quests } = this.stage;
    this.last = index;
    const song = SONGS[index];
    this.turn = { index, song, startedAt: performance.now() - late, center, turn, hand, mine: [{ from: 0, step: 0 }], theirs: [{ from: 0, step: 0 }], figure: 0, inStep: 0, streak: 0 };
    this.myGlide = this.theirGlide = null;
    this.floor.open(center, (x, z) => this.floorAt(x, z, center.y));
    clock.mood = 0.785;
    view.focus = center.clone().setY(center.y + LOOK_UP);
    this.wasDistance = view.distance;
    view.distance = 5.2;
    view.pitch = Math.max(0.16, Math.min(0.3, view.pitch));
    this.lastYaw = view.yaw;
    this.restedFor = 9;
    quests.toast(song.icon, `They play "${song.name}"`);
  }

  /** The next thing you do, by its number in DANCE_STEPS. */
  choose(step: number) {
    const { turn } = this;
    if (!turn || !DANCE_STEPS[step]) return;
    const pulse = Math.max(introOf(turn.song) - 1, this.pulse);
    if (turn.mine[turn.mine.length - 1].step === step) return;
    const from = nextStart(turn.mine.filter((change) => change.from <= pulse), pulse);
    turn.mine = withChange(turn.mine, { from, step });
    this.stage.partners.send({ type: "play", part: "dance", what: "step", n: [step, from] });
    this.show();
  }

  private get pulse(): number {
    const { turn } = this;
    return turn ? pulseAt(turn.song, (performance.now() - turn.startedAt) / 1000) : 0;
  }

  /** "over" when the song has ended, "left" when somebody has had enough before. */
  update(partner: Partner, { dt, steering }: Frame): Steering | "over" | "left" {
    const { me, sound, quests } = this.stage;
    const { turn } = this;
    if (!turn) {
      this.waited += dt;
      return this.waited > WAIT_S ? "left" : STAY;
    }
    this.napFor = partner.isAway ? this.napFor + dt : 0;
    if (this.napFor > 3) {
      quests.toast("😴", `${partner.name} has dozed off. You can dance on later`);
      return "left";
    }
    this.leavingFor = Math.hypot(steering.x, steering.z) > 0.4 ? this.leavingFor + dt : 0;
    if (this.leavingFor > LEAVE_S) return "left";
    if (steering.isJumping) this.choose(2);

    const { song } = turn;
    sound.playSong(song, (performance.now() - turn.startedAt) / 1000);
    const pulse = this.pulse;
    if (pulse >= lengthOf(song)) {
      this.finish(turn);
      return "over";
    }
    this.lookRound(dt, turn);
    this.judge(turn, pulse, partner);
    this.show();

    const seat = this.seatOf(turn, turn.mine, turn.hand, me.size, partner.size, pulse);
    if (!this.myGlide) {
      // Walk there while the band begins
      const dx = seat.x - me.position.x, dz = seat.z - me.position.z, gap = Math.hypot(dx, dz);
      if (gap > 0.16 && pulse < introOf(song) - 0.4) {
        const pace = Math.min(1, gap * 1.3 + 0.12);
        return { x: (dx / gap) * pace, z: (dz / gap) * pace, isRunning: gap > 2.5, isJumping: false };
      }
      this.myGlide = { x: me.position.x, z: me.position.z, heading: me.heading, at: pulse };
    }
    me.seat = glideTo(this.myGlide, seat, pulse);
    return STAY;
  }

  /** Where somebody is right now, with everything the body does. */
  private seatOf({ center, turn, song }: Turn, changes: Change[], hand: number, size: number, otherSize: number, pulse: number): Seat {
    const body = bodyAt(changes, pulse, lengthOf(song), hand);
    const at = turn + (hand > 0 ? 0 : Math.PI) + CIRCLE * pulse;
    const facing = at + Math.PI;
    const out = (APART * (size + otherSize)) / 4 - body.near * size;
    // To the right of somebody who faces this way
    const x = center.x + Math.sin(at) * out - Math.cos(facing) * body.side * size, z = center.z + Math.cos(at) * out + Math.sin(facing) * body.side * size;
    const heading = facing + body.turn;
    const y = this.floorAt(x, z, center.y);
    const slope = (dx: number, dz: number, reach: number) => {
      const rise = this.floorAt(x + dx * reach, z + dz * reach, center.y) - this.floorAt(x - dx * reach, z - dz * reach, center.y);
      return Math.abs(rise) > 0.5 ? 0 : Math.atan(rise / (2 * reach));
    };
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const flat = body.up < 0.1 ? 1 : 0.4;
    return {
      x, z, heading,
      // Whoever sits up does so on its hind paws, which are behind the middle
      y: y + (body.up + (body.isUpright ? 0.13 * Math.sin(body.pitch) : 0)) * size,
      pitch: body.pitch + slope(sin, cos, 0.3 * size) * flat, roll: body.roll + slope(cos, -sin, 0.16 * size) * flat,
      pose: body.isBowing ? "stretch" : body.isUpright ? "sit" : "stand",
    };
  }

  private placePartner() {
    const { turn, partner } = this;
    if (!turn || !partner?.hasArrived || partner.isAway) return;
    const pulse = this.pulse;
    const seat = this.seatOf(turn, turn.theirs, -turn.hand, partner.size, this.stage.me.size, pulse);
    const { position } = partner;
    if (!this.theirGlide) {
      if (Math.hypot(position.x - seat.x, position.z - seat.z) > 0.4 && pulse < introOf(turn.song)) return;
      this.theirGlide = { x: position.x, z: position.z, heading: partner.heading, at: pulse };
    }
    partner.ride(glideTo(this.theirGlide, seat, pulse));
  }

  /** Counts the figures that both danced alike. A moment late, so that the news has arrived. */
  private judge(turn: Turn, pulse: number, partner: Partner) {
    const { song, index, mine, theirs, center } = turn;
    if (turn.figure >= figuresOf(song) || pulse < introOf(song) + (turn.figure + 1) * FIGURE + 0.5) return;
    const { quests, sound, me } = this.stage;
    const call = callFor(index, turn.figure);
    const isAlike = isInStep(mine, theirs, song, turn.figure);
    turn.figure++;
    turn.streak = isAlike ? turn.streak + 1 : 0;
    if (!isAlike) return;
    turn.inStep++;
    const step = mine.filter((change) => change.from < pulse - 1).at(-1)!.step;
    const isCalled = call !== null && call === step;
    this.floor.shine(isCalled ? 1.6 : 0.7);
    const middle = me.position.clone().lerp(partner.position, 0.5);
    quests.sparkles.burst(middle.x, center.y + 0.95, middle.z, ["#ff7f9f", "#ffd0dc", "#ffe08a"], isCalled ? 46 : 14, isCalled ? 3 : 1.4, isCalled ? 1.4 : 1.1);
    if (isCalled) {
      sound.play("heart");
      quests.toast(DANCE_STEPS[step].icon, `${DANCE_STEPS[step].name}! Both of you, just as the band called`);
    }
  }

  /** The view goes slowly round the two, unless you turn it yourself. */
  private lookRound(dt: number, turn: Turn) {
    const { view } = this.stage;
    if (Math.abs(near(this.lastYaw, view.yaw)) > 0.002) this.restedFor = 0;
    this.restedFor += dt;
    if (this.restedFor > 2.5) view.yaw += dt * 0.11 * Math.min(1, this.restedFor - 2.5);
    this.lastYaw = view.yaw;
    view.focus?.copy(turn.center).setY(turn.center.y + LOOK_UP);
  }

  private show() {
    const { turn } = this;
    if (!turn) return;
    const { screen } = this.stage;
    const { song, index } = turn;
    const pulse = this.pulse, figure = (pulse - introOf(song)) / FIGURE;
    // Called a little before it begins, so that there is time to follow
    const call = callFor(index, Math.floor(figure + 0.55));
    const next = {
      song: song.name, mine: turn.mine[turn.mine.length - 1].step, theirs: turn.theirs[turn.theirs.length - 1].step, inStep: turn.inStep,
      share: Math.round((pulse / lengthOf(song)) * 50) / 50, call: pulse < lengthOf(song) - BOW ? call : null, streak: turn.streak,
    };
    const old = screen.read().dance;
    if (!old || (Object.keys(next) as (keyof typeof next)[]).some((key) => old[key] !== next[key])) screen.show({ dance: next });
  }

  private finish({ inStep, song }: Turn) {
    const { quests, shared, name, sound } = this.stage;
    const best = shared.read("best", "dance");
    const isBest = inStep > 0 && (!best || inStep > best.score);
    if (isBest) shared.change("best", "dance", { score: inStep, who: `${name} and ${this.partner?.name ?? "a friend"}`.slice(0, 30) });
    sound.play("heart");
    const words = inStep === 0 ? "Everybody in their own way. That's dancing, too!" : `You were in step ${inStep === 1 ? "once" : `${inStep} times`}${isBest && best ? ". Your best dance yet!" : "!"}`;
    quests.toast(song.icon, words);
    quests.add(dateMark(dayOf(new Date()), "dance"));
  }

  /** The music stops and the lanterns float away. */
  end() {
    const { me, view, clock, screen, sound } = this.stage;
    this.partner = null;
    sound.stopSong();
    this.floor.close();
    if (!this.turn) return;
    this.turn = null;
    if (this.myGlide) me.seat = null;
    me.motion.pose = "stand";
    this.myGlide = this.theirGlide = null;
    view.focus = null;
    view.distance = this.wasDistance;
    clock.mood = null;
    screen.show({ dance: null });
  }

  /** In every frame, also when nobody dances: the lanterns take a moment to go. */
  shine({ dt, seconds, dark, camera }: Frame) {
    this.floor.update(dt, seconds, dark, Math.min(1, (this.turn?.streak ?? 0) / 4), camera);
  }

  dispose() {
    this.stage.sound.stopSong();
    this.floor.dispose();
  }
}

/** The last bit of the way to the first step, in half a pulse. */
function glideTo(from: Glide, seat: Seat, pulse: number): Seat {
  const t = Math.max(0, Math.min(1, (pulse - from.at) / 0.8)), share = t * t * (3 - 2 * t);
  if (share >= 1) return seat;
  return { ...seat, x: from.x + (seat.x - from.x) * share, z: from.z + (seat.z - from.z) * share, heading: from.heading + near(from.heading, seat.heading) * share, roll: (seat.roll ?? 0) * share, pitch: (seat.pitch ?? 0) * share };
}
