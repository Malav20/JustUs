// The shapes of trees, bushes, rocks and small plants. Crowns are made of many cards with leaves on
// them (see textures/leaves.ts) round a dark heart, and lit as if they were one round thing.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { noise, randomFrom } from "../rules/random";
import { realLook } from "./real/mode";
import { smoothNormals, tubeGrain, wrapGrain } from "./textures/grain";
import { leafAt, type LeafKind } from "./textures/leaves";
import type { Stuff } from "./textures/surfaces";

/** Marks a corner of a card with leaves, where others have the kind of their surface. */
const LEAF = -1;
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Gives a shape its colours, from its underside to its top, and optionally round, soft light. */
export function paint(geometry: THREE.BufferGeometry, low: string, high: string, center?: THREE.Vector3, stuff: Stuff = "plain"): THREE.BufferGeometry {
  const part = geometry.index ? geometry.toNonIndexed() : geometry;
  if (!part.getAttribute("grain")) wrapGrain(part, stuff, 1, 3);
  for (const name of ["uv", "face"]) part.deleteAttribute(name);
  part.computeBoundingBox();
  const { min, max } = part.boundingBox!;
  const position = part.getAttribute("position");
  const [a, b, color] = [new THREE.Color(low), new THREE.Color(high), new THREE.Color()];
  const colors = new Float32Array(position.count * 3);
  const normal = new THREE.Vector3();
  if (!center && stuff === "plain") part.computeVertexNormals();
  else if (!center) smoothNormals(part);
  for (let i = 0; i < position.count; i++) {
    color.copy(a).lerp(b, (position.getY(i) - min.y) / (max.y - min.y || 1)).toArray(colors, i * 3);
    if (!center) continue;
    normal.fromBufferAttribute(position, i).sub(center).normalize();
    part.getAttribute("normal").setXYZ(i, normal.x, normal.y, normal.z);
  }
  part.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return part;
}

/** Cards that carry leaves. Each is a strip of a few steps, so that it can hang down. */
class Cards {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly grain: number[] = [];

  /** along gives the middle of the strip for 0 to 1; side is half its width there. */
  add(kind: LeafKind, steps: number, along: (t: number) => THREE.Vector3, side: (t: number) => THREE.Vector3, light: (p: THREE.Vector3) => THREE.Vector3, tint: (p: THREE.Vector3, t: number) => THREE.Color) {
    const row = (t: number) => [-1, 1].map((s) => ({ p: along(t).addScaledVector(side(t), s), uv: leafAt(kind, s < 0 ? 0 : 1, t), t }));
    for (let i = 0; i < steps; i++) {
      const [[a, b], [c, d]] = [row(i / steps), row((i + 1) / steps)];
      for (const { p, uv, t } of [a, b, c, c, b, d]) {
        this.position.push(p.x, p.y, p.z);
        const n = light(p);
        this.normal.push(n.x, n.y, n.z);
        const color = tint(p, t);
        this.color.push(color.r, color.g, color.b);
        this.grain.push(uv[0], uv[1], LEAF);
      }
    }
  }

  finish(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    for (const [name, values] of [["position", this.position], ["normal", this.normal], ["color", this.color], ["grain", this.grain]] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, 3));
    return geometry;
  }
}

/** A lobe of a crown: leaves all round a dark heart. */
export function leaves(x: number, y: number, z: number, radius: number, low: string, high: string, detail = 2, kind: LeafKind = "broad"): THREE.BufferGeometry {
  const random = randomFrom(Math.round((x * 13 + y * 7 + z * 29 + radius * 101) * 100) + 5000);
  const center = at(x, y, z);
  const size = Math.min(1.25, radius * (detail > 1 ? 0.72 : 0.9));
  const count = Math.round((detail > 1 ? 6.4 : 4.6) * 3.6 * (radius / size) ** 2);
  const cards = new Cards();
  const [a, b, color] = [new THREE.Color(low), new THREE.Color(high), new THREE.Color()];
  const from = center.clone().setY(y - radius * 0.35);
  for (let i = 0; i < count; i++) {
    // Evenly spread over a ball
    const up = 1 - (2 * (i + 0.5)) / count, turn = i * 2.39996 + random() * 0.5;
    const flat = Math.sqrt(1 - up * up);
    const out = at(Math.cos(turn) * flat, up, Math.sin(turn) * flat);
    const lump = 0.8 + 0.26 * noise(out.x * 2.1 + x * 3 + 20, out.z * 2.1 + out.y * 1.7 + z * 3 + 20);
    const middle = center.clone().add(out.clone().multiply(at(1, 0.86, 1)).multiplyScalar(radius * (lump - 0.2 * random())));
    // Lies along the crown, more or less, and turned any way
    const facing = out.clone().add(at(random() - 0.5, random() - 0.3, random() - 0.5).multiplyScalar(1.15)).normalize();
    const spin = new THREE.Quaternion().setFromUnitVectors(at(0, 0, 1), facing).multiply(new THREE.Quaternion().setFromAxisAngle(at(0, 0, 1), random() * 6.28));
    const [wide, long] = [at(1, 0, 0).applyQuaternion(spin), at(0, 1, 0).applyQuaternion(spin)];
    const own = 0.82 + random() * 0.34, scale = size * (0.8 + random() * 0.4);
    cards.add(kind, 1, (t) => middle.clone().addScaledVector(long, (t - 0.5) * scale), () => wide.clone().multiplyScalar(scale / 2),
      (p) => p.clone().sub(from).normalize().addScaledVector(facing, 0.35).normalize(),
      (p) => color.copy(a).lerp(b, Math.max(0, Math.min(1, (p.y - y) / radius / 1.7 + 0.5))).multiplyScalar(own * (0.62 + 0.42 * Math.min(1, p.distanceTo(center) / radius))).clone());
  }
  const heart = new THREE.IcosahedronGeometry(radius * 0.6, 1).scale(1, 0.86, 1).translate(x, y, z);
  const dark = `#${new THREE.Color(low).multiplyScalar(0.6).getHexString()}`;
  return mergeGeometries([paint(heart, dark, dark, from, "litter"), cards.finish()]);
}

