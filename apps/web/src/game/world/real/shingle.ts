// Small stones settle in pockets on the strand and along the worn edges of tracks.
// Cache the nearby patches only. Each stone is below step height.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { randomFrom } from "../../rules/random";
import { groundHeight, natureAt, steepness } from "../../rules/terrain";

export function shingle(scene: THREE.Scene, rich: boolean) {
  const stones: THREE.InstancedMesh[] = [];
  const material = new THREE.MeshStandardMaterial({ roughness: 0.78 });
  // Project flecks in world space to vary the pattern on reused stones.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
      vec3 rock = cameraPosition - vViewPosition * mat3(viewMatrix);
      vec2 plane = rock.xz + rock.y * vec2(0.52, -0.64);
      vec4 grit = texture2D(uAirCloudMap, plane * 4.5);
      float layer = texture2D(uAirCloudMap, plane * vec2(1.1, 3.4)).r;
      diffuseColor.rgb *= 0.62 + 0.72 * grit.a + 0.42 * (layer - 0.5);
      diffuseColor.rgb += vec3(0.115, 0.104, 0.092) * smoothstep(0.64, 0.78, grit.b + 0.32 * (layer - 0.5));
      float soaked = 1.0 - smoothstep(0.04, 0.31, rock.y);
    `).replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.88, 0.32, soaked);");
  };
  let gone = false, lastX = Infinity, lastZ = Infinity;
  new GLTFLoader().load("/models/shingle.glb", ({ scene: group }) => {
    group.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      part.material.dispose();
      if (gone) return part.geometry.dispose();
      const mesh = new THREE.InstancedMesh(part.geometry, material, rich ? 240 : 90);
      mesh.setColorAt(0, new THREE.Color());
      mesh.count = 0;
      mesh.receiveShadow = true;
      mesh.castShadow = rich;
      stones.push(mesh);
      scene.add(mesh);
    });
  }, undefined, () => {});
  const spot = new THREE.Object3D(), color = new THREE.Color();
  const palette = [0x81766a, 0x625e55, 0xaea597, 0x595956, 0x927967];
  return {
    update(focus: THREE.Vector3) {
      const cx = Math.floor(focus.x / 6), cz = Math.floor(focus.z / 6);
      if (!stones.length || (lastX === cx && lastZ === cz)) return;
      lastX = cx;
      lastZ = cz;
      for (const mesh of stones) mesh.count = 0;
      const reach = rich ? 4 : 3;
      for (let i = cx - reach; i <= cx + reach; i++) for (let j = cz - reach; j <= cz + reach; j++) {
        const random = randomFrom(Math.imul(i, 73856093) ^ Math.imul(j, 19349663));
        for (let k = 0; k < 5; k++) {
          const a = (i + random()) * 6, b = (j + random()) * 6;
          const { sand, path } = natureAt(a, b);
          if (sand < 0.42 && (path < 0.12 || path > 0.68)) continue;
          const n = sand > 0.42 ? 9 : 4;
          for (let s = 0; s < n; s++) {
            const x = a + (random() - 0.5) * 2, z = b + (random() - 0.5) * 1.4;
            const y = groundHeight(x, z);
            if (y < -0.35 || steepness(x, z) > 0.55) continue;
            const mesh = stones[Math.floor(random() * stones.length)];
            const size = 0.018 + random() ** 3 * (sand > 0.42 ? 0.16 : 0.08);
            spot.position.set(x, y, z);
            spot.rotation.set(random() * 0.22, random() * Math.PI, random() * 0.24);
            spot.scale.set(size, size * (0.58 + 0.36 * random()), size * (0.62 + 0.52 * random()));
            spot.updateMatrix();
            color.setHex(palette[Math.floor(random() * palette.length)]).multiplyScalar(0.58 + 0.52 * THREE.MathUtils.smoothstep(y, 0.04, 0.31));
            if (mesh.count >= mesh.instanceMatrix.count || (!rich && s % 2)) continue;
            mesh.setMatrixAt(mesh.count, spot.matrix);
            mesh.setColorAt(mesh.count++, color);
          }
        }
      }
      for (const mesh of stones) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    },
    dispose() {
      gone = true;
      material.dispose();
      for (const mesh of stones) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.dispose();
      }
    },
  };
}
