// Makes the file with everything that stands in the north, from what models.py modelled.
//
//     node pack.mjs <folder with the raw data> <apps/web/public/drive/wild>

import fs from "node:fs";
import { makeGlb } from "../glb.mjs";
import { WIDTH, shape } from "../pack.mjs";

const [, , RAW, TARGET] = process.argv;
const PICTURES = ["plaster", "stone", "concrete", "bars", "panes", "window"], CLEAR = ["bars", "panes"];
const names = fs.readdirSync(RAW).filter((file) => file.endsWith("-near.json")).map((file) => file.slice(0, -10)), about = {}, meshes = [];
for (const name of names) for (const level of ["near", "far"]) {
  const listing = JSON.parse(fs.readFileSync(`${RAW}/${name}-${level}.json`)), file = fs.readFileSync(`${RAW}/${name}-${level}.bin`), scale = name === "pylon" || name === "pier" ? 80 : 32, isNear = level === "near";
  let reach = 0;
  for (const { kind, start, corners } of listing) {
    const rows = new Float32Array(file.buffer.slice(file.byteOffset + start, file.byteOffset + start + corners * WIDTH * 4)), hasPicture = PICTURES.includes(kind);
    for (let i = 0; i < corners; i++) {
      if (kind !== "window") rows[i * WIDTH + 7] = 1 - rows[i * WIDTH + 7]; // pictures count from the top
      reach = Math.max(reach, Math.hypot(rows[i * WIDTH], rows[i * WIDTH + 1], rows[i * WIDTH + 2]));
    }
    const isCrag = name.startsWith("crag"), allowed = kind === "rock" ? (isCrag ? (isNear ? 0.2 : 0.8) : isNear ? 0.025 : 0.1) : isNear ? 0.003 : 0.03;
    const mesh = shape(rows, { name: `${name}/${level}/${kind}`, hasPicture, isColored: hasPicture && kind !== "window", hasOwnColors: kind === "window", allowed, isShiny: false, isClear: CLEAR.includes(kind), isFree: !isNear && kind !== "window", scale, dark: 0.2, ...(isCrag ? { bend: isNear ? 0.9 : 6 } : {}) });
    if (mesh) meshes.push(mesh);
  }
  if (isNear) about[name] = { reach: Math.ceil(reach * 10) / 10, scale };
}
fs.mkdirSync(TARGET, { recursive: true });
const glb = await makeGlb(meshes, { about });
fs.writeFileSync(`${TARGET}/wild.glb`, glb);
const count = (name, level) => meshes.filter((mesh) => mesh.name.startsWith(`${name}/${level}/`)).reduce((sum, { index }) => sum + index.length / 3, 0);
console.log((glb.length / 1e6).toFixed(2), "MB", names.map((name) => `${name} ${count(name, "near")}/${count(name, "far")}`).join(", "));
