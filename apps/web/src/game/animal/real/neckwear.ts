// Collars and scarves for real animals. They bend with the neck: each part of them is moved by the
// same bones as the fur under it.

import * as THREE from "three";
import type { Vec } from "../skeleton";
import type { Fit } from "../../play/outfit-shapes";
import type { RealModel } from "./model";

/** The way around the neck, from the throat. */
const outlineOf = ({ neckRadius, neckDepth = neckRadius, neckOutline }: Fit) =>
  (neckOutline ?? Array.from({ length: 24 }, (_, i) => Math.hypot(Math.cos((i * Math.PI) / 12) * neckDepth, Math.sin((i * Math.PI) / 12) * neckRadius)))
    .map((r, i, { length }) => new THREE.Vector3(Math.sin((i / length) * Math.PI * 2) * r, 0, Math.cos((i / length) * Math.PI * 2) * r));

/** A collar with a bell for cats and a tag for dogs, seen from the neck bone like an outfit. */
export function makeCollar(fit: Fit, from: Vec, color: string, isDog: boolean) {
  const { neck, neckTilt = 0.55 } = fit;
  const leather = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.57), roughness: 0.68 });
  const metal = new THREE.MeshStandardMaterial({ color: "#d9b25a", metalness: 0.7, roughness: 0.3 });
  const object = new THREE.Group();
  // On top of the fur and not in it
  const outline = outlineOf(fit).map((point) => point.setLength(point.length() + (isDog ? 0.011 : 0.005)));
  const band = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outline, true), 72, 0.0042, 8, true).scale(1, 2.1, 1), leather);
  const charm = new THREE.Mesh(isDog ? new THREE.CylinderGeometry(0.02, 0.02, 0.004, 24).rotateX(Math.PI / 2) : new THREE.SphereGeometry(0.012, 16, 12), metal);
  charm.position.set(0, isDog ? -0.03 : -0.018, outline[0].z + (isDog ? 0.006 : 0.007));
  charm.rotation.x = -neckTilt;
  const loop = new THREE.Mesh(new THREE.TorusGeometry(isDog ? 0.011 : 0.007, 0.0017, 6, 14), metal);
  loop.position.set(0, -0.009, outline[0].z + 0.004);
  loop.rotation.y = Math.PI / 2;
  object.add(band, loop, charm);
  object.position.set(neck[0] - from[0], neck[1] - from[1], neck[2] - from[2]);
  object.rotation.x = neckTilt;
  return { object, materials: [leather, metal] };
}

interface Hold { bones: number[]; shares: number[] }
const holds = new WeakMap<RealModel, { at: THREE.Vector3; hold: Hold }[]>();

/** Which bones move the skin at each point around the neck. */
function holdsAround(model: RealModel) {
  let all = holds.get(model);
  if (all) return all;
  const { attributes: { position, skinIndex, skinWeight } } = model.levels[0];
  const { neck, neckTilt = 0.55 } = model.fit;
  const middle = new THREE.Vector3(...neck), v = new THREE.Vector3();
  all = outlineOf(model.fit).map((point) => {
    const at = point.applyAxisAngle(new THREE.Vector3(1, 0, 0), neckTilt).add(middle);
    const sums = new Map<number, number>();
    for (let i = 0; i < position.count; i++) {
      const share = Math.max(0, 1 - v.fromBufferAttribute(position, i).distanceTo(at) / 0.05) ** 2;
      if (share > 0) for (let k = 0; k < 4; k++) sums.set(skinIndex.getComponent(i, k), (sums.get(skinIndex.getComponent(i, k)) ?? 0) + skinWeight.getComponent(i, k) * share);
    }
    const most = [...sums].sort((a, b) => b[1] - a[1]).slice(0, 4);
    if (!most.length) most.push([model.joints.findIndex(({ name }) => name === "neck"), 1]);
    while (most.length < 4) most.push([0, 0]);
    const total = most.reduce((sum, [, share]) => sum + share, 0);
    return { at, hold: { bones: most.map(([bone]) => bone), shares: most.map(([, share]) => share / total) } };
  });
  holds.set(model, all);
  return all;
}

/** Makes something worn around the neck bend with it. It comes seen from the neck bone. */
export function bendWithNeck(object: THREE.Object3D, model: RealModel, skeleton: THREE.Skeleton): THREE.SkinnedMesh[] {
  const around = holdsAround(model);
  const from = model.joints.find(({ name }) => name === "neck")!.at;
  const holder = new THREE.Group();
  holder.position.set(...from);
  holder.add(object);
  holder.updateMatrixWorld(true);
  const parts: THREE.SkinnedMesh[] = [];
  object.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const geometry = (part.geometry as THREE.BufferGeometry).applyMatrix4(part.matrixWorld);
    const position = geometry.getAttribute("position");
    const bones = new Uint16Array(position.count * 4), shares = new Float32Array(position.count * 4);
    const v = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i);
      const nearest = around.reduce((a, b) => (b.at.distanceToSquared(v) < a.at.distanceToSquared(v) ? b : a));
      bones.set(nearest.hold.bones, i * 4);
      shares.set(nearest.hold.shares, i * 4);
    }
    geometry.setAttribute("skinIndex", new THREE.BufferAttribute(bones, 4));
    geometry.setAttribute("skinWeight", new THREE.BufferAttribute(shares, 4));
    const mesh = new THREE.SkinnedMesh(geometry, part.material as THREE.Material);
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.castShadow = true;
    mesh.receiveShadow = part.receiveShadow;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), 2);
    parts.push(mesh);
  });
  return parts;
}