/** Wider at its foot, where the roots go into the ground, and a little crooked. */
export function trunk(radius: number, height: number, color = "#7d5a3c", stuff: Stuff = "bark"): THREE.BufferGeometry {
  const shape = new THREE.CylinderGeometry(radius * 0.62, radius, height, 10, 5, true).translate(0, height / 2 - 0.2, 0);
  const grained = tubeGrain(shape, radius, stuff, 1, radius * 7);
  const position = grained.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const turn = Math.atan2(z, x), low = Math.max(0, 1 - (y + 0.2) / (height * 0.34));
    const swell = 1 + low * low * (0.42 + 0.3 * Math.sin(turn * 5 + 1)) + 0.05 * Math.sin(turn * 3 + y * 2);
    position.setXYZ(i, x * swell + 0.06 * radius * Math.sin(y * 1.9), y, z * swell + 0.06 * radius * Math.cos(y * 1.6));
  }
  return paint(grained, color, color, undefined, stuff);
}

export function branch(from: THREE.Vector3, to: THREE.Vector3, radius: number, low = "#7d5a3c", high = "#8a6545"): THREE.BufferGeometry {
  const length = from.distanceTo(to);
  const limb = tubeGrain(new THREE.CylinderGeometry(radius * 0.5, radius, length, 7, 1, true).translate(0, length / 2, 0), radius, "bark", 1, length);
  limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, to.clone().sub(from).normalize()));
  return paint(limb.translate(from.x, from.y, from.z), low, high, undefined, "bark");
}

export function broadleaf(low: string, high: string, kind: LeafKind = "broad"): THREE.BufferGeometry {
  return mergeGeometries([
    trunk(0.36, 3.4),
    branch(at(0, 2, 0), at(1.15, 3.5, 0.35), 0.16), branch(at(0, 2.2, 0), at(-1, 3.75, -0.5), 0.15),
    branch(at(0, 2.5, 0), at(0.1, 3.7, -1.1), 0.12), branch(at(0, 2.4, 0), at(-0.25, 3.6, 1.1), 0.12), branch(at(0, 2.9, 0), at(0.1, 4.7, 0), 0.19),
    leaves(0, 4.6, 0, 1.75, low, high, 2, kind),
    leaves(1.35, 3.85, 0.4, 1.25, low, high, 2, kind),
    leaves(-1.2, 4, -0.55, 1.3, low, high, 2, kind),
    leaves(0.1, 3.8, -1.2, 1.1, low, high, 2, kind),
    leaves(-0.3, 3.75, 1.2, 1.15, low, high, 2, kind),
  ]);
}

