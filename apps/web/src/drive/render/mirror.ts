// What the paint and the windows of your car mirror: the real surroundings, seen from the car. Each
// picture on the screen renews one of the six sides of that view. Only computers do this.

import * as THREE from "three";

const SIDE = 512;
const LEAP_M = 25;

export interface Live { uLive: { value: THREE.Texture | null }; uLiveAt: { value: THREE.Vector3 }; uLiveGround: { value: number }; uLiveShare: { value: number } }

/** For the fragment shader of whatever mirrors. */
const LOOK_UP = /* glsl */ `
  uniform samplerCube uLive;
  uniform vec3 uLiveAt;
  uniform float uLiveGround, uLiveShare;
  vec3 liveRadiance(vec3 viewDir, vec3 normal, float roughness) {
    vec3 still = getIBLRadiance(viewDir, normal, roughness);
    vec3 way = (vec4(reflect(-viewDir, normal), 0.0) * viewMatrix).xyz;
    vec3 from = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
    // The road is close by, so it matters from where on the car it is seen
    float far = way.y < -0.01 ? clamp((uLiveGround - from.y) / way.y, 0.0, 30.0) : 30.0;
    vec3 live = textureLod(uLive, from + way * far - uLiveAt, min(1.0, roughness * 14.0) + roughness * 9.0).rgb;
    return mix(still, live * envMapIntensity, uLiveShare * (1.0 - smoothstep(0.25, 0.45, roughness)));
  }`;

type Shader = THREE.WebGLProgramParametersWithUniforms;

/** Lets a material mirror the live view, in its clear coat or on its surface. */
export function addMirror(shader: Shader, live: Live) {
  Object.assign(shader.uniforms, live);
  const maps = THREE.ShaderChunk.lights_fragment_maps
    .replace("clearcoatRadiance += getIBLRadiance(", "clearcoatRadiance += liveRadiance(")
    .replace("vec3 iblRadiance = getIBLRadiance(", "vec3 iblRadiance = liveRadiance(");
  if (maps.split("liveRadiance").length !== 3) console.warn("Mirror: the light of three.js changed");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${LOOK_UP}`)
    .replace("#include <lights_fragment_maps>", maps);
}

/** What has to be made ready for a view from the car, and put back afterwards. */
export interface MirrorHelp { before(camera: THREE.Camera): void; after(): void }

export class Mirror {
  readonly live: Live = { uLive: { value: null }, uLiveAt: { value: new THREE.Vector3() }, uLiveGround: { value: 0 }, uLiveShare: { value: 0 } };
  private readonly target = new THREE.WebGLCubeRenderTarget(SIDE, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private readonly eye = new THREE.CubeCamera(0.3, 3000, this.target);
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private side = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly help: MirrorHelp) {
    this.eye.coordinateSystem = renderer.coordinateSystem;
    this.eye.updateCoordinateSystem();
    this.live.uLive.value = this.target.texture;
  }

  /** at: the car's place on the ground. */
  update(at: THREE.Vector3, up: THREE.Vector3) {
    const { renderer, scene, eye, target, live } = this;
    const isNew = this.last.distanceTo(at) > LEAP_M;
    this.last.copy(at);
    eye.position.copy(at).addScaledVector(up, 0.8);
    eye.updateMatrixWorld();
    live.uLiveAt.value.copy(eye.position);
    live.uLiveGround.value = at.y;
    const before = { target: renderer.getRenderTarget(), shadows: renderer.shadowMap.autoUpdate };
    renderer.shadowMap.autoUpdate = false; // those of the last picture will do
    const { texture } = target;
    for (let n = 0; n < (isNew ? 6 : 1); n++) {
      const camera = eye.children[this.side] as THREE.PerspectiveCamera;
      this.help.before(camera);
      // The smaller, softer copies are made once in each round
      texture.generateMipmaps = this.side === 5;
      renderer.setRenderTarget(target, this.side);
      renderer.render(scene, camera);
      this.side = (this.side + 1) % 6;
    }
    texture.generateMipmaps = true;
    this.help.after();
    renderer.setRenderTarget(before.target);
    renderer.shadowMap.autoUpdate = before.shadows;
    live.uLiveShare.value = 1;
  }

  dispose() {
    this.target.dispose();
  }
}
