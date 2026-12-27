// A race through the meadow, ring by ring: against each other, or against your best time.

import * as THREE from "three";
import { RACE_RINGS, RACE_START, RING_REACH } from "../rules/pastimes";
import { groundHeight } from "../rules/terrain";
import { STAY, type Steering } from "../walker";
import type { Offer } from "./quests";
import type { Frame, Part, Stage } from "./stage";

const READY_S = 3;
const LONGEST_S = 180;
const COMES_ALONG = 14; // whoever is this close to the start runs too

interface Run {
  /** Below zero while you get ready. */
  time: number;
  next: number;
  rival: string | null;
}

export class Race implements Part {
  private run: Run | null = null;
  private rivalTime: number | null = null;
  private myTime: number | null = null;
  private readonly ring = new THREE.TorusGeometry(1.7, 0.11, 10, 36);
  private readonly next = new THREE.MeshBasicMaterial({ color: "#ffd23a" });
  private readonly later = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.35 });
  private readonly rings: THREE.Mesh[];
  private readonly heights: number[];

  constructor(private readonly stage: Stage) {
    this.heights = RACE_RINGS.map(({ x, z }) => groundHeight(x, z));
    this.rings = RACE_RINGS.map(({ x, z }, i) => {
      const before = i ? RACE_RINGS[i - 1] : RACE_START;
      const ring = new THREE.Mesh(this.ring, this.later);
      ring.position.set(x, this.heights[i] + 1.35, z);
      ring.rotation.y = Math.atan2(x - before.x, z - before.z);
      ring.visible = false;
      stage.scene.add(ring);
      return ring;
    });
    stage.partners.on("race", (partner, { what, seconds }) => {
      const { me, quests, sound } = stage;
      if (what === "start") {
        if (this.run) return;
        if (Math.hypot(me.position.x - RACE_START.x, me.position.z - RACE_START.z) < COMES_ALONG) this.begin(partner.name);
        else quests.toast("🏁", `${partner.name} is racing through the meadow. Next time, meet at the start!`);
        sound.play("wake");
        return;
      }
      this.rivalTime = seconds;
      if (this.myTime !== null) this.compare(partner.name);
      else if (this.run) quests.toast("🏁", `${partner.name} is through! ${seconds.toFixed(1)} s`);
    });
  }

  offers(): Offer[] {
    const { me } = this.stage;
    if (this.run) return this.run.time > 1 ? [{ distance: 60, action: "Give up the race", use: () => this.finish(null) }] : [];
    const distance = Math.hypot(me.position.x - RACE_START.x, me.position.z - RACE_START.z);
    return distance < 2.6 ? [{ distance: distance + 0.5, action: "Start a race", use: () => this.start() }] : [];
  }

  private start() {
    const { partners, sound } = this.stage;
    partners.send({ type: "race", what: "start", seconds: READY_S });
    const near = [...partners.all.values()].find((p) => !p.isAway && Math.hypot(p.position.x - RACE_START.x, p.position.z - RACE_START.z) < COMES_ALONG);
    this.begin(near?.name ?? null);
    sound.play("wake");
  }

  private begin(rival: string | null) {
    this.run = { time: -READY_S, next: 0, rival };
    this.rivalTime = this.myTime = null;
  }

  private finish(seconds: number | null) {
    const { quests, shared, screen, partners, sound, name } = this.stage;
    const { run } = this;
    this.run = null;
    this.rings.forEach((ring) => { ring.visible = false; });
    screen.show({ clock: null });
    if (seconds === null || !run) return;
    this.myTime = seconds;
    partners.send({ type: "race", what: "done", seconds });
    sound.play("level");
    const best = shared.read("best", "race");
    const isBest = !best || seconds < best.score;
    if (isBest) shared.change("best", "race", { score: seconds, who: name });
    quests.toast("🏁", `${seconds.toFixed(1)} seconds!${isBest ? "  That's the island record!" : `  The record is ${best!.score.toFixed(1)}`}`);
    if (!quests.has("raced-once")) quests.toast("🏆", "A racing cup for your cottage!  +6 ❤");
    quests.add("raced-once");
    if (run.rival) this.stage.grant("race");
    if (this.rivalTime !== null) this.compare(run.rival ?? "Your friend");
  }

  private compare(rival: string) {
    const [mine, theirs] = [this.myTime!, this.rivalTime!];
    this.stage.quests.toast(mine <= theirs ? "🥇" : "🥈", mine <= theirs ? `You beat ${rival} by ${(theirs - mine).toFixed(1)} s!` : `${rival} was ${(mine - theirs).toFixed(1)} s faster. Again?`);
    this.rivalTime = null;
  }

  update({ dt, seconds }: Frame): Steering | void {
    const { run } = this;
    if (!run) return;
    const { me, screen, sound, quests } = this.stage;
    const before = run.time;
    run.time += dt;
    const isReady = run.time < 0;
    const shown = isReady ? Math.ceil(-run.time) : Math.floor(run.time * 10) / 10;
    const text = isReady ? "Ready…" : `Ring ${run.next + 1} of ${RACE_RINGS.length}`;
    const { clock } = screen.read();
    if (clock?.seconds !== shown || clock.text !== text) screen.show({ clock: { icon: "🏁", text, seconds: shown } });
    if (Math.floor(before) !== Math.floor(run.time) && run.time < 0.1) sound.play("talk", run.time >= 0 ? 2 : 1);

    this.rings.forEach((ring, i) => {
      ring.visible = i >= run.next && i < run.next + 3;
      ring.material = i === run.next ? this.next : this.later;
      ring.scale.setScalar(i === run.next ? 1 + 0.05 * Math.sin(seconds * 6) : 0.9);
    });
    if (isReady) {
      const { x, z } = RACE_RINGS[0];
      me.heading = Math.atan2(x - me.position.x, z - me.position.z);
      return STAY;
    }
    const goal = RACE_RINGS[run.next];
    if (Math.hypot(me.position.x - goal.x, me.position.z - goal.z) < RING_REACH) {
      quests.sparkles.burst(goal.x, this.heights[run.next] + 1.3, goal.z, ["#ffd23a", "#ffffff"], 20, 3);
      sound.play("find", 0.9 + run.next * 0.05);
      run.next++;
      if (run.next === RACE_RINGS.length) return this.finish(run.time);
    }
    if (run.time > LONGEST_S) this.finish(null);
  }

  /** For the goal arrow. */
  get target(): { x: number; z: number } | null {
    return this.run ? RACE_RINGS[this.run.next] : null;
  }

  dispose() {
    this.rings.forEach((ring) => ring.removeFromParent());
    this.ring.dispose();
    this.next.dispose();
    this.later.dispose();
  }
}
