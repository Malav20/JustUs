// What the hot-air balloon looks like: a big striped envelope with a heart on it, a wicker
// basket, ropes, a flame, and all that hangs about.

import * as THREE from "three";
import { letThrough } from "../render/through";
import { randomFrom } from "../rules/random";
import { Solids } from "../rules/solids";
import { Builder, type BuildingMaterials } from "../world/builder";
import { realLook } from "../world/real/mode";

const GORES = 16;
const PENNANTS = 2.24; // their height above the floor
const MOUTH = 3.5; // height of the opening above the floor of the basket
const TOP = 13.2;
const WIDEST = 4.1;
export const BASKET = { wide: 2.3, high: 0.52 };
export const FLOOR = 0.14;

/** Where to stand, two at each side, looking out. */
export const PLACES = [
  { x: -0.4, z: 0.5, turn: 0.1 }, { x: 0.4, z: 0.5, turn: -0.1 },
  { x: 0.4, z: -0.5, turn: Math.PI + 0.1 }, { x: -0.4, z: -0.5, turn: Math.PI - 0.1 },
];

const TOY = { CREAM: "#fff3dc", CORAL: "#f2785c", ROSE: "#e8557a", DEEP: "#b93a5e", GOLD: "#f2c14e" };
/** Cloth that has seen many summers. */
const WORN: typeof TOY = { CREAM: "#d9ccb0", CORAL: "#a4543a", ROSE: "#8c3a34", DEEP: "#5c2b2a", GOLD: "#a8843f" };

/** How wide the envelope is, from its mouth (0) to its top (1). */
function radiusAt(t: number): number {
  const mouth = 0.72 / WIDEST;
  // A long cone below that turns into a ball
  const round = t < 0.56 ? mouth + (1 - mouth) * Math.sin((t / 0.56) * (Math.PI / 2)) ** 0.92 : Math.sqrt(Math.max(0, 1 - ((t - 0.56) / 0.44) ** 2.25));
  return round * WIDEST;
}

/** Panels sewn together, no two of them bleached alike, and dirt that ran down from the top. */
function wear(g: CanvasRenderingContext2D, w: number, h: number) {
  const random = randomFrom(31), rows = 13;
  for (let i = 0; i < GORES; i++) for (let k = 0; k < rows; k++) {
    g.fillStyle = random() < 0.5 ? `rgba(255,240,215,${0.1 * random()})` : `rgba(40,25,15,${0.13 * random()})`;
    g.fillRect((i * w) / GORES, (k * h) / rows, w / GORES + 1, h / rows + 1);
    g.fillStyle = "rgba(40,25,20,0.22)";
    g.fillRect((i * w) / GORES, (k * h) / rows, w / GORES, 1.5);
  }
  for (let i = 0; i < 1300; i++) {
    const long = 40 + random() * 260;
    g.fillStyle = random() < 0.4 ? "rgba(255,245,225,0.028)" : "rgba(50,32,20,0.035)";
    g.fillRect(random() * w, random() * h - long * 0.3, 1 + random() * 9, long);
  }
}

