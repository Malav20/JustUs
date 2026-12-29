// The photographed sky, the sun, and the light both throw on everything (models/drive/pictures.py
// makes the picture).

import * as THREE from "three";
import { SunLight } from "three/addons/lights/SunLight.js";

// These come from pictures.py
const BRIGHTEST = 16, STEEP = 32;
const BELOW = 6; // degrees below the horizon that are in the picture
const SUN = { up: 24, around: 229.5 };
const HILLS = { low: -1, high: 13 }; // degrees that the picture of the mountains covers
const DEGREE = Math.PI / 180;

/** The colour of the haze at the horizon. Far things fade into it. */
export const HAZE = new THREE.Color(0.53, 0.56, 0.52);
const HAZE_DENSITY = 0.00055;

/** The light that comes from the sky in one direction. calm: 0 for the picture of the sky, more for the light in the
 * shade, which also comes from clouds and land beyond the photo and is less blue. */
export const SKY_LIGHT = /* glsl */ `
  uniform sampler2D uSky, uHills;
  uniform vec3 uHaze0, uSun;
  vec3 skyLight(vec3 way, float calm) {
    float up = asin(clamp(way.y, -1.0, 1.0)) / 3.14159265 * 180.0;
    vec2 at = vec2(fract(atan(way.z, way.x) / 6.2831853), (max(up, -${BELOW}.0 + 0.3) + ${BELOW}.0) / ${90 + BELOW}.0);
    vec3 code = textureLod(uSky, at, 0.0).rgb;
    vec3 light = (exp2(code * ${Math.log2(1 + STEEP * BRIGHTEST).toFixed(6)}) - 1.0) / ${STEEP}.0;
    light = mix(uHaze0, light, smoothstep(-0.5, 5.0, up));
    // The mountains (models/drive/world/mountains.py). None in the north: there is the open sea
    float rise = (up - ${HILLS.low.toFixed(1)}) / ${(HILLS.high - HILLS.low).toFixed(1)};
    // Below their foot the land goes on, or the end of the world would be a white strip
    if (rise < 1.0) {
      vec4 hill = textureLod(uHills, vec2(at.x, max(rise, 0.06)), 0.0);
      float north = -way.z / max(length(way.xz), 0.001);
      light = mix(light, hill.rgb * hill.rgb * 2.0, hill.a * (1.0 - smoothstep(-0.05, 0.1, north)));
    }
    return mix(light, vec3(dot(light, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.03, 1.0, 0.94), calm);
  }`;

const SKY = /* glsl */ `
  varying vec3 vWay;
  uniform float uCalm;
  uniform vec3 uGround;
  uniform float uSunShare;
  ${SKY_LIGHT}
  void main() {
    vec3 way = normalize(vWay), light = skyLight(way, 0.0);
    float up = asin(clamp(way.y, -1.0, 1.0)) / 3.14159265 * 180.0;
    // The sun: small and far brighter than anything else
    float toSun = dot(way, uSun);
    light += vec3(1.0, 0.93, 0.8) * (smoothstep(0.99995, 0.99999, toSun) * 90.0 + pow(max(toSun, 0.0), 900.0) * 1.6) * uSunShare;
    light = mix(light, vec3(dot(light, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.03, 1.0, 0.94), uCalm);
    gl_FragColor = vec4(mix(light, uGround, 1.0 - smoothstep(-16.0, -9.0, up)), 1.0);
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
  readonly haze = { color: HAZE, density: HAZE_DENSITY };
  /** What SKY_LIGHT needs. */
  readonly uniforms: { uSky: { value: THREE.Texture }; uHills: { value: THREE.Texture }; uHaze0: { value: THREE.Color }; uSun: { value: THREE.Vector3 } };
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly target: THREE.WebGLRenderTarget;
  private readonly pictures: THREE.Texture[];

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, { picture, mountains }: { picture: THREE.Texture; mountains: THREE.Texture }, { shadowSize, shadowReach }: { shadowSize: number; shadowReach: number }) {
    this.pictures = [picture, mountains];
    for (const one of this.pictures) {
      one.colorSpace = THREE.NoColorSpace;
      one.generateMipmaps = false;
      one.minFilter = THREE.LinearFilter;
      one.wrapS = THREE.RepeatWrapping;
      one.wrapT = THREE.ClampToEdgeWrapping;
    }
    this.sun.set(Math.cos(SUN.up * DEGREE) * Math.cos(SUN.around * DEGREE), Math.sin(SUN.up * DEGREE), Math.cos(SUN.up * DEGREE) * Math.sin(SUN.around * DEGREE));
    this.uniforms = { uSky: { value: picture }, uHills: { value: mountains }, uHaze0: { value: HAZE }, uSun: { value: this.sun } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uGround: { value: HAZE.clone() }, uSunShare: { value: 1 }, uCalm: { value: 0 } },
      vertexShader: "varying vec3 vWay;\nvoid main() { vWay = position; vec4 at = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = at.xyww; }",
      fragmentShader: SKY, side: THREE.BackSide, depthWrite: false,
    }));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 10; // after everything else, only where nothing is
    this.environment = (this.target = this.makeEnvironment(renderer)).texture;
    scene.add(this.dome);
    scene.environment = this.environment;
    scene.environmentIntensity = 1.95; // the photo is darker than its sun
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
    uniforms.uCalm.value = 0.5;
    const maker = new THREE.PMREMGenerator(renderer);
    const target = maker.fromScene(room, 0, 0.1, 10);
    maker.dispose();
    uniforms.uGround.value.copy(HAZE);
    uniforms.uSunShare.value = 1;
    uniforms.uCalm.value = 0;
    return target;
  }

  /** For mirrors: the sun's own light already shines there. */
  showSun(isShown: boolean) {
    this.dome.material.uniforms.uSunShare.value = isShown ? 1 : 0;
  }

  dispose() {
    this.dome.geometry.dispose();
    this.dome.material.dispose();
    this.target.dispose();
    this.pictures.forEach((one) => one.dispose());
    this.light.dispose();
  }
}
