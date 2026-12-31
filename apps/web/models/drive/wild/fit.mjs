// Lays the heights of the roads in the north over the land: as close to the ground as they can be without steep
// places and quick changes. All of them are one line, so that nothing is felt where one road becomes the next.
//
//    node models/drive/wild/fit.mjs [folder for a picture of it]      writes src/drive/rules/wild-roads.ts

import { writeFileSync } from "node:fs";
import { CIRCUIT } from "../../../src/drive/rules/circuit.ts";
import { Road } from "../../../src/drive/rules/roads.ts";

// x, z, and where the height is fixed: y. Then its width, where it isn't as wide as the rest
const FILE = "src/drive/rules/wild-roads.ts";
const PLANS = [
  { id: "highway", width: 25, steep: 0.05, soft: 60, bridge: [14, 17], points: [
    [1760, -467, 7.98], [1760, -484, 7.98], [1760, -510, 8], [1760, -560], [1765, -640], [1792, -735], [1856, -825], [1950, -895], [2060, -950], [2170, -1010], [2262, -1088], [2322, -1185],
    [2338, -1290], [2302, -1390], [2215, -1458, 17.5], [2105, -1492, 18.5], [2000, -1514, 18.5], [1895, -1536, 17.5], [1800, -1572], [1722, -1634], [1660, -1706, , 23], [1592, -1772, , 16], [1520, -1806, , 10], [1470, -1819, , 10]] },
  { id: "coast", width: 10, steep: 0.08, soft: 26, points: [
    [1470, -1819, , 10], [1420, -1832], [1365, -1852], [1312, -1888], [1268, -1938], [1205, -1964], [1142, -1945], [1100, -1895], [1048, -1850], [975, -1822],
    [900, -1795], [830, -1762, -6.2], [750, -1736, -7.4], [660, -1722, -7.8], [570, -1728, -7.6], [490, -1752, -6.4], [418, -1784], [342, -1808], [262, -1822], [180, -1832], [100, -1842], [40, -1846]] },
  { id: "pass", width: 9, steep: 0.115, soft: 16, points: [
    [40, -1846], [-20, -1844], [-90, -1822], [-160, -1770], [-222, -1705], [-290, -1650], [-352, -1590], [-372, -1530], [-345, -1487], [-290, -1476],
    // Up in four long steps
    [-200, -1480], [-110, -1486], [-58, -1484], [-32, -1466], [-38, -1438], [-68, -1426], [-150, -1418], [-240, -1400], [-306, -1386], [-332, -1366], [-326, -1338], [-296, -1328],
    [-210, -1340], [-120, -1352], [-66, -1352], [-40, -1334], [-46, -1306], [-76, -1294], [-130, -1282], [-186, -1258], [-232, -1218],
    // and down on the other side
    [-262, -1168], [-262, -1132], [-236, -1112], [-190, -1112], [-110, -1128], [-44, -1132], [-14, -1114], [-20, -1086], [-50, -1074], [-112, -1064], [-164, -1050], [-186, -1026], [-172, -998], [-136, -986],
    [-60, -972], [10, -936], [66, -876], [100, -800], [108, -710], [104, -620], [124, -540], [172, -470], [244, -424], [326, -412], [400, -420], [450, -424], [484, -404], [500.5, -366, 4.25, 12], [506, -351, 4.1, 18]] },
];

// ── all as one line ───────────────────────────────────────────────────────────
const points = PLANS.flatMap((plan, r) => plan.points.slice(r ? 1 : 0).map(([x, z, y, width]) => ({ x, z, y, width: width ?? plan.width, plan })));
const road = new Road({ id: "wild", kind: "street", isClosed: false, width: 10, points: points.map(({ x, z }) => ({ x, z, y: 0 })) }), n = road.count, step = road.spacing;
const land = Array.from(road.x, (x, i) => CIRCUIT.hills(x, road.z[i])), at = [];
for (const { x, z } of points) { let best = at.at(-1) ?? 0, least = Infinity; for (let i = best; i < n && i < best + 200; i++) { const d = Math.hypot(road.x[i] - x, road.z[i] - z); if (d < least) [least, best] = [d, i]; } at.push(best); }
const planAt = Array.from({ length: n }, (_, i) => points[Math.max(1, at.findIndex((k) => k >= i))].plan);
const fixed = new Map(points.flatMap(({ y }, k) => (y === undefined ? [] : [[at[k], y]])));

