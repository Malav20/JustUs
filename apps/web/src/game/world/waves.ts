// The waves of the sea: a few long ones that lift the water, and finer ones that only bend its light.

import * as THREE from "three";

const TRAINS: { angle: number; long: number; high: number }[] = [
  { angle: 0.5, long: 31, high: 0.13 }, { angle: 1.15, long: 19, high: 0.085 }, { angle: -0.15, long: 11.5, high: 0.055 },
  { angle: 0.85, long: 6.8, high: 0.034 }, { angle: 1.75, long: 4.1, high: 0.02 },
];

/** xyz of a point of the sea at rest becomes the same point in the waves. bend gets how the surface leans. */
export const WAVES = /* glsl */ `
vec3 seaWaves(vec2 at, float time, float share, float fine, out vec2 bend) {
  vec3 moved = vec3(0.0);
  bend = vec2(0.0);
  float turn;
  ${TRAINS.map(({ angle, long, high }, i) => {
    const k = (2 * Math.PI) / long, pace = Math.sqrt(9.81 * k) * 0.8;
    const [x, z] = [Math.cos(angle), Math.sin(angle)].map((v) => v.toFixed(5));
    // The shorter ones are too small for the wide mesh far away
    return /* glsl */ `turn = (at.x * (${x}) + at.y * (${z})) * ${k.toFixed(5)} - time * ${pace.toFixed(5)} + ${(i * 1.7).toFixed(1)};
  {
    float high = ${high.toFixed(4)} * share * mix(1.0, smoothstep(${(long * 0.34).toFixed(2)}, ${(long * 0.14).toFixed(2)}, fine), step(0.001, fine));
    moved += vec3((${x}) * sin(turn) * high * -0.75, cos(turn) * high, (${z}) * sin(turn) * high * -0.75);
    bend += vec2(${x}, ${z}) * ${k.toFixed(5)} * high * sin(turn);
  }`;
  }).join("\n  ")}
  return moved;
}`;

/** A round net that is fine in the middle, where you are, and coarser and coarser towards the horizon. */
export function seaNet(isRich: boolean): THREE.BufferGeometry {
  const spokes = isRich ? 160 : 64;
  const rings: number[] = [];
  for (let r = 0.5, step = 0.42; r < 1500; r += step) {
    rings.push(r);
    if (r > 7) step *= isRich ? 1.07 : 1.13;
  }
  const points = [0, 0, 0], index: number[] = [];
  rings.forEach((r, j) => {
    for (let i = 0; i < spokes; i++) {
      const a = ((i + (j % 2) * 0.5) / spokes) * Math.PI * 2;
      points.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      const [here, next] = [1 + j * spokes + i, 1 + j * spokes + ((i + 1) % spokes)];
      if (!j) { index.push(0, next, here); continue; }
      const [inner, innerNext] = [here - spokes, next - spokes];
      if (j % 2) index.push(inner, innerNext, here, innerNext, next, here);
      else index.push(inner, innerNext, next, inner, next, here);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(points.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setIndex(index);
  return geometry;
}
