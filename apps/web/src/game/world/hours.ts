// The colours of the day, hour by hour, and the soft light that the whole sky gives from all sides.

import * as THREE from "three";

export interface Hour {
  /** 0 is midnight, 0.5 noon. */
  at: number;
  /** The sky overhead and at the horizon, and how bright it is. */
  top: string;
  horizon: string;
  sky: number;
  /** The light of the sun or the moon. */
  sun: string;
  sunPower: number;
  /** How much of the low sun's warmth lies along the horizon. */
  warm: number;
  /** How thick the haze is. */
  haze: number;
  /** 1 when lamps are lit and stars are out. */
  dark: number;
}

const NIGHT: Omit<Hour, "at"> = { top: "#0d2058", horizon: "#2a4c90", sky: 0.6, sun: "#a9c0ff", sunPower: 2.6, warm: 0, haze: 0.8, dark: 1 };
const HOURS: Hour[] = [
  { at: 0, ...NIGHT },
  { at: 0.205, ...NIGHT },
  { at: 0.232, top: "#24407f", horizon: "#7f7fae", sky: 0.5, sun: "#a9bcff", sunPower: 0, warm: 0.3, haze: 1.1, dark: 1 },
  { at: 0.262, top: "#4a7ec8", horizon: "#ffc09a", sky: 0.8, sun: "#ffab74", sunPower: 3.4, warm: 0.85, haze: 1.5, dark: 0.35 },
  { at: 0.3, top: "#4a90dc", horizon: "#ffe0bc", sky: 0.92, sun: "#ffc98c", sunPower: 4.9, warm: 0.55, haze: 1.15, dark: 0 },
  { at: 0.37, top: "#3d8fe0", horizon: "#d8ecf6", sky: 1.02, sun: "#ffe9c8", sunPower: 6.1, warm: 0.1, haze: 0.72, dark: 0 },
  { at: 0.5, top: "#2f83da", horizon: "#c6e4f7", sky: 1.05, sun: "#fff3de", sunPower: 6.5, warm: 0, haze: 0.62, dark: 0 },
  { at: 0.62, top: "#3a8adb", horizon: "#e2eaec", sky: 1.02, sun: "#ffe8c2", sunPower: 6.2, warm: 0.12, haze: 0.72, dark: 0 },
  { at: 0.685, top: "#4a88d2", horizon: "#ffdcae", sky: 0.94, sun: "#ffc27c", sunPower: 5, warm: 0.6, haze: 1.05, dark: 0.02 },
  { at: 0.735, top: "#4a6cb8", horizon: "#ffb07c", sky: 0.88, sun: "#ffa566", sunPower: 4.4, warm: 0.85, haze: 1.15, dark: 0.35 },
  { at: 0.762, top: "#35509c", horizon: "#ee9a8c", sky: 0.72, sun: "#ff9470", sunPower: 1, warm: 0.8, haze: 1.1, dark: 0.75 },
  { at: 0.775, top: "#2f4b9c", horizon: "#b58cae", sky: 0.66, sun: "#ff8a78", sunPower: 0, warm: 0.55, haze: 1, dark: 0.95 },
  { at: 0.805, ...NIGHT },
  { at: 1, ...NIGHT },
];

const [colorA, colorB] = [new THREE.Color(), new THREE.Color()];
const blend = (into: THREE.Color, a: string, b: string, t: number) => into.copy(colorA.set(a)).lerp(colorB.set(b), t);

/** The sky at one moment. Colours are light and may be brighter than white. */
export interface Light {
  top: THREE.Color;
  horizon: THREE.Color;
  sun: THREE.Color;
  sunPower: number;
  warm: number;
  haze: number;
  dark: number;
}

export const makeLight = (): Light => ({ top: new THREE.Color(), horizon: new THREE.Color(), sun: new THREE.Color(), sunPower: 0, warm: 0, haze: 1, dark: 0 });

