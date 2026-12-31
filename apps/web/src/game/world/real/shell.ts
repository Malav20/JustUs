// Walls, boxes and roofs that carry the photos of the ground and of walls (skins.webp). The villa is
// built from these.

import * as THREE from "three";
import type { Sky } from "../sky";
import { snowy } from "../snow";
import { SURFACES } from "../textures/dress";
import { PHOTO_METRES } from "../textures/sizes";
import { WEAR, WEAR_PLACE } from "../textures/wear";
import { photoUniforms, surfaceUniforms } from "../textures/surfaces";
import type { RealWorld } from "./assets";
import { SKIN } from "./land";
import { realLook } from "./mode";

/** What a face is made of: one of the photos, or paint and glass, which have none. */
export const STUFF = { ...SKIN, paint: 6, glass: 7 } as const;
type Stuff = (typeof STUFF)[keyof typeof STUFF];
/** Metres that each photo covers. Paint and glass have none. */
const SIZES = [...(Object.keys(SKIN) as (keyof typeof SKIN)[]).map((name) => PHOTO_METRES[name]), 1, 1];

type Point = [number, number, number];
const up = new THREE.Vector3(0, 1, 0);

export class Shell {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly tint: number[] = [];
  private readonly rim: number[] = [];
  /** Everything is added relative to this. */
  place = new THREE.Matrix4();

  within(m: THREE.Matrix4, work: () => void) {
    const before = this.place;
    this.place = before.clone().multiply(m);
    work();
    this.place = before;
  }

  /** A flat face, its corners against the clock. eaves: the height at which a roof shades it. */
  face(points: Point[], stuff: Stuff, tint: THREE.Color, eaves = 99, floor = -99) {
    const at = points.map((p) => new THREE.Vector3(...p).applyMatrix4(this.place));
    const n = new THREE.Vector3().subVectors(at[1], at[0]).cross(new THREE.Vector3().subVectors(at[2], at[0])).normalize();
    // Photos stand upright on walls, and run up along roofs
    const right = Math.abs(n.y) > 0.999 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3().crossVectors(up, n).normalize();
    const down = new THREE.Vector3().crossVectors(right, n);
    for (let k = 1; k + 1 < at.length; k++) {
      for (const i of [0, k, k + 1]) {
        this.position.push(at[i].x, at[i].y, at[i].z);
        this.normal.push(n.x, n.y, n.z);
        this.uv.push(at[i].dot(right), at[i].dot(down));
        this.tint.push(tint.r, tint.g, tint.b, stuff);
        this.rim.push(eaves - points[i][1], points[i][1] - floor);
      }
    }
  }

