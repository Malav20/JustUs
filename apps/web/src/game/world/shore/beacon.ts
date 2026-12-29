// The beacon on the headland: a stone tower with a great fire bowl, dark until the story lights it.

import * as THREE from "three";
import { BEACON_HEIGHT, SHORE_PLACES } from "../../rules/shore";
import { groundHeight } from "../../rules/terrain";
import type { Builder } from "../builder";
import { DARK_WOOD, STONE, bench, crate, fence, lampPost } from "../furniture";
import { realLook } from "../real/mode";
import type { Site, WorldPart } from "../island";
import { softDot } from "../puffs";

const { x: X, z: Z } = SHORE_PLACES.beacon;
const STEPS = 26, RISE = 0.335, TURN = 0.235;
const TOP = 0.25 + STEPS * RISE;
/** Where you stand on the gallery, above the sea. */
export const GALLERY = BEACON_HEIGHT + TOP;
const START = -Math.PI / 2 + 0.75; // beside the door, which looks west to the path
const BOWL = TOP + 1.25;

function buildTower(b: Builder) {
  b.at(X, BEACON_HEIGHT, Z, 0, () => {
    b.tube(0, -0.8, 0, 5.3, 4.9, 1.05, "#8b8f94", {}, 24);
    b.post(0, 0, 5, -0.8, 0.25);
    const radius = (up: number) => 2.55 - 0.055 * up;
    const rows = 9;
    if (realLook.isOn) b.tube(0, 0.25, 0, radius(0.25), radius(TOP), TOP - 0.25, "#a89e8c", { of: "masonry" }, 40);
    else for (let i = 0; i < rows; i++) {
      const [low, high] = [0.25 + (i * (TOP - 0.25)) / rows, 0.25 + ((i + 1) * (TOP - 0.25)) / rows];
      b.tube(0, low, 0, radius(low) + (i % 2) * 0.05, radius(high) + (i % 2) * 0.05, high - low, i % 2 ? "#b9b2a4" : "#a39d92", {}, 18);
    }
    b.post(0, 0, 2.45, 0.25, TOP);
    b.at(0, 0.25, 0, -Math.PI / 2, () => {
      b.box(0, 0, 2.42, 1.35, 2.2, 0.35, DARK_WOOD);
      b.box(0, 0, 2.5, 1.08, 2, 0.35, realLook.isOn ? "#5a3f2c" : "#c9493f");
      for (const up of [0.4, 1.4]) b.box(0, up, 2.7, 1.08, 0.09, 0.05, "#3d4450");
      b.box(0, 2.45, 2.62, 0.5, 0.5, 0.2, "#fff4e0");
    });
    for (const [turn, up] of [[0.9, 3.4], [2.9, 5.6], [4.4, 6.4]]) b.at(0, up, 0, turn, () => b.box(0, 0, radius(up) - 0.06, 0.55, 0.9, 0.2, "#ffd9a0", { glows: true }));

    for (let i = 0; i < STEPS; i++) {
      const up = 0.25 + (i + 1) * RISE;
      b.at(0, 0, 0, START + i * TURN, () => {
        b.box(0, up - 0.16, 3.05, 1.02, 0.16, 1.5, i % 2 ? "#c3baa9" : "#b3aa99", { solid: true, of: "stone" });
        if (i % 2 === 0) b.box(0, up, 3.72, 0.07, 0.62, 0.07, "#5d5f66");
      });
    }
    const last = START + (STEPS - 1) * TURN, sides = 20;
    for (let i = 0; i < sides; i++) {
      const isGap = i > sides - 7; // room for heads on the last steps
      b.at(0, 0, 0, last + ((i + 0.9) / sides) * Math.PI * 2, () => {
        const to = isGap ? 2.35 : 4.2;
        b.box(0, TOP - 0.24, to / 2, (Math.PI * 2 * to) / sides + 0.12, 0.24, to, "#c3baa9", { solid: true });
        if (isGap) return;
        // Battlements to look over
        b.box(0, TOP, 4.05, i % 2 ? 0.95 : 1.36, i % 2 ? 0.78 : 0.36, 0.3, i % 2 ? "#a39d92" : "#b9b2a4");
        b.solid(0, 4.1, 1.36, 0.28, TOP, TOP + 0.8);
      });
    }
    // The bowl, on a foot of stone
    b.tube(0, TOP, 0, 1.15, 0.7, 0.95, STONE, { solid: true }, 12);
    b.tube(0, TOP + 0.9, 0, 0.7, 1.5, 0.62, "#3d4450", {}, 16);
    b.tube(0, TOP + 1.48, 0, 1.58, 1.58, 0.1, "#565d6a", {}, 16);
    b.post(0, 0, 1.45, TOP + 0.9, TOP + 1.55);
    for (let i = 0; i < 9; i++) b.tube(Math.cos(i * 2.4) * 0.55, TOP + 1.36, Math.sin(i * 2.4) * 0.55, 0.11, 0.1, 0.9, i % 2 ? "#6b4a33" : DARK_WOOD, { pitch: 1.25, yaw: i * 0.9 }, 6);
    b.lamp(0, BOWL + 1.3, 0, 16, (awake) => awake.shore.beacon);
  });
  const around = (dx: number, dz: number, build: (x: number, y: number, z: number) => void) => build(X + dx, groundHeight(X + dx, Z + dz), Z + dz);
  for (let i = 0; i < 7; i++) {
    const turn = -1.9 + i * 0.38;
    around(Math.cos(turn) * 8.8, Math.sin(turn) * 8.8, (x, y, z) => fence(b, x, y - 0.05, z, Math.PI / 2 - turn, 3.2));
  }
  around(-6.4, 5.2, (x, y, z) => lampPost(b, x, y, z));
  around(3.4, -6.3, (x, y, z) => bench(b, x, y, z, Math.PI - 0.4, "#7fb0b4"));
  around(-3.2, 6.6, (x, y, z) => { crate(b, x, y, z, 0.3); crate(b, x + 1.1, y, z + 0.2, -0.1, 0.8); });
}

