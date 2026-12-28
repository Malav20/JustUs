// The outlines of the stand-in cars, until the real models are there. Sizes follow the makers' drawings.
//
// A body is a row of cross-sections from the nose to the tail. Each goes through seven points, from the
// sill up to the middle of the roof. "level" counts them: 0 sill, 3 shoulder, 4 foot of the side window,
// 5 edge of the roof, 6 middle. Windows, lights and gaps are painted on by level and place (paint).

import type { CarId } from "../rules/cars.ts";

type Curve = [z: number, value: number][];

export interface Outline {
  /** Half the width, height of the shoulder, height in the middle. */
  wide: Curve;
  shoulder: [[-2.3, 0.62], [-2.1, 0.76], [-1.7, 0.83], [-1.225, 0.86], [-0.6, 0.84], [0.2, 0.82], [0.9, 0.79], [1.4, 0.76], [1.8, 0.68], [2.1, 0.57], [2.235, 0.48]],
  top: [[-2.3, 0.72], [-2.25, 0.85], [-2.12, 0.905], [-1.8, 0.965], [-1.4, 1.06], [-1.0, 1.17], [-0.6, 1.257], [-0.15, 1.303], [0.15, 1.285], [0.5, 1.135], [0.94, 0.945], [1.2, 0.895], [1.6, 0.815], [1.9, 0.74], [2.08, 0.665], [2.18, 0.58], [2.235, 0.49]],
  /** The foot of the side window: half the width there and height. Further ahead it is the wing's ridge. */
  foot: Curve;
  footHigh: [[-2.3, 0.7], [-2.1, 0.865], [-1.6, 0.905], [-1.1, 0.89], [-0.5, 0.872], [0.3, 0.86], [0.95, 0.865], [1.35, 0.862], [1.7, 0.805], [1.95, 0.725], [2.12, 0.62], [2.235, 0.485]],
  /** The edge of the roof. */
  edge: Curve;
  edgeHigh: [[-2.3, 0.715], [-2.1, 0.9], [-1.8, 0.95], [-1.4, 1.025], [-1.0, 1.115], [-0.6, 1.19], [-0.15, 1.235], [0.15, 1.217], [0.5, 1.085], [0.94, 0.91], [1.2, 0.878], [1.6, 0.808], [1.9, 0.735], [2.08, 0.66], [2.235, 0.488]],
  /** Fills glass, black, lamp, tail and gap. Has p (place), side (|x|), level, and in01(from, to, value, soft). */
  paint: string;
  /** The eyes of the driver. */
  eyes: { x: number; y: number; z: number };
}

