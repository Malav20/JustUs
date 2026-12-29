// Adds simpler rocks to plants.bin, for those further away. Run it after plants.py:
// node models/world/lighter.mjs public/models/world/plants.bin
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptSimplifier } from "meshoptimizer";

const STEP = 16, LEVELS = [800, 180]; // bytes of a point; triangles
const file = process.argv[2], bytes = readFileSync(file);
const long = bytes.readUInt32LE(0), entries = JSON.parse(bytes.subarray(4, 4 + long).toString());
await MeshoptSimplifier.ready;
const keep = [], blobs = [];
let at = 0;
const add = (entry, blob) => {
  const padded = Buffer.concat([blob, Buffer.alloc((4 - (blob.length % 4)) % 4)]);
  keep.push({ ...entry, from: at });
  blobs.push(padded);
  at += padded.length;
};
for (const entry of entries) {
  if (/^rock\d[a-z]$/.test(entry.name)) continue; // from an earlier run
  const { name, points, corners, from, size } = entry, start = 4 + long + from, wide = points > 65535 ? 4 : 2;
  add(entry, bytes.subarray(start, start + points * STEP + corners * wide));
  if (!/^rock\d$/.test(name)) continue;
  const position = new Float32Array(points * 3), index = new Uint32Array(corners), extra = new Float32Array(points * 5);
  for (let i = 0; i < points; i++) for (let k = 0; k < 3; k++) {
    position[i * 3 + k] = (bytes.readInt16LE(start + i * STEP + k * 2) / 32767) * size;
    extra[i * 5 + k] = bytes.readInt8(start + i * STEP + 8 + k) / 127;
    if (k < 2) extra[i * 5 + 3 + k] = bytes.readUInt16LE(start + i * STEP + 12 + k * 2) / 65535;
  }
  for (let i = 0; i < corners; i++) index[i] = wide === 4 ? bytes.readUInt32LE(start + points * STEP + i * 4) : bytes.readUInt16LE(start + points * STEP + i * 2);
  LEVELS.forEach((goal, level) => {
    const [less, off] = MeshoptSimplifier.simplifyWithAttributes(index, position, 3, extra, 5, [0.3, 0.3, 0.3, 1, 1], null, goal * 3, 0.3, ["Permissive"]);
    const used = [...new Set(less)], place = new Map(used.map((old, i) => [old, i]));
    const blob = Buffer.alloc(used.length * STEP + less.length * 2);
    used.forEach((old, i) => bytes.copy(blob, i * STEP, start + old * STEP, start + (old + 1) * STEP));
    less.forEach((old, i) => blob.writeUInt16LE(place.get(old), used.length * STEP + i * 2));
    add({ name: name + "ab"[level], size, points: used.length, corners: less.length }, blob);
    console.log(name, corners / 3, "->", less.length / 3, "error", off.toFixed(3));
  });
}
let head = Buffer.from(JSON.stringify(keep));
head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, " ")]);
const count = Buffer.alloc(4);
count.writeUInt32LE(head.length);
writeFileSync(file, Buffer.concat([count, head, ...blobs]));
