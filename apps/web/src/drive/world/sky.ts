// The photographed sky, the sun, and the light both throw on everything (models/drive/pictures.py
// makes the picture).

import * as THREE from "three";

// These come from pictures.py
const BRIGHTEST = 16, STEEP = 32;
const BELOW = 6; // degrees below the horizon that are in the picture
const SUN = { up: 47.9, around: 214.2 };
const DEGREE = Math.PI / 180;

/** The colour of the haze at the horizon. Far things fade into it. */
export const HAZE = new THREE.Color(0.46, 0.53, 0.66);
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
  readonly light = new THREE.DirectionalLight(0xfff1dc, 5.2);
  readonly environment: THREE.Texture;
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly target: THREE.WebGLRenderTarget;
  private readonly picture: THREE.Texture;
  private readonly around: number;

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

    this.around = shadowReach;
    const { shadow } = this.light;
    this.light.castShadow = true;
    shadow.mapSize.setScalar(shadowSize);
    shadow.camera.left = shadow.camera.bottom = -shadowReach;
    shadow.camera.right = shadow.camera.top = shadowReach;
    shadow.camera.near = 1;
    shadow.camera.far = 320;
    shadow.bias = -0.0003;
    shadow.normalBias = 0.035;
    scene.add(this.light, this.light.target);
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

  /** Shadows are drawn around this place, in steps of whole pixels so that they don't crawl. */
  update(middle: THREE.Vector3) {
    const { light, sun, around } = this;
    const pixel = (around * 2) / light.shadow.mapSize.x;
    const right = new THREE.Vector3(0, 1, 0).cross(sun).normalize(), up = new THREE.Vector3().crossVectors(sun, right);
    const a = Math.round(middle.dot(right) / pixel) * pixel, b = Math.round(middle.dot(up) / pixel) * pixel;
    light.target.position.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(sun, middle.dot(sun));
    light.position.copy(light.target.position).addScaledVector(sun, 160);
  }

  dispose() {
    this.dome.geometry.dispose();
    this.dome.material.dispose();
    this.target.dispose();
    this.picture.dispose();
    this.light.dispose();
  }
}
