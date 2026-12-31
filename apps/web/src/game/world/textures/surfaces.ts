// What things are made of, up close: plaster, wood, stone, tiles, cloth, bark, earth and so on. The
// graphics card draws one small picture of each when the game starts, all without a seam at
// their edges. Every picture holds light and dark (r), something of its own (g), and which way the
// surface leans (b, a).

import * as THREE from "three";

/** In the order in which the pictures lie on top of each other. */
export const STUFFS = ["plain", "plaster", "wood", "stone", "masonry", "roof", "cloth", "straw", "metal", "bark", "rock", "grass", "earth", "sand", "litter", "snow", "flesh"] as const;
export type Stuff = (typeof STUFFS)[number];
export const layerOf = (stuff: Stuff) => STUFFS.indexOf(stuff);

/** Shared by every material that shows a surface; filled in by drawSurfaces. */
export const surfaceUniforms = { uSurfaces: { value: null as THREE.Texture | null } };
/** The photos of plaster and cliffs (see real/assets.ts), and whether they are there. */
export const photoUniforms = {
  uGrainBake: { value: null as THREE.Texture | null }, uWearBake: { value: null as THREE.Texture | null }, uHasBake: { value: false },
  uSkins: { value: null as THREE.Texture | null }, uBumps: { value: null as THREE.Texture | null }, uReal: { value: 0 } };

