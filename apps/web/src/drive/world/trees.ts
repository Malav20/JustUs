// Trees around the roads: a trunk and many small cards with leaves, all of one kind drawn at once.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Ground } from "../rules/ground.ts";

/** The same "random" numbers on every device. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function leafPicture(isPine: boolean): THREE.CanvasTexture {
  const size = 256, canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!, roll = dice(isPine ? 5 : 9);
  // Behind the leaves the same green, so that no light edges show when it is drawn small
  g.fillStyle = isPine ? "rgba(38,58,30,0.01)" : "rgba(70,96,36,0.01)";
  g.fillRect(0, 0, size, size);
  if (isPine) {
    for (let i = 0; i < 520; i++) {
      const t = roll(), side = roll() < 0.5 ? -1 : 1, x = size / 2 + side * roll() * 4, y = t * size * 0.94 + 6;
      const long = (22 + 80 * t) * (0.6 + 0.4 * roll());
      g.strokeStyle = `hsl(${82 + roll() * 26} ${20 + roll() * 14}% ${15 + roll() * 16}%)`;
      g.lineWidth = 1.6 + roll() * 1.6;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + side * long, y + long * (0.25 + 0.4 * roll()));
      g.stroke();
    }
  } else {
    for (let i = 0; i < 330; i++) {
      const a = roll() * 2 * Math.PI, r = Math.sqrt(roll()) * size * 0.44;
      g.save();
      g.translate(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r);
      g.rotate(roll() * 6.3);
      g.fillStyle = `hsl(${78 + roll() * 28} ${34 + roll() * 20}% ${18 + roll() * 20}%)`;
      g.beginPath();
      g.ellipse(0, 0, 9 + roll() * 6, 4 + roll() * 3, 0, 0, 2 * Math.PI);
      g.fill();
      g.restore();
    }
  }
  const picture = new THREE.CanvasTexture(canvas);
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.anisotropy = 4;
  return picture;
}

/** One tree, 1 metre high. Cards look outwards for the light, so the crown is lit as a whole. */
function treeShape(isPine: boolean, seed: number, cards: number): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry } {
  const roll = dice(seed);
  const trunk = new THREE.CylinderGeometry(isPine ? 0.006 : 0.014, isPine ? 0.018 : 0.026, isPine ? 0.95 : 0.6, 7, 3);
  trunk.translate(0, isPine ? 0.47 : 0.29, 0);
  const all: THREE.BufferGeometry[] = [], middle = new THREE.Vector3(0, isPine ? 0.35 : 0.62, 0), at = new THREE.Vector3(), out = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    const card = new THREE.PlaneGeometry(1, 1), turn = i * 2.39996;
    if (isPine) {
      const t = (i + 0.5) / cards, wide = 0.17 * (1 - t) ** 0.85 + 0.025;
      const size = (wide * 1.35 + 0.04) * (0.72 + 0.5 * roll());
      card.translate(0, -0.4, 0);
      card.scale(size * 0.85, size, 1);
      card.rotateX(-0.75 - 0.6 * roll());
      card.rotateZ((roll() - 0.5) * 0.7);
      card.translate(0, 0, 0.02);
      card.rotateY(turn);
      card.translate(0, 0.17 + t * 0.82, 0);
    } else {
      const y = 1 - 2 * ((i + 0.5) / cards), r = Math.sqrt(1 - y * y), deep = 0.55 + 0.45 * Math.sqrt(roll());
      at.set(Math.cos(turn) * r * 0.3, y * 0.31, Math.sin(turn) * r * 0.3).multiplyScalar(deep * (0.85 + 0.3 * roll()));
      const size = 0.25 + 0.13 * roll();
      card.scale(size, size, 1);
      card.rotateX((roll() - 0.5) * 2.2);
      card.rotateY(roll() * 6.3);
      card.rotateZ(roll() * 6.3);
      card.translate(at.x, middle.y + at.y, at.z);
    }
    const spots = card.attributes.position, normals = card.attributes.normal;
    const shades = new Float32Array(spots.count);
    for (let k = 0; k < spots.count; k++) {
      out.fromBufferAttribute(spots, k).sub(middle);
      shades[k] = Math.min(1, 0.38 + out.length() * (isPine ? 1.7 : 2)); // darker inside
      out.y = out.y * 0.8 + 0.12;
      out.normalize();
      normals.setXYZ(k, out.x, out.y, out.z);
    }
    card.setAttribute("shade", new THREE.BufferAttribute(shades, 1));
    all.push(card);
  }
  const crown = mergeGeometries(all)!;
  all.forEach((card) => card.dispose());
  return { trunk, crown };
}