/** Folds that the seams pull into the cloth, as heights. */
function paintFolds(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  const [w, h] = [canvas.width = 1024, canvas.height = 512], g = canvas.getContext("2d")!, random = randomFrom(5);
  g.fillStyle = "#808080";
  g.fillRect(0, 0, w, h);
  const gore = w / GORES;
  for (let i = 0; i < GORES; i++) for (let k = 0; k < 90; k++) {
    // Short at the seams, slanting down into the middle of a gore
    const side = random() < 0.5 ? 1 : -1, x = (i + (side > 0 ? 0 : 1)) * gore, y = random() * h, long = gore * (0.15 + random() * 0.4), light = random() < 0.5;
    const way = g.createLinearGradient(x, 0, x + side * long, 0);
    way.addColorStop(0, light ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.35)");
    way.addColorStop(1, "rgba(128,128,128,0)");
    g.strokeStyle = way;
    g.lineWidth = 1 + random() * 3;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + side * long * 0.5, y + 3, x + side * long, y + 4 + random() * 9);
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/** The cloth: stripes, a zigzag band and two hearts. u goes round, v from the mouth to the top. */
function paintCloth(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  const [w, h] = [canvas.width = 2048, canvas.height = 1024];
  const g = canvas.getContext("2d")!;
  const { CREAM, CORAL, ROSE, DEEP, GOLD } = realLook.isOn ? WORN : TOY;
  const gore = w / GORES;
  for (let i = 0; i < GORES; i++) {
    g.fillStyle = [CREAM, CORAL, CREAM, ROSE][i % 4];
    g.fillRect(i * gore, 0, gore + 1, h);
  }
  const at = (v: number) => h * (1 - v);
  // A cap at the top and a collar at the mouth
  g.fillStyle = DEEP;
  g.fillRect(0, 0, w, at(0.93));
  g.fillRect(0, at(0.075), w, h);
  g.fillStyle = GOLD;
  g.fillRect(0, at(0.935), w, 9);
  g.fillRect(0, at(0.083), w, 9);
  // Pennants round the middle
  const [low, high] = [at(0.3), at(0.355)];
  g.fillStyle = DEEP;
  g.fillRect(0, high - 14, w, 14);
  if (realLook.isOn) {
    g.fillRect(0, low, w, 5);
    g.save();
    g.lineWidth = 1.5;
    g.strokeStyle = "rgba(253,239,207,0.65)";
    g.setLineDash([5, 3]);
    for (const row of [high - 11, high - 3, low + 2]) g.strokeRect(0, row, w, 0.25);
    g.restore();
  } else for (let i = 0; i < GORES * 2; i++) {
    g.beginPath();
    g.moveTo((i * gore) / 2, high);
    g.lineTo(((i + 0.5) * gore) / 2, low);
    g.lineTo(((i + 1) * gore) / 2, high);
    g.fill();
  }
  // A heart on either side, on a cream moon
  if (!realLook.isOn) for (const u of [0.25, 0.75]) {
    const [x, y] = [u * w, at(0.6)];
    const [sx, sy] = [w / (Math.PI * 2 * WIDEST), h / (TOP - MOUTH) * 0.92]; // pixels for each metre
    g.save();
    g.translate(x, y);
    g.scale(sx * 1.75, sy * 1.75);
    g.fillStyle = CREAM;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    if (!realLook.isOn) {
      g.fill();
      g.lineWidth = 0.045;
      g.strokeStyle = GOLD;
      g.stroke();
    }
    g.fillStyle = ROSE;
    g.beginPath();
    g.moveTo(0, 0.66);
    g.bezierCurveTo(-1.05, -0.05, -0.62, -0.78, 0, -0.3);
    g.bezierCurveTo(0.62, -0.78, 1.05, -0.05, 0, 0.66);
    g.fill();
    if (!realLook.isOn) {
      g.fillStyle = "rgba(255,255,255,0.55)";
      g.beginPath();
      g.ellipse(-0.31, -0.24, 0.11, 0.17, 0.6, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }
  // Seams between the gores, and a few across
  g.strokeStyle = "rgba(120,40,50,0.28)";
  g.lineWidth = 4;
  for (let i = 0; i < GORES; i++) g.strokeRect(i * gore, -10, gore, h + 20);
  g.lineWidth = 2;
  for (const v of [0.2, 0.45, 0.78]) g.strokeRect(-10, at(v), w + 20, 0.1);
  if (realLook.isOn) wear(g, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function envelopeShape(): THREE.BufferGeometry {
  const around = GORES * (realLook.isLight ? 4 : 6), rows = realLook.isLight ? 20 : 40;
  const points: number[] = [], uvs: number[] = [], index: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    for (let i = 0; i <= around; i++) {
      const turn = (i / around) * Math.PI * 2;
      // Every gore bulges a little between its seams
      const bulge = 1 + 0.045 * Math.abs(Math.sin((turn * GORES) / 2)) * Math.min(1, t * 4) * Math.min(1, (1 - t) * 5) - 0.02;
      const r = radiusAt(t) * bulge;
      points.push(Math.sin(turn) * r, MOUTH + (TOP - MOUTH) * t, Math.cos(turn) * r);
      uvs.push(i / around + 0.25, t); // a heart looks ahead, and one back
      if (i < around && j < rows) {
        const a = j * (around + 1) + i, b = a + around + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  shape.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  shape.setIndex(index);
  shape.computeVertexNormals();
  // Where the cloth closes round, both edges have the same light
  const normal = shape.getAttribute("normal");
  for (let j = 0; j <= rows; j++) {
    const a = j * (around + 1), b = a + around;
    const sum = new THREE.Vector3().fromBufferAttribute(normal, a).add(new THREE.Vector3().fromBufferAttribute(normal, b)).normalize();
    normal.setXYZ(a, sum.x, sum.y, sum.z);
    normal.setXYZ(b, sum.x, sum.y, sum.z);
  }
  return shape;
}

function buildBasket(b: Builder) {
  const { wide, high } = BASKET;
  const half = wide / 2;
  const reeds = ["#c99a5b", "#b98848", "#d6ab6c"];
  b.box(0, 0, 0, wide - 0.04, FLOOR, wide - 0.04, "#9a7040");
  for (let i = 0; i < 6; i++) b.box(-half + 0.2 + i * 0.38, FLOOR, 0, 0.34, 0.015, wide - 0.2, i % 2 ? "#c08f58" : "#b3834d");
  const [rows, count] = realLook.isLight ? [4, 6] : [7, 9];
  for (let side = 0; side < 4; side++) {
    b.at(0, 0, 0, (side * Math.PI) / 2, () => {
      // Reeds that go in and out round upright canes
      for (let r = 0; r < rows; r++) {
        const piece = wide / count;
        for (let i = 0; i < count; i++) {
          const out = (i + r) % 2 ? 0.022 : -0.012;
          b.box(-half + (i + 0.5) * piece, 0.04 + (r * high) / rows, half + out, piece + 0.02, high / rows - 0.006, 0.05, reeds[(i * 2 + r + side) % 3]);
        }
      }
      for (let i = 0; i <= 9; i++) b.tube(-half + (i / 9) * wide, 0.02, half + 0.004, 0.022, 0.022, high + 0.02, "#8d6335", {}, 6);
      // A padded rim to put your paws on
      b.tube(0, high + 0.04 - half - 0.03, half, 0.072, 0.072, wide + 0.12, "#7a3f36", { roll: Math.PI / 2 }, 10);
      for (const s of [-1, 1]) {
        // Sandbags outside
        b.ball(s * 0.72, high * 0.52, half + 0.17, 0.15, "#d9c39a", [0.85, 1.35, 0.85]);
        b.tube(s * 0.72, high * 0.52 + 0.17, half + 0.12, 0.05, 0.07, 0.07, "#7a5233", {}, 7);
        b.box(s * 0.72, high * 0.86, half + 0.07, 0.025, 0.16, 0.1, "#7a5233");
      }
    });
    b.tube((side % 2 ? 1 : -1) * half, 0, (side > 1 ? 1 : -1) * half, 0.05, 0.05, high + 0.1, "#7a5233", {}, 8);
  }
  // Four poles carry the burner
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const [from, to] = [new THREE.Vector3(sx * (half - 0.05), high, sz * (half - 0.05)), new THREE.Vector3(sx * 0.42, 2.42, sz * 0.42)];
    rope(b, from, to, 0.028, "#8d6335");
    // From the poles on up, ropes fan out to the mouth
    rope(b, to, new THREE.Vector3(sx * 0.5, MOUTH + 0.05, sz * 0.5), 0.014, "#efe2c6");
    rope(b, from, new THREE.Vector3(sx * 0.52, MOUTH + 0.05, sz * 0.52), 0.012, "#efe2c6");
  }
  b.box(0, 2.38, 0, 0.98, 0.05, 0.05, "#6d7079");
  b.box(0, 2.38, 0, 0.05, 0.05, 0.98, "#6d7079");
  b.tube(0, 2.3, 0, 0.17, 0.21, 0.26, "#8b8f99", {}, 14);
  b.tube(0, 2.56, 0, 0.22, 0.24, 0.05, "#5d5f66", {}, 14);
  const { CORAL, CREAM, ROSE, GOLD } = realLook.isOn ? WORN : TOY;
  const flags = [CORAL, CREAM, ROSE, GOLD];
  const corner = half - 0.12;
  for (const [sx, sz, tx, tz] of [[-1, 1, 1, 1], [1, -1, -1, -1], [1, 1, 1, -1], [-1, -1, -1, 1]]) {
    const near = (s: number, up: number) => s * (corner + (0.42 - corner) * ((up - high) / (2.42 - high)));
    // High enough that nobody who looks from behind has them before their eyes
    if (!realLook.isOn) b.bunting([near(sx, PENNANTS), PENNANTS, near(sz, PENNANTS)], [near(tx, PENNANTS), PENNANTS, near(tz, PENNANTS)], flags);
  }
  // A small lantern on a hook
  b.box(half - 0.24, 1.36, half - 0.24, 0.16, 0.2, 0.16, "#ffe2a6", { glows: true });
  b.tube(half - 0.24, 1.56, half - 0.24, 0.14, 0.03, 0.09, "#3d4450", { yaw: Math.PI / 4 }, 4);
  b.box(half - 0.24, 1.33, half - 0.24, 0.19, 0.035, 0.19, "#3d4450");
}

function rope(b: Builder, from: THREE.Vector3, to: THREE.Vector3, radius: number, color: string) {
  const length = from.distanceTo(to);
  const shape = new THREE.CylinderGeometry(radius, radius, length, 6);
  shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, to.clone().sub(from).normalize()));
  b.shape(shape, (from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2, color);
}

/** What all balloons share, made once. */
export class BalloonKit {
  readonly cloth = paintCloth();
  readonly folds = realLook.isOn ? paintFolds() : null;
  readonly envelope = envelopeShape();
  readonly flame = new THREE.ConeGeometry(0.2, 1.15, 12, 1, true).translate(0, 0.575, 0);
  constructor(readonly materials: BuildingMaterials) {}

  dispose() {
    this.cloth.dispose();
    this.folds?.dispose();
    this.envelope.dispose();
    this.flame.dispose();
  }
}

/** One balloon. Its middle is the floor of the basket. */
export class BalloonShape {
  readonly object = new THREE.Group();
  private readonly basket: THREE.Group;
  private readonly envelope: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly flames: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];
  private glow = 0;

  constructor(private readonly scene: THREE.Scene, kit: BalloonKit) {
    const b = new Builder(new Solids());
    buildBasket(b);
    this.basket = b.finish(kit.materials);
    const silk = letThrough(new THREE.MeshStandardMaterial({ map: kit.cloth, emissiveMap: kit.cloth, emissive: "#ffb27a", emissiveIntensity: 0, bumpMap: kit.folds, bumpScale: 5, roughness: 0.62, side: THREE.DoubleSide }));
    // The side away from the sun glows, although the other one shades it
    silk.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\nairThin = vec4(diffuseColor.rgb, 0.7);\nairThinDeep = 14.0;");
    };
    this.envelope = new THREE.Mesh(kit.envelope, silk);
    this.envelope.castShadow = this.envelope.receiveShadow = true;
    this.flames = (["#ff8a2e", "#ffe7a0"] as const).map((color, i) => {
      const flame = new THREE.Mesh(kit.flame, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      flame.position.y = 2.6;
      flame.renderOrder = 4 + i;
      return flame;
    });
    this.object.rotation.order = "YXZ";
    this.object.add(this.basket, this.envelope, ...this.flames);
    scene.add(this.object);
  }

  /** fire is how strong the burner is, from 0 to 1. A small flame always burns. */
  update(dt: number, seconds: number, fire: number, dark: number) {
    const breath = 1 + 0.006 * Math.sin(seconds * 0.9);
    this.envelope.scale.set(breath, 1 + 0.004 * Math.sin(seconds * 0.9 + 2), breath);
    this.glow += (fire - this.glow) * (1 - Math.exp(-(fire > this.glow ? 9 : 1.6) * dt));
    const flicker = 1 + 0.12 * Math.sin(seconds * 31) * Math.sin(seconds * 17.3);
    // Lit from inside, most of all in the dark
    this.envelope.material.emissiveIntensity = (0.05 + 0.14 * dark + this.glow * (0.22 + 0.62 * dark)) * flicker;
    this.flames.forEach((flame, i) => {
      const size = (0.16 + 0.95 * this.glow) * (i ? 0.62 : 1);
      flame.scale.set((0.45 + 0.75 * this.glow) * (i ? 0.55 : 1), size * flicker, (0.45 + 0.75 * this.glow) * (i ? 0.55 : 1));
      flame.rotation.y = seconds * (i ? -4 : 3);
    });
  }

  dispose() {
    this.object.removeFromParent();
    this.basket.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.envelope.material.dispose();
    this.flames.forEach((flame) => flame.material.dispose());
  }

  hide() { this.object.visible = false; }
  show() { this.object.visible = true; }
  get isShown() { return this.object.visible && this.object.parent === this.scene; }
}
