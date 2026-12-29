// Grass near the eye. The same tufts move along with you: each stands at a fixed place, and jumps to the
// other side of the field when you leave it behind. The graphics card does all of that by itself.

import * as THREE from "three";
import type { Ground } from "../rules/ground.ts";
import { dice } from "../rules/forest.ts";
import { trenchAt } from "../rules/tunnel.ts";
import { LAND_LIGHT, addLandLight, type LandLight } from "./land-light";
import { FIELD, NOISE } from "./ground-look";

/** One field of tufts around the eye. reach: metres. per: how many on a square metre. */
interface Field { reach: number; from: number; per: number; cards: number; wide: number }
export type GrassQuality = Field[];

const STEP = 4; // metres between the heights of the land, as in shapes.ts
const HIGHEST = 0.5; // metres, what white means in the picture

export class Grass {
  readonly group = new THREE.Group();
  private readonly things: { dispose(): void }[] = [];
  private readonly time = { value: 0 };

  constructor(ground: Ground, light: LandLight, fields: GrassQuality) {
    const { fine } = ground.place.lands[0], nx = Math.round((fine.x[1] - fine.x[0]) / STEP) + 1, nz = Math.round((fine.z[1] - fine.z[0]) / STEP) + 1;
    // Red: how high. Green: 1 where the land is dug out behind the mouth of a tunnel, so that no grass hangs in the air there
    const heights = new Float32Array(nx * nz * 2);
    for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) {
      const x = fine.x[0] + j * STEP, z = fine.z[0] + i * STEP;
      heights[(i * nx + j) * 2] = ground.heightAt(x, z);
      if (!ground.tunnels.some((tunnel) => trenchAt(tunnel, x, z) !== null)) continue;
      // The four squares that this corner belongs to
      for (const [up, left] of [[0, 0], [0, 1], [1, 0], [1, 1]]) if (i >= up && j >= left) heights[((i - up) * nx + j - left) * 2 + 1] = 1;
    }
    const high = new THREE.DataTexture(heights, nx, nz, THREE.RGFormat, THREE.FloatType);
    high.needsUpdate = true;
    this.things.push(high);
    const { grass, tufts, woods } = light.pictures;

