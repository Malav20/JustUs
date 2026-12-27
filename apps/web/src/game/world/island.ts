// Puts the island together, and moves what moves by itself.

import * as THREE from "three";
import { findFire } from "../rules/camps";
import { Solids } from "../rules/solids";
import { GLASS_COLORS, awakeOf, type Awake } from "../rules/story";
import { LIGHTHOUSE_HEIGHT, PLACES, TILES, type LandId } from "../rules/terrain";
import { Builder, makeBuildingMaterials, type Lamp } from "./builder";
import { boatHull } from "./furniture";
import { growGrass } from "./grass";
import { makeGround } from "./ground";
import { buildBeach, buildForest, buildHilltop, buildLighthouse, buildMeadowAndPond, buildSails, buildRaceStart, buildWindmill, buildWoodLanterns } from "./landmarks";
import { drawMaps, type LandMaps } from "./maps";
import { HOME_FLORA, growPlants } from "./plants";
import { fillSea } from "./sea";
import type { Season } from "../rules/seasons";
import { buildCottage } from "./cottage";
import { softDot } from "./puffs";
import { fillReef } from "./reef";
import { buildShore } from "./shore";
import { makeSky, type Sky } from "./sky";
import { snowy } from "./snow";
import { makeWeather } from "./weather";
import { buildVillage } from "./village";
import { makeWonders } from "./wonders";

export interface Quality {
  shadowSize: number;
  grass: number;
  /** Snowflakes, petals or leaves in the air. */
  flakes: number;
  /** A computer, and not a tablet. */
  isRich: boolean;
}

export interface Island {
  solids: Solids;
  sky: Sky;
  /** What the story has woken up so far. */
  awake: Awake;
  update(time: number, seconds: number, focus: THREE.Vector3, camera: THREE.Camera): void;
  dispose(): void;
}

/** What a part of the world needs to build itself. */
export interface Site {
  scene: THREE.Scene;
  solids: Solids;
  maps: LandMaps;
  sky: Sky;
  season: Season;
  quality: Quality;
  keepClear: { x: number; z: number }[];
  /** Puts everything built in here together into one mesh, with its solids and lamps. */
  build(work: (b: Builder) => void): THREE.Group;
}

/** The time that parts of the world get in every frame. */
export interface Moment {
  dt: number;
  seconds: number;
  /** 0 by day, 1 at night. */
  dark: number;
  awake: Awake;
  /** Where you are, and where you look from. */
  focus: THREE.Vector3;
  camera: THREE.Camera;
  /** Whether you are close enough to an island to see its small things. */
  isNear(land: LandId): boolean;
}

export interface WorldPart {
  update(moment: Moment): void;
  dispose(): void;
}

/** From here on an island is only a shape in the haze: metres from its middle. */
const SEEN_WELL = 345;
// Real lights are costly, so only the nearest lamps have one
const LIT_LAMPS = { rich: 4, light: 2 };

