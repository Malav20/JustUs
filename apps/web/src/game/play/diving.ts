// Under water: swimming in every direction, and what there is to find down there.

import * as THREE from "three";
import { countMarks } from "../rules/progress";
import { REEF } from "../rules/reef";
import { SEA_FINDS, type SeaFind } from "../rules/sea-finds";
import { Solids } from "../rules/solids";
import { groundHeight } from "../rules/terrain";
import type { Steering } from "../walker";
import { Builder } from "../world/builder";
import { WRECK_YAW } from "../world/reef/garden";
import { reefMaterial, stiff } from "../world/reef/material";
import type { Offer } from "./quests";
import type { Frame, Part, Stage } from "./stage";

const DEEP_ENOUGH = -2;
const BUBBLES = 90;
const SHELLS = SEA_FINDS.filter(({ kind }) => kind === "shell");
/** Where the bubble sits: the middle of the head at rest, and how big it is. */
const HEADS = { cat: { y: 0.67, z: 0.47, size: 0.31 }, dog: { y: 0.8, z: 0.47, size: 0.34 } };

interface Diver {
  animal: { group: THREE.Object3D; coat: { species: "cat" | "dog" } };
  position: THREE.Vector3;
  heading: number;
  isDiving: boolean;
}

export class Diving implements Part {
  private readonly materials: { plain: THREE.MeshStandardMaterial; glow: THREE.MeshStandardMaterial };
  private readonly helmetShape = new THREE.SphereGeometry(1, 28, 20);
  private readonly helmetMaterial: THREE.ShaderMaterial;
  private readonly helmets = new Map<Diver, THREE.Mesh>();
  private readonly finds = new Map<string, { find: SeaFind; object: THREE.Object3D; y: number }>();
  private readonly lid: THREE.Object3D;
  private readonly bubbles: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly rising = Array.from({ length: BUBBLES }, () => ({ left: 0, own: Math.random() * 9 }));
  private next = 0;
  private untilPuff = 0;
  private wasDiving = false;

