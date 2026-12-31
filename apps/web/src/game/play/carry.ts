// Things that are too heavy for one. Both take hold, and then it goes where the two of you go.

import * as THREE from "three";
import { CARRY_JOBS, carryJobNow, type CarryJob } from "../rules/pastimes";
import { groundHeight } from "../rules/terrain";
import { makeBuildingMaterials, Builder } from "../world/builder";
import { Solids } from "../rules/solids";
import type { Steering } from "../walker";
import type { Offer } from "./quests";
import { stayClose, walkAlong, type Frame, type Part, type Stage } from "./stage";

const REACH = 2.4;
const ARRIVED = 3.2;
const SPEED_SHARE = 0.86;

const SHAPES: Record<string, (b: Builder) => void> = {
  cake(b) {
    // A tiered berry cake on a wooden carrying board with handles for two.
    for (const z of [-0.24, 0.24]) b.box(0, 0, z, 2.12, 0.082, 0.085, "#745037");
    for (let i = -3; i <= 3; i++) b.box(i * 0.143, 0.082, 0, 0.141, 0.047, 0.93, i % 2 ? "#a17c53" : "#98714b");
    b.tube(0, 0.129, 0, 0.43, 0.46, 0.038, "#e2d7c5", {}, 40);
    for (let i = 0; i < 3; i++) {
      const radius = 0.39 - i * 0.099, y = 0.167 + i * 0.177;
      b.tube(0, y, 0, radius, radius - 0.004, 0.177, "#ede1c8", {}, 44);
      for (const h of [0.01, 0.166]) b.shape(new THREE.TorusGeometry(radius - 0.005, 0.011, 6, 44).rotateX(Math.PI / 2), 0, y + h, 0, "#fff2d9");
      for (let k = 0; k < 8; k++) {
        const a = i * 2.35 + k * 0.115, r = radius - 0.051 + 0.021 * Math.sin(2 * k);
        b.ball(Math.cos(a) * r, y + 0.195, Math.sin(a) * r, 0.026, k % 3 ? "#942636" : "#35313e", [1, 1.12, 1]);
      }
    }
  },
  log(b) {
    b.tube(0, 0.36 - 1.4, 0, 0.36, 0.4, 2.8, "#7d5a3c", { roll: Math.PI / 2 }, 11);
    for (const s of [-1, 1]) b.tube(s * 1.41, 0.36 - 0.01, 0, 0.34, 0.34, 0.02, "#d9b586", { roll: Math.PI / 2 }, 11);
    b.ball(0.5, 0.72, 0, 0.26, "#6f9a45", [1.4, 0.4, 1]);
    b.tube(-0.6, 0.6, 0.1, 0.09, 0.06, 0.4, "#7d5a3c", { roll: 0.5 }, 6);
  },
  star(b) {
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const [r, a] = [i % 2 ? 0.42 : 0.95, (i / 10) * Math.PI * 2 + Math.PI / 2];
      star[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
    }
    b.shape(new THREE.ExtrudeGeometry(star, { depth: 0.22, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1 }).translate(0, 0, -0.11), 0, 0.9, 0, "#ffd95a", { glows: true });
  },
};

export class Carry implements Part {
  private readonly materials = makeBuildingMaterials();
  private job: CarryJob | null = null;
  private object: THREE.Object3D | null = null;
  private readonly marker: THREE.Mesh;
  private readonly at = new THREE.Vector3();
  private isHolding = false;
  private helper: string | null = null;
  private hasTold = false;
  private smooth = new THREE.Vector3();