export function makeIsland(scene: THREE.Scene, quality: Quality, season: Season, keepClear: { x: number; z: number }[]): Island {
  const solids = new Solids();
  const maps = drawMaps();
  const sky = makeSky(scene, quality.shadowSize, quality.isRich);
  const materials = makeBuildingMaterials(); // after the sky, which changes how materials are lit
  sky.uniforms.uSnow.value = season === "winter" ? 1 : 0;
  sky.uniforms.uAutumn.value = season === "autumn" ? 1 : 0;
  const showSurfaces = materials.plain.onBeforeCompile;
  materials.plain.onBeforeCompile = (shader, renderer) => {
    showSurfaces(shader, renderer);
    shader.uniforms.uSnow = sky.uniforms.uSnow;
    shader.fragmentShader = snowy(shader.fragmentShader);
  };
  const groups: THREE.Object3D[] = [];
  const lamps: Lamp[] = [];
  const build = (work: (b: Builder) => void): THREE.Group => {
    const b = new Builder(solids);
    work(b);
    const group = b.finish(materials);
    lamps.push(...b.lamps);
    groups.push(group);
    scene.add(group);
    return group;
  };

  /** Small things on your island, which nobody sees from across the sea. */
  const details: THREE.Object3D[] = [];
  build((b) => buildVillage(b, maps));
  // Trodden ground round the camp fire, so that no grass grows through it
  const camp = findFire("home")!;
  for (let k = 0; k < 6; k++) maps.clear(camp.x, camp.z, 7.4, 3.6, (k * Math.PI) / 6);
  build((b) => buildLighthouse(b, maps));
  build(buildHilltop);
  details.push(build(buildBeach), build(buildForest), build(buildWoodLanterns));
  build((b) => buildCottage(b, maps));
  details.push(build(buildRaceStart), build(buildMeadowAndPond));
  let axle = new THREE.Vector3();
  build((b) => { axle = buildWindmill(b, maps); });
  const sails = build(buildSails);
  const facing = -2.2;
  sails.position.copy(axle).add(new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing)).multiplyScalar(1.75));
  sails.rotation.order = "YXZ";
  sails.rotation.y = facing;

  const { x, z } = PLACES.pier;
  const boats = [
    { at: [x - 3.2, z + 17], yaw: 0.06, colors: ["#d9483b", "#fbf5ea"], hasSail: true },
    { at: [x + 3.3, z + 21], yaw: -0.08, colors: ["#4f8fb0", "#ffe08a"], hasSail: false },
  ].map(({ at, yaw, colors, hasSail }) => {
    const boat = build((b) => {
      boatHull(b, colors[0], colors[1]);
      if (!hasSail) return;
      b.tube(0, 0.1, -0.35, 0.06, 0.05, 4.2, "#7a5233", {}, 7);
      const sail = new THREE.BufferGeometry().setFromPoints([[0, 0.95, -0.25], [0, 0.95, 1.6], [0, 4.1, -0.3]].map((p) => new THREE.Vector3(...(p as [number, number, number]))));
      b.shape(sail, 0, 0, 0, "#fff6e6");
    });
    boat.position.set(at[0], 0, at[1]);
    boat.rotation.y = yaw;
    solids.add({ x: at[0], z: at[1], bottom: -0.3, top: 0.4, halfWidth: 0.72, halfDepth: 1.7, yaw, rise: 0, radius: 0 });
    return boat;
  });

  const site: Site = { scene, solids, maps, sky, season, quality, keepClear, build };
  const worlds: WorldPart[] = [buildShore(site), fillReef(site)];

  const ground = makeGround(scene, maps, sky);
  const plants = growPlants(scene, solids, sky, keepClear, HOME_FLORA);
  const grass = growGrass(scene, maps, sky, quality.grass);
  const weather = makeWeather(scene, sky, season, quality.flakes);
  const sea = fillSea(scene, maps, sky, quality.isRich);
  const beam = makeBeam(scene);
  const halos = makeHalos(scene, lamps);
  const fireflies = makeFireflies(scene);
  const wonders = makeWonders(scene);
  let sailSpeed = 0;
  let sailTurn = 0;
  let last = 0;
  const beamColor = new THREE.Color();

  const litLamps = quality.isRich ? LIT_LAMPS.rich : LIT_LAMPS.light;
  const lights = Array.from({ length: litLamps }, () => {
    const light = new THREE.PointLight("#ffbf73", 0, 10, 1.6);
    scene.add(light);
    return light;
  });

  const island: Island = {
    solids,
    sky,
    awake: awakeOf(new Set()),
    update(time, seconds, focus, camera) {
      const { awake } = island;
      const dt = Math.max(0, Math.min(0.1, seconds - last));
      last = seconds;
      sky.update(time, seconds, focus, camera);
      grass.update(seconds, focus);
      // Neither in the cottage nor under water
      const isUnderSky = focus.y < 200 && camera.position.y > 0;
      weather.update(camera, isUnderSky);
      sea.update(focus, camera);
      const dark = sky.uniforms.uDark.value;
      const flicker = 1 + 0.03 * Math.sin(seconds * 11) * Math.sin(seconds * 3.7);
      materials.glow.emissiveIntensity = dark * 1.15 * flicker;
      const lit = lamps.filter((lamp) => !lamp.wakes || lamp.wakes(awake));
      const nearest = lit
        .map((lamp) => ({ lamp, distance: lamp.position.distanceTo(focus) }))
        .sort((a, b) => a.distance - b.distance);
      lights.forEach((light, i) => {
        const { lamp, distance } = nearest[i];
        // Fades out before the next lamp takes its light over
        const share = Math.max(0, Math.min(1, (nearest[litLamps].distance - distance) / 3));
        light.position.copy(lamp.position);
        light.distance = lamp.reach;
        light.intensity = dark * 26 * share * flicker;
      });
      beam.rotation.y = seconds * 0.45;
      beam.material.opacity = 0.26 * dark;
      beam.visible = dark > 0.02 && awake.light;
      // The light goes slowly through all six colours
      const hue = seconds * 0.12;
      beam.material.color.set(GLASS_COLORS[Math.floor(hue) % 6]).lerp(beamColor.set(GLASS_COLORS[(Math.floor(hue) + 1) % 6]), hue % 1).lerp(beamColor.set("#fff3cf"), 0.35);
      // On computers most of the glow comes from render/glow.ts
      halos.material.opacity = (quality.isRich ? 0.13 : 0.4) * dark * flicker;
      halos.visible = dark > 0.02;
      lamps.forEach((lamp, i) => { if (lamp.wakes) halos.geometry.getAttribute("position").setY(i, lamp.wakes(awake) ? lamp.position.y : -999); });
      halos.geometry.getAttribute("position").needsUpdate = true;
      wonders.update(seconds, dark, awake);
      const isNear = (land: LandId) => {
        const { x, z } = TILES.find((tile) => tile.id === land)!;
        return Math.hypot(focus.x - x, focus.z - z) < SEEN_WELL;
      };
      plants.setNear(isNear("home"));
      details.forEach((group) => { group.visible = isNear("home"); });
      worlds.forEach((part) => part.update({ dt, seconds, dark, awake, focus, camera, isNear }));
      fireflies.update(seconds, isUnderSky ? dark : 0, focus);
      sailSpeed += ((awake.mill ? 0.45 : 0) - sailSpeed) * (1 - Math.exp(-0.5 * dt)); // they take a while to get going
      sailTurn -= sailSpeed * dt;
      sails.rotation.z = sailTurn + 0.3;
      boats.forEach((boat, i) => {
        boat.position.y = 0.05 * Math.sin(seconds * 1.1 + i * 2) - 0.08;
        boat.rotation.z = 0.035 * Math.sin(seconds * 0.9 + i);
        boat.rotation.x = 0.025 * Math.sin(seconds * 0.7 + i * 3);
      });
    },
    dispose() {
      for (const group of groups) {
        group.removeFromParent();
        group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      }
      for (const mesh of [beam, halos, fireflies.points]) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      halos.material.map?.dispose();
      lights.forEach((light) => { light.removeFromParent(); light.dispose(); });
      materials.plain.dispose();
      materials.glow.dispose();
      worlds.forEach((part) => part.dispose());
      [weather, wonders, fireflies, sea, grass, plants, ground, sky, maps].forEach((part) => part.dispose());
    },
  };
  return island;
}

