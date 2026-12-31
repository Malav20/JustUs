// The air between you and everything: how the sky looks in each direction, the haze that takes on
// its colours, cloud shadows, and shadows far away. Every material of three.js gets it, because
// the shader pieces that they share are changed here once.

import * as THREE from "three";
import { cloudMap } from "./cloud-map";
import { THROUGH_AFTER, THROUGH_BEFORE, THROUGH_TOP, throughShadow } from "./through";
import { TONE_CURVE } from "./tone";

/** The same for every material. sky.ts keeps them up to date. */
export const AIR = {
  uAirTop: { value: new THREE.Color() },
  uAirHorizon: { value: new THREE.Color() },
  /** The light of the sun, or of the moon at night, and where it comes from. */
  uAirGlow: { value: new THREE.Color() },
  uAirSun: { value: new THREE.Vector3(0, 1, 0) },
  /** How warm the sky is round a low sun, how thick the haze is, how dark it is, and 1 under water. */
  uAirMood: { value: new THREE.Vector4(0, 1, 0, 0) },
  /** Clouds: how far they have drifted, how much of the sky they cover, and how dark their shadows are. */
  uAirClouds: { value: new THREE.Vector4(0, 0, 0.5, 0.5) },
  uAirCloudMap: { value: null as THREE.Texture | null },
  /** The clouds as a picture of the whole sky, see sky-map.ts. */
  uAirSkyMap: { value: null as THREE.Texture | null },
  /** The light of the whole sky and the ground from every side, as spherical harmonics (see hours.ts). */
  uAirAround: { value: Array.from({ length: 9 }, () => new THREE.Vector3()) },
  /** A photo of an evening sky with the sun in its middle (models/world/sky.py), and how much of it is seen. */
  uDayPhoto: { value: null as THREE.Texture | null },
  uDayShare: { value: 0 },
  uAirPhoto: { value: null as THREE.Texture | null },
  uAirGold: { value: 0 },
  /** 1 while the island is there: its soft light comes from uAirAround alone, and not from reflections as well. */
  uAirOwn: { value: 0 },
};

