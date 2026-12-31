import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as terrain from "../src/game/rules/terrain.ts";
import * as solids from "../src/game/rules/solids.ts";
import * as materials from "../src/game/rules/materials.ts";
import * as gaits from "../src/game/animal/real/gaits.ts";

// Run the game's actual walker without a renderer or a DOM.
const source = readFileSync(new URL("../src/game/walker.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const modules = {
  three: THREE,
  "./animal/animal": { standingStill: () => ({ speed: 0, pose: "stand" }) },
  "./animal/make": { makeAnimal: () => ({ group: new THREE.Group(), coat: { species: "cat" }, update() {} }) },
  "./animal/real/gaits": gaits,
  "./animal/poses": { RUN_SPEED: 5.6, WALK_SPEED: 1.4 },
  "./rules/solids": solids, "./rules/materials": materials, "./rules/terrain": terrain,
};
const api = {};
new Function("require", "exports", code)((name) => modules[name], api);
const { Walker, STAY } = api;
const start = (walls = new solids.Solids()) => new Walker(new THREE.Scene(), walls, {}, 6, 87);

test("standing jump loads paws, reaches the same apex and lands at 20–120 fps", () => {
  for (const hz of [20, 30, 60, 120]) {
    const a = start(), base = a.position.y;
    let apex = 0, impact = 0, preload = 0;
    for (let i = 0; i < hz * 1.3; i++) {
      a.update(1 / hz, { ...STAY, isJumping: i === 0 });
      apex = Math.max(apex, a.position.y - base);
      impact = Math.max(impact, a.impact);
      preload = Math.max(preload, a.motion.preload);
    }
    assert.ok(preload > 0 && impact > 6);
    assert.ok(Math.abs(apex - 6.5 ** 2 / 34) < 0.006);
    assert.deepEqual(a.position.toArray(), [6, base, 87]);
  }
});

test("a bound reaches forward while a vertical leap tucks the front legs", () => {
  const a = start();
  const run = { ...STAY, z: 1, isRunning: true };
  for (let i = 0; i < 65; i++) a.update(1 / 60, run);
  const z = a.position.z;
  for (let i = 0; i < 24; i++) a.update(1 / 60, { ...run, isJumping: i === 0 });
  assert.ok(a.motion.isInAir && a.position.z - z > 1.8);
  const still = gaits.jumpShape(0, 0), fast = gaits.jumpShape(0, 5);
  assert.ok(fast.frontForward > still.frontForward && fast.frontUp < still.frontUp);
  assert.ok(gaits.jumpShape(-6, 5).frontUp < 0);
});

test("thin walls, overhead edges, round posts and step height", () => {
  const map = new solids.Solids();
  map.add(solids.box(0, 0, 0.02, 9, 0, 2));
  const [x, z] = map.travel(-2, 0, 4, 1, 0, 0.24, 0.85);
  assert.ok(x <= -0.249 && Math.abs(z - 1) < 1e-6);
  map.add(solids.box(5, 0, 2, 2, 1.2, 2));
  assert.equal(map.ceilingAt(3.85, 0, 0.3, 0.24), 1.2);
  map.add(solids.post(10, 0, 0.5, 0, 3));
  assert.ok(map.pushOut(10, 0, 0, 0.24, 1)[0] >= 10.74);
  map.add(solids.box(15, 0, 1, 2, 0, 0.32));
  assert.equal(map.floorAt(15, 0, 0), 0.32);
  assert.ok(map.travel(14, 0, 1, 0, 0, 0.24, 1)[0] > 14.99);
});

test("cliffs block uphill motion but allow sliding, and world edges include body width", () => {
  const [x, z] = terrain.alongSlope(0, 0, 1, 0.25, x => x * 2);
  assert.ok(Math.abs(x) < 1e-7 && z === 0.25);
  assert.deepEqual(terrain.keepNear(200, 0, 0.25), [157.75, 0]);
  assert.deepEqual(terrain.keepNear(100, 250, 0.25), [75.75, 250]);
});

test("Blender assets load with Three and the yarn fits its collider", async () => {
  for (const name of ["shingle", "yarn", "world/spring"]) {
    const data = readFileSync(new URL("../public/models/" + name + ".glb", import.meta.url));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, "");
    const size = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3());
    if (name === "yarn") assert.ok(size.toArray().every(v => Math.abs(v - 0.92) < 0.05));
    else if (name === "shingle") assert.equal(scene.children.length, 5);
    else {
      assert.ok(size.x > 3 && size.z > 3 && size.y > 1.6);
      assert.ok(scene.children[0].geometry.hasAttribute("color"));
    }
  }
});