    for (const { reach, from, per, cards, wide } of fields) {
      const tile = reach * 2, count = Math.round(tile * tile * per), roll = dice(reach);
      const shape = new THREE.InstancedBufferGeometry(), position: number[] = [], index: number[] = [];
      for (let c = 0; c < cards; c++) {
        const turn = (c / cards) * Math.PI, n = position.length / 3;
        // x and z: along the card. y: how far up
        for (const [s, t] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) position.push(Math.cos(turn) * s, t, Math.sin(turn) * s);
        index.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      shape.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
      shape.setAttribute("normal", new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      shape.setAttribute("side", new THREE.Float32BufferAttribute(Array.from({ length: cards * 4 }, (_, i) => [0, 1, 1, 0][i % 4]), 1));
      shape.setIndex(index);
      shape.setAttribute("own", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, roll), 4));
      shape.instanceCount = count;
      const look = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, alphaTest: 0.5 });
      look.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { uTime: this.time, uHigh: { value: high }, uGrass: { value: grass }, uTufts: { value: tufts }, uWoods: { value: woods }, uMore: { value: light.pictures.more } });
        shader.vertexShader = `attribute vec4 own;\nattribute float side;\nuniform float uTime;\nuniform sampler2D uHigh, uGrass, uMore;\nvarying vec3 vSpot, vGround;\nvarying vec2 vAt;\n${NOISE}\n${FIELD}\n${shader.vertexShader}`
          .replace("#include <beginnormal_vertex>", /* glsl */ `
            vec2 stand = own.xy * ${tile.toFixed(1)};
            stand += ${tile.toFixed(1)} * floor((cameraPosition.xz - stand) / ${tile.toFixed(1)} + 0.5);
            vec2 cell = (stand - vec2(${fine.x[0].toFixed(1)}, ${fine.z[0].toFixed(1)})) / ${STEP.toFixed(1)}, part = fract(cell);
            ivec2 c = ivec2(floor(cell));
            float h00 = texelFetch(uHigh, c, 0).r, h10 = texelFetch(uHigh, c + ivec2(1, 0), 0).r, h01 = texelFetch(uHigh, c + ivec2(0, 1), 0).r, h11 = texelFetch(uHigh, c + ivec2(1), 0).r;
            float land = mix(mix(h00, h10, part.x), mix(h01, h11, part.x), part.y);
            vec3 objectNormal = normalize(vec3((h00 - h10 + h01 - h11) / ${(STEP * 2).toFixed(1)}, 1.0, (h00 - h01 + h10 - h11) / ${(STEP * 2).toFixed(1)}));`)
          .replace("#include <begin_vertex>", /* glsl */ `
            vec2 field = vec2(cell.x * ${STEP.toFixed(1)} / ${(fine.x[1] - fine.x[0]).toFixed(1)}, 1.0 - cell.y * ${STEP.toFixed(1)} / ${(fine.z[1] - fine.z[0]).toFixed(1)});
            float isInside = step(0.0, min(min(field.x, field.y), min(1.0 - field.x, 1.0 - field.y)));
            vec2 spot = vec2(stand.x, -stand.y);
            vec2 more = textureLod(uMore, (spot - vec2(${light.x.toFixed(1)}, ${(-light.z).toFixed(1)})) / ${(light.reach * 2).toFixed(1)} + 0.5, 0.0).rg;
            float mown = textureLod(uGrass, field, 0.0).r * isInside * (1.0 - texelFetch(uHigh, c, 0).g);
            float away = distance(cameraPosition, vec3(stand.x, land, stand.y));
            float grow = (1.0 - smoothstep(${(reach * 0.7).toFixed(1)}, ${reach.toFixed(1)}, away)) * ${from > 0 ? `smoothstep(${(from * 0.6).toFixed(1)}, ${from.toFixed(1)}, away)` : "1.0"};
            float tall = mown * ${HIGHEST.toFixed(2)} * (0.55 + 0.9 * softNoise(spot * 0.23)) * (0.75 + 0.5 * own.w);
            // Hardly any grass under trees
            tall *= step(own.w, 1.08 - more.g * 0.95) * grow * step(${from > 0 ? "0.2" : "0.05"}, mown);
            float width = ${wide.toFixed(2)} * (0.8 + 0.5 * own.z) * min(1.0, 0.55 + tall * 2.2) * smoothstep(0.0, 0.03, tall);
            float turn = own.z * 6.2831853, c0 = cos(turn), s0 = sin(turn);
            vec3 transformed = vec3(stand.x, land - 0.012, stand.y) + vec3(position.x * c0 - position.z * s0, 0.0, position.x * s0 + position.z * c0) * width;
            transformed.y += position.y * tall;
            float wind = sin(uTime * 1.7 + stand.x * 0.35 + stand.y * 0.22) + 0.5 * sin(uTime * 3.3 + stand.x * 0.9);
            transformed.xz += position.y * tall * (vec2(0.13, 0.08) * wind + (own.xw - 0.5) * 0.7);
            // Ears only in long grass
            float kind = floor(own.w * 2.0) + (tall > 0.22 && fract(own.z * 7.0) > 0.62 ? 2.0 : 0.0);
            vAt = vec2((min(kind, 3.0) + 0.02 + side * 0.96) / 4.0, position.y);
            vSpot = transformed;
            vGround = field0(spot, vec3(0.0771, 0.1108, 0.0318)) * mix(0.95, 1.22, position.y) * (0.9 + 0.2 * fract(own.w * 13.0));`)
          .replace("#include <project_vertex>", "vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);\ngl_Position = projectionMatrix * mvPosition;")
          .replace("#include <worldpos_vertex>", "vec4 worldPosition = vec4(transformed, 1.0);");
        shader.fragmentShader = `uniform sampler2D uTufts;\nvarying vec3 vSpot, vGround;\nvarying vec2 vAt;\n${LAND_LIGHT}\n${shader.fragmentShader}`
          .replace("#include <map_fragment>", /* glsl */ `
            vec4 blade = texture2D(uTufts, vAt);
            // Smaller copies of the picture get thinner; this keeps the grass as dense far away
            vec2 step0 = fwidth(vAt * vec2(2048.0, 512.0));
            blade.a *= 1.0 + 0.28 * max(0.0, log2(max(step0.x, step0.y)));
            diffuseColor = vec4(vGround * mix(vec3(1.0), blade.rgb / vec3(0.0896, 0.1323, 0.0306), 0.42), blade.a);`)
          .replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0"));
        addLandLight(shader, light, THREE.ShaderChunk.lights_fragment_begin, 0.12);
      };
      look.customProgramCacheKey = () => `grass ${reach} ${from} ${wide}`;
      const mesh = new THREE.Mesh(shape, look);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      this.things.push(shape, look);
    }
  }

  update(dt: number) { this.time.value += dt; }

  dispose() {
    this.group.removeFromParent();
    this.things.forEach((thing) => thing.dispose());
  }
}