const DRAW = /* glsl */ `
  precision highp float;
  uniform float uLayer;
  uniform float uSize;
  varying vec2 vAt;

  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  /** Exactly the same number in every cell, or thin lines would show where cells meet. */
  vec2 whole(vec2 i, vec2 per) { return floor(mod(i, per) + 0.5); }
  /** Smooth noise that repeats after "per" cells. */
  float noise(vec2 p, vec2 per) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 a = whole(i, per), b = whole(i + 1.0, per);
    return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y);
  }
  float clouds(vec2 uv, vec2 per, float seed) {
    float sum = 0.0, share = 0.5;
    for (int i = 0; i < 5; i++) { sum += share * noise(uv * per + seed, per); per *= 2.0; share *= 0.5; seed = floor(seed * 1.7 + 3.0); }
    return sum / 0.97;
  }
  /** Distance to the nearest two of many scattered points, and a number for the nearest. */
  vec3 cells(vec2 uv, float per, float loose) {
    vec2 p = uv * per, i = floor(p), f = fract(p);
    vec3 best = vec3(9.0, 9.0, 0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y), c = whole(i + o, vec2(per));
      float d = length(o + mix(vec2(0.5), vec2(hash(c + 7.0), hash(c + 31.0)), loose) - f);
      if (d < best.x) best = vec3(d, best.x, hash(c + 3.0)); else if (d < best.y) best.y = d;
    }
    return best;
  }
  /** Leaves or blades that lie about, each turned its own way. x: the leaf, y: which one. */
  vec2 scattered(vec2 uv, float per, float seed, float wide, float vein) {
    vec2 p = uv * per, i = floor(p), f = fract(p);
    vec2 best = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y), c = whole(i + o, vec2(per)) + seed;
      float turn = hash(c) * 6.283, order = hash(c + 5.0);
      vec2 d = f - o - vec2(hash(c + 11.0), hash(c + 17.0));
      d = vec2(d.x * cos(turn) - d.y * sin(turn), d.x * sin(turn) + d.y * cos(turn));
      float leaf = smoothstep(1.0, 0.8, length(d / vec2(wide * (1.0 - 0.9 * abs(d.y)), 0.46)));
      leaf *= 1.0 - vein * smoothstep(0.03, 0.0, abs(d.x));
      if (leaf > 0.2 && order > best.y) best = vec2(leaf, order);
    }
    return best;
  }

  /** x: height, y: light and dark, z: something of its own. */
  vec3 surface(vec2 uv) {
    int layer = int(uLayer + 0.5);
    float fine = clouds(uv, vec2(24.0), 3.0), broad = clouds(uv, vec2(4.0), 11.0);
    if (layer == 1) { // plaster: spread by hand, with a few hairline cracks
      float sweep = clouds(uv + 0.03 * vec2(broad, -broad), vec2(7.0, 11.0), 5.0);
      vec3 c = cells(uv + 0.035 * (fine - 0.5), 5.0, 0.95);
      float crack = smoothstep(0.022, 0.0, c.y - c.x) * smoothstep(0.55, 0.75, noise(uv * 6.0, vec2(6.0)));
      float h = sweep * 0.7 + fine * 0.35 - crack * 0.5;
      return vec3(h * 0.05, 0.5 + 0.3 * (sweep - 0.5) + 0.22 * (fine - 0.5) - 0.2 * crack, broad);
    }
    if (layer == 2) { // wood: long fibres, rings and a few knots; the grain runs up
      vec2 knotAt = uv * vec2(3.0, 2.0);
      vec3 k = cells(uv * vec2(1.0, 0.5) + vec2(0.0, 0.0), 2.0, 0.9);
      float knot = smoothstep(0.16, 0.0, k.x) * step(0.55, k.z);
      float bend = clouds(uv, vec2(3.0, 1.0), 2.0) * 1.7 + knot * 0.9;
      float ring = 0.5 + 0.5 * sin((uv.x * 9.0 + bend) * 6.2832);
      float fibre = noise(uv * vec2(150.0, 5.0), vec2(150.0, 5.0)) * 0.55 + noise(uv * vec2(70.0, 3.0) + 9.0, vec2(70.0, 3.0)) * 0.45;
      float split = smoothstep(0.8, 0.95, noise(uv * vec2(38.0, 2.0) + 21.0, vec2(38.0, 2.0)));
      float h = ring * 0.4 + fibre * 0.5 - split * 0.9 - knot * 0.2;
      return vec3(h * 0.016, 0.52 + 0.2 * (ring - 0.5) + 0.34 * (fibre - 0.5) - 0.3 * split - 0.3 * knot, fibre);
    }
    if (layer == 3) { // stone: sawn, with pits and grains
      vec3 c = cells(uv, 30.0, 1.0);
      float pit = smoothstep(0.32, 0.05, c.x) * step(0.72, c.z);
      float h = broad * 0.5 + fine * 0.5 - pit * 0.7;
      return vec3(h * 0.05, 0.5 + 0.35 * (fine - 0.5) + 0.3 * (broad - 0.5) - 0.18 * pit + 0.1 * (c.z - 0.5), c.z);
    }
    if (layer == 4) { // masonry: rows of blocks with mortar
      float rows = 6.0;
      vec2 w = uv + 0.008 * vec2(clouds(uv, vec2(9.0), 1.0) - 0.5, clouds(uv, vec2(9.0), 7.0) - 0.5);
      float row = floor(w.y * rows);
      float along = w.x * 4.0 + 0.5 * mod(row, 2.0) + 0.3 * hash(vec2(mod(row, rows), 5.0));
      vec2 block = vec2(floor(along), mod(row, rows));
      vec2 in01 = vec2(fract(along), fract(w.y * rows));
      vec2 edge = min(in01, 1.0 - in01) * vec2(0.25, 1.0 / rows);
      float own = hash(vec2(mod(block.x, 4.0), block.y) + 2.0);
      float face = smoothstep(0.002, 0.016, min(edge.x, edge.y));
      float h = face * (0.75 + 0.25 * own) + 0.25 * fine * face;
      return vec3(h * 0.03, 0.42 + 0.14 * face + 0.22 * (own - 0.5) * face + 0.26 * (fine - 0.5), own);
    }
    if (layer == 5) { // roof: rounded tiles in rows, each lying on the one below
      vec2 grid = vec2(6.0, 4.0);
      float row = floor(uv.y * grid.y);
      vec2 p = vec2(uv.x * grid.x + 0.5 * mod(row, 2.0), uv.y * grid.y);
      vec2 tile = vec2(mod(floor(p.x), grid.x), mod(row, grid.y)), f = fract(p);
      float own = hash(tile + 4.0);
      float round = f.y + 0.32 * pow(abs(f.x * 2.0 - 1.0), 2.6); // 0 at its lower rim
      float gap = smoothstep(0.0, 0.07, min(f.x, 1.0 - f.x));
      float rim = smoothstep(0.98, 0.86, round);
      float h = (rim * (0.25 + 0.75 * f.y) + (1.0 - rim) * 0.12) * mix(0.75, 1.0, gap) + 0.12 * fine;
      return vec3(h * 0.045, 0.5 + 0.24 * (own - 0.5) + 0.22 * (fine - 0.5) - 0.24 * (1.0 - rim) - 0.16 * (1.0 - gap) + 0.08 * f.y * rim, own);
    }
    if (layer == 6) { // cloth: a weave, with soft folds
      vec2 t = uv * 64.0;
      float over = step(0.5, fract((floor(t.x) + floor(t.y)) * 0.5));
      float thread = mix(sin(fract(t.x) * 3.1416), sin(fract(t.y) * 3.1416), over);
      return vec3(thread * 0.0035 + broad * 0.05, 0.5 + 0.16 * (thread - 0.6) + 0.14 * (broad - 0.5) + 0.1 * (fine - 0.5), over);
    }
    if (layer == 7) { // straw and rope: twisted strands
      float strand = abs(sin((uv.x * 14.0 + uv.y * 10.0) * 3.1416));
      float hair = noise(uv * vec2(90.0, 60.0) , vec2(90.0, 60.0));
      return vec3(strand * 0.018 + hair * 0.005, 0.4 + 0.2 * strand + 0.25 * (hair - 0.5), strand);
    }
    if (layer == 8) { // metal: brushed and a little worn
      float brush = noise(uv * vec2(8.0, 140.0), vec2(8.0, 140.0));
      float worn = smoothstep(0.55, 0.8, broad * 0.6 + fine * 0.4);
      return vec3(brush * 0.0015 + fine * 0.006, 0.5 + 0.12 * (brush - 0.5) - 0.16 * worn, worn);
    }
    if (layer == 9) { // bark: deep furrows that part and meet again
      vec2 w = uv + vec2(0.05 * sin(uv.y * 12.566 + 6.0 * broad), 0.0);
      float furrow = 1.0 - abs(noise(w * vec2(11.0, 3.0), vec2(11.0, 3.0)) * 2.0 - 1.0);
      float small = 1.0 - abs(noise(w * vec2(26.0, 9.0) + 3.0, vec2(26.0, 9.0)) * 2.0 - 1.0);
      float h = 1.0 - pow(furrow, 3.0) * 0.8 - pow(small, 4.0) * 0.4 + fine * 0.2;
      return vec3(h * 0.05, 0.22 + 0.36 * h + 0.2 * (fine - 0.5), furrow);
    }
    if (layer == 10) { // rock: layers, cracks and broken faces
      float lean = uv.y * 7.0 + 1.6 * (clouds(uv, vec2(3.0), 6.0) - 0.5);
      float bed = abs(fract(lean) - 0.5) * 2.0;
      vec3 c = cells(uv + 0.05 * (fine - 0.5), 6.0, 1.0), d = cells(uv, 14.0, 1.0);
      float crack = smoothstep(0.06, 0.0, c.y - c.x);
      float h = 0.34 * smoothstep(0.0, 0.35, bed) + 0.4 * c.z + 0.16 * d.z + 0.35 * fine - 0.5 * crack;
      return vec3(h * 0.07, 0.42 + 0.2 * (c.z - 0.5) + 0.1 * (d.z - 0.5) + 0.4 * (fine - 0.5) - 0.3 * crack + 0.12 * smoothstep(0.0, 0.3, bed), bed);
    }
    if (layer == 11) { // grass from above: blades that lie over each other
      vec2 a = scattered(uv, 15.0, 2.0, 0.09, 0.2), b = scattered(uv + 0.31, 21.0, 60.0, 0.1, 0.2), c = scattered(uv + 0.62, 17.0, 90.0, 0.08, 0.2);
      float top = a.x * (0.7 + 0.3 * a.y), under = max(b.x * (0.5 + 0.3 * b.y), c.x * (0.4 + 0.3 * c.y));
      float blade = max(top, under * 0.75);
      return vec3((blade * 0.8 + fine * 0.4) * 0.022, 0.3 + 0.34 * blade + 0.3 * (fine - 0.5) + 0.16 * (broad - 0.5), blade);
    }
    if (layer == 12) { // earth: trodden, with flat stones in it
      vec2 w = uv + 0.012 * vec2(clouds(uv, vec2(12.0), 5.0) - 0.5, clouds(uv, vec2(12.0), 8.0) - 0.5) * 2.0;
      vec3 big = cells(w, 9.0, 1.0), small = cells(w + 0.3, 24.0, 1.0);
      float ra = 0.16 + 0.16 * hash(vec2(big.z, 1.0)), rb = 0.14 + 0.16 * hash(vec2(small.z, 2.0));
      float a = smoothstep(ra, ra * 0.72, big.x) * step(0.7, big.z), b = smoothstep(rb, rb * 0.7, small.x) * step(0.55, small.z);
      float h = 0.4 * broad + 0.45 * fine + max(a * 0.34, b * 0.2);
      return vec3(h * 0.035, 0.45 + 0.4 * (fine - 0.5) + 0.3 * (broad - 0.5) + max(a * (big.z - 0.72), b * (small.z - 0.66)) * 0.7, max(a, b * 0.75));
    }
    if (layer == 13) { // sand: ripples of the wind, and grains
      float wave = uv.y * 9.0 + 0.9 * (clouds(uv, vec2(3.0, 2.0), 4.0) - 0.5) * 2.0;
      float ripple = pow(0.5 + 0.5 * sin(wave * 6.2832), 0.7);
      float grain = hash(floor(uv * uSize) + 1.0);
      return vec3(ripple * 0.012 + fine * 0.012 + grain * 0.0008, 0.5 + 0.1 * (ripple - 0.5) + 0.16 * (fine - 0.5) + 0.16 * (grain - 0.5), grain);
    }
    if (layer == 14) { // forest floor: old leaves, needles and soil
      vec2 a = scattered(uv, 9.0, 2.0, 0.2, 0.35), b = scattered(uv + 0.37, 14.0, 40.0, 0.2, 0.35);
      float on = step(0.2, a.x), under = step(0.2, b.x) * (1.0 - on);
      float leaf = on * a.x + under * b.x * 0.7, own = on * a.y + under * b.y;
      return vec3((leaf * 0.5 + fine * 0.5) * 0.03, 0.32 + 0.24 * leaf + 0.24 * (own - 0.5) * step(0.1, leaf) + 0.34 * (fine - 0.5), own * step(0.1, leaf));
    }
    if (layer == 15) { // snow: soft drifts
      float drift = clouds(uv + 0.05 * broad, vec2(5.0, 3.0), 8.0);
      return vec3(drift * 0.05 + fine * 0.006, 0.5 + 0.12 * (drift - 0.5) + 0.05 * (fine - 0.5), hash(floor(uv * uSize)));
    }
    return vec3(fine * 0.02 + broad * 0.02, 0.5 + 0.2 * (fine - 0.5) + 0.12 * (broad - 0.5), broad);
  }

  void main() { gl_FragColor = vec4(surface(vAt), 1.0); }`;

