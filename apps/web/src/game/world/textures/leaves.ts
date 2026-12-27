// Leaves as a picture: twigs full of leaves, a fir's needles, small round leaves or blossoms, and a
// long frond. Trees carry many small cards with these on them.

import * as THREE from "three";
import { randomFrom } from "../../rules/random";

const CELL = 256;
const SIDE = CELL * 2;
export type LeafKind = "broad" | "needle" | "round" | "frond";
const KINDS: LeafKind[] = ["broad", "needle", "round", "frond"];

/** Where a point of a card (each from 0 to 1) is in the picture. */
export function leafAt(kind: LeafKind, u: number, v: number): [number, number] {
  const i = KINDS.indexOf(kind);
  const inset = 0.012;
  return [((i % 2) + inset + u * (1 - 2 * inset)) / 2, (Math.floor(i / 2) + inset + v * (1 - 2 * inset)) / 2];
}

type Draw = (leaf: (x: number, y: number, turn: number, long: number, wide: number, light: number, tip?: number) => void, twig: (x: number, y: number, tx: number, ty: number, wide: number) => void, random: () => number) => void;

const DRAWINGS: Record<LeafKind, Draw> = {
  broad(leaf, twig, random) {
    // Twigs that spread from the foot, with leaves along both sides, the lower ones first
    const twigs = Array.from({ length: 9 }, (_, i) => ({ turn: -1.9 + i * 0.475 + (random() - 0.5) * 0.2, long: 0.34 + random() * 0.12 }));
    for (const { turn, long } of twigs) twig(0.5, 0.5, 0.5 + Math.sin(turn) * long, 0.5 + Math.cos(turn) * long, 0.011);
    for (let ring = 0; ring < 5; ring++) {
      for (const { turn, long } of twigs) {
        for (const s of [-1, 1]) {
          const at = long * (0.98 - ring * 0.21) + (random() - 0.5) * 0.04;
          if (at < 0.02) continue;
          leaf(0.5 + Math.sin(turn) * at, 0.5 + Math.cos(turn) * at, turn + s * (0.5 + random() * 0.75), 0.15 + random() * 0.045, 0.085 + random() * 0.02, 0.45 + random() * 0.55);
        }
      }
    }
    for (let i = 0; i < 14; i++) {
      const [turn, at] = [random() * 6.28, random() * 0.36];
      leaf(0.5 + Math.sin(turn) * at, 0.5 + Math.cos(turn) * at, random() * 6.28, 0.15, 0.085, 0.75 + random() * 0.4);
    }
  },
  needle(leaf, twig, random) {
    twig(0.5, 0.02, 0.5, 0.95, 0.016);
    for (let i = 0; i < 11; i++) {
      const y = 0.05 + i * 0.078, reach = 0.44 * (1 - (i / 12) ** 1.6) + 0.05;
      for (const s of [-1, 1]) {
        const [tx, ty] = [0.5 + s * reach, y + reach * 0.55];
        twig(0.5, y, tx, ty, 0.008);
        const count = Math.round(reach * 46);
        for (let k = 0; k <= count; k++) {
          const t = k / count, turn = Math.atan2(tx - 0.5, ty - y);
          for (const side of [-1, 1]) leaf(0.5 + (tx - 0.5) * t, y + (ty - y) * t, turn + side * (0.62 + random() * 0.25), 0.062 + random() * 0.012, 0.0085, 0.5 + 0.5 * random() + 0.25 * t, 0.4);
        }
      }
    }
    for (let k = 0; k < 40; k++) leaf(0.5, 0.1 + k * 0.021, (k % 2 ? 1 : -1) * (0.5 + random() * 0.3), 0.06, 0.0085, 0.6 + random() * 0.4, 0.4);
  },
  round(leaf, twig, random) {
    for (let i = 0; i < 9; i++) {
      const turn = (i / 9) * 6.28 + random() * 0.3;
      twig(0.5, 0.5, 0.5 + Math.sin(turn) * 0.4, 0.5 + Math.cos(turn) * 0.4, 0.008);
    }
    for (let i = 0; i < 150; i++) {
      const [turn, at] = [random() * 6.28, 0.45 * Math.sqrt(random())];
      const [x, y, light] = [0.5 + Math.sin(turn) * at, 0.5 + Math.cos(turn) * at, 0.5 + random() * 0.5];
      for (let k = 0; k < 4; k++) leaf(x, y, k * 1.57 + random() * 0.5, 0.043, 0.034, light + 0.12 * (k % 2), 0.9);
    }
  },
  frond(leaf, twig, random) {
    twig(0.5, 0, 0.5, 0.98, 0.018);
    for (let i = 0; i < 26; i++) {
      const t = i / 26, y = 0.03 + t * 0.92;
      const reach = 0.46 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.9)) ** 0.7 * (1 - t * 0.35);
      for (const s of [-1, 1]) leaf(0.5, y, s * (1.18 - t * 0.55), reach, 0.042 * (1 - t * 0.4), 0.6 + random() * 0.4 - 0.1 * s, 0.35);
    }
  },
};

