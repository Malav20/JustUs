// Who lives on the reef: schools of fish, a turtle, and jellyfish that glow at night.

import * as THREE from "three";
import { randomFrom } from "../../rules/random";
import { REEF_PLACES } from "../../rules/reef";
import { groundHeight } from "../../rules/terrain";
import type { Moment } from "../island";
import type { Sky } from "../sky";
import { merge, reefMaterial, tint } from "./material";

const { coral, kelp, wreck, arch, deep } = REEF_PLACES;

interface School {
  x: number;
  z: number;
  /** How far their round takes them, and how high above the ground. */
  round: number;
  up: number;
  count: number;
  size: number;
  colors: string[];
  glows?: boolean;
}

const SCHOOLS: School[] = [
  { ...coral, round: 9, up: 2, count: 30, size: 0.5, colors: ["#ff8a2e", "#ff9c4a"] },
  { x: coral.x + 10, z: coral.z - 6, round: 7, up: 1.4, count: 22, size: 0.42, colors: ["#ffd84a", "#fff08a"] },
  { x: coral.x - 9, z: coral.z + 3, round: 8, up: 2.6, count: 24, size: 0.55, colors: ["#4fa8ff", "#7fd0ff"] },
  { ...wreck, round: 11, up: 6, count: 34, size: 0.55, colors: ["#c9d8e4", "#e8f0f6"] },
  { ...kelp, round: 9, up: 3.6, count: 26, size: 0.5, colors: ["#8fe0a0", "#c8f0b0"] },
  { ...arch, round: 7, up: 3, count: 20, size: 0.48, colors: ["#f06ab4", "#ff9ad0"] },
  { ...deep, round: 8, up: 4, count: 24, size: 0.42, colors: ["#7ffce8", "#9fd0ff"], glows: true },
];

function fishShape(): THREE.BufferGeometry {
  const body = new THREE.OctahedronGeometry(0.5, 1).scale(0.2, 0.42, 0.74);
  const tail = new THREE.BufferGeometry();
  tail.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.32, 0, 0.26, -0.66, 0, -0.26, -0.66, 0, 0.18, 0.05, 0, 0.34, -0.16, 0, 0.12, -0.24], 3));
  const shape = merge([tint(body, "#e8e8e8", "#ffffff"), tint(tail, "#c9c9c9", "#c9c9c9"), ...[-1, 1].map((s) => tint(new THREE.OctahedronGeometry(0.045, 0).translate(s * 0.075, 0.05, 0.24), "#14181f", "#14181f"))]);
  // The tail wags, the nose hardly does
  const position = shape.getAttribute("position"), sway = shape.getAttribute("sway");
  for (let i = 0; i < position.count; i++) sway.setX(i, 0.1 * Math.max(0, 0.35 - position.getZ(i)) ** 1.5);
  return shape;
}