function gameModule(path, deps) {
  const src = readFileSync(new URL("../src/game/" + path + ".ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
  const api = {};
  new Function("require", "exports", compiled.outputText)((name) => name === "three" ? THREE : deps[name], api);
  return api;
}

test("all four shipped skeletons stay finite during gaits, steps, actions, leaps and swimming", () => {
  const skeleton = gameModule("animal/skeleton", {});
  const poses = gameModule("animal/poses", { "./skeleton": skeleton });
  const mover = gameModule("animal/real/mover", { "../skeleton": skeleton, "./reach": gameModule("animal/real/reach", {}) });
  const material = () => new THREE.MeshStandardMaterial();
  const { RealAnimal } = gameModule("animal/real/real-animal", {
    "../poses": poses, "./mover": mover, "./gaits": gaits,
    "../coats": { findCoat: id => ({ species: id === "dog" ? "dog" : "cat", id }) },
    "../../world/builder": { makeBuildingMaterials: () => ({ glow: material(), plain: material() }) },
    "./model": { takeCoat() {}, leaveCoat() {} },
    "./skin": { makeSkin: () => ({ material: material(), damp: { value: 0 }, setLids() {} }) },
    "./fur": { makeFur: material },
    "./wild-face": { makeWildFace: material },
  });
  for (const rig of ["cat", "dog", "lion", "cheetah"]) {
    const species = rig === "dog" ? "dog" : "cat";
    const bytes = readFileSync(new URL("../public/models/paws/" + rig + ".glb", import.meta.url));
    const end = 20 + bytes.readUInt32LE(12);
    const { extras, accessors, bufferViews } = JSON.parse(bytes.subarray(20, end));
    assert.equal(extras.rig ?? extras.kind, rig);
    assert.equal(extras.kind, species);
    if (extras.rig) {
      assert.equal(extras.stored, extras.joints.length);
      assert.equal(extras.joints.length, rig === "lion" ? 37 : 40);
      assert.ok(extras.moves.rise.frames > 1 && extras.moves.fall.frames > 1);
      assert.ok(extras.joints.every(({parent}, i) => i === 0 ? parent === -1 : parent >= 0 && parent < i));
      const offset = i => end + 8 + bufferViews[accessors[i].bufferView].byteOffset;
      const active = new Set();
      const jo = offset(3), wt = offset(4);
      for (let i = 0; i < accessors[0].count * 4; i += 4) {
        let total = 0;
        for (let k = 0; k < 4; k++) {
          const w = bytes[wt+i+k], joint = bytes[jo+i+k];
          assert.ok(joint < extras.stored);
          if (w) active.add(joint);
          total += w;
        }
        assert.equal(total, 255);
      }
      assert.equal(active.size, extras.stored);
      const skull = extras.wildHead;
      const count = accessors[skull.position].count;
      const skin = offset(skull.skinIndex), weight = offset(skull.skinWeight);
      const attached = new Set();
      for (const attr of ["normal", "uv", "color", "detail", "skinIndex", "skinWeight"]) {
        assert.equal(accessors[skull[attr]].count, count);
      }
      for (let i = 0; i < count * 4; i += 4) {
        let total = 0;
        for (let k = 0; k < 4; k++) {
          const w = bytes[weight+i+k];
          if (w) attached.add(extras.joints[bytes[skin+i+k]].name);
          total += w;
        }
        assert.equal(total, 255);
      }
      assert.deepEqual(attached, new Set(["neck", "head", "jaw", "earL", "earR"]));
      for (const id of [skull.index, skull.distant]) {
        const start = offset(id);
        for (let i = 0; i < accessors[id].count; ++i) assert.ok(bytes.readUInt16LE(start + i * 2) < count);
      }
      assert.ok(accessors[skull.distant].count < accessors[skull.index].count / 3);
      for (const suffix of ["", "-small"]) {
        const webp = readFileSync(new URL("../public/models/paws/" + rig + "-wild" + suffix + ".webp", import.meta.url));
        assert.equal(webp.toString("ascii", 8, 12), "WEBP");
      }
      assert.equal(readFileSync(new URL("../public/models/paws/" + rig + "-fur.bin", import.meta.url)).length, accessors[0].count * 8);
    }
    const read = id => {
      const a = accessors[id], offset = end + 8 + bufferViews[a.bufferView].byteOffset + (a.byteOffset ?? 0);
      return a.type === "VEC4" ? Float32Array.from({ length: a.count * 4 }, (_, i) => bytes.readInt16LE(offset + i * 2) / 32767)
        : Float32Array.from({ length: a.count * 3 }, (_, i) => bytes.readFloatLE(offset + i * 4));
    };
    for (const move of Object.values(extras.moves)) {
      move.turns = read(move.turns);
      move.hips = read(move.hips);
      assert.equal(move.turns.length, move.frames * extras.stored * 4);
      assert.equal(move.hips.length, move.frames * 3);
      if (extras.rig && move.frames > 1) assert.ok(move.turns.some((v, i) => Math.abs(v - move.turns[i % (extras.stored * 4)]) > .00001), "frozen clip " + rig);
    }
    let mane;
    if (rig === "lion") {
      const locks = extras.mane;
      const n = accessors[locks.position].count;
      assert.ok(n >= 8 && n % 8 === 0);
      assert.equal(accessors[locks.index].count, n / 8 * 18);
      for (const key of ["skinIndex", "skinWeight", "normal", "color"]) assert.equal(accessors[locks[key]].count, n);
      const offset = id => end + 8 + bufferViews[accessors[id].bufferView].byteOffset;
      const wt = offset(locks.skinWeight), jo = offset(locks.skinIndex);
      for (let i = 0; i < n * 4; i += 4) {
        assert.equal(bytes[wt+i]+bytes[wt+i+1]+bytes[wt+i+2]+bytes[wt+i+3], 255);
        for (let k = 0; k < 4; k++) assert.ok(bytes[jo+i+k] < extras.stored);
      }
      for (let i = 0; i < n; i += 8) {
        // An overflowing combined mesh index once rooted a strip of hair on the tail.
        assert.ok(bytes.readFloatLE(offset(locks.position) + 12 * i + 8) > -0.11);
        assert.ok(!extras.joints[bytes[jo + i * 4]].name.startsWith("tail"));
      }
      mane = Array.from({ length: 3 }, () => new THREE.BufferGeometry());
    }
    const animal = new RealAnimal({ coat: rig }, {
      ...extras, rig, species, mane, wildHead: extras.wildHead && new THREE.BufferGeometry(), moved: extras.stored, levels: [new THREE.BufferGeometry()], furs: [new THREE.BufferGeometry()],
    });
    const motion = { speed: 0, turning: 0, verticalSpeed: 0, lookYaw: 0, lookPitch: 0, pose: "stand", floor: (_, z) => z > 0.5 ? 0.22 : 0 };
    for (const action of ["walk", "run", "jump", "land", "sit", "lie", "nap", "paw", "stretch", "wash", "shake", "eat", "crouch", "jump", "swim"]) {
      motion.pose = action in gaits.MOVE_OF ? action : "stand";
      motion.isInAir = action === "jump";
      motion.isSwimming = action === "swim";
      if (!motion.isInAir) motion.speed = action === "walk" ? 1.4 : action === "run" ? 5.6 : 0;
      for (let i = 0; i < (motion.isInAir ? 46 : 60); i++) {
        motion.verticalSpeed = motion.isInAir ? 6.5 - i * 17 / 60 : 0;
        animal.group.position.z += motion.speed / 60;
        animal.update(1 / 60, motion);
        animal.group.updateMatrixWorld(true);
        for (const bone of animal.group.children[0].children[1].skeleton.bones) {
          assert.ok(bone.matrixWorld.elements.every(Number.isFinite) && Math.abs(1 - bone.quaternion.length()) < 0.001, rig + " " + action + " " + bone.name);
        }
      }
    }
    assert.ok(animal.skin.damp.value > 0.9);
    assert.ok(animal.shown.tailLift < 0.15);
    motion.isSwimming = false;
    motion.pose = "shake";
    for (let i = 0; i < 60; i++) animal.update(1 / 60, motion);
    assert.ok(animal.skin.damp.value < 0.35);
    // Measure the lowest skinned vertex on each paw, not just the toe bone.
    const mesh = animal.mesh;
    const attribute = (id, size, Type, normalized = false) => {
      const a = accessors[id], offset = end + 8 + bufferViews[a.bufferView].byteOffset + (a.byteOffset ?? 0);
      return new THREE.BufferAttribute(new Type(bytes.buffer, bytes.byteOffset + offset, a.count * size), size, normalized);
    };
    const position = attribute(0, 3, Float32Array);
    mesh.geometry.setAttribute("position", position);
    mesh.geometry.setAttribute("skinWeight", attribute(4, 4, Uint8Array, true));
    mesh.geometry.setAttribute("skinIndex", attribute(3, 4, Uint8Array));
    motion.floor = () => 0;
    for (motion.pose of ["stand", "sit", "lie", "stretch"]) {
      for (let i = 0; i < 90; i++) animal.update(1 / 60, motion);
      animal.group.updateMatrixWorld(true);
      const lowest = [Infinity, Infinity, Infinity, Infinity], p = new THREE.Vector3();
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) >= 0.12) continue;
        const foot = (position.getX(i) > 0 ? 1 : 0) + (position.getZ(i) > 0 ? 2 : 0);
        mesh.getVertexPosition(i, p);
        lowest[foot] = Math.min(lowest[foot], p.y * animal.group.scale.x);
      }
      assert.ok(lowest.every(y => Math.abs(y) < 0.018), rig + " " + motion.pose + " soles " + lowest);
    }
    animal.dispose();
  }
});

