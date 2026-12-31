// Makes the file with the houses and street things of the city.
//
//     node pack.mjs sizes <folder for raw data>     before Blender: the sizes from rules/buildings.ts
//     node pack.mjs pack <folder with the raw data> <apps/web/public/drive/city>

import fs from "node:fs";

const [, , step, RAW, TARGET] = process.argv;
const { BUILDINGS } = await import("../../../src/drive/rules/buildings.ts");
if (step === "sizes") {
  fs.mkdirSync(RAW, { recursive: true });
  fs.writeFileSync(`${RAW}/sizes.json`, JSON.stringify(BUILDINGS));
} else {
  const { makeGlb } = await import("../glb.mjs"), { WIDTH, shape } = await import("../pack.mjs");
  // Windows keep their colours, which are numbers for the shader
  const PICTURES = ["plaster", "brick", "stone", "concrete", "shops", "posters", "awning", "bars", "panes", "lights", "window"], CLEAR = ["bars", "panes"];
  const names = [...new Set(fs.readdirSync(RAW).filter((file) => file.endsWith("-near.json")).map((file) => file.slice(0, -10)))];
  const about = {}, meshes = [];
  for (const name of names) for (const level of ["near", "far"]) {
    const listing = JSON.parse(fs.readFileSync(`${RAW}/${name}-${level}.json`)), file = fs.readFileSync(`${RAW}/${name}-${level}.bin`), isHouse = !!BUILDINGS[name], scale = isHouse ? 170 : 24;
    let reach = 0;
    for (const { kind, start, corners } of listing) {
      const rows = new Float32Array(file.buffer.slice(file.byteOffset + start, file.byteOffset + start + corners * WIDTH * 4)), hasPicture = PICTURES.includes(kind), isNear = level === "near";
      for (let i = 0; i < corners; i++) {
        if (kind !== "window") rows[i * WIDTH + 7] = 1 - rows[i * WIDTH + 7]; // pictures count from the top
        reach = Math.max(reach, Math.hypot(rows[i * WIDTH], rows[i * WIDTH + 1], rows[i * WIDTH + 2]));
      }
      const mesh = shape(rows, { name: `${name}/${level}/${kind}`, hasPicture, isColored: hasPicture && kind !== "window", hasOwnColors: kind === "window", allowed: isNear ? (isHouse ? 0.004 : 0.002) : 0.03, isShiny: false, isClear: CLEAR.includes(kind), isFree: !isNear && kind !== "window", scale, dark: 0.2 });
      if (mesh) meshes.push(mesh);
    }
    if (level === "near") about[name] = { reach: Math.ceil(reach * 10) / 10, scale };
  }
  fs.mkdirSync(TARGET, { recursive: true });
  const glb = await makeGlb(meshes, { about });
  fs.writeFileSync(`${TARGET}/city.glb`, glb);
  const count = (name, level) => meshes.filter((mesh) => mesh.name.startsWith(`${name}/${level}/`)).reduce((sum, { index }) => sum + index.length / 3, 0);
  console.log((glb.length / 1e6).toFixed(2), "MB", names.map((name) => `${name} ${count(name, "near")}/${count(name, "far")}`).join(", "));
}