/** Needs AIR's uniforms. d is a direction; without the sun's disc and the stars. */
export const AIR_SHADER = /* glsl */ `
uniform vec3 uAirTop, uAirHorizon, uAirGlow, uAirSun;
uniform vec4 uAirMood, uAirClouds;
uniform sampler2D uAirCloudMap, uAirPhoto;
uniform sampler2D uDayPhoto;
uniform float uAirGold, uDayShare, uAirOwn;
uniform vec3 uAirAround[9];
/** What the sky and the ground shine onto a surface that faces this way. */
vec3 airAround(vec3 n) {
  return max(vec3(0.0), uAirAround[0] * 0.886227 + (uAirAround[1] * n.y + uAirAround[2] * n.z + uAirAround[3] * n.x) * 1.023328
    + (uAirAround[4] * n.x * n.y + uAirAround[5] * n.y * n.z + uAirAround[7] * n.x * n.z) * 0.858086
    + uAirAround[6] * (0.743125 * n.z * n.z - 0.247708) + uAirAround[8] * 0.429043 * (n.x * n.x - n.y * n.y));
}
/** The photo of the sky, sharp (0) or as soft as haze (6). */
vec3 airPhoto(vec3 d, float blur) {
  vec2 sunward = uAirSun.xz / max(0.001, length(uAirSun.xz));
  float across = atan(dot(d.xz, vec2(-sunward.y, sunward.x)), dot(d.xz, sunward) + 0.00001);
  vec3 kept = textureLod(uAirPhoto, vec2(across / 6.2831853 + 0.5, clamp((asin(clamp(d.y, -1.0, 1.0)) * 57.29578 + 5.0) / 95.0, 0.001, 0.999)), blur).rgb;
  kept *= kept;
  kept /= max(vec3(0.001), 1.0 - kept);
  // Darker clouds, brighter gaps, and less violet than the photo has
  float light = dot(kept, vec3(0.2126, 0.7152, 0.0722));
  return mix(vec3(light), kept, 0.86) * pow(light * 2.6 + 0.02, 0.2) * 0.96;
}
vec3 airSkyDrawn(vec3 d) {
  float up = max(d.y, 0.0);
  vec3 sky = mix(uAirHorizon, uAirTop, 1.0 - exp(-up * 4.6));
  sky *= 1.0 - 0.34 * up;
  float toSun = dot(d, uAirSun);
  // Warm air low above the horizon on the sun's side, and a cool, rosy belt opposite
  vec2 flatDir = d.xz / max(0.001, length(d.xz)), flatSun = uAirSun.xz / max(0.001, length(uAirSun.xz));
  float side = dot(flatDir, flatSun) * 0.5 + 0.5;
  float low = exp(-up * 5.5);
  sky = mix(sky, uAirGlow * 0.34, uAirMood.x * low * side * side * 0.85);
  sky = mix(sky, mix(uAirTop, uAirHorizon, 0.36) * 1.12, uAirMood.x * low * (1.0 - side) * 0.8);
  // Light scattered forward, wide and soft
  float wide = max(0.0, toSun * 0.5 + 0.5);
  float near = max(0.0, toSun);
  sky += uAirGlow * (0.055 * pow(wide, 7.0) + 0.16 * pow(near, 26.0) + 0.22 * pow(near, 160.0)) * smoothstep(-0.12, 0.05, uAirSun.y);
  return sky;
}
vec3 airSkySoft(vec3 d, float blur) {
  vec3 result = airSkyDrawn(d);
  if (uDayShare > 0.001 && d.y > 0.0) {
    // Match the photographic sun (24 degrees above the horizon) to the island's sun.
    float angle = atan(dot(d.xz, vec2(-uAirSun.z, uAirSun.x)), dot(d.xz, uAirSun.xz) + 0.00001);
    float elevation = degrees(asin(clamp(d.y, 0.0, 1.0)));
    float sunHeight = clamp(degrees(asin(clamp(uAirSun.y, 0.0, 1.0))), 10.0, 78.0);
    float aligned = elevation < sunHeight ? 24.0 * elevation / sunHeight : 24.0 + 66.0 * (elevation - sunHeight) / (90.0 - sunHeight);
    float h = mix(elevation, aligned, pow(max(0.0, cos(angle)), 4.0));
    vec3 rgb = textureLod(uDayPhoto, vec2(angle / 6.2831853 + 0.6375, (h + 6.0) / 96.0), blur).rgb;
    vec3 day = (exp2(rgb * 9.002815) - 1.0) / 32.0;
    result = mix(result, day, uDayShare * smoothstep(0.0, 0.12, d.y));
  }
  if (uAirGold > 0.001) result = mix(result, airPhoto(d, blur), uAirGold);
  return result;
}
vec3 airSky(vec3 d) { return airSkySoft(d, 0.0); }
/** The colour that far away things fade into. */
vec3 airHaze(vec3 d) {
  vec3 seen = airSkySoft(normalize(vec3(d.x, clamp(d.y, 0.0, 1.0) * 0.6 + 0.015, d.z)), 6.0);
  // Real evening haze is greyer than the sky behind it, except round the sun
  float sunny = max(0.0, dot(d, uAirSun));
  return mix(seen, mix(vec3(dot(seen, vec3(0.2126, 0.7152, 0.0722))), seen, 0.55 + 0.3 * sunny) * (0.74 + 0.16 * sunny), uAirGold);
}
/** 1 in the sun, less under a cloud. */
float airCloudShade(vec3 at) {
  vec2 p = (at.xz + uAirSun.xz / max(0.25, uAirSun.y) * (90.0 - at.y)) * 0.0021 + uAirClouds.xy;
  float cover = texture2D(uAirCloudMap, p).r * 0.75 + texture2D(uAirCloudMap, p * 2.7 + 0.31).g * 0.25;
  float shade = smoothstep(1.02 - uAirClouds.z, 1.3 - uAirClouds.z, cover + 0.35);
  return 1.0 - uAirClouds.w * shade * step(at.y, 190.0);
}`;

const FOG = /* glsl */ `
#ifdef USE_FOG
  float airFar = length(vAir);
  if (uAirMood.w > 0.5) {
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
  } else if (cameraPosition.y < 190.0) {
    vec3 airTo = vAir / max(0.001, airFar);
    // Thicker near the sea, thinner above: what lies between here and there, added up
    float airFall = 0.021;
    float airRise = airTo.y * airFar * airFall;
    float airMean = exp(-max(0.0, cameraPosition.y) * airFall) * (abs(airRise) < 0.001 ? 1.0 : (1.0 - exp(-airRise)) / airRise);
    float airShare = 1.0 - exp(-pow(airFar * 0.0031 * uAirMood.y * airMean, 1.25));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, airHaze(airTo), airShare);
  }
#endif`;

/** The wide shadow map of the sun, for mist.ts: where it is drawn, and how to get there from the world. */
export const SUN_SHADOW = { map: null as THREE.Texture | null, matrix: new THREE.Matrix4() };

/** From the nearest to the farthest that the shadow cameras of sky.ts see, in metres. */
export const SHADOW_DEPTH = 299;

let isInstalled = false;