export function lightAt(time: number, light: Light) {
  const next = HOURS.findIndex((hour) => hour.at > time);
  const a = HOURS[Math.max(0, next - 1)], b = HOURS[next < 0 ? HOURS.length - 1 : next];
  const t = (time - a.at) / (b.at - a.at || 1);
  const mix = (key: "sky" | "sunPower" | "warm" | "haze" | "dark") => a[key] + (b[key] - a[key]) * t;
  blend(light.top, a.top, b.top, t).multiplyScalar(mix("sky"));
  blend(light.horizon, a.horizon, b.horizon, t).multiplyScalar(mix("sky"));
  blend(light.sun, a.sun, b.sun, t);
  light.sunPower = mix("sunPower");
  light.warm = mix("warm");
  light.haze = mix("haze");
  light.dark = mix("dark");
}

// Directions spread evenly over a ball
const COUNT = 96;
const AROUND = Array.from({ length: COUNT }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / COUNT, turn = i * 2.39996;
  const flat = Math.sqrt(1 - y * y);
  return new THREE.Vector3(Math.cos(turn) * flat, y, Math.sin(turn) * flat);
});
const BASES = AROUND.map((d) => {
  const basis = new Array<number>(9);
  THREE.SphericalHarmonics3.getBasisAt(d, basis);
  return basis;
});

/**
 * Collects the light that comes from the sky and, warmer and weaker, back up from the ground. This
 * is what makes shadows blue and the undersides of things glow a little.
 */
/** photo adds what a photo of the sky shows in a direction (see real/light.ts), and gold is its share. */
export function gatherSky(around: THREE.Vector3[], { top, horizon, sun, sunPower, warm, dark }: Light, toSun: THREE.Vector3, snow: number, gold = 0, photo?: (d: THREE.Vector3, toSun: THREE.Vector3, into: THREE.Color) => THREE.Color) {
  around.forEach((c) => c.set(0, 0, 0));
  const weight = (4 * Math.PI) / COUNT;
  const flatSun = Math.hypot(toSun.x, toSun.z) || 1;
  const down = (sunPower * Math.max(0.12, toSun.y)) / Math.PI;
  const seen = new THREE.Color();
  AROUND.forEach((d, i) => {
    if (d.y >= 0) {
      seen.copy(horizon).lerp(top, 1 - Math.exp(-d.y * 4.6)).multiplyScalar(1 - 0.34 * d.y);
      const side = ((d.x * toSun.x + d.z * toSun.z) / (flatSun * (Math.hypot(d.x, d.z) || 1))) * 0.5 + 0.5;
      const near = Math.max(0, d.dot(toSun) * 0.5 + 0.5);
      const glow = 0.2 * warm * Math.exp(-d.y * 5.5) * side * side + 0.055 * near ** 7 + 0.1 * near ** 30;
      seen.add(colorA.copy(sun).multiplyScalar(glow * sunPower));
      // Clouds, trees and walls throw light about as well, which makes it whiter than the blue sky
      const white = (0.2126 * seen.r + 0.7152 * seen.g + 0.0722 * seen.b) * 1.12;
      seen.lerp(colorB.setRGB(white, white, white), 0.42).multiplyScalar(1.02 + 1.78 * dark);
      if (photo && gold > 0) seen.lerp(photo(d, toSun, colorB).multiplyScalar(1.25), gold);
    } else {
      // Grass, sand and paths taken together; snow throws back much more
      seen.copy(sun).multiplyScalar(down).add(colorA.copy(top).lerp(horizon, 0.5).multiplyScalar(0.8));
      seen.multiply(colorB.setRGB(0.3 + 0.45 * snow, 0.27 + 0.5 * snow, 0.15 + 0.68 * snow));
    }
    BASES[i].forEach((basis, k) => {
      around[k].x += seen.r * basis * weight;
      around[k].y += seen.g * basis * weight;
      around[k].z += seen.b * basis * weight;
    });
  });
}