const PORSCHE: Outline = {
  wide: [[-2.3, 0.7], [-2.24, 0.8], [-2.05, 0.885], [-1.7, 0.935], [-1.225, 0.95], [-0.8, 0.938], [-0.3, 0.905], [0.3, 0.895], [0.8, 0.905], [1.225, 0.925], [1.6, 0.9], [1.9, 0.835], [2.1, 0.76], [2.2, 0.66], [2.235, 0.56]],
  shoulder: [[-2.3, 0.62], [-2.1, 0.76], [-1.7, 0.83], [-1.225, 0.86], [-0.6, 0.84], [0.2, 0.82], [0.9, 0.79], [1.4, 0.76], [1.8, 0.68], [2.1, 0.57], [2.235, 0.48]],
  top: [[-2.3, 0.72], [-2.25, 0.85], [-2.12, 0.905], [-1.8, 0.965], [-1.4, 1.06], [-1.0, 1.17], [-0.6, 1.257], [-0.15, 1.303], [0.15, 1.285], [0.5, 1.135], [0.94, 0.945], [1.2, 0.895], [1.6, 0.815], [1.9, 0.74], [2.08, 0.665], [2.18, 0.58], [2.235, 0.49]],
  foot: [[-2.3, 0.5], [-1.9, 0.62], [-1.4, 0.66], [-0.9, 0.715], [-0.3, 0.765], [0.4, 0.775], [0.95, 0.76], [1.3, 0.745], [1.7, 0.7], [2.05, 0.55], [2.235, 0.3]],
  footHigh: [[-2.3, 0.7], [-2.1, 0.865], [-1.6, 0.905], [-1.1, 0.89], [-0.5, 0.872], [0.3, 0.86], [0.95, 0.865], [1.35, 0.862], [1.7, 0.805], [1.95, 0.725], [2.12, 0.62], [2.235, 0.485]],
  edge: [[-2.3, 0.3], [-1.8, 0.42], [-1.4, 0.47], [-0.9, 0.52], [-0.3, 0.555], [0.15, 0.555], [0.5, 0.61], [0.94, 0.68], [1.2, 0.5], [2.235, 0.18]],
  edgeHigh: [[-2.3, 0.715], [-2.1, 0.9], [-1.8, 0.95], [-1.4, 1.025], [-1.0, 1.115], [-0.6, 1.19], [-0.15, 1.235], [0.15, 1.217], [0.5, 1.085], [0.94, 0.91], [1.2, 0.878], [1.6, 0.808], [1.9, 0.735], [2.08, 0.66], [2.235, 0.488]],
  eyes: { x: 0.36, y: 1.08, z: -0.22 },
  paint: /* glsl */ `
    float cowl = 0.93 - 0.2 * p.x * p.x;
    glass = in01(5.07, 7.0, level, 0.012) * in01(0.17 - 0.06 * p.x * p.x, cowl, p.z, 0.004);
    glass = max(glass, in01(5.1, 7.0, level, 0.012) * in01(-1.33, -0.62 + 0.1 * p.x * p.x, p.z, 0.004));
    float rear = max(0.0, -0.45 - p.z);
    float window = in01(4.09 + rear * rear * 0.55, 4.9 - rear * rear * 1.1, level, 0.015) * in01(-1.0, 0.8, p.z, 0.004);
    glass = max(glass, window);
    black = window * in01(-0.45, -0.41, p.z, 0.002);
    // The grille over the engine
    float engine = in01(-1.82, -1.42, p.z, 0.004) * in01(-1.0, 0.40, side, 0.004) * step(4.0, level);
    black = max(black, engine);
    slats = engine;
    // Round lamps with four points
    if (p.z > 1.55 && level > 2.6) {
      vec2 at = vec2(side - 0.655, (p.y - 0.70) * 0.82 + (p.z - 1.95) * -0.22);
      float r = length(at / vec2(0.118, 0.115));
      cover = 1.0 - smoothstep(0.97, 1.0, r);
      vec2 q = abs(at) - vec2(0.043, 0.036);
      lamp = (1.0 - smoothstep(0.013, 0.02, length(q))) * cover;
      gap = max(gap, (1.0 - smoothstep(0.02, 0.04, abs(r - 1.02))));
    }
    // Air for the coolers
    if (p.z > 1.75) {
      black = max(black, in01(0.235, 0.41 - 0.1 * (side - 0.4), p.y, 0.004) * in01(0.33, 0.77, side, 0.006));
      black = max(black, in01(0.18, 0.245, p.y, 0.004) * in01(-1.0, 0.8, side, 0.004));
      lamp = max(lamp, in01(0.425, 0.439, p.y, 0.002) * in01(0.42, 0.7, side, 0.004));
    }
    if (p.z < -1.95) {
      tail = in01(0.715, 0.738, p.y, 0.002) * in01(-1.0, 0.84, side, 0.004);
      tail = max(tail, in01(0.70, 0.765 - 0.02 * (0.84 - side), p.y, 0.002) * in01(0.5, 0.86, side, 0.004));
      black = max(black, in01(0.1, 0.36, p.y, 0.003) * in01(-1.0, 0.7, side, 0.006));
      black = max(black, in01(0.45, 0.60, p.y, 0.003) * in01(0.76, 1.0, side, 0.004) * in01(-2.16, -2.02, p.z, 0.004));
    }
    // The intake ahead of the rear wheel, and the gaps of door and bonnet
    if (level < 3.6) {
      black = max(black, in01(0.50, 0.70, p.y, 0.004) * in01(-0.71 - 0.12 * (0.7 - p.y), -0.665 - 0.12 * (0.7 - p.y), p.z, 0.003) * step(0.7, side));
      gap = max(gap, frame(vec2(p.z - 0.13, p.y - 0.58), vec2(0.60, 0.315)) * step(0.7, side));
    }
    if (p.z > 0.9 && level > 4.0) gap = max(gap, line(side - 0.60 + max(0.0, p.z - 1.3) * 0.22, 0.004) * in01(1.0, 1.95, p.z, 0.004));
    black = max(black, 1.0 - smoothstep(0.205, 0.21, p.y));`,
};