/** Changes the shared shader pieces. Has to run before anything is drawn, and does its work once. */
export function installAir() {
  AIR.uAirCloudMap.value ??= cloudMap();
  if (isInstalled) return;
  isInstalled = true;
  const chunks = THREE.ShaderChunk as Record<string, string>;
  const change = (name: string, from: string | RegExp, to: string) => {
    const next = chunks[name].replace(from, to);
    if (next === chunks[name] && process.env.NODE_ENV === "development") console.warn(`three.js has changed its shader piece ${name}: see air.ts`);
    chunks[name] = next;
  };
  chunks.fog_pars_vertex = "#ifdef USE_FOG\n  varying float vFogDepth;\n  varying vec3 vAir;\n#endif";
  chunks.fog_vertex = "#ifdef USE_FOG\n  vFogDepth = -mvPosition.z;\n  vAir = mvPosition.xyz * mat3(viewMatrix);\n#endif";
  chunks.fog_pars_fragment = "#ifdef USE_FOG\n  uniform vec3 fogColor;\n  uniform float fogNear, fogFar;\n  varying float vFogDepth;\n  varying vec3 vAir;\n#endif";
  chunks.fog_fragment = FOG;
  // Lamps, windows, fires and crystals give this many times more light than their colour says, so
  // that they glow in the picture. The one place to make everything that glows stronger or weaker
  chunks.emissivemap_fragment += "\n  totalEmissiveRadiance *= 2.3;";
  // Things without light of their own, such as signs, flames and sparks, keep the colours they are
  // painted in, although the film curve would darken them
  const unlit = "#if !defined(STANDARD) && !defined(AIR_LIT)\n  gl_FragColor.rgb *= 1.65;\n#endif\n";
  chunks.tonemapping_fragment = `#define AIR_TONED\n${unlit}${chunks.tonemapping_fragment}`;
  chunks.colorspace_fragment = `#ifndef AIR_TONED\n${unlit}#ifdef TONE_MAPPING\n  gl_FragColor.rgb = toneMapping(gl_FragColor.rgb);\n#endif\n#endif\n${chunks.colorspace_fragment}`;
  chunks.common = `${chunks.common}\n#ifndef AIR_DONE\n#define AIR_DONE\n${AIR_SHADER}\n${THROUGH_TOP}\n#endif`;
  change("tonemapping_pars_fragment", "vec3 CustomToneMapping( vec3 color ) { return color; }", TONE_CURVE);

  // The first directional light is the sun with crisp shadows near you, the second only lends its
  // wide shadow map for everything farther away
  change("lights_fragment_begin", /directionalLight = directionalLights\[ i \];[\s\S]*?RE_Direct\( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight \);/, /* glsl */ `
    #if UNROLLED_LOOP_INDEX == 0
      directionalLight = directionalLights[ i ];
      getDirectionalLightInfo( directionalLight, directLight );
      ${THROUGH_BEFORE}
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        if ( receiveShadow ) {
          directionalLightShadow = directionalLightShadows[ 0 ];
          vec3 airNear = abs( vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w * 2.0 - 1.0 );
          float airEdge = smoothstep( 0.8, 0.97, max( airNear.x, airNear.y ) );
          float airShadow = 1.0;
          if ( airEdge < 1.0 ) airShadow = getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] );
          #if NUM_DIR_LIGHT_SHADOWS > 1
            if ( airEdge > 0.0 ) {
              directionalLightShadow = directionalLightShadows[ 1 ];
              airShadow = mix( airShadow, getShadow( directionalShadowMap[ 1 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 1 ] ), airEdge );
            }
          #endif
          ${throughShadow(SHADOW_DEPTH)}
          directLight.color *= airShadow;
        }
      #endif
      float airShade = airCloudShade( - vViewPosition * mat3( viewMatrix ) + cameraPosition );
      directLight.color *= airShade;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      ${THROUGH_AFTER}
    #endif`);
  change("lights_fragment_begin", "vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );", "vec3 irradiance = getAmbientLightIrradiance( ambientLightColor ) + airAround( geometryNormal * mat3( viewMatrix ) );");
  change("lights_fragment_maps", "irradiance += getIBLIrradiance( geometryNormal );", "irradiance += getIBLIrradiance( geometryNormal ) * ( 1.0 - uAirOwn );");
  shareAir();
}

/** Hands AIR to every material, whether or not it changes its shader itself. */
function shareAir() {
  type Hook = THREE.Material["onBeforeCompile"];
  const own = new WeakMap<THREE.Material, Hook>();
  const proto = THREE.Material.prototype;
  Object.defineProperty(proto, "onBeforeCompile", {
    configurable: true,
    get(this: THREE.Material): Hook {
      const hook = own.get(this); // looked up now, so that one hook may wrap the one before it
      return (shader, renderer) => {
        Object.assign(shader.uniforms, AIR);
        hook?.call(this, shader, renderer);
      };
    },
    set(this: THREE.Material, hook: Hook) { own.set(this, hook); },
  });
  proto.customProgramCacheKey = function () { return own.get(this)?.toString() ?? ""; };
}
