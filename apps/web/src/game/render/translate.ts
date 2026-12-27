// Graphics chips have to translate their programs before the first picture. Asked for one after the
// other as they are needed, that takes many seconds in which the whole page stands still. Asked for
// all at once, the browser does it side by side and in the background.

import * as THREE from "three";

export interface Job {
  what: THREE.Object3D;
  camera: THREE.Camera;
  /** What it will be drawn on, because that is a part of the program. Null for the screen. */
  target: THREE.WebGLRenderTarget | null;
}

const LONGEST_MS = 20000;

export async function translate(renderer: THREE.WebGLRenderer, jobs: Job[]) {
  const before = renderer.getRenderTarget();
  const waits = jobs.map(({ what, camera, target }) => {
    renderer.setRenderTarget(target);
    return renderer.compileAsync(what, camera);
  });
  renderer.setRenderTarget(before);
  await Promise.race([Promise.all(waits), new Promise((done) => setTimeout(done, LONGEST_MS))]);
}
