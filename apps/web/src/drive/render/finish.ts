// The last step of the picture on a computer: contact shadows, glow, the blur of speed at the edges,
// and the colours of a screen.

import * as THREE from "three";
import { Pass } from "@/game/render/pass";
import { TONE_CURVE } from "@/game/render/tone";
import type { Job } from "@/game/render/translate";

const FINISH = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uPicture, uGlow, uContact;
  uniform vec3 uShares; // contact shadows, glow, speed
  uniform float uExposure;
  #define toneMappingExposure uExposure
  ${TONE_CURVE}
  float noise(vec2 at) { return fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))); }
  void main() {
    vec2 out1 = vUv - vec2(0.5, 0.46);
    float far = dot(out1, out1);
    vec3 color = max(texture2D(uPicture, vUv).rgb, vec3(0.0));
    float blur = uShares.z * smoothstep(0.05, 0.42, far);
    if (blur > 0.002) {
      float start = noise(gl_FragCoord.xy);
      for (int i = 0; i < 6; i++) color += max(texture2D(uPicture, vUv - out1 * blur * (float(i) + start) / 6.0).rgb, vec3(0.0));
      color /= 7.0;
    }
    if (uShares.x > 0.0) {
      float open = mix(1.0, texture2D(uContact, vUv).r, uShares.x);
      float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color *= mix(open, 1.0, clamp(light * 0.5, 0.0, 0.6));
    }
    color = CustomToneMapping(color + texture2D(uGlow, vUv).rgb * uShares.y);
    color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.05);
    color *= 1.0 - 0.36 * far * far * 1.8;
    gl_FragColor = linearToOutputTexel(vec4(color, 1.0));
    gl_FragColor.rgb += (noise(gl_FragCoord.xy + 7.0) - 0.5) / 255.0;
  }`;

export class Finish {
  private readonly pass = new Pass({
    uPicture: { value: null as THREE.Texture | null }, uGlow: { value: null as THREE.Texture | null }, uContact: { value: null as THREE.Texture | null },
    uShares: { value: new THREE.Vector3() }, uExposure: { value: 1 },
  }, FINISH);

  jobs(): Job[] {
    return [this.pass.job(null)];
  }

  draw(renderer: THREE.WebGLRenderer, from: { picture: THREE.Texture; glow: THREE.Texture; contact: THREE.Texture; contactShare: number; speed: number }) {
    const { uniforms } = this.pass;
    uniforms.uPicture.value = from.picture;
    uniforms.uGlow.value = from.glow;
    uniforms.uContact.value = from.contact;
    uniforms.uShares.value.set(from.contactShare, 0.22, from.speed);
    uniforms.uExposure.value = renderer.toneMappingExposure;
    this.pass.draw(renderer, null);
  }

  dispose() {
    this.pass.dispose();
  }
}
