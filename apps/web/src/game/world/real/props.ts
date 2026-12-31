// Benches, barrels, crates, street lamps, mushrooms and the trunks of palms. models/world/props.py
// sculpts them, bakes that onto simple shapes in three levels, and puts these into props.glb. They
// stand among the trees, which also change to simpler shapes further away.

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { Sky } from "../sky";
import { snowy } from "../snow";
import { dress } from "../textures/dress";
import type { PropName } from "./props-list";

const levels = (name: PropName, until: number[]) => ({ shapes: [[0, 1, 2].map((level) => name + level)], until, wide: 1, high: 1, isProp: true });
/** Up to how many metres away each level is drawn. */
export const PROPS = {
  crate: levels("crate", [11, 48, 420]), barrel: levels("barrel", [10, 30, 420]), bench: levels("bench", [10, 28, 420]),
  post: levels("post", [10, 30, 420]), lantern: levels("lantern", [10, 30, 420]),
  cap: levels("cap", [13, 36, 420]), stem: levels("stem", [13, 36, 420]), trunk: levels("trunk", [12, 36, 420]),
} satisfies Record<PropName, object>;

/** The picture and the shapes by name, for assets.ts. Every point knows what it is made of, and whether it is dyed. */
export function readProps({ scene }: GLTF): Map<string, THREE.BufferGeometry> {
  const shapes = new Map<string, THREE.BufferGeometry>();
  scene.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    const shape = mesh.geometry as THREE.BufferGeometry;
    (mesh.material as THREE.Material).dispose();
    const metres = shape.getAttribute("uv1"), made = shape.getAttribute("_stuff"), count = metres.count;
    const grain = new Float32Array(count * 3), dyed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      grain.set([metres.getX(i), metres.getY(i), made.getX(i) % 100], i * 3);
      dyed[i] = made.getX(i) >= 100 ? 1 : 0;
    }
    shape.deleteAttribute("uv1").deleteAttribute("_stuff");
    shape.setAttribute("grain", new THREE.BufferAttribute(grain, 3)).setAttribute("dyed", new THREE.BufferAttribute(dyed, 1));
    shapes.set(mesh.name, shape);
  });
  return shapes;
}

export function propMaterial(sky: Sky, sculpted: THREE.Texture): THREE.MeshStandardMaterial {
  const material = dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), sculpted);
  const showSurfaces = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    showSurfaces(shader, renderer);
    shader.uniforms.uSnow = sky.uniforms.uSnow;
    shader.fragmentShader = snowy(shader.fragmentShader);
  };
  material.customProgramCacheKey = () => "baked props";
  return material;
}
