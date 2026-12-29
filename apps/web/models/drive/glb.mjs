// Writes a small .glb file: only shapes, with everything rounded and packed by meshoptimizer. The game
// gives them their looks.

import { MeshoptEncoder } from "meshoptimizer/encoder";

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const KINDS = { 1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4" };

/**
 * meshes: [{ name, index: Uint32Array, scale, attributes: { POSITION: { array, size, type, normalized, stride }, … } }]
 * extras goes along as it is. stride is the bytes from one vertex to the next, a multiple of four.
 */
export async function makeGlb(meshes, extras) {
  await MeshoptEncoder.ready;
  const gltf = {
    asset: { version: "2.0", generator: "JustUS car-pack" }, scene: 0, scenes: [{ nodes: meshes.map((_, i) => i), extras }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [],
    extensionsUsed: ["EXT_meshopt_compression", "KHR_mesh_quantization"], extensionsRequired: ["EXT_meshopt_compression", "KHR_mesh_quantization"],
  };
  const chunks = [];
  let packed = 0, plain = 0;
  const add = (bytes, count, stride, mode, target) => {
    const small = MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, mode);
    gltf.bufferViews.push({
      buffer: 1, byteOffset: plain, byteLength: count * stride, ...(mode === "ATTRIBUTES" ? { byteStride: stride } : {}), target,
      extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: packed, byteLength: small.length, byteStride: stride, mode, count } },
    });
    const padded = new Uint8Array((small.length + 3) & ~3);
    padded.set(small);
    chunks.push(padded);
    packed += padded.length;
    plain += (count * stride + 3) & ~3;
    return gltf.bufferViews.length - 1;
  };
  for (const { name, index, scale, attributes } of meshes) {
    const primitive = { attributes: {}, mode: 4 };
    const count = attributes.POSITION.array.length / attributes.POSITION.size;
    for (const [key, { array, size, type, normalized, stride }] of Object.entries(attributes)) {
      const Type = TYPES[type], each = stride / Type.BYTES_PER_ELEMENT, spread = new Type(count * each);
      for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) spread[i * each + k] = array[i * size + k];
      const accessor = { bufferView: add(new Uint8Array(spread.buffer), count, stride, "ATTRIBUTES", 34962), componentType: type, count, type: KINDS[size], ...(normalized ? { normalized: true } : {}) };
      if (key === "POSITION") {
        accessor.min = [0, 1, 2].map((k) => { let low = Infinity; for (let i = k; i < array.length; i += 3) low = Math.min(low, array[i]); return low; });
        accessor.max = [0, 1, 2].map((k) => { let high = -Infinity; for (let i = k; i < array.length; i += 3) high = Math.max(high, array[i]); return high; });
      }
      primitive.attributes[key] = gltf.accessors.push(accessor) - 1;
    }
    const isShort = count < 65536, numbers = isShort ? new Uint16Array(index) : index;
    primitive.indices = gltf.accessors.push({ bufferView: add(new Uint8Array(numbers.buffer, numbers.byteOffset, numbers.byteLength), index.length, isShort ? 2 : 4, "TRIANGLES", 34963), componentType: isShort ? 5123 : 5125, count: index.length, type: "SCALAR" }) - 1;
    gltf.nodes.push({ name, mesh: gltf.meshes.push({ name, primitives: [primitive] }) - 1, scale: [scale, scale, scale] });
  }
  gltf.buffers = [{ byteLength: packed }, { byteLength: plain, extensions: { EXT_meshopt_compression: { fallback: true } } }];
  let json = Buffer.from(JSON.stringify(gltf));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const head = Buffer.alloc(20), mid = Buffer.alloc(8), body = Buffer.concat(chunks);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + body.length, 8);
  head.writeUInt32LE(json.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  mid.writeUInt32LE(body.length, 0); mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, json, mid, body]);
}