  constructor(private readonly stage: Stage) {
    const { sky } = stage.island;
    this.materials = { plain: reefMaterial(sky), glow: reefMaterial(sky, { glow: 1.1 }) };
    this.helmetMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: sky.uniforms.uTime, uDark: sky.uniforms.uDark },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "varying vec3 vOut, vEye;\nvoid main() { vec4 world = modelMatrix * vec4(position, 1.0); vOut = normalize(mat3(modelMatrix) * normal); vEye = normalize(cameraPosition - world.xyz); gl_Position = projectionMatrix * viewMatrix * world; }",
      fragmentShader: /* glsl */ `
        uniform float uTime, uDark;
        varying vec3 vOut, vEye;
        void main() {
          float facing = max(0.0, dot(normalize(vOut), vEye));
          float rim = pow(1.0 - facing, 2.6);
          vec3 film = 0.5 + 0.5 * cos(6.28 * (vec3(0.0, 0.33, 0.67) + facing * 1.3 + 0.1 * sin(uTime + vOut.y * 3.0)));
          float shine = smoothstep(0.955, 0.985, dot(normalize(vOut), normalize(vec3(-0.45, 0.8, 0.35)))) + 0.4 * smoothstep(0.985, 0.995, dot(normalize(vOut), normalize(vec3(0.5, 0.65, 0.5))));
          vec3 light = mix(vec3(0.62, 0.95, 1.0), film, 0.3) * rim * 0.62 + vec3(1.0) * shine * 0.7;
          gl_FragColor = vec4(light * mix(1.0, 0.7, uDark), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    SHELLS.forEach((find, i) => this.putDown(find, (b) => {
      const half = (tilt: number, color: string) => {
        for (let k = 0; k < 7; k++) b.ball(Math.sin((k - 3) * 0.3) * 0.26, 0.05, -0.16 + Math.cos((k - 3) * 0.3) * 0.3, 0.13, color, [0.55, tilt ? 0.35 : 0.45, 1.9], { pitch: tilt, yaw: (k - 3) * 0.3 });
      };
      half(0, i % 2 ? "#f4b8c8" : "#c9b6f0");
      b.at(0, 0.16, -0.12, 0, () => half(-0.75, i % 2 ? "#ffd0dc" : "#dccdfb"));
      b.shape(new THREE.SphereGeometry(0.13, 16, 12), 0, 0.17, 0.12, "#fff6fa", { glows: true });
    }, i * 1.7));

    const chest = SEA_FINDS.find(({ kind }) => kind === "chest")!;
    const box = this.putDown(chest, (b) => {
      b.box(0, -0.05, 0, 1.2, 0.58, 0.8, "#7a4f2c");
      for (const x of [-0.42, 0.42]) b.box(x, -0.06, 0, 0.12, 0.61, 0.84, "#d9a93b");
      b.box(0, 0.32, 0.4, 0.2, 0.22, 0.06, "#f2c14e");
      for (let i = 0; i < 16; i++) b.ball(Math.cos(i * 2.4) * 0.09 * Math.sqrt(i), 0.5 + (i % 3) * 0.05, Math.sin(i * 2.4) * 0.06 * Math.sqrt(i), 0.09, ["#ffd84a", "#ffe89a", "#ff7a8a", "#7fd0ff"][i % 4], [1, 0.6, 1], { glows: true });
    }, WRECK_YAW + 0.5);
    const lid = new Builder(new Solids());
    lid.shape(new THREE.CylinderGeometry(0.4, 0.4, 1.2, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), 0, 0, 0.4, "#8a5a34");
    for (const x of [-0.42, 0.42]) lid.shape(new THREE.CylinderGeometry(0.43, 0.43, 0.12, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), x, 0, 0.4, "#d9a93b");
    this.lid = lid.finish(this.materials);
    stiff(this.lid);
    this.lid.position.set(0, 0.53, -0.4);
    box.add(this.lid);

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 48;
    const g = canvas.getContext("2d")!;
    g.strokeStyle = "rgba(235,255,255,0.95)";
    g.lineWidth = 3;
    g.fillStyle = "rgba(200,245,255,0.18)";
    g.beginPath();
    g.arc(24, 24, 19, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(17, 16, 4, 0, Math.PI * 2);
    g.fill();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(BUBBLES * 3).fill(-999), 3));
    this.bubbles = new THREE.Points(geometry, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(canvas), size: 0.13, transparent: true, depthWrite: false }));
    this.bubbles.frustumCulled = false;
    this.bubbles.renderOrder = 4;
    stage.scene.add(this.bubbles);
  }

  private putDown(find: SeaFind, work: (b: Builder) => void, turn: number): THREE.Object3D {
    const b = new Builder(new Solids());
    work(b);
    const object = b.finish(this.materials);
    stiff(object);
    const y = groundHeight(find.x, find.z);
    object.position.set(find.x, y + 0.06, find.z);
    object.rotation.y = turn;
    this.stage.scene.add(object);
    this.finds.set(find.id, { find, object, y });
    return object;
  }

  offers(): Offer[] {
    const { me, quests } = this.stage;
    if (me.isDiving) {
      const chest = SEA_FINDS.find(({ kind }) => kind === "chest")!;
      const distance = Math.hypot(me.position.x - chest.x, me.position.y - groundHeight(chest.x, chest.z), me.position.z - chest.z);
      return !quests.has(chest.id) && distance < chest.reach + 0.6 ? [{ distance, action: "Open the chest", use: () => this.take(chest) }] : [];
    }
    if (!me.isSwimming || groundHeight(me.position.x, me.position.z) > DEEP_ENOUGH) return [];
    return [{ distance: 2.2, action: "Dive", use: () => this.dive() }];
  }

  private dive() {
    const { me, quests, sound, view } = this.stage;
    me.dive();
    sound.play("splash");
    for (let i = 0; i < 22; i++) this.puff(me.position.x + Math.random() - 0.5, me.position.y - Math.random() * 1.4, me.position.z + Math.random() - 0.5);
    view.pitch = Math.max(view.pitch, 0.42);
    if (!quests.has("dived-once")) quests.toast("🫧", "You swim where you look. Space or Jump takes you back up");
    quests.add("dived-once");
  }

  private take(find: SeaFind) {
    const { quests, sound } = this.stage;
    if (quests.has(find.id)) return;
    const y = find.y ?? groundHeight(find.x, find.z);
    quests.sparkles.burst(find.x, y + 0.6, find.z, ["#fff6fa", "#9ff0ff", "#ffe08a"], find.kind === "chest" ? 90 : 34, find.kind === "chest" ? 4 : 2.6, 1.3);
    sound.play(find.kind === "chest" ? "level" : "find");
    if (find.kind === "shell") quests.toast(find.icon, `${find.name}! ${countMarks(quests.read().marks, "sea-shell-") + 1} of ${SHELLS.length}  +3 ❤`);
    else if (find.kind === "chest") quests.toast(find.icon, "Gold, jewels, and a note: 'The real treasure is swimming beside you'  +3 ❤");
    else quests.toast("📍", `You found a secret place: ${find.name}  +3 ❤`);
    quests.add(find.id);
  }

  private puff(x: number, y: number, z: number) {
    const i = this.next;
    this.next = (this.next + 1) % BUBBLES;
    this.rising[i].left = 7;
    this.bubbles.geometry.getAttribute("position").setXYZ(i, x, y, z);
  }

  update({ dt, seconds, camera, steering }: Frame): Steering | void {
    const { me, partners, view, input, quests, sound } = this.stage;
    const isUnder = camera.y < 0;

    for (const { find, object, y } of this.finds.values()) {
      const isTaken = quests.has(find.id);
      const isNear = isUnder && Math.hypot(camera.x - find.x, camera.z - find.z) < 50;
      object.visible = isNear && (!isTaken || find.kind === "chest");
      if (find.kind === "shell" && isNear) object.position.y = y + 0.06 + 0.015 * Math.sin(seconds * 2 + find.x);
      if (find.kind === "chest") this.lid.rotation.x += ((isTaken ? -1.5 : -0.16 - 0.08 * Math.sin(seconds * 1.4)) - this.lid.rotation.x) * (1 - Math.exp(-3 * dt));
    }

    const divers: Diver[] = [me, ...partners.all.values()];
    for (const diver of divers) this.dress(diver);
    for (const [diver, helmet] of this.helmets) if (!divers.includes(diver)) this.undress(diver, helmet);
    this.untilPuff -= dt;
    if (this.untilPuff < 0) {
      this.untilPuff = 0.34 + Math.random() * 0.5;
      for (const { isDiving, position, heading } of divers) {
        if (!isDiving || camera.distanceTo(position) > 40) continue;
        for (let i = 0; i < 2; i++) this.puff(position.x + Math.sin(heading) * 0.5 + (Math.random() - 0.5) * 0.3, position.y + 1 + Math.random() * 0.3, position.z + Math.cos(heading) * 0.5 + (Math.random() - 0.5) * 0.3);
      }
    }
    this.float(dt, seconds, isUnder);

    if (me.isDiving !== this.wasDiving) {
      this.wasDiving = me.isDiving;
      sound.muffle(me.isDiving);
      if (!me.isDiving) sound.play("splash");
    }
    if (!me.isDiving) return;
    if (Math.abs(me.position.z - REEF.z) < 90) {
      for (const find of SEA_FINDS) {
        if (find.kind === "chest" || quests.has(find.id)) continue;
        if (Math.hypot(me.position.x - find.x, me.position.y - (find.y ?? groundHeight(find.x, find.z)), me.position.z - find.z) < find.reach) this.take(find);
      }
    }
    // Forwards goes where you look, so looking down goes down. A level view swims level
    const { move } = input;
    const look = Math.max(-1.35, Math.min(1.35, (view.pitch - 0.2) * 1.15));
    me.rising = input.isRising ? 1 : -Math.sin(look) * move.y;
    return { ...steering, isJumping: false };
  }

  /** A bubble round the head of everybody who dives. */
  private dress(diver: Diver) {
    let helmet = this.helmets.get(diver);
    if (!diver.isDiving) {
      if (helmet) this.undress(diver, helmet);
      return;
    }
    if (!helmet) {
      helmet = new THREE.Mesh(this.helmetShape, this.helmetMaterial);
      helmet.renderOrder = 5;
      this.helmets.set(diver, helmet);
    }
    // Whoever changes into another animal gets a new body
    const { group, coat } = diver.animal;
    if (helmet.parent === group) return;
    const { y, z, size } = HEADS[coat.species];
    group.add(helmet);
    helmet.position.set(0, y, z);
    helmet.scale.setScalar(size);
  }

  private undress(diver: Diver, helmet: THREE.Mesh) {
    helmet.removeFromParent();
    this.helmets.delete(diver);
  }

  private float(dt: number, seconds: number, isUnder: boolean) {
    this.bubbles.visible = isUnder;
    const position = this.bubbles.geometry.getAttribute("position");
    this.rising.forEach((bubble, i) => {
      if (bubble.left <= 0) return;
      bubble.left -= dt;
      const y = position.getY(i) + dt * (1 + 0.35 * Math.sin(bubble.own));
      if (y > -0.08 || bubble.left <= 0) {
        bubble.left = 0;
        position.setY(i, -999);
        return;
      }
      position.setXYZ(i, position.getX(i) + Math.sin(seconds * 4 + bubble.own) * dt * 0.22, y, position.getZ(i) + Math.cos(seconds * 3.4 + bubble.own) * dt * 0.22);
    });
    position.needsUpdate = true;
  }

  dispose() {
    this.helmets.forEach((helmet, diver) => this.undress(diver, helmet));
    this.finds.forEach(({ object }) => {
      object.removeFromParent();
      object.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    });
    this.helmetShape.dispose();
    this.helmetMaterial.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
    this.bubbles.removeFromParent();
    this.bubbles.geometry.dispose();
    this.bubbles.material.map?.dispose();
    this.bubbles.material.dispose();
  }
}
