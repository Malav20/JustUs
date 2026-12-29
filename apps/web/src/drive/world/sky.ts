// The photographed sky, the sun, and the light both throw on everything (models/drive/pictures.py
// makes the picture).

import * as THREE from "three";
import { SunLight } from "three/addons/lights/SunLight.js";

// These come from pictures.py
const BRIGHTEST = 16, STEEP = 32;
const BELOW = 6; // degrees below the horizon that are in the picture
const SUN = { up: 24, around: 229.5 };
const DEGREE = Math.PI / 180;

/** The colour of the haze at the horizon. Far things fade into it. */
export const HAZE = new THREE.Color(0.53, 0.56, 0.52);
const HAZE_DENSITY = 0.00055;

const SKY = /* glsl */ `
  varying vec3 vWay;
  uniform sampler2D uSky;
  uniform vec3 uHaze, uGround, uSun;
  uniform float uSunShare;
  void main() {
    vec3 way = normalize(vWay);
    float up = asin(clamp(way.y, -1.0, 1.0)) / 3.14159265 * 180.0;
    vec2 at = vec2(fract(atan(way.z, way.x) / 6.2831853), (max(up, -${BELOW}.0 + 0.3) + ${BELOW}.0) / ${90 + BELOW}.0);
    vec3 code = textureLod(uSky, at, 0.0).rgb;
    vec3 light = (exp2(code * ${Math.log2(1 + STEEP * BRIGHTEST).toFixed(6)}) - 1.0) / ${STEEP}.0;
    light = mix(uHaze, light, smoothstep(-0.5, 5.0, up));
    // The sun: small and far brighter than anything else
    float toSun = dot(way, uSun);
    light += vec3(1.0, 0.93, 0.8) * (smoothstep(0.99995, 0.99999, toSun) * 90.0 + pow(max(toSun, 0.0), 900.0) * 1.6) * uSunShare;
    gl_FragColor = vec4(mix(light, uGround, 1.0 - smoothstep(-2.5, -0.2, up)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class Sky {
  /** Towards the sun. */
  readonly sun = new THREE.Vector3();
  readonly light = new SunLight(0xffdcb0, 5.4);
  /** The light that comes from the whole sky into the shade. */
  readonly shade = new THREE.Color(0.36, 0.41, 0.48);
  readonly environment: THREE.Texture;
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly target: THREE.WebGLRenderTarget;
  private readonly picture: THREE.Texture;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, picture: THREE.Texture, { shadowSize, shadowReach }: { shadowSize: number; shadowReach: number }) {
    picture.colorSpace = THREE.NoColorSpace;
    picture.generateMipmaps = false;
    picture.minFilter = THREE.LinearFilter;
    picture.wrapS = THREE.RepeatWrapping;
    this.picture = picture;
    this.sun.set(Math.cos(SUN.up * DEGREE) * Math.cos(SUN.around * DEGREE), Math.sin(SUN.up * DEGREE), Math.cos(SUN.up * DEGREE) * Math.sin(SUN.around * DEGREE));
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
      uniforms: { uSky: { value: picture }, uHaze: { value: HAZE }, uGround: { value: HAZE.clone() }, uSun: { value: this.sun }, uSunShare: { value: 1 } },
      vertexShader: "varying vec3 vWay;\nvoid main() { vWay = position; vec4 at = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = at.xyww; }",
      fragmentShader: SKY, side: THREE.BackSide, depthWrite: false,
    }));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 10; // after everything else, only where nothing is
    this.environment = (this.target = this.makeEnvironment(renderer)).texture;
    scene.add(this.dome);
    scene.environment = this.environment;
    scene.fog = new THREE.FogExp2(HAZE, HAZE_DENSITY);

    // Two layers of shadows: a sharp one near the eye, and one as far as shadowReach
    const { shadow } = this.light;
    this.light.position.copy(this.sun);
    this.light.castShadow = true;
    shadow.mapSize.setScalar(shadowSize);
    shadow.camera.near = 1;
    shadow.camera.far = shadowReach;
    shadow.bias = -0.00025;
    shadow.normalBias = 0.07;
    scene.add(this.light);
  }

  /** What shiny things mirror: the sky above, and grass below. The sun comes from its own light. */
  private makeEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const { uniforms } = this.dome.material;
    const room = new THREE.Scene();
    room.add(this.dome);
    uniforms.uGround.value.setRGB(0.13, 0.15, 0.1);
    uniforms.uSunShare.value = 0;
    const maker = new THREE.PMREMGenerator(renderer);
    const target = maker.fromScene(room, 0, 0.1, 10);
    maker.dispose();
    uniforms.uGround.value.copy(HAZE);
    uniforms.uSunShare.value = 1;
    return target;
  }

  dispose() {
    this.dome.geometry.dispose();
    this.dome.material.dispose();
    this.target.dispose();
    this.picture.dispose();
    this.light.dispose();
  }
}
