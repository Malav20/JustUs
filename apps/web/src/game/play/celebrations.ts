// Special days: lanterns in the night sky, fireworks, and cake and balloons on days of your own.

import * as THREE from "three";
import { dayOf } from "../rules/daily";
import { celebrationsOf } from "../rules/seasons";
import { Solids } from "../rules/solids";
import { FISHING_SPOTS } from "../rules/pastimes";
import { PLACES, VILLAGE_HEIGHT } from "../rules/terrain";
import { Builder, makeBuildingMaterials } from "../world/builder";
import { freeItem } from "./item-shapes";
import type { Offer } from "./quests";
import type { Frame, Part, Stage } from "./stage";

const SKY_LANTERNS = 64;
const FLIES_S = 75;
const HUES = ["#ffb04a", "#ff8a5c", "#ffd06a", "#ff9fb0", "#ffc07a"];
const CAKE = { x: PLACES.village.x + 6.6, z: PLACES.village.z - 5.6 };

interface Flying {
  object: THREE.Mesh;
  halo: THREE.Sprite;
  from: THREE.Vector3;
  age: number;
}

export class Celebrations implements Part {
  private readonly materials = makeBuildingMaterials();
  private readonly shape = new THREE.CylinderGeometry(0.34, 0.24, 0.62, 10);
  private readonly papers = HUES.map((color) => new THREE.MeshBasicMaterial({ color, fog: false }));
  private readonly glow: THREE.SpriteMaterial;
  private readonly sky: THREE.InstancedMesh;
  private readonly flying: Flying[] = [];
  private party: THREE.Object3D | null = null;
  private readonly dummy = new THREE.Object3D();
  private day = "";
  private hasLanterns = false;
  private hasFireworks = false;
  private untilFireworks = 6;
  private hasGreeted = new Set<string>();
  private isDark = false;

