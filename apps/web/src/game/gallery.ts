// For development only: animals side by side, to judge coats and poses.
// /cats?gallery=coats  /cats?gallery=poses&coat=calico  /cats?gallery=gaits&turn=90

import * as THREE from "three";
import { standingStill, type Motion } from "./animal/animal";
import { makeAnimal } from "./animal/make";
import { COATS } from "./animal/coats";
import type { PoseName } from "./animal/poses";
import { makeSky } from "./world/sky";

const POSE_ROW: PoseName[] = ["stand", "sit", "lie", "nap", "paw", "stretch", "shake", "crouch"];

export function startGallery(canvas: HTMLCanvasElement, options: URLSearchParams): () => void {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const sky = makeSky(scene);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#86b457", roughness: 1 }));
  ground.receiveShadow = true;
  scene.add(ground);

  const kind = options.get("gallery");
  const coat = options.get("coat") || "ginger";
  const rows: { coat: string; motion: Partial<Motion> }[] =
    kind === "poses" ? POSE_ROW.map((pose) => ({ coat, motion: { pose } }))
    : kind === "gaits" ? [0, 1.2, 2.2, 3.5, 5.6].map((speed) => ({ coat, motion: { speed } }))
      .concat([4, 0, -4].map((verticalSpeed) => ({ coat, motion: { isInAir: true, verticalSpeed } } as never)))
    : kind === "outfits" ? (options.get("wear") || "").split(",").map(() => ({ coat, motion: { pose: "sit" as PoseName } }))
    : COATS.map((c) => ({ coat: c.id, motion: { pose: (options.get("pose") || "sit") as PoseName } }));
  const only = options.get("only")?.split(",").map(Number);
  const shown = only ? rows.filter((_, i) => only.includes(i)) : rows;

  const turn = THREE.MathUtils.degToRad(Number(options.get("turn") ?? 25));
  const columns = Math.min(4, shown.length);
  const animals = shown.map((row, i) => {
    const animal = makeAnimal({ coat: row.coat, eyes: null, collar: options.get("collar") ?? "#c8323c", outfits: (options.get("wear")?.split(",")[i] ?? "").split(".") });
    const x = ((i % columns) - (columns - 1) / 2) * 1.35;
    animal.group.position.set(x, 0, -Math.floor(i / columns) * 1.7);
    animal.group.rotation.y = turn;
    scene.add(animal.group);
    return { animal, motion: { ...standingStill(), ...row.motion } };
  });

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 900);
  const far = Number(options.get("far") ?? ([3, 5, 6, 7][shown.length - 1] ?? 8.2));
  const middle = new THREE.Vector3(0, Number(options.get("at") ?? (shown.length > 4 ? 0.55 : 0.4)), shown.length > 4 ? -0.7 : 0);
  camera.position.set(0, middle.y + far * Number(options.get("up") ?? 0.28), middle.z + far);
  camera.lookAt(middle);

  let frame = 0;
  let last = performance.now();
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (canvas.width !== width * devicePixelRatio) {
      renderer.setPixelRatio(devicePixelRatio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    for (const { animal, motion } of animals) animal.update(dt, motion);
    sky.update(Number(options.get("time") ?? 0.42), now / 1000, middle, camera);
    renderer.render(scene, camera);
  };
  frame = requestAnimationFrame(draw);
  Object.assign(window, { gallery: { animals, camera, scene, renderer } });

  return () => {
    cancelAnimationFrame(frame);
    animals.forEach(({ animal }) => animal.dispose());
    renderer.dispose();
  };
}
