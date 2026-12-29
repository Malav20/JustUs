// The black marks that sliding tyres leave on the road. The oldest make room for new ones.

import * as THREE from "three";

const EVERY_M = 0.22;

interface Last { x: number; y: number; z: number; much: number; corner: number }

export class Skids {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly places: THREE.BufferAttribute;
  private readonly colors: THREE.BufferAttribute;
  private readonly last = new Map<string, Last>();
  private next = 0;

  /** most: how many pieces of a fifth of a metre stay. */
  constructor(private readonly most: number) {
    const shape = new THREE.BufferGeometry(), index = new Uint32Array(most * 6), at = new Float32Array(most * 4 * 2);
    for (let i = 0; i < most; i++) {
      const n = i * 4;
      index.set([n, n + 1, n + 3, n, n + 3, n + 2], i * 6);
      at.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
    }
    this.places = new THREE.BufferAttribute(new Float32Array(most * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.colors = new THREE.BufferAttribute(new Float32Array(most * 16), 4).setUsage(THREE.DynamicDrawUsage);
    shape.setAttribute("position", this.places);
    shape.setAttribute("color", this.colors);
    shape.setAttribute("uv", new THREE.BufferAttribute(at, 2));
    shape.setIndex(new THREE.BufferAttribute(index, 1));
    const look = new THREE.MeshBasicMaterial({ map: treadPicture(), vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -110, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(shape, look);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.matrixAutoUpdate = false;
  }

  /** Once a frame for each wheel. much: how black, from 0 to 1. */
  rub(key: string, x: number, y: number, z: number, wide: number, much: number) {
    const last = this.last.get(key);
    if (much < 0.05) return void this.last.delete(key);
    if (!last) return void this.last.set(key, { x, y, z, much: 0, corner: -1 });
    const dx = x - last.x, dz = z - last.z, far = Math.hypot(dx, dz);
    if (far < EVERY_M) return;
    if (far > 4) return void this.last.delete(key);
    const { places, colors, most } = this, i = this.next, n = i * 4, sx = (dz / far) * wide * 0.5, sz = (-dx / far) * wide * 0.5, up = 0.012;
    // It goes on where the last piece ended, unless that one has been written over
    if (last.corner >= 0) for (const k of [0, 1]) places.setXYZ(n + k, places.getX(last.corner + k), places.getY(last.corner + k), places.getZ(last.corner + k));
    else { places.setXYZ(n, last.x - sx, last.y + up, last.z - sz); places.setXYZ(n + 1, last.x + sx, last.y + up, last.z + sz); }
    places.setXYZ(n + 2, x - sx, y + up, z - sz);
    places.setXYZ(n + 3, x + sx, y + up, z + sz);
    for (const k of [0, 1, 2, 3]) colors.setXYZW(n + k, 0.012, 0.011, 0.011, (k < 2 ? last.much : much) * 0.82);
    for (const [data, size] of [[places, 12], [colors, 16]] as const) { data.addUpdateRange(i * size, size); data.needsUpdate = true; }
    this.next = (i + 1) % most;
    this.last.set(key, { x, y, z, much, corner: n + 2 });
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}

/** Across a mark: grooves, and soft edges. */
function treadPicture(): THREE.DataTexture {
  const wide = 64, high = 64, data = new Uint8Array(wide * high * 4);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
    const u = (x + 0.5) / wide, edge = Math.min(1, Math.min(u, 1 - u) * 9), groove = [0.24, 0.42, 0.58, 0.76].some((at) => Math.abs(u - at) < 0.022) ? 0.55 : 1;
    data.set([255, 255, 255, 255 * edge * groove * (0.72 + 0.28 * Math.random())], (y * wide + x) * 4);
  }
  const picture = new THREE.DataTexture(data, wide, high);
  picture.wrapT = THREE.RepeatWrapping;
  picture.magFilter = THREE.LinearFilter;
  picture.minFilter = THREE.LinearMipmapLinearFilter;
  picture.generateMipmaps = true;
  picture.needsUpdate = true;
  return picture;
}