  constructor(private readonly stage: Stage, private readonly today: () => Date) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const g = canvas.getContext("2d")!;
    const light = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    light.addColorStop(0, "rgba(255,200,120,0.9)");
    light.addColorStop(1, "rgba(255,160,80,0)");
    g.fillStyle = light;
    g.fillRect(0, 0, 64, 64);
    this.glow = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.sky = new THREE.InstancedMesh(this.shape, new THREE.MeshBasicMaterial({ color: "#ffffff", fog: false }), SKY_LANTERNS);
    for (let i = 0; i < SKY_LANTERNS; i++) this.sky.setColorAt(i, new THREE.Color(HUES[i % HUES.length]));
    this.sky.frustumCulled = false;
    this.sky.visible = false;
    stage.scene.add(this.sky);
    stage.partners.on("lantern", (_, { x, y, z, hue }) => this.fly(new THREE.Vector3(x, y, z), hue));
    stage.shared.watch(() => { this.day = ""; });
  }

  /** Looks at the calendar again, after midnight or when a day of yours was added. */
  private readCalendar() {
    const { shared, screen } = this.stage;
    const now = this.today();
    this.day = dayOf(now);
    const celebrations = celebrationsOf(now, shared.list("day"));
    this.hasLanterns = celebrations.some((c) => c.hasLanterns);
    this.hasFireworks = celebrations.some((c) => c.hasFireworks);
    screen.show({ celebrations });
    const isParty = celebrations.some((c) => c.isOurs);
    if (isParty && !this.party) this.party = this.setTable();
    if (!isParty && this.party) {
      freeItem(this.party, this.materials);
      this.party = null;
    }
    for (const { id, title, text, icon } of celebrations) {
      if (this.hasGreeted.has(id)) continue;
      this.hasGreeted.add(id);
      setTimeout(() => this.stage.quests.toast(icon, `${title}! ${text}`), 2500);
    }
  }

  private setTable(): THREE.Object3D {
    const b = new Builder(new Solids());
    const { x, z } = CAKE;
    b.at(x, VILLAGE_HEIGHT, z, 0.5, () => {
      b.tube(0, 0, 0, 0.14, 0.14, 0.6, "#7a5233", {}, 8);
      b.tube(0, 0.6, 0, 1.05, 1.05, 0.08, "#fff6ee", {}, 26);
      [[0.62, "#ffd9e2"], [0.44, "#fff3df"], [0.27, "#ffd9e2"]].forEach(([radius, color], i) => {
        b.tube(0, 0.68 + i * 0.26, 0, radius as number, radius as number, 0.25, color as string, {}, 24);
        for (let k = 0; k < 12; k++) b.ball(Math.cos(k * 0.52) * (radius as number) * 0.95, 0.93 + i * 0.26, Math.sin(k * 0.52) * (radius as number) * 0.95, 0.055, i % 2 ? "#f7a9bb" : "#fffaf2");
      });
      for (let i = 0; i < 5; i++) {
        const a = i * 1.26;
        b.tube(Math.cos(a) * 0.16, 1.46, Math.sin(a) * 0.16, 0.018, 0.018, 0.16, ["#5fa3d8", "#ffd25a", "#ef6f7a"][i % 3], {}, 6);
        b.ball(Math.cos(a) * 0.16, 1.66, Math.sin(a) * 0.16, 0.03, "#ffd76a", [0.8, 1.5, 0.8], { glows: true });
      }
    });
    const colors = ["#ef6f7a", "#ffd25a", "#5fa3d8", "#8fbf5a", "#b58ae0"];
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      const [px, pz] = [PLACES.village.x + Math.cos(a) * 10.6, PLACES.village.z + Math.sin(a) * 10.6];
      for (let k = 0; k < 3; k++) {
        const [dx, dz] = [Math.cos(k * 2.1 + i) * 0.42, Math.sin(k * 2.1 + i) * 0.42];
        b.tube(px + dx * 0.5, VILLAGE_HEIGHT + 1.5, pz + dz * 0.5, 0.008, 0.008, 1.2 + k * 0.2, "#ffffff", {}, 4);
        b.ball(px + dx, VILLAGE_HEIGHT + 2.9 + k * 0.24, pz + dz, 0.3, colors[(i + k) % colors.length], [1, 1.2, 1]);
      }
    }
    const party = b.finish(this.materials);
    this.materials.glow.emissiveIntensity = 1;
    this.stage.scene.add(party);
    return party;
  }

  offers(): Offer[] {
    const { me, quests } = this.stage;
    const { x, y, z } = me.position;
    const offers: Offer[] = [];
    const toCake = Math.hypot(x - CAKE.x, z - CAKE.z);
    if (this.party && toCake < 2.6 && !quests.has(`party-${this.day}`)) offers.push({ distance: toCake, action: "Blow out the candles", use: () => this.blow() });
    const canFly = this.hasLanterns && this.isDark && !me.isSwimming && y < 200 && (z > 140 || Math.hypot(x - PLACES.village.x, z - PLACES.village.z) < 9.5);
    // On the pier there is fishing as well, which comes first right at the edge
    const isAtRod = FISHING_SPOTS.some((spot) => Math.hypot(x - spot.x, z - spot.z) < 1);
    if (canFly && !isAtRod) offers.push({ distance: 2.3, action: "Let a lantern fly", use: () => this.release() });
    return offers;
  }

  private blow() {
    const { quests, sound } = this.stage;
    quests.sparkles.burst(CAKE.x, VILLAGE_HEIGHT + 2, CAKE.z, ["#ef6f7a", "#ffd25a", "#5fa3d8", "#8fbf5a", "#ffffff"], 110, 5, 1.8);
    quests.sparkles.fireworks(PLACES.village.x, 24, PLACES.village.z - 14, 10);
    sound.play("finale");
    quests.toast("🎂", "Make a wish! This day is yours.  +15 ❤");
    quests.add(`party-${this.day}`);
  }

  private release() {
    const { me, partners, quests, sound } = this.stage;
    const from = new THREE.Vector3(me.position.x + Math.sin(me.heading) * 0.7, me.position.y + 0.9, me.position.z + Math.cos(me.heading) * 0.7);
    const hue = Math.floor(Math.random() * HUES.length);
    partners.send({ type: "lantern", x: from.x, y: from.y, z: from.z, hue });
    this.fly(from, hue);
    sound.play("letter");
    quests.toast("🏮", ["Up it goes. Make a wish!", "It carries your wish to the stars", "Somebody far away can see it now"][Math.floor(Math.random() * 3)]);
  }

  private fly(from: THREE.Vector3, hue: number) {
    const object = new THREE.Mesh(this.shape, this.papers[Math.abs(Math.round(hue)) % this.papers.length]);
    const halo = new THREE.Sprite(this.glow);
    halo.scale.setScalar(2.6);
    this.stage.scene.add(object, halo);
    this.flying.push({ object, halo, from, age: 0 });
    if (this.flying.length > 24) this.land(this.flying.shift()!);
  }

  private land({ object, halo }: Flying) {
    object.removeFromParent();
    halo.removeFromParent();
  }

  update({ dt, seconds, dark }: Frame) {
    if (this.day !== dayOf(this.today())) this.readCalendar();
    this.isDark = dark > 0.6;
    const { quests, sound } = this.stage;

    this.sky.visible = this.hasLanterns && this.isDark;
    if (this.sky.visible) {
      for (let i = 0; i < SKY_LANTERNS; i++) {
        const t = (seconds / (90 + (i % 5) * 14) + i * 0.381) % 1;
        const turn = i * 2.4 + t * 0.7;
        const out = 34 + (i % 9) * 14 + t * 26;
        this.dummy.position.set(Math.cos(turn) * out, 14 + t * 88 + Math.sin(seconds * 0.5 + i) * 1.2, Math.sin(turn) * out + 20);
        // Appear and vanish gently
        this.dummy.scale.setScalar(3.1 * Math.min(1, t * 8, (1 - t) * 8));
        this.dummy.rotation.set(0.08 * Math.sin(seconds + i), i, 0.08 * Math.cos(seconds * 0.8 + i));
        this.dummy.updateMatrix();
        this.sky.setMatrixAt(i, this.dummy.matrix);
      }
      this.sky.instanceMatrix.needsUpdate = true;
    }
    for (const lantern of [...this.flying]) {
      lantern.age += dt;
      const { age, from, object, halo } = lantern;
      object.position.set(from.x + Math.sin(age * 0.45 + from.x) * (0.3 + age * 0.05), from.y + age * 0.55 + age * age * 0.008, from.z + Math.cos(age * 0.38) * (0.2 + age * 0.05));
      object.rotation.y = age * 0.3;
      halo.position.copy(object.position);
      const fade = Math.min(1, age * 2, (FLIES_S - age) / 6);
      object.scale.setScalar(Math.max(0.01, fade));
      halo.scale.setScalar(2.6 * Math.max(0.01, fade));
      if (age < FLIES_S) continue;
      this.land(lantern);
      this.flying.splice(this.flying.indexOf(lantern), 1);
    }
    if (this.hasFireworks && dark > 0.8 && (this.untilFireworks -= dt) < 0) {
      this.untilFireworks = 26 + Math.random() * 16;
      quests.sparkles.fireworks(PLACES.lighthouse.x - 10, 36, PLACES.lighthouse.z + 14, 9);
      if (Math.hypot(this.stage.me.position.x - PLACES.lighthouse.x, this.stage.me.position.z - PLACES.lighthouse.z) < 90) sound.play("wake", 0.6);
    }
  }

  dispose() {
    if (this.party) freeItem(this.party, this.materials);
    this.flying.forEach((lantern) => this.land(lantern));
    this.sky.removeFromParent();
    this.sky.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.shape.dispose();
    this.papers.forEach((paper) => paper.dispose());
    this.glow.map?.dispose();
    this.glow.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}
