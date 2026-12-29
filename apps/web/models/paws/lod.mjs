// Fewer triangles over the same points, for an animal that is further away.
// node lod.mjs positions.f32 texture.f32 triangles.u32 out-prefix 10000 3000
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptSimplifier } from "meshoptimizer";

const [points, maps_, triangles, out, ...goals] = process.argv.slice(2);
const read = (path) => { const b = readFileSync(path); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
await MeshoptSimplifier.ready;
const positions = new Float32Array(read(points)), maps = new Float32Array(read(maps_)), index = new Uint32Array(read(triangles));
goals.map(Number).forEach((goal, i) => {
  // Permissive: merges across the seams of the texture too, which would otherwise keep over half of the triangles
  const [less, off] = MeshoptSimplifier.simplifyWithAttributes(index, positions, 3, maps, 2, [0.5, 0.5], null, goal * 3, 0.1, ["Permissive"]);
  writeFileSync(`${out}${i + 1}.u32`, new Uint8Array(less.buffer, less.byteOffset, less.byteLength));
  console.log(goal, "->", less.length / 3, "error", off.toFixed(4));
});