/** Tiers of drooping twigs round a straight trunk. */
export function pine(low = "#4f8a4c", high = "#1f5a3a"): THREE.BufferGeometry {
  const random = randomFrom(41);
  const cards = new Cards();
  const [a, b, color] = [new THREE.Color(low), new THREE.Color(high), new THREE.Color()];
  const tiers = 10, top = 6.35;
  for (let i = 0; i < tiers; i++) {
    const share = i / (tiers - 1);
    const height = 1.35 + share * 4.55, reach = 1.78 * (1 - share) ** 0.85 + 0.22;
    const count = Math.round(9 - share * 4);
    for (let k = 0; k < count; k++) {
      const turn = ((k + (i % 2) * 0.5) / count) * Math.PI * 2 + random() * 0.35;
      const out = at(Math.cos(turn), 0, Math.sin(turn)), wide = at(-out.z, 0, out.x);
      const long = reach * (0.88 + random() * 0.24), lift = 0.32 - 0.12 * share, own = 0.78 + random() * 0.4;
      cards.add("needle", 2, (t) => at(0, height, 0).addScaledVector(out, long * t).setY(height + long * (lift * t - 0.62 * t * t) + 0.05 * random()),
        () => wide.clone().multiplyScalar(long * 0.42).add(at(0, (random() - 0.5) * 0.1, 0)),
        (p) => at(p.x, 0.75 + (p.y - height) * 0.4, p.z).normalize(),
        (_, t) => color.copy(b).lerp(a, 0.12 + t * 0.7).multiplyScalar(own * (0.45 + 0.6 * t)).clone());
    }
  }
  // The tip
  for (let k = 0; k < 3; k++) {
    const turn = k * 1.05, wide = at(Math.cos(turn), 0, Math.sin(turn)).multiplyScalar(0.15);
    cards.add("needle", 1, (t) => at(0, top - 0.75 + t * 0.95, 0), () => wide, (p) => at(p.x, 0.5, p.z).normalize(), () => color.copy(b).lerp(a, 0.55).clone());
  }
  const dark = `#${new THREE.Color(high).multiplyScalar(0.62).getHexString()}`;
  const heart = new THREE.ConeGeometry(0.42, 3.5, 8, 1, true).translate(0, 4.4, 0);
  return mergeGeometries([trunk(0.27, 4.4, "#6b4a33"), paint(heart, dark, dark, at(0, 2, 0), "litter"), cards.finish()]);
}

/** isBare: without its trunk, which is a baked one (see real/props.ts). */
export function palm(isBare = false): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stem = (t: number) => at(t * t * 1.3, t * 4.6 - 0.2, 0);
  // A single curved trunk with bands left by old fronds.
  const rings = realLook.isLight ? 30 : 78;
  if (!isBare) {
    const trunk = new THREE.CylinderGeometry(0.13, 0.17, 4.6, realLook.isLight ? 10 : 16, rings, true);
    const positions = trunk.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      const t = positions.getY(i) / 4.6 + 0.5, p = stem(t);
      const x = positions.getX(i), z = positions.getZ(i), turn = Math.atan2(z, x);
      const ring = Math.sin(156 * t + 0.45 * Math.sin(3 * turn) + Math.sin(24 * t));
      const flare = 1 + 0.32 * Math.exp(-t * 18) + 0.045 * ring + 0.02 * Math.cos(turn * 6 + 7 * t);
      positions.setXYZ(i, p.x + x * flare, p.y - x * t * 0.53, z * flare);
    }
    trunk.computeVertexNormals();
    parts.push(paint(tubeGrain(trunk, 0.17, "bark", 0.94, 9), "#62513d", "#978066", undefined, "bark"));
  }
  const top = stem(1), cards = new Cards();
  const [a, b, color] = [new THREE.Color(realLook.isOn ? "#3f5a2c" : "#4c9440"), new THREE.Color(realLook.isOn ? "#8a9450" : "#9ccb58"), new THREE.Color()];
  const random = randomFrom(9);
  for (let i = 0; i < 13; i++) {
    const turn = i * 2.39996, high = i / 13;
    const out = at(Math.cos(turn), 0, Math.sin(turn)), wide = at(-out.z, 0, out.x);
    const long = 2.45 + random() * 0.4, own = 0.8 + random() * 0.35;
    const up = (t: number) => (0.25 + 1.15 * high) * Math.sin(t * 2.1) - t * t * (1.75 - 0.5 * high);
    cards.add("frond", 5, (t) => top.clone().addScaledVector(out, long * t * (1 - 0.12 * t)).add(at(0, up(t) + 0.06, 0)), (t) => wide.clone().multiplyScalar(0.5).add(at(0, -0.14 * t, 0)),
      (p) => p.clone().sub(at(top.x, top.y - 2, top.z)).normalize(), (_, t) => color.copy(a).lerp(b, 0.25 + 0.6 * t).multiplyScalar(own * (0.6 + 0.4 * t)).clone());
  }
  for (let i = 0; i < 3; i++) parts.push(paint(new THREE.IcosahedronGeometry(0.17, 1).translate(top.x + Math.cos(i * 2.1) * 0.2, top.y - 0.12, Math.sin(i * 2.1) * 0.2), "#5f4028", "#7d5a3c", undefined, "bark"));
  return mergeGeometries([...parts, cards.finish()]);
}