/** From the height to the way the surface leans. */
const LEAN = /* glsl */ `
  uniform sampler2D uDrawn;
  uniform float uSize;
  varying vec2 vAt;
  void main() {
    float e = 1.0 / uSize;
    vec3 here = texture2D(uDrawn, vAt).rgb;
    vec2 lean = vec2(texture2D(uDrawn, vAt + vec2(e, 0.0)).r - texture2D(uDrawn, vAt - vec2(e, 0.0)).r, texture2D(uDrawn, vAt + vec2(0.0, e)).r - texture2D(uDrawn, vAt - vec2(0.0, e)).r) * uSize * 0.5;
    vec2 tilt = -lean / sqrt(1.0 + dot(lean, lean));
    gl_FragColor = vec4(clamp(here.g, 0.0, 1.0), clamp(here.b, 0.0, 1.0), tilt * 0.5 + 0.5);
  }`;

const VERTEX = "varying vec2 vAt;\nvoid main() { vAt = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";

/** Neither light nor dark, and flat: until the pictures are there. */
function blank(): THREE.DataArrayTexture {
  const texture = new THREE.DataArrayTexture(new Uint8Array(STUFFS.length * 4).fill(128), 1, 1, STUFFS.length);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Draws all pictures. size is how many pixels each has across. The programs for it are made ready
 * in the background while the island is built, so this doesn't hold up the start.
 */
export function drawSurfaces(renderer: THREE.WebGLRenderer, size: number, anisotropy: number): { dispose(): void } {
  const first = blank();
  surfaceUniforms.uSurfaces.value = first;
  const flat = { depthTest: false, depthWrite: false, vertexShader: VERTEX };
  const uSize = { value: size };
  const drawn = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const draw = new THREE.ShaderMaterial({ ...flat, uniforms: { uLayer: { value: 0 }, uSize }, fragmentShader: DRAW });
  const lean = new THREE.ShaderMaterial({ ...flat, uniforms: { uDrawn: { value: drawn.texture }, uSize }, fragmentShader: LEAN });
  const shape = new THREE.PlaneGeometry(2, 2);
  const sheets = [draw, lean].map((material) => Object.assign(new THREE.Mesh(shape, material), { frustumCulled: false }));
  const camera = new THREE.Camera();
  let target: THREE.WebGLArrayRenderTarget | null = null;
  let isGone = false;
  const free = () => { shape.dispose(); draw.dispose(); lean.dispose(); drawn.dispose(); };

  Promise.all(sheets.map((sheet) => renderer.compileAsync(sheet, camera))).then(() => {
    if (isGone) return;
    target = new THREE.WebGLArrayRenderTarget(size, size, STUFFS.length, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(anisotropy, renderer.capabilities.getMaxAnisotropy()),
    });
    const before = renderer.getRenderTarget();
    STUFFS.forEach((_, layer) => {
      draw.uniforms.uLayer.value = layer;
      renderer.setRenderTarget(drawn);
      renderer.render(sheets[0], camera);
      target!.texture.generateMipmaps = layer === STUFFS.length - 1; // once is enough, at the end
      renderer.setRenderTarget(target, layer);
      renderer.render(sheets[1], camera);
    });
    renderer.setRenderTarget(before);
    surfaceUniforms.uSurfaces.value = target.texture;
    first.dispose();
    free();
  });
  return {
    dispose() {
      isGone = true;
      free();
      first.dispose();
      target?.dispose();
      if (surfaceUniforms.uSurfaces.value === target?.texture) surfaceUniforms.uSurfaces.value = null;
    },
  };
}
