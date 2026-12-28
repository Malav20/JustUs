// A wheel: tyre, rim with spokes, brake disc and caliper. It turns around x, its outer side at +x.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Axle, CarId } from "../rules/cars.ts";

const lathe = (points: number[][], steps: number) => new THREE.LatheGeometry(points.map(([r, x]) => new THREE.Vector2(r, x)), steps).rotateZ(-Math.PI / 2);

/** A bar from the hub to the rim: [radius, x, half its width, half its depth]. */
function spoke(rows: number[][], turn: number, lean: number): THREE.BufferGeometry {
  const positions: number[] = [], index: number[] = [];
  rows.forEach(([r, x, wide, deep], i) => {
    const shift = lean * (r - rows[0][0]);
    // Its outer edges are cut off, so that they catch the light
    for (const [dx, dz] of [[-deep, -wide], [deep * 0.4, -wide], [deep, -wide * 0.62], [deep, wide * 0.62], [deep * 0.4, wide], [-deep, wide]]) positions.push(x + dx, r, dz + shift);
    if (!i) return;
    for (let k = 0; k < 6; k++) {
      const a = (i - 1) * 6 + k, b = (i - 1) * 6 + ((k + 1) % 6), c = a + 6, d = b + 6;
      index.push(a, c, b, b, c, d);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(index);
  const flat = geometry.toNonIndexed(); // hard edges
  flat.computeVertexNormals();
  return flat.rotateX(turn);
}

const plain = (geometry: THREE.BufferGeometry) => {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute("uv");
  return flat;
};

export interface WheelShapes { tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry; disc: THREE.BufferGeometry; caliper: THREE.BufferGeometry }

export function wheelShapes(id: CarId, axle: Axle, isFront: boolean, isRich: boolean): WheelShapes {
  const { tyreRadius: r, tyreWidth } = axle, half = tyreWidth / 2, steps = isRich ? 56 : 32;
  const rim = r - (isFront ? 0.088 : 0.09);
  const tyre = lathe([[rim - 0.012, -half * 0.86], [rim + 0.02, -half * 0.97], [r - 0.045, -half * 1.0], [r - 0.012, -half * 0.88], [r - 0.002, -half * 0.7], [r, 0], [r - 0.002, half * 0.7], [r - 0.012, half * 0.88], [r - 0.045, half * 1.0], [rim + 0.02, half * 0.97], [rim - 0.012, half * 0.86]], steps);
  const face = half * 0.72;
  const parts: THREE.BufferGeometry[] = [
    lathe([[rim - 0.03, -half * 0.84], [rim, -half * 0.88], [rim + 0.004, -half * 0.84]], steps),
    lathe([[rim - 0.05, -half * 0.5], [rim - 0.022, half * 0.55], [rim - 0.01, half * 0.8], [rim + 0.006, half * 0.88], [rim + 0.008, half * 0.82]], steps),
    // Seen through the spokes: the inside of the rim
    lathe([[rim - 0.024, half * 0.55], [rim - 0.052, -half * 0.5], [rim - 0.032, -half * 0.84]], steps),
    lathe([[0.001, face - 0.012], [0.034, face - 0.012], [0.04, face - 0.02], [0.062, face - 0.03], [0.066, face - 0.08]], 24),
  ];
  const count = id === "porsche" ? 10 : 5;
  for (let i = 0; i < count; i++) {
    const turn = (i / count) * 2 * Math.PI;
    if (id === "porsche") {
      // Ten slim pairs that open towards the rim
      for (const lean of [-0.2, 0.2]) parts.push(spoke([[0.045, face - 0.04, 0.013, 0.014], [0.12, face - 0.03, 0.0095, 0.013], [rim - 0.05, face - 0.004, 0.0085, 0.011], [rim - 0.008, face + 0.006, 0.013, 0.008]], turn, lean));
    } else {
      // Five pairs, wide at the hub
      for (const lean of [-0.42, 0.42]) parts.push(spoke([[0.04, face - 0.036, 0.024, 0.016], [0.12, face - 0.026, 0.0155, 0.014], [rim - 0.05, face - 0.004, 0.0135, 0.012], [rim - 0.008, face + 0.006, 0.02, 0.008]], turn, lean));
    }
  }
  const flat = parts.map(plain);
  const rims = mergeGeometries(flat)!;
  const discRadius = Math.min(rim - 0.045, isFront ? 0.21 : 0.195);
  const disc = lathe([[0.07, 0.016], [discRadius, 0.016], [discRadius, -0.016], [0.07, -0.016]], steps).translate(face - 0.085, 0, 0);
  // Holds the disc at the front of the wheel, and does not turn with it
  const shape = new THREE.Shape();
  shape.absarc(0, 0, discRadius + 0.022, -0.52, 0.52, false);
  shape.absarc(0, 0, discRadius - 0.07, 0.46, -0.46, true);
  const caliper = new THREE.ExtrudeGeometry(shape, { depth: 0.075, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 10 });
  caliper.translate(0, 0, -0.0375).rotateY(Math.PI / 2).translate(face - 0.082, 0, 0);
  [...parts, ...flat].forEach((part) => part.dispose());
  return { tyre, rim: rims, disc, caliper };
}

export interface WheelLooks { tyre: THREE.Material; rim: THREE.Material; disc: THREE.Material; caliper: THREE.Material }

export function wheelLooks(id: CarId): WheelLooks {
  return {
    tyre: new THREE.MeshStandardMaterial({ color: 0x111112, roughness: 0.86 }),
    rim: new THREE.MeshStandardMaterial({ color: id === "porsche" ? 0x8c8f92 : 0x3a3c40, metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide }),
    disc: new THREE.MeshStandardMaterial({ color: 0x77777a, metalness: 0.8, roughness: 0.38, side: THREE.DoubleSide }),
    caliper: new THREE.MeshStandardMaterial({ color: id === "porsche" ? 0xd8b400 : 0x9c1014, roughness: 0.35 }),
  };
}