export class Trees {
  private readonly things: { dispose(): void }[] = [];
  readonly group = new THREE.Group();

  constructor(ground: Ground, share: number) {
    const roll = dice(77);
    const { reach } = ground.place;
    const kinds = [
      { isPine: true, seed: 1, cards: share > 0.7 ? 84 : 44, high: [13, 22] },
      { isPine: false, seed: 2, cards: share > 0.7 ? 52 : 30, high: [8, 14] },
      { isPine: false, seed: 3, cards: share > 0.7 ? 44 : 26, high: [6, 11] },
    ];
    const places: { x: number; z: number }[][] = kinds.map(() => []);
    const wood = (x: number, z: number) => Math.sin(x * 0.011 + 1.3) * Math.sin(z * 0.013 + 0.4) + 0.5 * Math.sin(x * 0.031 + z * 0.023);
    const wanted = Math.round(2600 * share);
    for (let tries = 0, n = 0; tries < 40000 && n < wanted; tries++) {
      const x = (roll() * 2 - 1) * reach * 0.94, z = (roll() * 2 - 1) * reach * 0.94;
      const density = wood(x, z);
      if (density < 0.15 + roll() * 0.5 || ground.outsidePads(x, z) < 40) continue;
      const spot = ground.nearest(x, z);
      if (spot && Math.abs(spot.across) - spot.half < 27) continue;
      const isPine = Math.sin(x * 0.006 + 2) + Math.cos(z * 0.007) + roll() * 0.8 > 0.5;
      places[isPine ? 0 : roll() < 0.6 ? 1 : 2].push({ x, z });
      n++;
    }
    const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
    const pictures = [leafPicture(true), leafPicture(false)];
    const bark = new THREE.MeshStandardMaterial({ color: 0x4b4036, roughness: 1 });
    this.things.push(...pictures, bark);
    kinds.forEach(({ isPine, seed, cards, high }, kind) => {
      const { trunk, crown } = treeShape(isPine, seed, cards);
      const leaves = new THREE.MeshStandardMaterial({ map: pictures[isPine ? 0 : 1], alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.75 });
      leaves.onBeforeCompile = (shader) => {
        shader.vertexShader = `attribute float shade;\nvarying float vShade;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvShade = shade;");
        shader.fragmentShader = `varying float vShade;\n${shader.fragmentShader}`
          .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= vShade;")
          // The back of a card is lit like its front, as the light is that of the whole crown
          .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);");
      };
      const list = places[kind];
      const trunks = new THREE.InstancedMesh(trunk, bark, list.length), crowns = new THREE.InstancedMesh(crown, leaves, list.length);
      list.forEach(({ x, z }, i) => {
        const size = high[0] + (high[1] - high[0]) * roll(), wide = size * (0.88 + 0.3 * roll());
        matrix.compose(new THREE.Vector3(x, ground.heightAt(x, z) - 0.15, z), turn.setFromAxisAngle(up, roll() * 6.3), new THREE.Vector3(wide, size, wide));
        trunks.setMatrixAt(i, matrix);
        crowns.setMatrixAt(i, matrix);
        crowns.setColorAt(i, color.setHSL(0.22 + 0.06 * roll(), 0.12 + 0.2 * roll(), 0.72 + 0.2 * roll()));
      });
      crowns.castShadow = trunks.castShadow = true;
      for (const mesh of [trunks, crowns]) mesh.computeBoundingSphere();
      this.group.add(trunks, crowns);
      this.things.push(trunk, crown, leaves, trunks, crowns);
    });
  }

  dispose() {
    this.group.removeFromParent();
    this.things.forEach((thing) => thing.dispose());
  }
}
