// What a good meal does to you for a while. Both of you see it.

import { EFFECTS, type EffectId } from "../rules/food";
import type { Frame, Stage } from "./stage";

const IDS = Object.keys(EFFECTS) as EffectId[];
const FASTER = 1.28; // only when you run
const HIGHER = Math.sqrt(1.24); // takes you 1.24 times as high
const SOFTER = 0.62;
const TRAILS: Partial<Record<EffectId, { colors: string[]; every: number; count: number; up: number }>> = {
  sparkle: { colors: ["#ffe08a", "#ffffff"], every: 0.16, count: 3, up: 0.1 },
  hearts: { colors: ["#ff7f9f", "#ffd0dc"], every: 0.5, count: 2, up: 0.9 },
  rainbow: { colors: ["#ff5a52", "#ff9f3d", "#ffd84a", "#5fd068", "#4fb4f0", "#b07cf0"], every: 0.1, count: 6, up: 0.35 },
  glow: { colors: ["#fff3b0"], every: 0.7, count: 1, up: 0.8 },
};

interface Running {
  id: EffectId;
  /** Until when, by Date.now, and seconds until the next bit of its trail. */
  until: number;
  untilTrail: number;
}

export class Effects {
  private mine: Running | null = null;
  private readonly others = new Map<string, Running>();
  private wetFor = 0;

  constructor(private readonly stage: Stage) {}

  /** A new meal takes the place of the last one; the same again lasts longer. */
  start(id: EffectId, ms: number) {
    const left = this.mine?.id === id ? Math.max(0, this.mine.until - Date.now()) : 0;
    const until = Date.now() + Math.min(20 * 60_000, Math.max(ms, left));
    this.mine = { id, until, untilTrail: 0 };
    this.stage.screen.show({ effect: { id, until } });
    this.stage.partners.send({ type: "play", part: "meal", what: "effect", n: [IDS.indexOf(id), until - Date.now()] });
  }

  /** What somebody else has eaten. */
  show(partner: string, index: number, ms: number) {
    if (IDS[index]) this.others.set(partner, { id: IDS[index], until: Date.now() + Math.min(ms, 20 * 60_000), untilTrail: 0 });
  }

  forget(partner: string) {
    this.others.delete(partner);
  }

  update({ dt, steering }: Frame) {
    const { me, partners, screen } = this.stage;
    for (const [id, running] of this.others) {
      const partner = partners.all.get(id);
      if (!partner || running.until < Date.now()) this.others.delete(id);
      else this.trail(running, partner, dt);
    }
    const { mine } = this;
    if (!mine) return;
    if (mine.until < Date.now()) {
      this.mine = null;
      this.dispose();
      screen.show({ effect: null });
      return;
    }
    this.trail(mine, me, dt);
    // Set anew every frame, because another meal may have taken the place of the last one
    me.speedFactor = mine.id === "swift" && steering.isRunning ? FASTER : 1;
    me.jumpFactor = mine.id === "springy" ? HIGHER : 1;
    if (me.seat || me.isDiving) return;
    const { motion, position } = me;
    if (motion.isInAir && motion.verticalSpeed < 0 && mine.id === "feather") position.y -= motion.verticalSpeed * SOFTER * dt;
    // Dry as soon as you are out of the water
    this.wetFor = me.isSwimming ? 4 : Math.max(0, this.wetFor - dt);
    if (mine.id === "warm" && this.wetFor > 0 && !me.isSwimming && motion.pose === "shake") motion.pose = "stand";
  }

  /** Your legs are as quick as ever again. */
  dispose() {
    const { me } = this.stage;
    me.speedFactor = me.jumpFactor = 1;
  }

  private trail(running: Running, who: { position: { x: number; y: number; z: number }; motion: { speed: number } }, dt: number) {
    const look = TRAILS[running.id];
    const isMoving = who.motion.speed > 0.6;
    if (!look || (!isMoving && running.id !== "glow" && running.id !== "hearts")) return;
    running.untilTrail -= dt;
    if (running.untilTrail > 0) return;
    running.untilTrail = look.every * (isMoving ? 1 : 3);
    const { x, y, z } = who.position;
    this.stage.quests.sparkles.burst(x + (Math.random() - 0.5) * 0.3, y + look.up, z + (Math.random() - 0.5) * 0.3, look.colors, look.count, 0.55, 0.9);
  }
}