export function buildBeacon(site: Site): WorldPart {
  site.build(buildTower);
  const group = new THREE.Group();
  group.position.set(X, BEACON_HEIGHT + BOWL, Z);
  site.scene.add(group);
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(thing: T): T => (trash.push(thing), thing);

  const flames = ([["#ff6a1e", 1.12, 2.9, 0.55], ["#ffb02e", 0.78, 2.2, 0.75], ["#fff3b0", 0.42, 1.35, 1]] as const).map(([color, radius, height, opacity], i) => {
    const flame = new THREE.Mesh(keep(new THREE.ConeGeometry(radius, height, 9).translate(0, height / 2, 0)), keep(new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false })));
    flame.renderOrder = 4 - i;
    group.add(flame);
    return flame;
  });
  // A shine that can be seen from the other island
  const shine = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: keep(softDot()), color: "#ffb95e", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  shine.position.y = 1.2;
  shine.renderOrder = 3;
  group.add(shine);

  // One beam, that looks for the lighthouse across the sea
  const long = 95;
  const cone = keep(new THREE.CylinderGeometry(0.5, 7.5, long, 22, 1, true).rotateX(Math.PI / 2).translate(0, 0, -long / 2).toNonIndexed());
  const position = cone.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) colors.fill(Math.max(0, 1 + position.getZ(i) / long) ** 1.6, i * 3, i * 3 + 3);
  cone.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const beam = new THREE.Mesh(cone, keep(new THREE.MeshBasicMaterial({ color: "#ffc766", vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })));
  beam.position.y = 1.2;
  beam.renderOrder = 3;
  group.add(beam);

  return {
    update({ seconds, dark, awake, camera }) {
      group.visible = awake.shore.beacon;
      if (!group.visible) return;
      flames.forEach((flame, i) => {
        flame.scale.set(1 + 0.12 * Math.sin(seconds * 8 + i), 1 + 0.2 * Math.sin(seconds * 11 + i * 2) * Math.sin(seconds * 4.3), 1 + 0.12 * Math.cos(seconds * 7 + i));
        flame.rotation.y = seconds * (i + 1);
      });
      const away = camera.position.distanceTo(group.position);
      shine.material.opacity = (0.25 + 0.6 * dark) * (1 + 0.06 * Math.sin(seconds * 9));
      shine.scale.setScalar(7 + away * 0.045);
      beam.visible = dark > 0.02;
      beam.material.opacity = 0.3 * dark;
      beam.rotation.y = 0.55 * Math.sin(seconds * 0.22) - 0.12;
    },
    dispose() {
      group.removeFromParent();
      trash.forEach((thing) => thing.dispose());
    },
  };
}