  /** Its middle is at x, y, z. wild moves its corners, for rough stones. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, stuff: Stuff, tint: THREE.Color, wild?: () => number) {
    const c = [-1, 1].flatMap((sy) => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sz]): Point => [
      x + (sx * w) / 2 + (wild?.() ?? 0), y + (sy * h) / 2 + (wild?.() ?? 0), z + (sz * d) / 2 + (wild?.() ?? 0),
    ]));
    for (const [a, b, e, f] of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7], [3, 2, 1, 0]]) this.face([c[a], c[b], c[e], c[f]], stuff, tint);
  }

  /** Something round that stands upright: its radius at every height, from the bottom up. */
  round(profile: [radius: number, y: number][], stuff: Stuff, tint: THREE.Color, sides = 40, eaves = 99, floor = -99) {
    const at = (i: number, k: number) => {
      const turn = (i / sides) * Math.PI * 2, [r, y] = profile[k];
      const [a, b] = [profile[Math.max(0, k - 1)], profile[Math.min(profile.length - 1, k + 1)]];
      const n = new THREE.Vector3(Math.sin(turn), (a[0] - b[0]) / Math.max(0.01, b[1] - a[1]), Math.cos(turn)).normalize();
      return { p: new THREE.Vector3(Math.sin(turn) * r, y, Math.cos(turn) * r).applyMatrix4(this.place), n: n.transformDirection(this.place), u: turn * profile[0][0], y };
    };
    for (let k = 0; k + 1 < profile.length; k++) for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = [at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)];
      for (const { p, n, u, y } of [a, b, c, a, c, d]) {
        this.position.push(p.x, p.y, p.z);
        this.normal.push(n.x, n.y, n.z);
        this.uv.push(u, -y);
        this.tint.push(tint.r, tint.g, tint.b, stuff);
        this.rim.push(eaves - y, y - floor);
      }
    }
  }

  /** Half a pipe from a to b, open below: a roof tile. */
  tile(a: Point, b: Point, radius: number, tint: THREE.Color) {
    const along = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).normalize();
    const side = new THREE.Vector3().crossVectors(along, up).normalize(), top = new THREE.Vector3().crossVectors(side, along);
    const bends = realLook.isLight ? 2 : 4;
    const ring = (from: Point, r: number) => Array.from({ length: bends + 1 }, (_, k): Point => {
      const t = (k / bends) * Math.PI, u = Math.cos(t) * r, v = Math.sin(t) * r;
      return [from[0] + side.x * u + top.x * v, from[1] + side.y * u + top.y * v, from[2] + side.z * u + top.z * v];
    });
    const p = ring(a, radius), q = ring(b, radius * 0.86), dark = tint.clone().multiplyScalar(0.35);
    for (let k = 0; k < bends; k++) this.face([p[k], p[k + 1], q[k + 1], q[k]], STUFF.roof, tint);
    this.face(p, STUFF.plaster, dark);
    if (!realLook.isLight) this.face([...p].reverse(), STUFF.plaster, dark);
  }

  finish(material: THREE.Material): THREE.Mesh {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    shape.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    shape.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    shape.setAttribute("tint", new THREE.Float32BufferAttribute(this.tint, 4));
    shape.setAttribute("rim", new THREE.Float32BufferAttribute(this.rim, 2));
    const mesh = new THREE.Mesh(shape, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

export function shellMaterial(sky: Sky, real: RealWorld): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surfaceUniforms, photoUniforms, real.skins, { uSnow: sky.uniforms.uSnow, uDark: sky.uniforms.uDark });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 tint;\nattribute vec2 rim;\nvarying vec2 vOn, vRim;\nvarying vec4 vTint;\nvarying vec3 vSpot;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvOn = uv;\nvRim = rim;\nvTint = tint;\nvSpot = position;");
    shader.fragmentShader = snowy(shader.fragmentShader)
      .replace("#include <common>", /* glsl */ `#include <common>
        ${SURFACES}
        ${WEAR}
        uniform highp sampler2DArray uSkins, uBumps;
        uniform highp sampler2DArray uGrainBake, uWearBake;
        uniform bool uHasBake;
        uniform float uDark;
        varying vec2 vOn, vRim;
        varying vec4 vTint;
        varying vec3 vSpot;
        const float SKIN_SIZE[8] = float[8](${SIZES.map((v) => v.toFixed(2)).join(", ")});`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        int stuff = int(vTint.a + 0.5);
        vec2 on = vOn / SKIN_SIZE[stuff], strokes = vec2(0.0);
        vec4 photo = vec4(1.0), bump = vec4(0.5); // with how rough it is, and what is hollow (0) or stands out (1)
        if (stuff < 6) {
          photo = texture(uSkins, vec3(on, float(stuff)));
          bump = texture(uBumps, vec3(on, float(stuff)));
        }
        bool isGlass = stuff == ${STUFF.glass};
        diffuseColor.rgb = photo.rgb * vTint.rgb * (1.0 - 0.45 * smoothstep(0.42, 0.05, bump.a));
        if (stuff == 6) {
          // Fine grain and patches of sun-bleached paint on shutters and doors.
          float fibre = texture(uSkins, vec3(vOn * vec2(2.3, 0.18), 4.0)).g;
          float wear = texture(uSkins, vec3(vOn * 0.42, 0.0)).r;
          diffuseColor.rgb *= 0.63 + 0.45 * fibre + 0.52 * wear;
          diffuseColor.rgb += vec3(0.052, 0.037, 0.022) * smoothstep(0.38, 0.68, wear);
          photo.a = 0.5 + 0.35 * wear + 0.2 * (1.0 - fibre);
        }
        // Rain has dried on the panes, and somebody has leaned a nose against them
        if (isGlass) photo.a = 0.05 + 0.34 * smoothstep(0.52, 0.9, texture(uSkins, vec3(vOn * vec2(0.8, 0.3), ${STUFF.plaster}.0)).g);
        if (uHasBake && (stuff == ${STUFF.plaster} || stuff == ${STUFF.cliff})) {
          // The marks of trowel and chisel
          vec3 at = vec3(vOn, stuff == ${STUFF.plaster} ? 2.0 : 3.0), relief = texture(uGrainBake, at).rgb;
          strokes = (relief.rg * 2.0 - 1.0) * 1.6;
          diffuseColor.rgb *= (0.7 + 0.55 * texture(uWearBake, at).r) * (1.0 - 2.0 * (1.0 - relief.b));
        }
        if (stuff == ${STUFF.plaster}) {
          // Rain runs down under the roof and splashes up from the ground, and both leave marks
          float streaks = texture(uSkins, vec3(vOn.x * 0.9, vOn.y * 0.07, ${STUFF.plaster}.0)).g;
          float stain = smoothstep(0.75, 0.0, vRim.y + (bump.b - 0.5) * 0.7) * 0.5 + smoothstep(1.7, 0.1, vRim.x + (streaks - 0.5) * 2.2) * 0.3;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.57, 0.47), stain);
          diffuseColor.rgb *= 1.0 - 0.4 * smoothstep(0.85, 0.0, vRim.x);
        }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = photo.a;")
      .replace("#include <normal_fragment_begin>", /* glsl */ `#include <normal_fragment_begin>
        if (stuff < 6) {
          vec2 lean = bump.xy * 2.0 - 1.0 + strokes;
          normal = normalize(normal + alongSurface(-vViewPosition, normal, vOn) * (lean * vec2(1.0, -1.0) * (stuff == ${STUFF.plaster} ? 0.6 : 1.1)));
        }
        if (!isGlass) weatherSurface(diffuseColor.rgb, roughnessFactor, ${WEAR_PLACE}, bump.a, 0.0, stuff == ${STUFF.plaster} ? 0.45 : stuff == 6 ? 0.3 : 0.8);`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
        if (isGlass) {
          // Panes show the sky by day, and a lit room at night
          vec3 look = normalize(-vViewPosition) * mat3(viewMatrix), out1 = normalize(vNormal) * mat3(viewMatrix);
          float edge = pow(1.0 - max(0.0, dot(-look, out1)), 3.0);
          totalEmissiveRadiance += airSkySoft(normalize(reflect(look, out1) + vec3(0.0, 0.12, 0.0)), 2.0) * (0.1 + 0.6 * edge) / 2.3;
          totalEmissiveRadiance += vec3(1.0, 0.56, 0.22) * smoothstep(0.35, 0.95, uDark) * (0.45 + 0.3 * landLight(vSpot));
        }`)
      .replace("void main() {", "float landLight(vec3 p) { return fract(sin(dot(floor(p / 2.3), vec3(12.9, 78.2, 37.7))) * 43758.5); }\nvoid main() {");
  };
  return material;
}
