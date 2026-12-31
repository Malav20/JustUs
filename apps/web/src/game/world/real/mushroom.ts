// Mushrooms that a cat can jump on: a bent stem, a cap with a wavy rim, and gills below it.

import * as THREE from "three";
import { noise } from "../../rules/random";

const SIDES = 64;

/** Turns a line round the upright axis. wobble moves a point outwards. */
function turned(line: [radius: number, y: number][], sides: number, wobble: (turn: number, t: number) => { wide: number; up: number; dx?: number }): THREE.BufferGeometry {
  const shape = new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y)), sides);
  const position = shape.getAttribute("position"), uv = shape.getAttribute("uv");
  for (let i = 0; i < position.count; i++) {
    const { wide, up, dx = 0 } = wobble(uv.getX(i) * Math.PI * 2, uv.getY(i));
    position.setXYZ(i, position.getX(i) * wide + dx, position.getY(i) + up, position.getZ(i) * wide);
  }
  shape.computeVertexNormals();
  // Where it closes round, both edges have the same light
  const normal = shape.getAttribute("normal"), rows = line.length;
  for (let j = 0; j < rows; j++) {
    const [a, b] = [j, sides * rows + j];
    const n = new THREE.Vector3(normal.getX(a) + normal.getX(b), normal.getY(a) + normal.getY(b), normal.getZ(a) + normal.getZ(b)).normalize();
    normal.setXYZ(a, n.x, n.y, n.z);
    normal.setXYZ(b, n.x, n.y, n.z);
  }
  return shape;
}

const ripple = (turn: number, seed: number) => noise(Math.cos(turn) * 1.7 + 30 + seed, Math.sin(turn) * 1.7 + 30) - 0.5;

export function mushroomStem(radius: number, height: number, seed: number): THREE.BufferGeometry {
  const line = [[1.5, 0], [1.62, 0.1], [1.35, 0.22], [1.05, 0.38], [0.92, 0.6], [0.95, 0.8], [1.2, 0.95], [1.6, 1]].map(([r, t]): [number, number] => [r * radius, t * height]);
  return turned(line, 40, (turn, t) => ({ wide: 1 + 0.2 * ripple(turn * 2, seed + t * 2) + 0.04 * Math.sin(turn * 14 + seed + t * 2), up: 0, dx: 0.12 * radius * Math.sin(t * 5 + seed) * (1 - t) * 4 * t }));
}

export function mushroomCap(width: number, seed: number): THREE.BufferGeometry {
  // From the rim, a little rolled in, to the middle
  const line = [[0.93, -0.03], [0.985, 0.0], [1, 0.05], [0.97, 0.125], [0.89, 0.205], [0.76, 0.285], [0.58, 0.355], [0.38, 0.4], [0.18, 0.42], [0, 0.42]].map(([r, y]): [number, number] => [r * width, y * width]);
  const shape = turned(line, SIDES, (turn, t) => {
    const rim = 1 - t;
    return { wide: 1 + 0.24 * ripple(turn, seed) * rim, up: width * (0.21 * ripple(turn, seed + 9) * rim + 0.07 * ripple(turn * 2, seed + t * 3) * t * rim) };
  });
  // Pale margin, radial fibres and uneven flushes of colour on the cap.
  const p = shape.getAttribute("position"), uv = shape.getAttribute("uv");
  const patina = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / width, z = p.getZ(i) / width;
    const angle = uv.getX(i) * Math.PI * 2;
    const rim = 1 - THREE.MathUtils.smoothstep(uv.getY(i), 0, 0.34);
    const blush = noise(4 * x + seed, 4 * z + 11);
    const fibre = ripple(angle * 7, seed) * Math.hypot(x, z);
    const shade = 0.62 + 0.53 * blush + 0.32 * fibre + 0.22 * noise(x * 16, z * 16);
    patina.setXYZ(i, shade + rim * 0.65, shade + rim * 1.45, shade + rim * 2.25);
  }
  shape.setAttribute("patina", patina);
  return shape;
}

export function mushroomGills(width: number, seed: number): THREE.BufferGeometry {
  // Every other line of points is higher: light falls on them like on thin leaves
  const sides = SIDES * 4;
  const shape = turned([[0.2 * width, 0.03 * width], [0.55 * width, 0.055 * width], [0.93 * width, -0.03 * width]], sides, (turn, t) => ({
    wide: 1 + 0.24 * ripple(turn, seed) * t, up: width * (0.21 * ripple(turn, seed + 9) * t + (Math.round((turn / (Math.PI * 2)) * sides) % 2 ? 0.045 : 0) * (1 - t * 0.6)),
  }));
  shape.deleteAttribute("normal");
  const flat = shape.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}
