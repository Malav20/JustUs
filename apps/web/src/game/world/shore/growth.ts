// What grows on Bramble's island: red maples and pale birches, blue firs on the heights, heather.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SHORE_PLACES } from "../../rules/shore";
import { TILES, type Nature } from "../../rules/terrain";
import { branch, broadleaf, leaves, pine, rock, smallMushroom, trunk, tuft, type Flora } from "../plants";

type Kind = "maple" | "gold" | "birch" | "fir" | "bush" | "boulder" | "heather" | "fern" | "mushroom" | "sedge";

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const from = (place: { x: number; z: number }, x: number, z: number) => Math.hypot(x - place.x, z - place.z);
const isOpen = (n: Nature) => n.sand < 0.2 && n.forest < 0.35;

/** Tall and slim, with a white trunk. */
function birch(): THREE.BufferGeometry {
  const [low, high] = ["#7d9a3a", "#dfe07c"];
  const bark = [0.7, 1.35, 2.2, 2.9].map((y, i) => trunkRing(y, 0.215 - i * 0.022));
  return mergeGeometries([
    trunk(0.24, 4.4, "#efeadd"), ...bark,
    branch(at(0, 2.5, 0), at(0.75, 3.7, 0.2), 0.08, "#efeadd", "#efeadd"),
    branch(at(0, 2.9, 0), at(-0.65, 4.1, -0.3), 0.08, "#efeadd", "#efeadd"),
    leaves(0, 5.5, 0, 1.15, low, high), leaves(0.65, 4.35, 0.25, 0.95, low, high),
    leaves(-0.6, 4.6, -0.35, 1, low, high), leaves(0.05, 3.75, -0.5, 0.75, low, high),
  ]);
}

const trunkRing = (y: number, radius: number) => {
  const ring = new THREE.CylinderGeometry(radius, radius, 0.09, 8, 1, false, 0, 4).translate(0, y, 0);
  const part = ring.toNonIndexed();
  part.deleteAttribute("uv");
  part.setAttribute("color", new THREE.Float32BufferAttribute(Array(part.getAttribute("position").count).fill([0.05, 0.045, 0.04]).flat(), 3));
  return part;
};

/** Trees stay out of these circles, and so do rocks and bushes. */
const CLEARED: [place: { x: number; z: number }, radius: number][] = [
  [SHORE_PLACES.boathouse, 10.5], [SHORE_PLACES.camp, 8.5], [{ x: 12, z: 507 }, 5], [{ x: -5, z: 508 }, 5], [SHORE_PLACES.falls, 8], [SHORE_PLACES.hollow, 5],
  [SHORE_PLACES.source, 6], [SHORE_PLACES.spring, 11], [SHORE_PLACES.beacon, 9], [SHORE_PLACES.lavender, 20.5], [SHORE_PLACES.tree, 11.5],
];