// Over water the road goes straight from one side to the other
const { bridge } = PLANS[0],  [from, to] = bridge.map((k) => at[k]), [y0, y1] = bridge.map((k) => points[k].y);
for (let i = from; i <= to; i++) land[i] = y0 + ((y1 - y0) * (i - from)) / (to - from);

// The highest line under the land and the lowest one above it that aren't too steep: in the middle between the two,
// it isn't either. Nor is it when it keeps within what the fixed places allow
const most = (i) => planAt[i].steep * 0.9 * step;
const spread = (list, pick) => { const v = Float64Array.from(list), sign = pick === Math.min ? 1 : -1; for (let i = 1; i < n; i++) v[i] = pick(v[i], v[i - 1] + sign * most(i)); for (let i = n - 2; i >= 0; i--) v[i] = pick(v[i], v[i + 1] + sign * most(i + 1)); return v; };
const [below, above] = [spread(land, Math.min), spread(land, Math.max)], given = (other) => Float64Array.from({ length: n }, (_, i) => fixed.get(i) ?? other);
const [least, highest] = [spread(given(-1e9), Math.max), spread(given(1e9), Math.min)];
let y = below.map((v, i) => Math.max(least[i], Math.min(highest[i], (v + above[i]) / 2)));
// Soft, twice, and then back through the fixed places. How soft changes little by little too
const soften = (values, reachAt) => { const sums = [0]; for (const v of values) sums.push(sums.at(-1) + v); const up = (k) => (k < 0 ? values[0] * k : k > n ? sums[n] + values[n - 1] * (k - n) : sums[k]); return values.map((_, i) => { const r = reachAt(i), r0 = Math.floor(r), mean = (k) => (up(i + k + 1) - up(i - k)) / (2 * k + 1); return mean(r0) * (1 - r + r0) + mean(r0 + 1) * (r - r0); }); };
const reaches = soften(Float64Array.from(planAt, ({ soft }) => soft / step), () => 40);
for (let again = 0; again < 2; again++) y = soften(y, (i) => reaches[i]);
const list = [...fixed].sort(([a], [b]) => a - b), off = list.map(([i, v]) => v - y[i]);
y = y.map((v, i) => { const k = list.findIndex(([j]) => j >= i); if (k < 0) return v + off.at(-1); if (k === 0) return v + off[0]; const [a, b] = [list[k - 1][0], list[k][0]], t = (i - a) / Math.max(1, b - a), e = t * t * (3 - 2 * t); return v + off[k - 1] * (1 - e) + off[k] * e; });

// ── as text ───────────────────────────────────────────────────────────────────
let text = `// The roads in the north: x, z, height and width. Made by models/drive/wild/fit.mjs, not written by hand.\n\nexport const WILD_LINES: Record<"${PLANS.map(({ id }) => id).join('" | "')}", [x: number, z: number, y: number, width: number][]> = {\n`, first = 0;
const lines = [];
for (const { id, points: { length } } of PLANS) {
  const last = first + length - 1, part = [], [a, b] = [at[first], at[last]];
  for (let i = a; i <= b; i++) part.push(i);
  const steep = Math.max(...part.slice(1).map((i) => Math.abs(y[i] - y[i - 1]) / step)), over = part.map((i) => y[i] - land[i]);
  console.log(`${id}: ${((b - a) * step).toFixed(0)} m, steepest ${(steep * 100).toFixed(1)} %, ${Math.min(...over).toFixed(0)} to ${Math.max(...over).toFixed(0)} m above the land, tightest ${(1 / Math.max(...part.map((i) => Math.abs(road.curve[i])))).toFixed(0)} m`);
  const rows = points.slice(first, last + 1).map(({ x, z, width }, k) => `[${x}, ${z}, ${+y[at[first + k]].toFixed(3)}, ${width}]`);
  text += `  ${id}: [\n${rows.reduce((all, one, k) => all + (k % 8 ? " " : `${k ? "\n" : ""}    `) + one + ",", "")}\n  ],\n`;
  lines.push({ wild: true, line: part.map((i) => [road.x[i], road.z[i], y[i]]) });
  first = last;
}
writeFileSync(FILE, `${text}};\n`);
if (process.argv[2]) writeFileSync(`${process.argv[2]}/roads.json`, JSON.stringify([...lines, ...CIRCUIT.roads.filter(({ id }) => !PLANS.some((plan) => plan.id === id)).map((plan) => { const { x, y, z } = new Road(plan); return { line: Array.from(x, (v, i) => [v, z[i], y[i]]) }; })]));
