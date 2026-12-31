// Four streams spill from the upper bowl. Time along a parabola determines both
// the position and the stretching of each drop as water accelerates.
import * as THREE from "three";
import type { RealWorld } from "./assets";
import { PLACES, VILLAGE_HEIGHT } from "../../rules/terrain";
import { randomFrom } from "../../rules/random";

export function fountainWater(scene: THREE.Scene, rich: boolean, real: RealWorld) {
  const origin = new THREE.Vector3(PLACES.village.x, VILLAGE_HEIGHT, PLACES.village.z);
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.87, side: THREE.DoubleSide });
  stone.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, real.skins);
    shader.vertexShader = "varying vec3 vCarving;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvCarving = position;");
    shader.fragmentShader = "varying vec3 vCarving; uniform highp sampler2DArray uSkins;\n" + shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      vec2 stoneUV = vCarving.xz + vCarving.y * vec2(0.48, 0.75);
      float mottling = texture(uSkins, vec3(stoneUV * 0.75, 3.0)).g;
      float pores = texture(uSkins, vec3(stoneUV * 1.9, 0.0)).g;
      float stain = 1.0 - smoothstep(0.08, 0.42, vCarving.y - 0.32 * mottling);
      diffuseColor.rgb *= (0.54 + 1.5 * mottling + 0.75 * pores) * mix(vec3(1.0), vec3(0.39, 0.47, 0.41), stain);
    `);
  };
  const carving = real.spring && new THREE.Mesh(real.spring, stone);
  const poolMaterial = new THREE.MeshStandardMaterial({ color: 0x43716b, roughness: 0.16 });
  const clock = { value: 0 };
  poolMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uFlow = clock;
    shader.vertexShader = "varying vec2 vPool;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvPool = position.xz;");
    shader.fragmentShader = "varying vec2 vPool; uniform float uFlow;\n" + shader.fragmentShader
      .replace("#include <normal_fragment_maps>", `
        vec2 slope = 0.032 * sin(vPool.xy * 19.0 + 1.7 * uFlow + 2.0 * sin(vPool.yx * 6.3 - uFlow));
        for (int i=0; i<4; i++) {
          float a = float(i) * 1.570796 + 0.32;
          vec2 d = vPool - vec2(sin(a), cos(a)) * 1.59;
          slope += 0.22 * d / max(0.01, length(d)) * cos(length(d) * 36.0 - uFlow * 12.0) * exp(-length(d)*2.7);
        }
        normal = mat3(viewMatrix) * normalize(vec3(slope.x, 1.0, slope.y));
      `).replace("#include <opaque_fragment>", `
        vec3 viewRay = normalize(vViewPosition);
        vec3 reflected = reflect(-viewRay, normal) * mat3(viewMatrix);
        float gloss = 0.04 + 0.82 * pow(1.0 - clamp(dot(viewRay, normal), 0.0, 1.0), 5.0);
        outgoingLight = mix(outgoingLight, airSkySoft(reflected, 1.8), gloss);
        #include <opaque_fragment>
      `);
  };
  const pools: THREE.Mesh<THREE.CircleGeometry>[] = [];
  if (carving) {
    carving.position.copy(origin);
    carving.receiveShadow = carving.castShadow = true;
    scene.add(carving);
    for (const [radius, y] of [[2.19, 0.32], [0.945, 1.608]]) {
      const pool = new THREE.Mesh(new THREE.CircleGeometry(radius, 96).rotateX(-Math.PI / 2), poolMaterial);
      pool.position.copy(origin).y += y;
      pool.receiveShadow = true;
      pools.push(pool);
      scene.add(pool);
    }
  }
  const count = rich ? 64 : 32;
  const random = randomFrom(1437);
  const seeds = Array.from({ length: count * 4 }, (_, i) => {
    const angle = Math.floor(i / count) * Math.PI / 2 + 0.32 + (random() - 0.5) * 0.06;
    return { x: Math.sin(angle), z: Math.cos(angle), phase: (i % count) / count, speed: 1.12 + random() * 0.18, spread: random() - 0.5 };
  });
  const drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0xc5e0df, roughness: 0.13, transparent: true, opacity: 0.54, depthWrite: false }), seeds.length);
  drops.position.copy(origin);
  drops.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.6);
  drops.receiveShadow = true;
  const rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.92, 1, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xe1f4f4, transparent: true, opacity: 0.26, depthWrite: false }), 12);
  rings.position.copy(origin);
  rings.boundingSphere = drops.boundingSphere.clone();
  scene.add(drops, rings);
  const point = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), tangent = new THREE.Vector3();
  return {
    update(seconds: number, camera: THREE.Vector3) {
      clock.value = seconds;
      drops.visible = camera.distanceToSquared(origin) < 42 * 42;
      rings.visible = drops.visible;
      if (!drops.visible) return;
      for (let i = 0; i < 12; i++) {
        const a = Math.floor(i / 3) * Math.PI / 2 + 0.32;
        const t = (seconds * 1.2 + i / 3) % 1;
        const radius = 0.04 + 0.41 * t;
        rings.setMatrixAt(i, point.matrix.makeScale(radius, 1, radius).setPosition(Math.sin(a) * 1.59, 0.329 - 0.01 * t, Math.cos(a) * 1.59));
      }
      rings.instanceMatrix.needsUpdate = true;
      seeds.forEach(({ x, z, phase, speed, spread }, i) => {
        const time = (seconds + phase * 0.8) % 0.8;
        const splash = time > 0.56;
        const t = splash ? time - 0.56 : time;
        const radial = splash ? spread * 2.2 : speed;
        const vertical = splash ? 1.16 : 0.44;
        const r = (splash ? 0.92 + speed * 0.56 : 0.92) + t * radial;
        point.position.set(x * r, (splash ? 0.325 : 1.61) + vertical * t - 4.905 * t * t, z * r);
        tangent.set(x * radial, vertical - 9.81 * t, z * radial);
        const width = splash ? 0.014 : 0.026 - 0.021 * t;
        point.scale.set(width, width + tangent.length() * 0.52 / count, width);
        point.quaternion.setFromUnitVectors(up, tangent.normalize());
        point.updateMatrix();
        drops.setMatrixAt(i, point.matrix);
      });
      drops.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      carving?.removeFromParent();
      stone.dispose();
      for (const pool of pools) {
        pool.removeFromParent();
        pool.geometry.dispose();
      }
      poolMaterial.dispose();
      rings.removeFromParent();
      rings.geometry.dispose();
      rings.material.dispose();
      rings.dispose();
      drops.removeFromParent();
      drops.geometry.dispose();
      drops.material.dispose();
      drops.dispose();
    },
  };
}
