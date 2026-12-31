// Light that shines through thin things: leaves, blades of grass, petals, cloth and the caps of
// mushrooms. It is a part of the sun's own step in air.ts, so that whatever lies in the shade stays
// dark, and so do clouds. A material switches it on with THIN and says in its shader how thin it is.

import type * as THREE from "three";

/** For the defines of a material. */
export const THIN = { AIR_THIN: "" };

/** Adds it to a material that three.js has made. */
export function letThrough<M extends THREE.Material>(material: M): M {
  material.defines = { ...material.defines, ...THIN };
  return material;
}

/** Goes to the start of every shader. */
export const THROUGH_TOP = /* glsl */ `
#ifdef AIR_THIN
/** The colour that light has once it is through, and how much of it gets through: none until a material says so. */
vec4 airThin = vec4(0.0);
/** The shade that something thin casts on its own other side doesn't count: that is as many metres deep. */
float airThinDeep = 0.0;
/** 1 for leaves, which stand in all directions, whatever their normals say. */
float airThinLoose = 0.0;
/** toSun, toEye and facing: directions as the camera sees them. Brightest when you look towards the sun. */
float airThrough(vec3 toSun, vec3 toEye, vec3 facing) {
  float behind = mix(clamp(0.25 - 0.75 * dot(facing, toSun), 0.0, 1.0), 0.5, airThinLoose);
  return behind * (0.5 + 1.9 * pow(max(0.0, -dot(toEye, toSun)), 4.0));
}
#endif`;

/** For the sun's step, before its light is dimmed by shadows. */
export const THROUGH_BEFORE = "#ifdef AIR_THIN\n  vec3 airUnshaded = directLight.color;\n  float airThinLit = 1.0;\n#endif";

/** Where shadows are looked up. airShadow and airEdge are those of air.ts. far is the depth of the shadow cameras in metres. */
export const throughShadow = (far: number) => /* glsl */ `
#ifdef AIR_THIN
  airThinLit = airShadow;
  if ( airThin.a > 0.0 && airThinDeep > 0.0 ) {
    int airMap = airEdge < 1.0 ? 0 : 1;
    if ( airMap == 0 ) {
      directionalLightShadow = directionalLightShadows[ 0 ];
      airThinLit = getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias - airThinDeep / ${far.toFixed(1)}, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] );
    }
    #if NUM_DIR_LIGHT_SHADOWS > 1
    else {
      directionalLightShadow = directionalLightShadows[ 1 ];
      airThinLit = getShadow( directionalShadowMap[ 1 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias - airThinDeep / ${far.toFixed(1)}, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 1 ] );
    }
    #endif
  }
#endif`;

/** After the sun has shone onto it. airShade is that of the clouds. */
export const THROUGH_AFTER = /* glsl */ `
#ifdef AIR_THIN
  if ( airThin.a > 0.0 ) reflectedLight.directDiffuse += airUnshaded * airThinLit * airShade * airThin.rgb * ( airThin.a * RECIPROCAL_PI * airThrough( directLight.direction, geometryViewDir, geometryNormal ) );
#endif`;
