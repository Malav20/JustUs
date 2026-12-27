// What there is to find in the sea: under water on the reef, and floating on the waves between
// the two islands.

export interface SeaFind {
  /** Also the mark that it leaves. */
  id: string;
  name: string;
  icon: string;
  kind: "shell" | "chest" | "place";
  x: number;
  z: number;
  /** Height, for what doesn't lie on the bottom. The sea is at 0. */
  y?: number;
  /** How close you have to swim, in metres. */
  reach: number;
}

const shell = (i: number, name: string, x: number, z: number): SeaFind => ({ id: `sea-shell-${i}`, name, icon: "🐚", kind: "shell", x, z, reach: 1.7 });

/** Only for divers. */
export const SEA_FINDS: SeaFind[] = [
  shell(1, "The coral garden's pearl", 9, 283),
  shell(2, "The clownfish's pearl", 21, 296),
  shell(3, "The pearl in the kelp", 31, 226),
  shell(4, "The turtle's pearl", 52, 262),
  shell(5, "The pearl under the arch", -47, 306),
  shell(6, "The ship's pearl", -18, 249),
  shell(7, "The pearl from the deep", 3, 209),
  shell(8, "The far reef's pearl", -58, 228),
  { id: "sea-chest", name: "The captain's treasure chest", icon: "🪙", kind: "chest", x: -34.6, z: 254, reach: 2 },
  { id: "sea-wreck", name: "Inside the sunken ship", icon: "🚢", kind: "place", x: -30, z: 258, y: -12.4, reach: 2.6 },
  { id: "sea-arch", name: "Through the stone arch", icon: "🌉", kind: "place", x: -42, z: 302, y: -8.4, reach: 2.4 },
  { id: "sea-kelp", name: "The heart of the kelp forest", icon: "🌿", kind: "place", x: 38, z: 236, y: -7, reach: 3 },
  { id: "sea-deep", name: "The deepest place", icon: "🌌", kind: "place", x: 6, z: 214, y: -18.5, reach: 3 },
];

export const SEA_COUNT = SEA_FINDS.length;

export interface SeaFloat {
  id: string;
  name: string;
  icon: string;
  look: "bottle" | "barrel" | "crate" | "ring" | "duck" | "coconut";
  x: number;
  z: number;
}

/** They bob on the waves, and are scooped up by sailing over them. */
export const SEA_FLOATS: SeaFloat[] = [
  { id: "sea-float-1", name: "A barrel of apples", icon: "🛢️", look: "barrel", x: 26, z: 186 },
  { id: "sea-float-2", name: "A very brave rubber duck", icon: "🦆", look: "duck", x: -20, z: 214 },
  { id: "sea-float-3", name: "A coconut on holiday", icon: "🥥", look: "coconut", x: 44, z: 246 },
  { id: "sea-float-4", name: "A bottle with a drawing inside", icon: "🍾", look: "bottle", x: -52, z: 272 },
  { id: "sea-float-5", name: "A crate of warm blankets", icon: "📦", look: "crate", x: 12, z: 304 },
  { id: "sea-float-6", name: "Somebody's swimming ring", icon: "🛟", look: "ring", x: -30, z: 338 },
  { id: "sea-float-7", name: "Another bottle: 'Hello, whoever you are!'", icon: "🍾", look: "bottle", x: 58, z: 330 },
  { id: "sea-float-8", name: "A barrel that sings when it bobs", icon: "🛢️", look: "barrel", x: 34, z: 366 },
];

export const FLOAT_COUNT = SEA_FLOATS.length;
