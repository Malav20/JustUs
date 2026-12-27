// How the night sky for two is drawn: the bright stars, the lines between them and shooting
// stars; and the blanket to see them from.

import * as THREE from "three";
import { DECK, FALL_MS, STARS, colorOf, directionOf, type Line, type ShootingStar } from "../rules/stars";
import type { Builder } from "../world/builder";
import { DARK_WOOD } from "../world/furniture";

const FAR = 540; // in front of the dome with the small stars, behind everything else
const ORDER = -0.5; // after the dome, before the clouds

export const skyPoint = (at: { side: number; up: number }) => new THREE.Vector3(...directionOf(at)).multiplyScalar(FAR);

const SETTINGS = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide } as const;

/** Glowing points that twinkle, each at its own pace. uShow is from 0 to 1. */
function makePoints(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const geometry = new THREE.BufferGeometry().setFromPoints(STARS.map(skyPoint));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(STARS.flatMap(({ color }) => new THREE.Color(color).toArray()), 3));
  geometry.setAttribute("bright", new THREE.Float32BufferAttribute(STARS.map(({ bright }) => bright), 1));
  const material = new THREE.ShaderMaterial({
    ...SETTINGS,
    uniforms: { uTime: { value: 0 }, uShow: { value: 0 }, uHigh: { value: 900 } },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      attribute float bright;
      uniform float uTime, uHigh;
      varying vec3 vColor;
      varying float vBright;
      void main() {
        float own = position.x * 0.37 + position.y * 0.21;
        vBright = (0.62 + 0.38 * bright) * (0.86 + 0.14 * sin(uTime * (1.1 + fract(own) * 1.9) + own * 7.0));
        vColor = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uHigh * (0.03 + 0.03 * bright);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uShow;
      varying vec3 vColor;
      varying float vBright;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = length(p);
        float heart = smoothstep(0.2, 0.07, r), glow = pow(max(0.0, 1.0 - r), 3.2) * 0.5;
        // Fine rays, as an eye sees them
        float rays = (pow(max(0.0, 1.0 - abs(p.x) * 16.0), 2.0) + pow(max(0.0, 1.0 - abs(p.y) * 16.0), 2.0)) * pow(max(0.0, 1.0 - r), 2.0) * 0.55;
        gl_FragColor = vec4(mix(vColor, vec3(1.0), heart * 0.7), (heart + glow + rays) * vBright * uShow);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => { material.uniforms.uHigh.value = renderer.getDrawingBufferSize(size).y; };
  return points;
}

/** Soft ribbons between stars. The two ends stay clear of the stars themselves. */
export class SkyLines {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(private readonly wide: number) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      ...SETTINGS,
      uniforms: { uShow: { value: 0 } },
      vertexShader: "attribute vec3 color;\nattribute float across;\nvarying vec3 vColor;\nvarying float vAcross;\nvoid main() { vColor = color; vAcross = across; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform float uShow;
        varying vec3 vColor;
        varying float vAcross;
        void main() {
          float off = abs(vAcross);
          gl_FragColor = vec4(vColor, (smoothstep(0.42, 0.12, off) * 0.75 + pow(1.0 - off, 2.0) * 0.3) * uShow);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = ORDER;
  }

  draw(drawings: { lines: readonly Line[]; color: string }[]) {
    const [points, colors, across]: number[][] = [[], [], []];
    const color = new THREE.Color();
    for (const { lines, color: name } of drawings) {
      color.set(name);
      for (const [from, to] of lines) {
        const [a, b] = [skyPoint(STARS[from]), skyPoint(STARS[to])];
        const along = b.clone().sub(a).normalize();
        const clear = Math.min(8, a.distanceTo(b) * 0.2);
        a.addScaledVector(along, clear);
        b.addScaledVector(along, -clear);
        const aside = along.clone().cross(a).normalize().multiplyScalar(this.wide);
        const corners = [a.clone().add(aside), a.clone().sub(aside), b.clone().add(aside), b.clone().sub(aside)];
        for (const [corner, side] of [[0, 1], [1, -1], [2, 1], [2, 1], [1, -1], [3, -1]]) {
          points.push(...corners[corner].toArray());
          colors.push(color.r, color.g, color.b);
          across.push(side);
        }
      }
    }
    const { geometry } = this.mesh;
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute("across", new THREE.Float32BufferAttribute(across, 1));
    this.mesh.visible = points.length > 0;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** A streak with a bright head and a long tail that stays for a moment. */
class Streak {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private star: ShootingStar | null = null;

  constructor() {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      ...SETTINGS,
      uniforms: { uAge: { value: 0 }, uShow: { value: 0 } },
      vertexShader: "attribute vec2 spot;\nvarying vec2 vSpot;\nvoid main() { vSpot = spot; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform float uAge, uShow;
        varying vec2 vSpot;
        void main() {
          // It slows down as it burns up
          float head = 1.0 - pow(1.0 - min(1.0, uAge / 0.75), 1.7);
          float behind = head - vSpot.x;
          if (behind < 0.0) discard;
          float off = abs(vSpot.y);
          float tail = exp(-behind * (5.0 + 5.0 * uAge)) * smoothstep(0.34 * exp(-behind * 2.5) + 0.04, 0.0, off) * smoothstep(0.004, 0.02, behind);
          // The head is a round glow; the ribbon is about 60 times as long as it is wide
          float round = length(vec2((behind - 0.017) / 0.017, off));
          float heart = pow(max(0.0, 1.0 - round), 1.6) * 1.5;
          float gone = smoothstep(1.0, 0.7, uAge);
          vec3 color = mix(vec3(0.6, 0.8, 1.0), vec3(1.0, 0.97, 0.88), exp(-behind * 9.0));
          gl_FragColor = vec4(color, (tail + heart) * gone * uShow * smoothstep(0.0, 0.05, vSpot.x));
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = ORDER;
    this.mesh.visible = false;
  }

  /** age: milliseconds since it lit up. */
  update(star: ShootingStar, age: number, show: number) {
    this.mesh.visible = age >= 0 && age < FALL_MS && show > 0.02;
    if (!this.mesh.visible) return;
    if (this.star?.id !== star.id) {
      this.star = star;
      const [points, spots]: number[][] = [[], []];
      const steps = 16, [a, b] = [skyPoint(star.from), skyPoint(star.to)];
      const at = (i: number, side: number) => {
        const middle = a.clone().lerp(b, i / steps).setLength(FAR);
        const aside = b.clone().sub(a).cross(middle).normalize().multiplyScalar(side * 3.4);
        points.push(...middle.add(aside).toArray());
        spots.push(i / steps, side);
      };
      for (let i = 0; i < steps; i++) for (const [step, side] of [[0, 1], [0, -1], [1, 1], [1, 1], [0, -1], [1, -1]]) at(i + step, side);
      this.mesh.geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      this.mesh.geometry.setAttribute("spot", new THREE.Float32BufferAttribute(spots, 2));
    }
    this.mesh.material.uniforms.uAge.value = age / FALL_MS;
    this.mesh.material.uniforms.uShow.value = show;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** The part of the sky that belongs to the two of you. It goes wherever you go. */
export class NightSky {
  private readonly group = new THREE.Group();
  private readonly points = makePoints();
  private readonly saved = new SkyLines(1.8);
  private readonly draft = new SkyLines(2);
  private readonly streak = new Streak();

  constructor(scene: THREE.Scene) {
    this.points.frustumCulled = false;
    this.points.renderOrder = ORDER;
    this.group.add(this.points, this.saved.mesh, this.draft.mesh, this.streak.mesh);
    scene.add(this.group);
  }

  showSaved(skies: { id: string; lines: readonly Line[] }[]) {
    this.saved.draw(skies.map(({ id, lines }) => ({ lines, color: colorOf(id) })));
  }

  showDraft(lines: readonly Line[]) {
    this.draft.draw([{ lines, color: "#fff6d8" }]);
  }

  update(seconds: number, dark: number, camera: THREE.Vector3, isGazing: boolean, star: ShootingStar, now: number) {
    const show = camera.y < 200 && camera.y > 0 ? Math.max(0, Math.min(1, (dark - 0.45) / 0.45)) : 0;
    this.group.visible = show > 0.01;
    if (!this.group.visible) return;
    this.group.position.copy(camera);
    this.points.material.uniforms.uTime.value = seconds;
    this.points.material.uniforms.uShow.value = show;
    this.saved.mesh.material.uniforms.uShow.value = show * (isGazing ? 0.8 : 0.5);
    this.draft.mesh.material.uniforms.uShow.value = isGazing ? show * 0.95 : 0;
    this.streak.update(star, now - star.at, show);
  }

  dispose() {
    this.group.removeFromParent();
    this.points.geometry.dispose();
    this.points.material.dispose();
    [this.saved, this.draft, this.streak].forEach((part) => part.dispose());
  }
}

/** A wooden deck with a plaid blanket for two, cushions, a telescope, a lantern and something
 * warm to drink. Built round the top of its planks; south is +z, and there it may reach out over a slope. */
export function buildBlanket(b: Builder, colors: [string, string]) {
  const [base, stripe] = colors;
  const [w, d] = [2.5, 1.9];
  const { width: long, depth: deep } = DECK;
  for (const x of [-1, 0, 1]) {
    b.box(x * (long / 2 - 0.2), -0.21, 0, 0.14, 0.14, deep - 0.1, DARK_WOOD);
    for (const z of [-1, 0, 1]) b.tube(x * (long / 2 - 0.2), -3.1, z * (deep / 2 - 0.25), 0.08, 0.075, 3, DARK_WOOD, {}, 7);
  }
  for (let i = 0; i < 9; i++) b.box(0, -0.07, -deep / 2 + (i + 0.5) * (deep / 9), long, 0.07, deep / 9 - 0.025, i % 3 ? "#b88a5c" : "#ad7f52");
  b.solid(0, 0, long, deep, -0.3, 0);
  b.at(0, 0, 0, 0, () => buildCosyThings(b, base, stripe, w, d));
}

function buildCosyThings(b: Builder, base: string, stripe: string, w: number, d: number) {
  b.box(0, 0.012, 0, w, 0.035, d, base);
  for (let i = 0; i < 4; i++) b.box(-w / 2 + (i + 0.5) * (w / 4), 0.015, 0, 0.2, 0.037, d + 0.004, stripe);
  for (let i = 0; i < 3; i++) b.box(0, 0.017, -d / 2 + (i + 0.5) * (d / 3), w + 0.004, 0.038, 0.16, stripe);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 13; i++) b.box(-w / 2 + 0.05 + i * ((w - 0.1) / 12), 0.012, s * (d / 2 + 0.05), 0.02, 0.016, 0.11, "#fbf0dc");
    b.ball(s * 0.98, 0.13, -0.5, 0.27, s > 0 ? "#e58aa5" : "#8fb8d8", [1.1, 0.5, 0.9], { yaw: s * 0.4 });
    b.ball(s * 0.98, 0.17, -0.5, 0.03, "#fbf0dc", [1.4, 3.6, 1.4]);
  }
  // The telescope, pointing at the stars
  b.at(1.62, 0, 0.75, 0.25, () => {
    for (let i = 0; i < 3; i++) {
      const leg = new THREE.CylinderGeometry(0.016, 0.024, 0.92, 6).translate(0, 0.44, 0).rotateX(-0.34).translate(0, 0, 0.3).rotateY(i * 2.094);
      b.shape(leg, 0, 0, 0, DARK_WOOD);
    }
    b.ball(0, 0.88, 0, 0.055, "#8a6a3a");
    const tube = (from: number, to: number, r: number, color: string) => b.shape(new THREE.CylinderGeometry(r, r, to - from, 14).translate(0, (from + to) / 2, 0).rotateX(Math.PI / 2 - 0.62).translate(0, 0.94, 0), 0, 0, 0, color);
    tube(-0.32, 0.3, 0.062, "#c99a3f");
    tube(0.3, 0.52, 0.078, "#3f5f86");
    tube(0.5, 0.54, 0.088, "#e0b65a");
    tube(-0.46, -0.32, 0.04, "#3f5f86");
    b.post(0, 0, 0.2, 0, 0.9);
  });
  // The lantern, and two mugs beside a flask
  b.at(-1.55, 0, 0.55, 0.3, () => {
    b.box(0, 0, 0, 0.24, 0.04, 0.24, "#3d4450");
    b.box(0, 0.04, 0, 0.17, 0.24, 0.17, "#ffe2a0", { glows: true });
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * 0.1, 0.04, z * 0.1, 0.02, 0.24, 0.02, "#3d4450");
    b.tube(0, 0.28, 0, 0.17, 0.05, 0.09, "#3d4450", { yaw: Math.PI / 4 }, 4);
    b.shape(new THREE.TorusGeometry(0.07, 0.012, 6, 16), 0, 0.42, 0, "#3d4450");
  });
  b.at(-1.5, 0, 0.05, 0, () => {
    b.tube(0, 0, 0, 0.065, 0.065, 0.27, "#c8443c", {}, 14);
    b.tube(0, 0.27, 0, 0.055, 0.05, 0.07, "#fbf0dc", {}, 14);
    for (const z of [-0.2, 0.2]) {
      b.tube(0.06, 0, z, 0.045, 0.05, 0.09, z > 0 ? "#fbf0dc" : "#9fd0ff", {}, 12);
      b.shape(new THREE.TorusGeometry(0.03, 0.009, 5, 12), 0.115, 0.045, z, z > 0 ? "#fbf0dc" : "#9fd0ff");
    }
  });
}