function jellyShape(): THREE.BufferGeometry {
  const bell = new THREE.SphereGeometry(0.5, 16, 7, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const points: number[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, r = i % 3 ? 0.34 : 0.12, long = i % 3 ? 1.1 : 1.6;
    for (let k = 0; k < 5; k++) {
      const spot = (t: number, s: number) => [Math.cos(a) * r + s * 0.035 * (1 - t) * Math.sin(a), 0.02 - t * long, Math.sin(a) * r - s * 0.035 * (1 - t) * Math.cos(a)];
      const [t, u] = [k / 5, (k + 1) / 5];
      points.push(...spot(t, -1), ...spot(t, 1), ...spot(u, 1), ...spot(t, -1), ...spot(u, 1), ...spot(u, -1));
    }
  }
  const strings = new THREE.BufferGeometry();
  strings.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  strings.computeVertexNormals();
  return merge([tint(bell, "#ffffff", "#ffffff"), tint(strings, "#ffffff", "#ffffff")]);
}

function jellyMaterial({ uniforms }: Sky): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: uniforms.uTime, uDark: uniforms.uDark, uDeep: uniforms.uDeep },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalOut, vView, vHue;
      varying float vDown, vFar;
      void main() {
        float own = instanceMatrix[3].x + instanceMatrix[3].z;
        float beat = sin(uTime * 1.7 + own);
        vec3 p = position;
        // The bell opens and closes, and the strings trail behind
        p.xz *= 1.0 + 0.16 * beat * smoothstep(0.45, -0.1, p.y);
        p.y *= 1.0 - 0.1 * beat;
        p.xz += vec2(0.8, 0.6) * sin(uTime * 1.2 + own + p.y * 3.0) * 0.12 * max(0.0, -p.y);
        vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vNormalOut = normalize(mat3(instanceMatrix) * normal);
        vView = normalize(cameraPosition - world.xyz);
        vHue = instanceColor;
        vDown = max(0.0, -position.y);
        vFar = distance(cameraPosition, world.xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDark;
      varying vec3 vNormalOut, vView, vHue;
      varying float vDown, vFar;
      void main() {
        float rim = 1.0 - abs(dot(normalize(vNormalOut), vView));
        float strong = (0.16 + 0.75 * pow(rim, 2.0)) * mix(0.55, 1.5, uDark) * exp(-vFar * 0.055) * (1.0 - 0.45 * vDown);
        gl_FragColor = vec4(vHue * strong, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

interface Fish {
  school: School;
  turn: number;
  wide: number;
  lift: number;
  pace: number;
  x: number;
  y: number;
  z: number;
  heading: number;
}

export function makeCreatures(sky: Sky): { group: THREE.Group; update(moment: Moment): void; dispose(): void } {
  const group = new THREE.Group();
  const random = randomFrom(311);
  const spot = new THREE.Object3D();
  spot.rotation.order = "YXZ";
  const shape = fishShape();
  const materials = [reefMaterial(sky, { wags: true }), reefMaterial(sky, { wags: true, glow: 1.6 })];
  const color = new THREE.Color();
  const makeSchools = (glows: boolean) => {
    const fish: Fish[] = SCHOOLS.filter((school) => Boolean(school.glows) === glows).flatMap((school) => Array.from({ length: school.count }, () => ({
      school, turn: random() * Math.PI * 2, wide: 0.55 + random() * 0.6, lift: (random() - 0.5) * 2.2, pace: 0.85 + random() * 0.3, x: school.x, y: -8, z: school.z, heading: 0,
    })));
    const mesh = new THREE.InstancedMesh(shape, materials[glows ? 1 : 0], fish.length);
    fish.forEach(({ school }, i) => mesh.setColorAt(i, color.set(school.colors[i % school.colors.length])));
    mesh.frustumCulled = false;
    group.add(mesh);
    return { fish, mesh };
  };
  const schools = [makeSchools(false), makeSchools(true)];

  // The turtle: a shell with four paddles
  const turtleMaterial = reefMaterial(sky);
  const ball = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, low: string, high: string) => tint(new THREE.IcosahedronGeometry(r, 2).scale(sx, sy, sz).translate(x, y, z), low, high);
  const plates = Array.from({ length: 7 }, (_, i) => ball(0.25, 1, 0.3, 1, i ? Math.cos(i * 1.05) * 0.42 : 0, i ? 0.29 : 0.38, i ? Math.sin(i * 1.05) * 0.5 : 0, "#8a7a3c", "#c9b45a"));
  const body = new THREE.Mesh(merge([ball(0.8, 1, 0.48, 1.2, 0, 0, 0, "#d9cfa0", "#5f7a3c"), ...plates, ball(0.24, 0.9, 0.85, 1.25, 0, 0.06, 1.12, "#a8b878", "#7f9a58"), ball(0.13, 0.7, 0.6, 1.4, 0, -0.04, -1, "#8fa468", "#7f9a58"), ...[-1, 1].map((s) => ball(0.04, 1, 1, 1, s * 0.17, 0.13, 1.26, "#14181f", "#14181f"))]), turtleMaterial);
  const turtle = new THREE.Group();
  turtle.rotation.order = "YXZ";
  turtle.add(body);
  const paddleShape = tint(new THREE.IcosahedronGeometry(0.5, 1).scale(1.15, 0.12, 0.42).translate(0.55, 0, 0), "#8fa468", "#7f9a58");
  const paddles = ([[1, 0.62, 1], [-1, 0.62, 1], [1, -0.7, 0.62], [-1, -0.7, 0.62]] as const).map(([side, z, size]) => {
    const paddle = new THREE.Mesh(paddleShape, turtleMaterial);
    paddle.position.set(side * 0.55, -0.02, z);
    paddle.scale.set(side * size, size, size);
    turtle.add(paddle);
    return { paddle, side, isFront: z > 0 };
  });
  group.add(turtle);

  const homes = [deep, deep, deep, kelp, wreck, { x: 48, z: 206 }, { x: -58, z: 236 }, { x: 56, z: 296 }];
  const jellies = Array.from({ length: 20 }, (_, i) => {
    const home = homes[i % homes.length];
    const [a, r] = [random() * Math.PI * 2, 3 + random() * 10];
    const [x, z] = [home.x + Math.cos(a) * r, home.z + Math.sin(a) * r];
    return { x, z, y: Math.max(groundHeight(x, z) + 2.4, -13 + random() * 8.5), size: 0.6 + random() * 0.9, own: random() * 9 };
  });
  const jellyMesh = new THREE.InstancedMesh(jellyShape(), jellyMaterial(sky), jellies.length);
  jellies.forEach((_, i) => jellyMesh.setColorAt(i, color.set(["#ff9ae0", "#8fc4ff", "#c09aff", "#8ff0ff"][i % 4])));
  jellyMesh.frustumCulled = false;
  jellyMesh.renderOrder = 3;
  group.add(jellyMesh);

  const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return {
    group,
    update({ dt, seconds, focus }) {
      for (const { fish, mesh } of schools) {
        fish.forEach((one, i) => {
          const { school } = one;
          // The whole school wanders, and each fish has a place in it
          const t = seconds * (0.16 + school.round * 0.004) + school.x;
          const angle = t + one.turn * 0.32, r = school.round * (0.75 + 0.25 * Math.sin(t * 0.7 + 2)) * one.wide;
          let x = school.x + Math.cos(angle) * r + Math.sin(seconds * 0.7 * one.pace + one.turn * 3) * 0.7;
          let z = school.z + Math.sin(angle) * r * 0.85 + Math.cos(seconds * 0.6 * one.pace + one.turn * 5) * 0.7;
          let y = Math.min(-1.1, groundHeight(x, z) + school.up + one.lift + Math.sin(seconds * 0.5 + one.turn * 2) * 0.4);
          y = Math.max(y, groundHeight(x, z) + 0.5);
          // They part in front of whoever comes along
          const [dx, dy, dz] = [x - focus.x, y - focus.y - 0.4, z - focus.z];
          const gap = Math.hypot(dx, dy, dz) || 1;
          if (gap < 3.6) {
            const push = (3.6 - gap) * 0.95;
            [x, y, z] = [x + (dx / gap) * push, y + (dy / gap) * push * 0.6, z + (dz / gap) * push];
          }
          const ease = 1 - Math.exp(-(gap < 3.6 ? 5.5 : 2.6) * Math.max(dt, 0.001));
          const [px, pz] = [one.x, one.z];
          one.x += (x - one.x) * ease;
          one.y += (y - one.y) * ease;
          one.z += (z - one.z) * ease;
          const [vx, vz] = [one.x - px, one.z - pz];
          if (Math.hypot(vx, vz) > 1e-4) one.heading += turnTo(one.heading, Math.atan2(vx, vz)) * (1 - Math.exp(-7 * dt));
          spot.position.set(one.x, one.y, one.z);
          spot.rotation.set(0.12 * Math.sin(seconds + one.turn), one.heading, 0);
          spot.scale.setScalar(school.size * (0.85 + one.wide * 0.25));
          spot.updateMatrix();
          mesh.setMatrixAt(i, spot.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
      }

      const a = seconds * 0.055;
      const at = (angle: number) => [6 + Math.cos(angle) * 40, 262 + Math.sin(angle) * 34] as const;
      const [[x, z], [nx, nz]] = [at(a), at(a + 0.02)];
      const beat = Math.sin(seconds * 1.5);
      turtle.position.set(x, Math.min(-2.6, groundHeight(x, z) + 3.4) + 0.5 * Math.sin(seconds * 0.23) + beat * 0.05, z);
      turtle.rotation.set(-0.08 * Math.cos(seconds * 0.23), Math.atan2(nx - x, nz - z), 0.1 * Math.sin(seconds * 0.4));
      paddles.forEach(({ paddle, side, isFront }) => paddle.rotation.set(0, side * (isFront ? 0.35 + 0.3 * Math.cos(seconds * 1.5) : 0.8), side * (isFront ? beat * 0.6 : -beat * 0.22)));

      jellies.forEach((one, i) => {
        spot.position.set(one.x + Math.sin(seconds * 0.11 + one.own) * 1.6, one.y + 0.7 * Math.sin(seconds * 0.3 + one.own) + 0.1 * Math.sin(seconds * 1.7 + one.x + one.z), one.z + Math.cos(seconds * 0.09 + one.own) * 1.6);
        spot.rotation.set(0.15 * Math.sin(seconds * 0.4 + one.own), one.own, 0.15 * Math.cos(seconds * 0.33 + one.own));
        spot.scale.setScalar(one.size);
        spot.updateMatrix();
        jellyMesh.setMatrixAt(i, spot.matrix);
      });
      jellyMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      schools.forEach(({ mesh }) => mesh.dispose());
      materials.forEach((material) => material.dispose());
      shape.dispose();
      body.geometry.dispose();
      paddleShape.dispose();
      turtleMaterial.dispose();
      jellyMesh.geometry.dispose();
      jellyMesh.material.dispose();
      jellyMesh.dispose();
    },
  };
}
