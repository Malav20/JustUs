// A villager on the island: sits in its place, looks at whoever comes near, and plays tag.

import * as THREE from "three";
import { groundHeight } from "../rules/terrain";
import type { Solids } from "../rules/solids";
import { realLook } from "../world/real/mode";
import type { Villager } from "../rules/villagers";
import { STAY, Walker, type Steering } from "../walker";

const SEEN_FROM = 70;
const NOTICES = 8;
const HEAD_START = 1.8; // seconds to get away before you can catch it

export type Sign = "story" | "thanks" | "favour" | null;

const SIGNS: Record<Exclude<Sign, null>, [text: string, color: string]> = {
  story: ["!", "#ffc53a"],
  thanks: ["♥", "#ff6f8a"],
  favour: ["…", "#8fd3ff"],
};

function signTexture(text: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(64, 56, 46, 0, Math.PI * 2);
  g.moveTo(48, 92);
  g.lineTo(64, 122);
  g.lineTo(80, 92);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.arc(64, 56, 38, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffffff";
  g.font = "bold 58px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 64, 60);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Folk {
  readonly walker: Walker;
  /** Runs away from whoever plays tag. */
  private isRunner = false;
  private headStart = 0;
  private sign: Sign = null;
  private readonly bubble = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
  private readonly pictures = new Map<string, THREE.CanvasTexture>();
  private restFor = 0;
  private turnTo: number | null = null;

  constructor(private readonly scene: THREE.Scene, solids: Solids, readonly villager: Villager) {
    const { at, coat, collar, hat, pose } = villager;
    this.walker = new Walker(scene, solids, { coat, eyes: null, collar, outfits: realLook.isOn ? [] : [hat] }, at.x, at.z);
    // On top of whatever is there, such as the pier, and not on the sand below it
    this.walker.placeAt(at.x, at.z, Math.max(groundHeight(at.x, at.z), solids.floorAt(at.x, at.z, 500)));
    this.walker.heading = at.heading;
    if (pose !== "stand") this.walker.takePose(pose);
    this.bubble.scale.setScalar(0.62);
    scene.add(this.bubble);
  }

  setSign(sign: Sign) {
    if (sign === this.sign) return;
    this.sign = sign;
    if (!sign) return;
    let picture = this.pictures.get(sign);
    if (!picture) this.pictures.set(sign, (picture = signTexture(...SIGNS[sign])));
    this.bubble.material.map = picture;
    this.bubble.material.needsUpdate = true;
  }

  /** Turns to the player for a talk. */
  face(target: THREE.Vector3) {
    const { x, z } = this.walker.position;
    this.turnTo = Math.atan2(target.x - x, target.z - z);
  }

  get isPlaying(): boolean {
    return this.isRunner;
  }

  set isPlaying(isPlaying: boolean) {
    if (isPlaying && !this.isRunner) this.headStart = HEAD_START;
    this.isRunner = isPlaying;
  }

  get canBeCaught(): boolean {
    return this.isRunner && this.restFor <= 0 && this.headStart <= 0;
  }

  /** Lets the runner catch its breath after being caught. */
  rest(seconds: number) {
    this.restFor = seconds;
    this.headStart = HEAD_START;
    this.walker.animal.speak(0.4);
  }

  update(dt: number, seconds: number, player: THREE.Vector3, camera: THREE.Vector3, fur: number) {
    const { walker } = this;
    const gap = walker.position.distanceTo(player);
    const isNear = walker.position.distanceTo(camera) < SEEN_FROM;
    walker.animal.group.visible = isNear;
    this.bubble.visible = isNear && Boolean(this.sign) && !this.isPlaying;
    if (!isNear) return;

    const { motion } = walker;
    const toPlayer = Math.atan2(player.x - walker.position.x, player.z - walker.position.z);
    if (this.turnTo !== null) {
      const away = Math.atan2(Math.sin(this.turnTo - walker.heading), Math.cos(this.turnTo - walker.heading));
      walker.heading += away * (1 - Math.exp(-5 * dt));
      if (Math.abs(away) < 0.05) this.turnTo = null;
    }
    const look = Math.atan2(Math.sin(toPlayer - walker.heading), Math.cos(toPlayer - walker.heading));
    motion.lookYaw = gap < NOTICES && Math.abs(look) < 1.9 ? Math.max(-1, Math.min(1, look)) || 0.001 : 0;
    walker.update(dt, this.isPlaying ? this.flee(dt, player, gap) : STAY);
    walker.animal.setDistance(walker.position.distanceTo(camera), fur);
    const { x, y, z } = walker.position;
    this.bubble.position.set(x, y + 1.42 * walker.size + 0.06 * Math.sin(seconds * 2.6), z);
  }

  private flee(dt: number, player: THREE.Vector3, gap: number): Steering {
    this.restFor -= dt;
    const { position } = this.walker;
    const home = this.villager.at;
    if (this.restFor > 0) return STAY;
    this.headStart -= dt;
    if (gap > 8) return STAY;
    const apart = Math.max(0.05, gap); // you may stand on the very same spot
    // Away from you, but never far from the village, and not into the sea
    let dx = (position.x - player.x) / apart, dz = (position.z - player.z) / apart;
    const strayed = Math.hypot(position.x - home.x, position.z - home.z);
    if (strayed > 16) {
      dx += ((home.x - position.x) / strayed) * 1.6;
      dz += ((home.z - position.z) / strayed) * 1.6;
    }
    const sway = Math.sin(performance.now() * 0.0021) * 0.5;
    if (Math.hypot(dx, dz) < 0.1) dx = 1;
    const length = Math.hypot(dx, dz);
    [dx, dz] = [(dx - dz * sway) / length, (dz + dx * sway) / length];
    if (groundHeight(position.x + dx * 2, position.z + dz * 2) < 0.4) [dx, dz] = [-dx, -dz];
    return { x: dx * 0.82, z: dz * 0.82, isRunning: true, isJumping: false };
  }

  dispose() {
    this.bubble.removeFromParent();
    this.bubble.material.dispose();
    this.pictures.forEach((picture) => picture.dispose());
    this.walker.dispose();
  }
}