  constructor(private readonly stage: Stage) {
    this.materials.glow.emissiveIntensity = 0.8;
    this.marker = new THREE.Mesh(new THREE.RingGeometry(ARRIVED - 0.35, ARRIVED, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffd76a", transparent: true, opacity: 0.55, depthWrite: false }));
    this.marker.visible = false;
    stage.scene.add(this.marker);
    stage.partners.on("carry", (partner, { job, isHolding }) => {
      if (job !== this.job?.id) return;
      if (isHolding) this.helper = partner.id;
      else if (this.helper === partner.id) this.letGo(false);
      this.tell(partner.name);
    });
    stage.shared.watch(() => { if (!this.isCarried) this.readPlace(); });
  }

  private get isCarried(): boolean {
    return this.isHolding && this.helper !== null;
  }

  private tell(name: string) {
    if (!this.helper || !this.job) return;
    const { quests } = this.stage;
    if (this.isCarried) {
      this.stage.sound.play("wake");
      quests.toast(this.job.icon, `Got it! Now bring it to ${this.job.to.name} together`);
    } else quests.toast(this.job.icon, `${name} wants to lift ${this.job.name}. Take the other side!`);
  }

  leave(id: string) {
    if (this.helper === id) this.letGo(false);
  }

  private setJob(job: CarryJob | null) {
    this.job = job;
    this.isHolding = false;
    this.helper = null;
    if (this.object) {
      this.object.removeFromParent();
      this.object.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      this.object = null;
    }
    if (!job) return;
    const b = new Builder(new Solids());
    SHAPES[job.id](b);
    this.object = b.finish(this.materials);
    this.stage.scene.add(this.object);
    this.readPlace();
  }

  private readPlace() {
    if (!this.job) return;
    const saved = this.stage.shared.read("carry", this.job.id);
    const { x, z } = saved ?? this.job.from;
    this.at.set(x, Math.max(groundHeight(x, z), 0), z);
    this.smooth.copy(this.at);
    if (this.object) this.object.rotation.y = saved?.turn ?? 0.4;
  }

  offers(): Offer[] {
    const { job } = this;
    const distance = this.stage.me.position.distanceTo(this.at);
    if (!job) return [];
    if (this.isHolding) return [{ distance: 40, action: "Put it down", use: () => this.letGo(true) }];
    if (distance > REACH) return [];
    return [{ distance: distance + 0.3, action: this.helper ? `Lift ${job.name} together` : `Lift ${job.name}`, use: () => this.take() }];
  }

  private take() {
    const { partners, quests, me } = this.stage;
    if (!partners.nearest(me.position)) return quests.toast(this.job!.icon, `${capital(this.job!.name)} won't budge. You need two for this!`);
    this.isHolding = true;
    partners.send({ type: "carry", job: this.job!.id, isHolding: true });
    if (this.isCarried) this.tell("");
    else quests.toast(this.job!.icon, "Oof! Too heavy for one. The other side needs lifting, too");
  }

  private letGo(isMine: boolean) {
    const { job } = this;
    if (!job) return;
    const wasCarried = this.isCarried;
    if (isMine) this.stage.partners.send({ type: "carry", job: job.id, isHolding: false });
    else this.helper = null;
    if (isMine) this.isHolding = false;
    if (!wasCarried) return;
    this.isHolding = false;
    this.helper = null;
    // Both devices know where it was; whoever let go writes it down
    if (isMine) this.stage.shared.change("carry", job.id, { x: this.smooth.x, z: this.smooth.z, turn: this.object?.rotation.y ?? 0 });
    else this.at.copy(this.smooth).setY(Math.max(0, groundHeight(this.smooth.x, this.smooth.z)));
  }

  update({ dt, seconds, camera, steering }: Frame): Steering | void {
    const { quests, me, partners } = this.stage;
    const now = carryJobNow(quests.read().marks);
    if (now !== this.job) this.setJob(now);
    const { job, object } = this;
    if (!job || !object) return;
    object.visible = camera.distanceTo(this.smooth) < 90;
    const lift = job.id === "star" ? 0.12 * Math.sin(seconds * 2) + 0.2 : 0;

    const partner = this.helper ? partners.all.get(this.helper) : null;
    this.marker.visible = this.isCarried;
    if (!this.isHolding || !partner) {
      this.smooth.lerp(this.at, 1 - Math.exp(-8 * dt));
      object.position.copy(this.smooth).y += lift;
      if (!this.hasTold && me.position.distanceTo(this.at) < 9 && partners.nearest(me.position)) {
        this.hasTold = true;
        quests.toast(job.icon, `Look: ${job.name}! ${capital(job.to.name)} is where it belongs. Lift it together`);
      }
      // Held by one alone, it stays where it is, and so does whoever holds it
      if (this.isHolding && me.position.distanceTo(this.at) > REACH + 0.6) this.letGo(true);
      return;
    }

    const gap = me.position.distanceTo(partner.position);
    this.at.copy(me.position).lerp(partner.position, 0.5);
    this.at.y = Math.max(me.position.y, partner.position.y) + 0.78 * Math.min(me.size, partner.size);
    this.smooth.lerp(this.at, 1 - Math.exp(-12 * dt));
    object.position.copy(this.smooth).y += 0.03 * Math.sin(seconds * 9) * Math.min(1, me.motion.speed) + lift;
    const turn = Math.atan2(partner.position.x - me.position.x, partner.position.z - me.position.z) + Math.PI / 2;
    // The same way round on both screens
    const wanted = partners.myId < partner.id ? turn : turn + Math.PI;
    object.rotation.y += Math.atan2(Math.sin(wanted - object.rotation.y), Math.cos(wanted - object.rotation.y)) * (1 - Math.exp(-8 * dt));
    this.marker.position.set(job.to.x, groundHeight(job.to.x, job.to.z) + 0.12, job.to.z);
    if (gap > 5 || partner.isAway) {
      quests.toast(job.icon, "Oops, it slipped! Stay close to each other");
      this.letGo(true);
      return;
    }
    if (Math.hypot(this.at.x - job.to.x, this.at.z - job.to.z) < ARRIVED) {
      this.isHolding = false;
      this.helper = null;
      this.marker.visible = false;
      quests.sparkles.burst(this.at.x, this.at.y + 0.5, this.at.z, ["#ffd76a", "#ffffff", "#ff8fa8"], 60, 4, 1.4);
      this.stage.sound.play("level");
      quests.toast(job.icon, `${job.done}  +12 ❤`);
      quests.add(`carried-${job.id}`);
      this.hasTold = false;
      return;
    }
    const isLed = Math.hypot(steering.x, steering.z) < 0.1;
    const close = (isLed && walkAlong(me.position, partner, 2.1)) || stayClose(steering, me.position, partner.position, 2.4, 4.2);
    return { ...close, x: close.x * SPEED_SHARE, z: close.z * SPEED_SHARE, isJumping: false, isRunning: close.isRunning };
  }

  /** For the goal arrow: where the thing goes that you are carrying. */
  get target(): { x: number; z: number } | null {
    return this.isCarried && this.job ? this.job.to : null;
  }

  dispose() {
    this.setJob(null);
    this.marker.removeFromParent();
    this.marker.geometry.dispose();
    (this.marker.material as THREE.Material).dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
export const CARRY_COUNT = CARRY_JOBS.length;