/** The lighthouse's two turning beams. */
function makeBeam(scene: THREE.Scene) {
  const long = 75;
  const cone = new THREE.CylinderGeometry(0.4, 7, long, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, long / 2);
  const positions = [...cone.toNonIndexed().getAttribute("position").array];
  const both = new THREE.BufferGeometry();
  const points = [...positions, ...positions.map((v, i) => (i % 3 === 1 ? v : -v))];
  both.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  // Fades out with distance
  const colors = points.flatMap((v, i) => (i % 3 === 2 ? [0, 0, 0].fill(Math.max(0, 1 - Math.abs(v) / long) ** 1.6) : []));
  both.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(both, new THREE.MeshBasicMaterial({
    color: "#ffe9b0", vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  }));
  mesh.position.set(PLACES.lighthouse.x, LIGHTHOUSE_HEIGHT + 16.1, PLACES.lighthouse.z);
  mesh.renderOrder = 3;
  scene.add(mesh);
  return mesh;
}

/** A soft glow round every lamp. */
function makeHalos(scene: THREE.Scene, lamps: Lamp[]) {
  const geometry = new THREE.BufferGeometry().setFromPoints(lamps.map((lamp) => lamp.position));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({
    map: softDot(), color: "#ffb95e", size: 4.2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  points.renderOrder = 3;
  scene.add(points);
  return points;
}

/** They come out in the dark, near whoever is looking. */
function makeFireflies(scene: THREE.Scene) {
  const count = 70;
  const seeds = Array.from({ length: count }, () => [Math.random(), Math.random(), Math.random(), Math.random()]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const map = softDot();
  const material = new THREE.PointsMaterial({ map, color: "#e2ff8a", size: 0.3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  scene.add(points);
  const span = 44;
  return {
    points,
    update(seconds: number, dark: number, focus: THREE.Vector3) {
      points.visible = dark > 0.5 && focus.y < 200;
      if (!points.visible) return;
      material.opacity = (dark - 0.5) * 2;
      const position = geometry.getAttribute("position");
      seeds.forEach(([a, b, c, d], i) => {
        const wrap = (home: number, center: number) => center + ((((home * span - center) % span) + span * 1.5) % span) - span / 2;
        const x = wrap(a, focus.x) + Math.sin(seconds * (0.3 + c * 0.4) + d * 9) * 1.6;
        const z = wrap(b, focus.z) + Math.cos(seconds * (0.25 + d * 0.4) + c * 9) * 1.6;
        const isLit = Math.sin(seconds * (0.8 + c) + d * 20) > -0.2;
        position.setXYZ(i, x, isLit ? focus.y + 0.5 + c * 1.6 + Math.sin(seconds * 0.9 + a * 9) * 0.3 : -50, z);
      });
      position.needsUpdate = true;
    },
    dispose: () => map.dispose(),
  };
}