test("the chest stops before a wall, and low headroom prevents climbing a step", () => {
  const map = new solids.Solids();
  map.add(solids.box(0, 0, 4, 0.1, 0, 3));
  assert.ok(map.travel(0, -1, 0, 2, 0, 0.24, 0.85, 0)[1] < -0.45);
  const a = start(map);
  const y = a.position.y;
  map.add(solids.box(6, 88, 2, 1, y - 0.2, y + 0.31));
  map.add(solids.box(6, 88, 2, 1, y + 1, y + 2));
  for (let i = 0; i < 90; i++) a.update(1 / 60, { ...STAY, z: 1 });
  assert.ok(a.position.z < 87.5 && a.position.y < y + 0.1);
});

test("the follow camera can settle at a wall without repeatedly dipping", (t) => {
  const { FollowCamera } = gameModule("follow-camera", { "./rules/terrain": terrain });
  const walls = new solids.Solids(), player = start(walls);
  const previous = globalThis.window;
  globalThis.window = { innerWidth: 1280, innerHeight: 720 };
  t.after(() => { if (previous) globalThis.window = previous; else delete globalThis.window; });
  walls.add(solids.box(6, 86, 6, 0.12, player.position.y - 1, player.position.y + 4));
  const view = new FollowCamera(walls);
  const input = { takeDrag: () => ({ x: 0, y: 0, zoom: 0 }) };
  view.reset(0);
  view.update(1 / 60, player, input);
  const still = view.camera.position.clone();
  assert.ok(still.z > 86 && still.y > player.position.y + 1.5);
  for (let i = 0; i < 90; i++) {
    view.update(1 / 60, player, input);
    assert.ok(view.camera.position.distanceTo(still) < 1e-5);
  }
  player.position.z += 8;
  for (let i = 0; i < 150; i++) view.update(1 / 60, player, input);
  assert.ok(view.camera.position.z < player.position.z - 2);
});
