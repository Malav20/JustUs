// A fire: flames that lick and flicker, sparks that fly up, and smoke that drifts away.

import * as THREE from "three";

const SPARKS = 26;
const SMOKE = 9;

const FLAME_VERTEX = /* glsl */ `
  uniform float uSize;
  varying vec2 vAt;
  void main() {
    vAt = position.xy;
    vec3 middle = modelMatrix[3].xyz;
    vec2 toEye = normalize(cameraPosition.xz - middle.xz);
    // Always turned to whoever looks, and leaning back a little when seen from above
    vec3 right = vec3(toEye.y, 0.0, -toEye.x);
    vec3 spot = middle + right * position.x * 0.6 * uSize + vec3(0.0, position.y * 1.36 * uSize, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(spot, 1.0);
  }`;

const FLAME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uStrength;
  varying vec2 vAt;
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float up = vAt.y, t = uTime * 1.9 + uSeed;
    float swirl = noise(vec2(vAt.x * 1.7 + uSeed, up * 1.9 - t)) * 0.65 + noise(vec2(vAt.x * 3.9 - uSeed, up * 3.8 - t * 1.7)) * 0.35;
    float x = vAt.x + (swirl - 0.5) * 1.15 * up;
    // Wide at the foot, pulled into tongues further up
    float wide = 0.74 * sqrt(max(0.0, 1.0 - up)) * smoothstep(-0.05, 0.16, up);
    float body = 1.0 - smoothstep(0.0, 1.0, abs(x) / max(0.02, wide));
    float heat = body * (1.25 - up * 0.95) + (swirl - 0.52) * (0.35 + 1.25 * up);
    heat *= uStrength;
    float alpha = smoothstep(0.16, 0.36, heat) * smoothstep(1.0, 0.86, up);
    if (alpha < 0.01) discard;
    vec3 color = mix(vec3(0.95, 0.16, 0.02), vec3(1.0, 0.45, 0.05), smoothstep(0.2, 0.58, heat));
    color = mix(color, vec3(1.0, 0.8, 0.28), smoothstep(0.5, 0.95, heat));
    color = mix(color, vec3(1.0, 0.96, 0.76), smoothstep(0.92, 1.3, heat));
    gl_FragColor = vec4(color, alpha * 0.94);
    #include <colorspace_fragment>
  }`;

function dot(soft: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, "rgba(255,255,255,1)");
  glow.addColorStop(soft, "rgba(255,255,255,0.45)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** What all fires share. */
export class FlameKit {
  readonly quad = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);
  readonly spark = dot(0.3);
  readonly puff = dot(0.5);

  dispose() {
    this.quad.dispose();
    this.spark.dispose();
    this.puff.dispose();
  }
}

export class Flames {
  readonly group = new THREE.Group();
  private readonly tongues: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[];
  private readonly sparks: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly smoke: THREE.Sprite[];
  private readonly halo: THREE.Sprite;

  constructor(kit: FlameKit, x: number, y: number, z: number) {
    this.group.position.set(x, y, z);
    this.tongues = [[0, 0, 1], [0.16, -0.12, 0.74], [-0.15, 0.13, 0.66]].map(([dx, dz, size], i) => {
      const material = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uSeed: { value: i * 7.3 + x }, uStrength: { value: 1 }, uSize: { value: size } },
        vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(kit.quad, material);
      mesh.position.set(dx, 0.02, dz);
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      return mesh;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    this.sparks = new THREE.Points(geometry, new THREE.PointsMaterial({ map: kit.spark, color: "#ffb347", size: 0.075, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 6;
    this.smoke = Array.from({ length: SMOKE }, () => {
      const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: kit.puff, color: "#b9b3ab", transparent: true, depthWrite: false, opacity: 0 }));
      puff.renderOrder = 4;
      return puff;
    });
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: kit.puff, color: "#ff8a3a", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.halo.position.y = 0.6;
    this.halo.renderOrder = 4;
    this.group.add(this.sparks, this.halo, ...this.smoke);
  }

  /** strength goes down to 0 as the fire dies. */
  update(seconds: number, strength: number, dark: number) {
    this.tongues.forEach(({ material }) => {
      material.uniforms.uTime.value = seconds;
      material.uniforms.uStrength.value = 0.72 + 0.36 * strength;
    });
    const spots = this.sparks.geometry.getAttribute("position");
    for (let i = 0; i < SPARKS; i++) {
      // Each spark has a flight of its own, over and over
      const life = (seconds * (0.32 + (i % 5) * 0.05) + i * 0.377) % 1;
      const turn = i * 2.4 + Math.sin(seconds * 0.7 + i) * 0.6;
      const out = 0.1 + life * (0.35 + (i % 3) * 0.22);
      const isLit = i % 3 !== 2 || strength > 0.5;
      spots.setXYZ(i, Math.cos(turn) * out + Math.sin(seconds * 3 + i) * 0.05, isLit ? 0.3 + life * (1.6 + (i % 4) * 0.55) : -9, Math.sin(turn) * out);
    }
    spots.needsUpdate = true;
    this.sparks.material.opacity = 0.35 + 0.6 * dark;
    this.smoke.forEach((puff, i) => {
      const life = (seconds * 0.085 + i / SMOKE) % 1;
      puff.position.set(life * life * 1.6 + Math.sin(seconds * 0.6 + i * 2) * 0.12, 1.1 + life * 5.2, life * 0.9);
      puff.scale.setScalar(0.5 + life * 2.1);
      puff.material.opacity = 0.2 * Math.sin(Math.PI * Math.min(1, life * 1.15)) * (1 - 0.72 * dark);
    });
    this.halo.scale.setScalar(4.2 + 0.25 * Math.sin(seconds * 9) * Math.sin(seconds * 3.1));
    this.halo.material.opacity = (0.06 + 0.26 * dark) * (0.5 + 0.5 * strength);
  }

  dispose() {
    this.group.removeFromParent();
    this.tongues.forEach(({ material }) => material.dispose());
    this.sparks.geometry.dispose();
    this.sparks.material.dispose();
    this.smoke.forEach(({ material }) => material.dispose());
    this.halo.material.dispose();
  }
}
