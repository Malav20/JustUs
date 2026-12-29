// Draws the picture. On computers the world is first drawn with all its light and then finished, see
// finish.ts. Phones and tablets draw it straight onto the screen.

import * as THREE from "three";
import { Contact } from "@/game/render/contact";
import { Glow } from "@/game/render/glow";
import { TONE_CURVE } from "@/game/render/tone";
import { translate } from "@/game/render/translate";
import { Finish, type Motion } from "./finish";

export interface Picture {
  /** In points of the screen; ratio is the pixels for each. */
  setSize(width: number, height: number, ratio: number): void;
  setExtras(hasExtras: boolean): void;
  /** Gets everything ready for the first picture, without the page standing still. */
  prepare(): Promise<void>;
  /** motion: what moves by itself, for the blur. */
  render(motion: Motion): void;
  dispose(): void;
}

/** Three's own place for a tone curve, for what is drawn straight onto the screen. */
export function useToneCurve(renderer: THREE.WebGLRenderer) {
  const { ShaderChunk } = THREE;
  if (!ShaderChunk.tonemapping_pars_fragment.includes("filmCurve")) {
    ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace("vec3 CustomToneMapping( vec3 color ) { return color; }", TONE_CURVE);
  }
  renderer.toneMapping = THREE.CustomToneMapping;
}

export function makePicture(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, sun: THREE.Vector3, isRich: boolean): Picture {
  const setSize = (width: number, height: number, ratio: number) => {
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
  };
  if (!isRich || !renderer.extensions.has("EXT_color_buffer_float")) {
    return {
      setSize,
      setExtras() {},
      prepare: () => translate(renderer, [{ what: scene, camera, target: null }]),
      render() { renderer.render(scene, camera); },
      dispose() {},
    };
  }
  const world = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  world.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const contact = new Contact(), glow = new Glow(), finish = new Finish();
  const size = new THREE.Vector2();
  let hasContact = true, contactShare = 1;
  renderer.info.autoReset = false; // counts all steps of a frame together
  return {
    setSize(width, height, ratio) {
      setSize(width, height, ratio);
      renderer.getDrawingBufferSize(size);
      if (size.x === world.width && size.y === world.height) return;
      world.setSize(size.x, size.y);
      contact.setSize(size.x, size.y);
      glow.setSize(size.x, size.y);
      finish.setSize(size.x, size.y);
    },
    setExtras(hasExtras) { hasContact = hasExtras; },
    prepare: () => translate(renderer, [{ what: scene, camera, target: world }, ...contact.jobs(), ...glow.jobs(), ...finish.jobs()]),
    render(motion) {
      renderer.info.reset();
      renderer.setRenderTarget(world);
      renderer.render(scene, camera);
      contactShare += ((hasContact ? 1 : 0) - contactShare) * 0.06;
      if (contactShare > 0.02) contact.draw(renderer, world.depthTexture!, camera);
      glow.draw(renderer, world.texture, 1.3);
      finish.draw(renderer, camera, sun, motion, { picture: world.texture, depth: world.depthTexture!, glow: glow.texture, contact: contact.texture, contactShare: contactShare > 0.02 ? contactShare : 0 });
      renderer.setRenderTarget(null);
    },
    dispose() {
      world.depthTexture?.dispose();
      [world, contact, glow, finish].forEach((thing) => thing.dispose());
    },
  };
}