/** Light and dark in red, and which part is leaf in alpha. */
export function drawLeaves(): THREE.DataTexture {
  const make = (background: string) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIDE;
    const g = canvas.getContext("2d", { willReadFrequently: true })!;
    g.fillStyle = background;
    g.fillRect(0, 0, SIDE, SIDE);
    return g;
  };
  const [tone, cover] = [make("#808080"), make("#000000")];
  KINDS.forEach((kind, i) => {
    const random = randomFrom(77 + i);
    for (const g of [tone, cover]) {
      g.save();
      g.beginPath();
      g.rect((i % 2) * CELL, Math.floor(i / 2) * CELL, CELL, CELL);
      g.clip();
      g.translate((i % 2) * CELL, Math.floor(i / 2) * CELL);
      g.scale(CELL, CELL);
    }
    const grey = (light: number) => { const v = Math.round(Math.max(0, Math.min(1, light)) * 205 + 20); return `rgb(${v},${v},${v})`; };
    const leaf: Parameters<Draw>[0] = (x, y, turn, long, wide, light, tip = 0) => {
      for (const g of [tone, cover]) {
        g.save();
        g.translate(x, y);
        g.rotate(-turn);
        g.beginPath();
        g.moveTo(0, 0);
        g.bezierCurveTo(wide * 0.75, long * 0.25, wide * (0.55 + tip * 0.3), long * 0.75, 0, long);
        g.bezierCurveTo(-wide * (0.55 + tip * 0.3), long * 0.75, -wide * 0.75, long * 0.25, 0, 0);
        if (g === cover) g.fillStyle = "#fff";
        else {
          const shade = g.createLinearGradient(-wide * 0.5, 0, wide * 0.5, long);
          shade.addColorStop(0, grey(light * 0.62));
          shade.addColorStop(1, grey(light));
          g.fillStyle = shade;
        }
        g.fill();
        if (g === tone && wide > 0.03) {
          g.strokeStyle = grey(light * 0.5);
          g.lineWidth = 0.004;
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(0, long * 0.9);
          g.stroke();
        }
        g.restore();
      }
    };
    const twig: Parameters<Draw>[1] = (x, y, tx, ty, wide) => {
      for (const g of [tone, cover]) {
        g.strokeStyle = g === cover ? "#fff" : grey(0.2);
        g.lineWidth = wide;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(tx, ty);
        g.stroke();
      }
    };
    DRAWINGS[kind](leaf, twig, random);
    tone.restore();
    cover.restore();
  });
  const [light, mask] = [tone, cover].map((g) => g.getImageData(0, 0, SIDE, SIDE).data);
  const data = new Uint8Array(SIDE * SIDE * 4);
  for (let i = 0; i < SIDE * SIDE; i++) data.set([light[i * 4], light[i * 4], light[i * 4], mask[i * 4]], i * 4);
  const texture = new THREE.DataTexture(data, SIDE, SIDE);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** For a fragment shader: how much of a leaf is here. It stays as full far away as it is close by. */
export const LEAF_COVER = /* glsl */ `
  uniform sampler2D uLeaves;
  float leafCover(vec4 leaf, vec2 at) {
    vec2 step2 = fwidth(at) * ${SIDE.toFixed(1)};
    float far = max(0.0, log2(max(step2.x, step2.y)));
    float a = leaf.a * (1.0 + (at.x > 0.5 && at.y < 0.5 ? 0.09 : 0.2) * far); // needles stay airy
    return (a - 0.5) / max(fwidth(a), 0.0001) + 0.5;
  }`;