/** Broken stone with flat faces and moss, wider than it is high. */
export function rock(low = "#7f7a72", high = "#b5afa3"): THREE.BufferGeometry {
  const stone = new THREE.IcosahedronGeometry(1, 3);
  const position = stone.getAttribute("position");
  // Cut by a few planes, as if pieces had broken off
  const cuts = [[0.8, 0.5, 0.3, 0.78], [-0.7, 0.6, 0.2, 0.8], [0.1, 0.75, -0.65, 0.74], [-0.3, 0.3, 0.9, 0.82], [0.55, 0.1, -0.83, 0.85], [-0.85, 0.05, -0.5, 0.8], [0.05, 1, 0.1, 0.86]].map(([x, y, z, d]) => ({ n: at(x, y, z).normalize(), d }));
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const lump = 0.86 + 0.3 * noise(p.x * 1.6 + 9, p.z * 1.6 + p.y * 1.3 + 9);
    p.multiplyScalar(lump);
    for (const { n, d } of cuts) {
      const over = p.dot(n) - d;
      if (over > 0) p.addScaledVector(n, -over * 0.9);
    }
    p.multiplyScalar(1 + 0.05 * (noise(p.x * 6 + 40, p.z * 6 + p.y * 5 + 40) - 0.5));
    position.setXYZ(i, p.x, p.y * 0.76, p.z * 0.92);
  }
  return paint(stone, low, high, undefined, "rock");
}

export function smallMushroom(): THREE.BufferGeometry {
  if (realLook.isOn) return mergeGeometries([[0, 0, 1], [0.13, 0.06, 0.7], [-0.08, 0.12, 0.55]].flatMap(([x, z, size], i) => [
    paint(new THREE.CylinderGeometry(0.028, 0.042, 0.24, realLook.isLight ? 5 : 7).scale(size, size, size).translate(x, 0.12 * size, z), "#a89a80", "#cfc3aa"),
    paint(new THREE.SphereGeometry(0.13, realLook.isLight ? 8 : 14, realLook.isLight ? 3 : 7, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(size, size * 0.62, size).rotateX(0.14 * Math.sin(i * 3 + 1)).translate(x, 0.2 * size, z), "#c0a57c", "#6b4a30", at(x, 0.12 * size, z)),
  ]));
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(0.045, 0.06, 0.24, 7).translate(0, 0.12, 0), "#d9c8aa", "#fbf2e0"),
    paint(new THREE.SphereGeometry(0.16, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.8, 1).translate(0, 0.21, 0), "#a82c26", "#e85a4c", at(0, 0.15, 0)),
    ...[0.6, 1.9, 3.1, 4.4, 5.5].map((turn, i) => paint(new THREE.IcosahedronGeometry(0.02 + 0.006 * (i % 2), 0).scale(1, 0.5, 1).translate(Math.cos(turn) * 0.095, 0.31 + 0.006 * (i % 2), Math.sin(turn) * 0.095), "#fff4e4", "#fff8ee", at(0, 0.2, 0))),
  ]);
}

/** Leaves that bend out from one root. */
export function tuft(count: number, length: number, width: number, bend: number, low: string, high: string): THREE.BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i < count; i++) {
    const turn = (i / count) * Math.PI * 2 + (i % 3) * 0.3;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const long = length * (0.75 + 0.25 * ((i * 5) % 4) / 3);
    const spot = (t: number, s: number) => {
      const out = bend * long * t * t + 0.03;
      const wide = width * s * (1 - t) * (0.4 + 1.6 * t);
      return [cos * out - sin * wide, long * (t - bend * 0.55 * t * t * t), sin * out + cos * wide];
    };
    for (let k = 0; k < 3; k++) {
      const [t, u] = [k / 3, (k + 1) / 3];
      points.push(...spot(t, -1), ...spot(t, 1), ...spot(u, 1), ...spot(t, -1), ...spot(u, 1), ...spot(u, -1));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return paint(geometry, low, high, at(0, -length, 0));
}

/** Fronds that arch out from one root. */
export function fern(count: number, length: number, low: string, high: string): THREE.BufferGeometry {
  const random = randomFrom(count * 31), cards = new Cards();
  const [a, b, color] = [new THREE.Color(low), new THREE.Color(high), new THREE.Color()];
  for (let i = 0; i < count; i++) {
    const turn = i * 2.39996, out = at(Math.cos(turn), 0, Math.sin(turn)), wide = at(-out.z, 0, out.x);
    const long = length * (0.8 + random() * 0.35), up = 0.75 + random() * 0.35, own = 0.8 + random() * 0.35;
    cards.add("frond", 3, (t) => out.clone().multiplyScalar(long * t * 0.85).setY(long * (up * t - 0.75 * t * t)), () => wide.clone().multiplyScalar(long * 0.2),
      (p) => at(p.x * 0.8, length, p.z * 0.8).normalize(), (_, t) => color.copy(a).lerp(b, t).multiplyScalar(own * (0.5 + 0.5 * t)).clone());
  }
  return cards.finish();
}
