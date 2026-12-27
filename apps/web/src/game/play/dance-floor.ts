// What stands round two dancers: paper lanterns that hang in the air, a pool of light on the
// ground, and notes that drift away.

import * as THREE from "three";
import { softDot } from "../world/puffs";

const LANTERNS = 9;
const NOTES = 9;
const RADIUS = 3.1;
const COLORS = ["#ffb35c", "#ff8f7a", "#ffd58a", "#ff9fb8", "#ffc46b"];

function noteTexture(sign: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  g.font = "bold 50px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff3cf";
  g.shadowColor = "#ffb35c";
  g.shadowBlur = 8;
  g.fillText(sign, 32, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A lantern of ribbed paper, brightest in its middle. */
function lanternShape(): THREE.BufferGeometry {
  // Wider than high, with a rim of dark wood at both ends and a tassel below
  const paper = Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    return new THREE.Vector2(0.075 + 0.15 * Math.sin(Math.PI * t) ** 0.62 + (i % 2 ? 0.009 : 0), (t - 0.5) * 0.34);
  });
  const outline = [[0, -0.34], [0.014, -0.33], [0.02, -0.24], [0.008, -0.2], [0.08, -0.2], [0.08, -0.172]].map(([r, y]) => new THREE.Vector2(r, y));
  const shape = new THREE.LatheGeometry([...outline, ...paper, new THREE.Vector2(0.08, 0.172), new THREE.Vector2(0.08, 0.2), new THREE.Vector2(0, 0.205)], 26);
  const position = shape.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i), wide = Math.hypot(position.getX(i), position.getZ(i));
    const isRib = Math.round((y / 0.34 + 0.5) * 20) % 2 === 1;
    if (Math.abs(y) > 0.171) colors.fill(y < -0.205 ? 0.5 : 0.1, i * 3, i * 3 + 3);
    else colors.set([1.12, 1, 0.86].map((share) => share * (0.42 + 0.68 * (wide / 0.235) ** 2) * (isRib ? 0.86 : 1)), i * 3);
  }
  shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return shape;
}

