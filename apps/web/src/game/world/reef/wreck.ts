// An old ship on the bottom of the sea, open enough to swim through, and an arch of rock.

import * as THREE from "three";
import { REEF_PLACES } from "../../rules/reef";
import type { Solids } from "../../rules/solids";
import { groundHeight } from "../../rules/terrain";
import { Builder } from "../builder";
import { DARK_WOOD, barrel } from "../furniture";
import type { Sky } from "../sky";
import { WRECK_YAW } from "./garden";
import { reefMaterial, stiff } from "./material";

const HALF = 8.6, BEAM = 3.1, TALL = 3.9;
const PLANKS = ["#7b6a55", "#6b5c4b", "#84705a", "#5f6a5c"];

/** Half the ship's width at this distance from its middle. */
const beam = (along: number) => BEAM * (1 - Math.min(1, Math.abs(along) / (HALF + 0.9)) ** 2.7);

function ship(b: Builder) {
  const parts = 11;
  const step = (HALF * 2) / parts;
  for (const side of [-1, 1]) {
    for (let i = 0; i < parts; i++) {
      const along = -HALF + (i + 0.5) * step;
      const [w, next] = [beam(along - step / 2), beam(along + step / 2)];
      const middle = (w + next) / 2, yaw = side * Math.atan2(next - w, step);
      // Something large came through here once
      const isHole = (side > 0 && (i === 4 || i === 5)) || (side < 0 && i === 7);
      for (let row = 0; row < 6; row++) {
        const y = -0.3 + row * 0.72;
        if (isHole && row > 0 && row < 5) continue;
        if ((i * 5 + row * 3 + (side > 0 ? 1 : 0)) % 13 === 0 && row > 0) continue; // a plank that is gone
        b.box(side * middle * (0.78 + 0.22 * (y / TALL)), y, along, 0.14, 0.66, step + 0.12, PLANKS[(i + row * 2) % 4], { yaw, roll: side * -0.05 });
      }
      b.box(side * middle * 0.9, -0.3, along - step / 2, 0.2, TALL + 0.7, 0.2, DARK_WOOD); // ribs
      if (!isHole) b.solid(side * middle * 0.9, along, 0.5, step + 0.1, -0.5, TALL + 0.3, yaw);
      else b.solid(side * middle * 0.9, along, 0.5, step + 0.1, TALL - 0.5, TALL + 0.3, yaw);
    }
    b.box(side * (BEAM - 0.35), TALL + 0.3, 0, 0.12, 0.1, 8, DARK_WOOD);
    for (let i = 0; i < 7; i++) b.box(side * (BEAM - 0.35), TALL, -3.6 + i * 1.2, 0.09, 0.4, 0.09, DARK_WOOD);
  }
  // The deck, with a hatch to swim down through, and a hole at the stern
  for (let i = 0; i < 24; i++) {
    const along = -7.4 + i * 0.64;
    if (along < -5.9 || (along > -2.4 && along < 1.4) || i === 17) continue;
    b.box(0, TALL - 0.1, along, beam(along) * 1.9, 0.12, 0.56, PLANKS[i % 4], { roll: ((i * 7) % 5 - 2) * 0.012 });
  }
  b.solid(0, -4.1, BEAM * 1.8, 3.4, TALL - 0.12, TALL + 0.04);
  b.solid(0, 4.2, BEAM * 1.6, 5.4, TALL - 0.12, TALL + 0.04);
  b.box(0, -0.25, 0, 2.6, 0.14, 14, "#5a5044"); // the keel, half in the sand
  // A mast that still stands, and one that doesn't
  b.tube(0, 0, 2.9, 0.24, 0.19, 7.4, DARK_WOOD, {}, 9);
  b.post(0, 2.9, 0.26, 0, 7.4);
  b.box(0, 6.1, 2.9, 4.4, 0.16, 0.16, DARK_WOOD, { roll: 0.16 });
  b.tube(1.7, TALL + 0.4, -3.4, 0.2, 0.13, 6.2, DARK_WOOD, { roll: -1.2, yaw: 0.5 }, 8);
  const cloth = new THREE.PlaneGeometry(2.7, 2.6, 5, 4);
  const position = cloth.getAttribute("position");
  for (let v = 0; v < position.count; v++) {
    const [x, y] = [position.getX(v), position.getY(v)];
    position.setZ(v, 0.35 * Math.sin(x * 2.1) * (1.3 - y) * 0.5);
    if (y < -1) position.setY(v, y + 0.7 * Math.abs(Math.sin(x * 3.1))); // torn
  }
  b.shape(cloth, 0.2, 4.7, 2.75, "#a9b3a0");
  // The bow: a long nose and a wooden cat that looks ahead
  b.tube(0, TALL + 0.1, HALF + 1, 0.17, 0.08, 3.6, DARK_WOOD, { pitch: 1.2 }, 8);
  b.ball(0, TALL - 0.5, HALF + 0.75, 0.34, "#c9a24a");
  for (const s of [-1, 1]) b.shape(new THREE.ConeGeometry(0.13, 0.26, 5), s * 0.19, TALL - 0.13, HALF + 0.75, "#c9a24a", { roll: s * -0.2 });
  b.ball(0, TALL - 1.05, HALF + 0.55, 0.36, "#b8923f", [0.8, 1.3, 0.8]);
  // Things that rolled about when she went down
  barrel(b, -1.5, -0.1, -1.2);
  b.at(1.1, 0.25, -4.6, 0.6, () => b.tube(0, -0.48, 0, 0.42, 0.42, 0.96, "#7d684e", { pitch: 1.5 }, 11));
  b.box(-0.9, -0.1, 2.2, 0.8, 0.7, 0.8, "#7d684e", { yaw: 0.4, solid: true });
  // An anchor beside her
  b.at(-4.6, -0.1, 3.2, 0.7, () => {
    b.tube(0, 0, 0, 0.09, 0.08, 2.1, "#5d6f72", { roll: 0.5 }, 7);
    b.shape(new THREE.TorusGeometry(0.75, 0.1, 7, 14, Math.PI), 0.12, 0.35, 0, "#5d6f72", { roll: Math.PI + 0.5 });
    b.shape(new THREE.TorusGeometry(0.2, 0.05, 6, 12), -0.6, 2, 0, "#5d6f72", { roll: 0.5 });
  });
  // Weeds and corals have moved in
  const colors = ["#ff8fb0", "#ffd25a", "#4fd6c4", "#b98af5", "#ff9a4a"];
  for (let i = 0; i < 22; i++) {
    const side = i % 2 ? 1 : -1, along = -7.6 + i * 0.7;
    b.ball(side * beam(along) * (i % 3 ? 0.97 : 0.6), i % 3 ? 0.4 + (i % 5) * 0.7 : TALL + 0.08, along, 0.16 + (i % 4) * 0.07, colors[i % 5], [1, 0.8, 1.1]);
  }
  // Two ship's lanterns, still alight in green. Nobody knows why
  for (const along of [-4.4, 4.9]) {
    b.box(0, TALL - 0.75, along, 0.24, 0.32, 0.24, "#a8ffd8", { glows: true });
    b.box(0, TALL - 0.42, along, 0.05, 0.3, 0.05, "#3d4450");
  }
}

