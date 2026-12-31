// Draws the picture: the world, and whatever is done to the picture afterwards. On computers the
// world is first drawn with all its light, much of it brighter than a screen can show, and then
// gets contact shadows, sunlit mist, glow and sunbeams. Tablets draw it straight onto the screen.

import * as THREE from "three";
import { AIR } from "./air";
import { Contact } from "./contact";
import { Finish } from "./finish";
import { Glow } from "./glow";
import { Mist } from "./mist";
import { makeReflections } from "./reflections";
import { makeSkyMap } from "./sky-map";
import { translate } from "./translate";

export interface Picture {
  /** Both in points of the screen; ratio is the pixels for each. */
  setSize(width: number, height: number, ratio: number): void;
  /** Whether what costs most is drawn as well, see sharpness.ts. */
  setExtras(hasExtras: boolean): void;
  /** Gets everything ready for the first picture, without the page standing still. */
  prepare(): Promise<void>;
  render(): void;
  dispose(): void;
}

export function makePicture(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, isRich: boolean, isReal = false): Picture {
  const skyMap = makeSkyMap(isRich);
  // Before anything is translated, because it is a part of every program
  const reflections = isReal ? makeReflections(scene) : null;
  reflections?.update(renderer, camera.position);
  const canFloat = renderer.extensions.has("EXT_color_buffer_float");
  const setSize = (width: number, height: number, ratio: number) => {
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
  };
  if (!isRich || !canFloat) {
    return {
      setSize,
      setExtras() {},
      prepare: () => translate(renderer, [{ what: scene, camera, target: null }, skyMap.job()]),
      render() {
        skyMap.update(renderer);
        reflections?.update(renderer, camera.position);
        renderer.render(scene, camera);
      },
      dispose() {
        reflections?.dispose();
        skyMap.dispose();
      },
    };
  }

  const world = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  world.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const contact = new Contact(), mist = new Mist(), glow = new Glow(), finish = new Finish();
  let hasContact = true, contactShare = 1;
  const size = new THREE.Vector2();
  renderer.info.autoReset = false; // counts all steps of a frame together
  return {
    setSize(width, height, ratio) {
      setSize(width, height, ratio);
      renderer.getDrawingBufferSize(size);
      if (size.x === world.width && size.y === world.height) return;
      world.setSize(size.x, size.y);
      contact.setSize(size.x, size.y);
      mist.setSize(size.x, size.y);
      glow.setSize(size.x, size.y);
    },
    setExtras(hasExtras) { hasContact = hasExtras; },
    prepare: () => translate(renderer, [{ what: scene, camera, target: world }, skyMap.job(), ...contact.jobs(), ...mist.jobs(), ...glow.jobs(), ...finish.jobs()]),
    render() {
      renderer.info.reset();
      skyMap.update(renderer);
      reflections?.update(renderer, camera.position);
      renderer.setRenderTarget(world);
      renderer.render(scene, camera);
      const depth = world.depthTexture!;
      // Comes and goes softly
      contactShare += ((hasContact ? 1 : 0) - contactShare) * 0.06;
      if (contactShare > 0.02) contact.draw(renderer, depth, camera);
      const mistShare = isReal && contactShare > 0.02 ? contactShare * mist.shareAt(camera) : 0;
      if (mistShare > 0) mist.draw(renderer, depth, camera);
      glow.draw(renderer, world.texture, 1.15 - 0.35 * AIR.uAirMood.value.z);
      finish.draw(renderer, camera, { picture: world.texture, depth, glow: glow.texture, contact: contact.texture, contactShare: contactShare > 0.02 ? contactShare : 0, mist: mist.texture, mistShare });
      renderer.setRenderTarget(null);
    },
    dispose() {
      reflections?.dispose();
      skyMap.dispose();
      world.depthTexture?.dispose();
      [world, contact, mist, glow, finish].forEach((thing) => thing.dispose());
    },
  };
}