export class DanceFloor {
  private readonly group = new THREE.Group();
  private readonly lanterns: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly halos: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly pool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly notes: { sprite: THREE.Sprite; age: number; side: number }[];
  // Always there and only dark, because a new light would make every material start again
  private readonly light = new THREE.PointLight("#ffc07a", 0, 13, 1.3);
  private readonly spot = new THREE.Object3D();
  private untilNote = 0;
  private count = 0;
  /** How bright it is, and how bright it wants to be. */
  private glow = 0;
  private wanted = 0;
  private extra = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.lanterns = new THREE.InstancedMesh(lanternShape(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, fog: false }), LANTERNS);
    for (let i = 0; i < LANTERNS; i++) this.lanterns.setColorAt(i, new THREE.Color(COLORS[i % COLORS.length]));
    const dot = softDot();
    this.halos = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: dot, color: "#ffb35c", size: 1.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.halos.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(LANTERNS * 3), 3));
    this.pool = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 40), new THREE.MeshBasicMaterial({ map: dot, color: "#ffbe73", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.lanterns.frustumCulled = this.halos.frustumCulled = this.pool.frustumCulled = false;
    this.pool.renderOrder = 2;
    this.halos.renderOrder = 3;
    const signs = ["♪", "♫", "♥"].map(noteTexture);
    this.notes = Array.from({ length: NOTES }, (_, i) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: signs[i % 3], transparent: true, depthWrite: false, opacity: 0, fog: false }));
      sprite.renderOrder = 4;
      this.group.add(sprite);
      return { sprite, age: 9, side: 1 };
    });
    this.group.add(this.lanterns, this.halos, this.pool);
    this.group.visible = false;
    scene.add(this.group, this.light);
  }

  /** Lays the light on the ground there. */
  open(center: THREE.Vector3, floorAt: (x: number, z: number) => number) {
    this.group.position.copy(center);
    const flat = new THREE.RingGeometry(0.01, RADIUS, 36, 9).rotateX(-Math.PI / 2);
    const position = flat.getAttribute("position");
    for (let i = 0; i < position.count; i++) position.setY(i, floorAt(center.x + position.getX(i), center.z + position.getZ(i)) - center.y + 0.05);
    this.pool.geometry.dispose();
    this.pool.geometry = flat;
    this.group.visible = true;
    this.wanted = 1;
  }

  /** Brighter for a moment. */
  shine(power: number) {
    this.extra = Math.max(this.extra, power);
  }

  close() {
    this.wanted = 0;
  }

  /** warmth is from 0 to 1 and grows the longer the two are in step. */
  update(dt: number, seconds: number, dark: number, warmth: number, camera: THREE.Vector3) {
    if (!this.group.visible) return;
    this.glow += (this.wanted - this.glow) * (1 - Math.exp(-1.8 * dt));
    this.extra *= Math.exp(-1.6 * dt);
    if (!this.wanted && this.glow < 0.01) {
      this.group.visible = false;
      this.light.intensity = 0;
      return;
    }
    const { glow, spot } = this;
    const bright = glow * (0.75 + 0.35 * warmth + 0.6 * this.extra);
    const halo = this.halos.geometry.getAttribute("position");
    for (let i = 0; i < LANTERNS; i++) {
      const turn = (i / LANTERNS) * Math.PI * 2 + seconds * 0.05;
      const out = 2.7 + 0.3 * Math.sin(i * 2.4);
      // They come up from the ground when the music starts, and float off when it ends
      const up = 1.95 + 0.4 * Math.sin(i * 1.9) + 0.09 * Math.sin(seconds * 0.9 + i) + (this.wanted ? -1.8 * (1 - glow) : 2.6 * (1 - glow));
      spot.position.set(Math.cos(turn) * out, up, Math.sin(turn) * out);
      spot.rotation.set(0.07 * Math.sin(seconds * 0.8 + i), turn, 0.07 * Math.cos(seconds * 0.7 + i * 2));
      // None hangs right in front of the lens
      const fromLens = Math.hypot(spot.position.x + this.group.position.x - camera.x, spot.position.y + this.group.position.y - camera.y, spot.position.z + this.group.position.z - camera.z);
      const shown = Math.max(0.001, Math.min(1, (fromLens - 2.6) / 1.4));
      spot.scale.setScalar((0.5 + 0.5 * glow) * shown);
      spot.updateMatrix();
      this.lanterns.setMatrixAt(i, spot.matrix);
      halo.setXYZ(i, spot.position.x, shown > 0.3 ? spot.position.y : -99, spot.position.z);
    }
    this.lanterns.instanceMatrix.needsUpdate = halo.needsUpdate = true;
    this.lanterns.material.opacity = Math.min(1, glow * 1.3);
    this.halos.material.opacity = Math.min(0.85, (0.12 + 0.4 * dark) * bright);
    this.pool.material.opacity = Math.min(0.8, (0.16 + 0.3 * dark) * bright);
    // A little to the side you look from, so that you see faces and not only their shadows
    const { x, y, z } = this.group.position;
    const [dx, dz] = [camera.x - x, camera.z - z], far = Math.hypot(dx, dz) || 1;
    this.light.position.set(x + (dx / far) * 1.7, y + 1.9, z + (dz / far) * 1.7);
    this.light.intensity = (2 + 15 * dark) * bright;

    this.untilNote -= dt;
    if (this.untilNote < 0 && this.wanted) {
      this.untilNote = 0.75 - 0.4 * warmth;
      const note = this.notes[this.count++ % NOTES];
      note.age = 0;
      note.side = Math.random() < 0.5 ? -1 : 1;
      const turn = Math.random() * Math.PI * 2;
      note.sprite.position.set(Math.cos(turn) * 0.9, 0.7, Math.sin(turn) * 0.9);
    }
    for (const note of this.notes) {
      note.age += dt;
      const t = note.age / 3.4;
      const { sprite } = note;
      sprite.visible = t < 1;
      if (t >= 1) continue;
      sprite.position.y += dt * 0.55;
      sprite.position.x += dt * 0.35 * Math.sin(note.age * 2.2) * note.side;
      sprite.material.opacity = Math.min(1, t * 6, (1 - t) * 2) * 0.9 * glow;
      sprite.scale.setScalar(0.26 + 0.1 * t);
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.light.removeFromParent();
    this.light.dispose();
    this.lanterns.dispose();
    for (const thing of [this.lanterns, this.halos, this.pool]) {
      thing.geometry.dispose();
      thing.material.dispose();
    }
    this.pool.material.map?.dispose();
    new Set(this.notes.map(({ sprite }) => sprite.material.map)).forEach((map) => map?.dispose());
    this.notes.forEach(({ sprite }) => sprite.material.dispose());
  }
}