function rockArch(b: Builder) {
  const stones = 13;
  for (let i = 0; i < stones; i++) {
    const a = (i / (stones - 1)) * Math.PI;
    const thick = 1.25 + 0.35 * Math.sin(i * 2.3) + 0.25 * Math.sin(a);
    b.ball(Math.cos(a) * 4.1, Math.sin(a) * 4.9, 0.3 * Math.sin(i * 1.7), thick, i % 2 ? "#6f8488" : "#5f757c", [1, 0.95, 1.15], { yaw: i });
    if (i % 2) b.ball(Math.cos(a) * 5.1, Math.sin(a) * 5.9, 0.5 * Math.sin(i), 0.36, ["#ff6f7a", "#ffd25a", "#b98af5", "#4fd6c4"][i % 4]);
  }
  for (const s of [-1, 1]) b.post(s * 4.1, 0, 1.45, -0.6, 3.6);
  b.solid(0, 0, 6.6, 2.4, 3.9, 6.2);
}

export function buildWreck(solids: Solids, sky: Sky): { group: THREE.Group; dispose(): void } {
  const materials = { plain: reefMaterial(sky), glow: reefMaterial(sky, { glow: 2.2 }) };
  const b = new Builder(solids);
  const { wreck, arch } = REEF_PLACES;
  b.at(wreck.x, groundHeight(wreck.x, wreck.z), wreck.z, WRECK_YAW, () => ship(b));
  b.at(arch.x, groundHeight(arch.x, arch.z), arch.z, 0.35, () => rockArch(b));
  const group = b.finish(materials);
  stiff(group);
  return {
    group,
    dispose() {
      group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      materials.plain.dispose();
      materials.glow.dispose();
    },
  };
}
