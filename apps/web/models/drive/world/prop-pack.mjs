// Makes the file with everything that stands along the track, from what props.py modelled.
//
//     node prop-pack.mjs <folder with the raw data> <apps/web/public/drive/track>

import fs from "node:fs";
import { makeGlb } from "../glb.mjs";
import { WIDTH, shape } from "../pack.mjs";

const [, , RAW, TARGET] = process.argv;
const PICTURES = ["signs", "concrete", "sheet", "fence", "cloth", "screen"], SCALE = 24;
const names = [...new Set(fs.readdirSync(RAW).filter((file) => /^prop-.*-near\.json$/.test(file)).map((file) => file.slice(5, -10)))];
const about = {}, meshes = [];
for (const name of names) for (const level of ["near", "far"]) {
  const listing = JSON.parse(fs.readFileSync(`${RAW}/prop-${name}-${level}.json`)), file = fs.readFileSync(`${RAW}/prop-${name}-${level}.bin`);
  const groups = new Map();
  let reach = 0;
  for (const { kind, start, corners } of listing) {
    const rows = new Float32Array(file.buffer.slice(file.byteOffset + start, file.byteOffset + start + corners * WIDTH * 4));
    for (let i = 0; i < corners; i++) {
      rows[i * WIDTH + 7] = 1 - rows[i * WIDTH + 7]; // pictures count from the top
      reach = Math.max(reach, Math.hypot(rows[i * WIDTH], rows[i * WIDTH + 1], rows[i * WIDTH + 2]));
    }
    // Dark glass is a smooth plain colour like others
    const to = kind === "glass" ? "trim" : kind;
    if (!groups.has(to)) groups.set(to, []);
    groups.get(to).push(rows);
  }
  if (level === "near") about[name] = { reach: Math.ceil(reach * 10) / 10 };
  for (const [kind, list] of groups) {
    const rows = new Float32Array(list.reduce((sum, { length }) => sum + length, 0));
    let at = 0;
    for (const part of list) { rows.set(part, at); at += part.length; }
    const hasPicture = PICTURES.includes(kind), isNear = level === "near";
    const mesh = shape(rows, { name: `${name}/${level}/${kind}`, hasPicture, isColored: hasPicture, allowed: isNear ? 0.002 : 0.03, isShiny: false, isClear: kind === "fence", isFree: !isNear, scale: SCALE, dark: 0.18 });
    if (mesh) meshes.push(mesh);
  }
}
fs.mkdirSync(TARGET, { recursive: true });
const glb = await makeGlb(meshes, { about });
fs.writeFileSync(`${TARGET}/track.glb`, glb);
const count = (name, level) => meshes.filter((mesh) => mesh.name.startsWith(`${name}/${level}/`)).reduce((sum, { index }) => sum + index.length / 3, 0);
console.log((glb.length / 1e6).toFixed(2), "MB", names.map((name) => `${name} ${count(name, "near")}/${count(name, "far")}`).join(", "));