export const SHORE_FLORA: Flora<Kind> = {
  tile: TILES[2],
  seed: 512,
  species: {
    maple: { shape: () => broadleaf("#9c2f2a", "#f27a45"), trunk: 0.34 },
    gold: { shape: () => broadleaf("#c07a22", "#f8d25e"), trunk: 0.34 },
    birch: { shape: birch, trunk: 0.23 },
    fir: { shape: () => pine("#4f9296", "#1d4d5e"), trunk: 0.26 },
    bush: { shape: () => mergeGeometries([leaves(0, 0.42, 0, 0.72, "#33604a", "#8fb56a", 1), leaves(0.6, 0.3, 0.2, 0.5, "#33604a", "#9cbf6a", 1), leaves(-0.5, 0.3, -0.3, 0.52, "#33604a", "#8fb56a", 1)]) },
    boulder: { shape: () => rock("#666c78", "#a9aeb6"), isRock: true },
    heather: { shape: () => tuft(9, 0.5, 0.055, 0.62, "#5d6b35", "#c487d2"), isSmall: true },
    fern: { shape: () => tuft(9, 0.72, 0.075, 0.85, "#6b7a2c", "#d0b94e"), isSmall: true },
    mushroom: { shape: smallMushroom, isSmall: true },
    sedge: { shape: () => tuft(8, 1.1, 0.032, 0.3, "#6d8a42", "#cfc27a"), isSmall: true },
  },
  growth: [
    { kind: "fir", spacing: 5.2, size: [0.9, 1.65], chance: (x, z, n, h) => (h > 7 ? 0.5 : n.forest > 0.6 ? 0.16 : 0) },
    { kind: "maple", spacing: 5.6, size: [0.85, 1.4], chance: (x, z, n) => (n.forest > 0.4 ? 0.42 : 0) },
    { kind: "gold", spacing: 8.5, size: [0.8, 1.2], chance: (x, z, n) => (n.forest > 0.3 ? 0.4 : 0) },
    { kind: "birch", spacing: 9.5, size: [0.85, 1.3], chance: (x, z, n, h) => (isOpen(n) && h > 1.6 && h < 7 ? 0.36 : 0) },
    { kind: "maple", spacing: 17, size: [0.9, 1.3], chance: (x, z, n, h) => (isOpen(n) && h > 1.6 ? 0.45 : 0) },
    { kind: "boulder", spacing: 7, size: [0.4, 1.7], chance: (x, z, n, h) => (h > 6.5 ? 0.42 : h > 0.2 ? 0.14 : 0) },
    { kind: "bush", spacing: 8, size: [0.7, 1.25], chance: (x, z, n, h) => (n.sand < 0.2 && h > 1.4 ? 0.22 : 0) },
    { kind: "heather", spacing: 2.4, size: [0.7, 1.35], chance: (x, z, n, h) => (n.sand < 0.2 && h > 1.4 ? Math.min(0.75, 0.08 + n.flowers * 0.5 + (h > 6 ? 0.35 : 0)) : 0) },
    { kind: "fern", spacing: 2.7, size: [0.6, 1.2], chance: (x, z, n) => (n.forest > 0.45 ? 0.45 : 0) },
    { kind: "mushroom", spacing: 4.5, size: [0.8, 1.8], chance: (x, z, n) => (n.forest > 0.5 ? 0.25 : 0) },
    { kind: "sedge", spacing: 1.7, size: [0.7, 1.2], chance: (x, z, n, h) => (h > 0.5 && h < 1.15 && from(SHORE_PLACES.falls, x, z) < 14 && x > -64 ? 0.4 : 0) },
  ],
  planted: [
    ["maple", SHORE_PLACES.harbour.x - 13.5, SHORE_PLACES.harbour.z + 21, 1.3], ["gold", SHORE_PLACES.harbour.x + 14.5, SHORE_PLACES.harbour.z + 22, 1.2],
    ["birch", SHORE_PLACES.camp.x - 11, SHORE_PLACES.camp.z - 7, 1.25], ["maple", SHORE_PLACES.camp.x + 13, SHORE_PLACES.camp.z - 9, 1.35],
    ["birch", SHORE_PLACES.beacon.x - 5, SHORE_PLACES.beacon.z + 11, 1.05], ["maple", SHORE_PLACES.spring.x + 12, SHORE_PLACES.spring.z + 9, 1.25],
    ["maple", SHORE_PLACES.falls.x + 13, SHORE_PLACES.falls.z - 11, 1.2],
  ],
  isClosed(x, z, isTree, isSmall) {
    if (from(SHORE_PLACES.harbour, x, z) < (isTree ? 26 : isSmall ? 12 : 23)) return true;
    // No crowns right where you look over the pools from
    if (isTree && (from(SHORE_PLACES.tree, x, z) < 16.5 || from(SHORE_PLACES.spring, x, z) < 15 || from(SHORE_PLACES.falls, x, z) < 14)) return true;
    if (Math.abs(x - SHORE_PLACES.gorge.x) < 6.4 && z > 535 && z < 588) return true;
    return CLEARED.some(([place, radius]) => from(place, x, z) < radius);
  },
};