const BMW: Outline = {
  wide: [[-2.475, 0.76], [-2.4, 0.84], [-2.2, 0.895], [-1.8, 0.925], [-1.4285, 0.943], [-0.95, 0.93], [-0.2, 0.905], [0.6, 0.9], [1.0, 0.92], [1.4285, 0.94], [1.85, 0.92], [2.1, 0.865], [2.24, 0.78], [2.3, 0.68], [2.3185, 0.6]],
  shoulder: [[-2.475, 0.7], [-2.35, 0.86], [-2.0, 0.905], [-1.4, 0.915], [-0.5, 0.895], [0.5, 0.87], [1.0, 0.85], [1.5, 0.81], [1.9, 0.745], [2.2, 0.67], [2.3185, 0.6]],
  top: [[-2.475, 0.8], [-2.44, 0.97], [-2.37, 1.035], [-2.1, 1.045], [-1.86, 1.06], [-1.72, 1.09], [-1.4, 1.22], [-1.0, 1.335], [-0.6, 1.382], [-0.3, 1.393], [0.05, 1.355], [0.5, 1.185], [1.0, 1.01], [1.3, 0.975], [1.7, 0.925], [2.0, 0.87], [2.17, 0.82], [2.27, 0.75], [2.3185, 0.64]],
  foot: [[-2.475, 0.6], [-2.2, 0.72], [-1.7, 0.75], [-1.2, 0.765], [-0.5, 0.785], [0.4, 0.785], [1.0, 0.775], [1.5, 0.75], [2.0, 0.66], [2.3185, 0.42]],
  footHigh: [[-2.475, 0.76], [-2.35, 0.95], [-2.0, 0.985], [-1.4, 0.965], [-0.5, 0.94], [0.5, 0.92], [1.0, 0.915], [1.5, 0.88], [1.9, 0.82], [2.2, 0.73], [2.3185, 0.62]],
  edge: [[-2.475, 0.4], [-2.0, 0.55], [-1.7, 0.6], [-1.3, 0.575], [-0.9, 0.565], [-0.3, 0.575], [0.05, 0.575], [0.5, 0.63], [1.0, 0.7], [1.3, 0.52], [2.0, 0.4], [2.3185, 0.25]],
  edgeHigh: [[-2.475, 0.79], [-2.37, 1.02], [-1.86, 1.035], [-1.72, 1.065], [-1.4, 1.17], [-1.0, 1.27], [-0.6, 1.315], [-0.3, 1.322], [0.05, 1.285], [0.5, 1.13], [1.0, 0.965], [1.3, 0.975], [1.7, 0.922], [2.0, 0.862], [2.2, 0.79], [2.3185, 0.63]],
  eyes: { x: 0.37, y: 1.15, z: -0.32 },
  paint: /* glsl */ `
    float cowl = 0.99 - 0.2 * p.x * p.x;
    glass = in01(5.07, 7.0, level, 0.012) * in01(0.07 - 0.06 * p.x * p.x, cowl, p.z, 0.004);
    glass = max(glass, in01(5.1, 7.0, level, 0.012) * in01(-1.7, -0.98 + 0.08 * p.x * p.x, p.z, 0.004));
    float rear = max(0.0, -0.85 - p.z);
    float window = in01(4.09 + rear * 0.55, 4.9 - rear * rear * 1.0, level, 0.015) * in01(-1.42, 0.83, p.z, 0.004);
    glass = max(glass, window);
    black = window * in01(-0.58, -0.53, p.z, 0.002);
    // The roof is carbon
    black = max(black, in01(5.0, 7.0, level, 0.012) * in01(-0.96, 0.05, p.z, 0.004));
    if (p.z > 1.7) {
      // The two tall kidneys with bars across
      vec2 at = vec2(side - 0.158 - 0.03 * (p.y - 0.5), p.y - 0.555);
      float d = length(max(abs(at) - vec2(0.068, 0.165), 0.0)) - 0.045;
      float kidney = 1.0 - smoothstep(-0.003, 0.0, d);
      black = max(black, kidney);
      slats = kidney;
      gap = max(gap, line(d - 0.006, 0.006));
      // Slim lamps with two hooks
      float slope = 0.665 + 0.10 * (side - 0.42);
      cover = in01(slope, slope + 0.078, p.y, 0.003) * in01(0.36, 0.86, side, 0.006);
      float hook = in01(slope + 0.012, slope + 0.026, p.y, 0.002);
      float bend = max(line(side - 0.60, 0.007), line(side - 0.79, 0.007)) * in01(slope + 0.012, slope + 0.062, p.y, 0.002);
      lamp = cover * max(hook * (in01(0.46, 0.60, side, 0.003) + in01(0.65, 0.79, side, 0.003)), bend);
      black = max(black, in01(0.255, 0.47 - 0.12 * abs(side - 0.66), p.y, 0.004) * in01(0.50, 0.84, side, 0.006));
      black = max(black, in01(0.19, 0.31, p.y, 0.004) * in01(-1.0, 0.44, side, 0.006));
    }
    if (p.z < -2.0) {
      float slope = 0.79 + 0.03 * (side - 0.5);
      tail = in01(slope, slope + 0.10, p.y, 0.003) * in01(0.42, 0.93, side, 0.006) * (0.35 + 0.65 * max(in01(slope + 0.075, slope + 0.1, p.y, 0.002), in01(0.72, 0.93, side, 0.004) * in01(slope + 0.02, slope + 0.04, p.y, 0.002)));
      black = max(black, in01(0.1, 0.42 - 0.08 * step(0.55, side), p.y, 0.003) * in01(-1.0, 0.8, side, 0.006));
      gap = max(gap, line(p.y - 0.70, 0.003) * in01(-1.0, 0.62, side, 0.01));
    }
    if (level < 3.6) {
      gap = max(gap, frame(vec2(p.z - 0.10, p.y - 0.60), vec2(0.70, 0.34)) * step(0.7, side));
      black = max(black, in01(0.62, 0.70, p.y, 0.003) * in01(0.86, 0.985, p.z, 0.003) * step(0.7, side));
    }
    if (p.z > 0.95 && level > 3.9) gap = max(gap, line(side - 0.70 + max(0.0, p.z - 1.6) * 0.3, 0.004) * in01(1.05, 2.12, p.z, 0.004));
    black = max(black, 1.0 - smoothstep(0.215, 0.22, p.y));`,
};

export const OUTLINES: Record<CarId, Outline> = { porsche: PORSCHE, bmw: BMW };

/** A smooth curve through the points that never swings beyond them. */
export function curveThrough(points: Curve): (z: number) => number {
  const n = points.length;
  const slopes = points.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    const [[x0, y0], [x1, y1], [x2, y2]] = [points[i - 1], points[i], points[i + 1]];
    const a = (y1 - y0) / (x1 - x0), b = (y2 - y1) / (x2 - x1);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (z) => {
    if (z <= points[0][0]) return points[0][1];
    for (let i = 1; i < n; i++) {
      const [x1, y1] = points[i];
      if (z > x1) continue;
      const [x0, y0] = points[i - 1], h = x1 - x0, t = (z - x0) / h;
      const t2 = t * t, t3 = t2 * t;
      return y0 * (2 * t3 - 3 * t2 + 1) + h * slopes[i - 1] * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + h * slopes[i] * (t3 - t2);
    }
    return points[n - 1][1];
  };
}
