// Makes the car files of the game from what car.py took apart, in three levels of detail.
//
//     node car-pack.mjs <folder with the raw cars> <apps/web/public/drive/cars> porsche bmw
//
// "trim" is everything with one plain colour: the colour stands in the corners, and in place of a
// position in a picture each corner has how rough and how metallic it is. So all of it is drawn at once.

import fs from "node:fs";
import { makeGlb } from "./glb.mjs";
import { WIDTH, shape } from "./pack.mjs";

const [, , SOURCE, TARGET, ...CARS] = process.argv;
const SCALE = 3; // metres that the largest whole number stands for

// Metres that a surface may move, for the outside, the cabin and the wheels
const LEVELS = {
  pc: { body: 0.0003, cabin: 0.0006, wheel: 0.0003, pictures: true },
  tablet: { body: 0.0016, cabin: 0.004, wheel: 0.0014, pictures: false },
  phone: { body: 0.004, cabin: 0.009, wheel: 0.0035, pictures: false },
};
// Pictures that say something stay everywhere
const ALWAYS = ["tail", "roundel", "plate", "map", "dials", "signs1", "signs2", "signs3"];
// Where the driver's eyes are
const EYES = { porsche: { x: 0.34, y: 1.09, z: -0.38 }, bmw: { x: 0.386, y: 1.17, z: -0.36 } };
const SHINY = ["paint", "glass", "lens"];

function part(rows, { kind, place, level, hasPicture, isColored }) {
  if (kind === "plate") level = "pc"; // with fewer corners, its writing is pulled out of shape
  const isWheel = /^(turn|still)/.test(place), isInside = /cabin|steering/.test(place), isShiny = SHINY.includes(kind);
  return shape(rows, {
    name: `${place}/${kind}`, hasPicture, isColored: isColored || kind === "paint", isShiny, isClear: kind === "glass" || kind === "lens", isFree: level !== "pc", scale: SCALE,
    allowed: LEVELS[level][isWheel ? "wheel" : isInside ? "cabin" : "body"] * (isShiny ? 0.6 : 1), dark: isWheel ? 0.5 : isInside ? 0.42 : 0.2,
  });
}

for (const car of CARS) {
  const info = JSON.parse(fs.readFileSync(`${SOURCE}/${car}.json`)), file = fs.readFileSync(`${SOURCE}/${car}.bin`);
  const parts = info.parts.map(({ place, kind, start, corners }) => ({ place, kind, rows: new Float32Array(file.buffer.slice(file.byteOffset + start, file.byteOffset + start + corners * WIDTH * 4)) }));
  const join = (list) => { const all = new Float32Array(list.reduce((sum, { rows }) => sum + rows.length, 0)); let at = 0; for (const { rows } of list) { all.set(rows, at); at += rows.length; } return all; };
  fs.mkdirSync(`${TARGET}/${car}`, { recursive: true });
  for (const level of Object.keys(LEVELS)) {
    const groups = new Map();
    for (const part of parts) {
      const hasPicture = part.kind in info.pictures && (LEVELS[level].pictures || ALWAYS.includes(part.kind));
      let kind = part.kind, { rows } = part;
      if (kind in info.pictures && !hasPicture) {
        // The picture becomes its average colour
        kind = "trim";
        rows = rows.slice();
        const count = rows.length / WIDTH;
        for (let k = 8; k < 11; k++) { let sum = 0; for (let i = 0; i < count; i++) sum += rows[i * WIDTH + k]; for (let i = 0; i < count; i++) rows[i * WIDTH + k] = sum / count; }
      }
      const key = `${part.place}/${kind}`;
      if (!groups.has(key)) groups.set(key, { place: part.place, kind, hasPicture, isColored: hasPicture && !!info.pictures[kind].color && !(car === "porsche" && kind === "carbon"), list: [] });
      groups.get(key).list.push({ rows });
    }
    const meshes = [...groups.values()].map(({ list, ...rest }) => part(join(list), { ...rest, level })).filter(Boolean);
    const glb = await makeGlb(meshes, { hubs: info.hubs, radius: info.radius, steering: info.steering, eyes: EYES[car] });
    fs.writeFileSync(`${TARGET}/${car}/${level}.glb`, glb);
    const of = (test) => Math.round(meshes.filter(({ name }) => test.test(name)).reduce((sum, { name, index }) => sum + (index.length / 3) * (/^(turn|still)/.test(name) ? 2 : 1), 0));
    console.log(car, level, (glb.length / 1e6).toFixed(2), "MB; triangles all", of(/./), "paint", of(/paint/), "body trim", of(/^body\/trim/), "cabin", of(/^(cabin|steering)/), "wheels", of(/^(turn|still)/), "parts", meshes.length);
  }
}
