// Little bursts for finds and rewards, and the fireworks.

import * as THREE from "three";

const MOST = 700;

export class Sparkles {
  private readonly position = new Float32Array(MOST * 3);
  private readonly color = new Float32Array(MOST * 3);
  private readonly bright = new Float32Array(MOST * 3);
  private readonly speed = new Float32Array(MOST * 3);
  private readonly left = new Float32Array(MOST);
  private readonly life = new Float32Array(MOST).fill(1);
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private next = 0;
  private rockets: { at: number; x: number; y: number; z: number }[] = [];
  private time = 0;

  constructor(scene: THREE.Scene) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.position, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(this.color, 3));
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const g = canvas.getContext("2d")!;
    const glow = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, "#fff");
    glow.addColorStop(0.4, "rgba(255,255,255,0.8)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(geometry, new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(canvas), size: 0.24, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.position.fill(-999);
    scene.add(this.points);
  }

  burst(x: number, y: number, z: number, colors: string[], count = 26, power = 2.6, seconds = 0.9) {
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const p = this.next;
      this.next = (this.next + 1) % MOST;
      const turn = Math.random() * Math.PI * 2, up = Math.random() * 2 - 0.7;
      const flat = Math.sqrt(Math.max(0, 1 - Math.min(1, up * up)));
      const fast = power * (0.5 + Math.random() * 0.6);
      this.position.set([x, y, z], p * 3);
      this.speed.set([Math.cos(turn) * flat * fast, up * fast, Math.sin(turn) * flat * fast], p * 3);
      color.set(colors[i % colors.length]).toArray(this.bright, p * 3);
      this.left[p] = this.life[p] = seconds * (0.6 + Math.random() * 0.6);
    }
  }

  fireworks(x: number, y: number, z: number, count = 16) {
    for (let i = 0; i < count; i++) {
      this.rockets.push({ at: this.time + 0.4 + i * 0.55 + Math.random() * 0.3, x: x + (Math.random() - 0.5) * 34, y: y + Math.random() * 14, z: z + (Math.random() - 0.5) * 34 });
    }
  }

  update(dt: number) {
    this.time += dt;
    this.rockets = this.rockets.filter((rocket) => {
      if (rocket.at > this.time) return true;
      const palettes = [["#ff5a52", "#ffd0a0"], ["#ffd84a", "#ffffff"], ["#5fd068", "#d6ffd0"], ["#4fb4f0", "#d0f0ff"], ["#b07cf0", "#ffd0f0"]];
      this.burst(rocket.x, rocket.y, rocket.z, palettes[Math.floor(Math.random() * palettes.length)], 60, 9, 1.7);
      return false;
    });
    for (let p = 0; p < MOST; p++) {
      if (this.left[p] <= 0) continue;
      this.left[p] -= dt;
      const i = p * 3;
      if (this.left[p] <= 0) {
        this.position[i + 1] = -999;
        continue;
      }
      const slow = Math.exp(-1.6 * dt);
      this.speed[i] *= slow;
      this.speed[i + 1] = this.speed[i + 1] * slow - 2.4 * dt;
      this.speed[i + 2] *= slow;
      for (let k = 0; k < 3; k++) {
        this.position[i + k] += this.speed[i + k] * dt;
        this.color[i + k] = this.bright[i + k] * Math.min(1, (this.left[p] / this.life[p]) * 1.6);
      }
    }
    this.points.geometry.getAttribute("position").needsUpdate = true;
    this.points.geometry.getAttribute("color").needsUpdate = true;
    // Those far away are drawn bigger, or fireworks would be dots
    this.points.material.size = this.rockets.length ? 0.75 : 0.24;
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.points.material.map?.dispose();
    this.points.material.dispose();
  }
}
