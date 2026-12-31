// A dog or a cat that is made from photos. To the rest of the game it is an animal like the ones that
// are drawn by code (animal.ts): the same motion goes in, so your partner needs to know nothing new.

import * as THREE from "three";
import type { AnimalLook, Creature, Motion } from "../animal";
import { findCoat, type Coat } from "../coats";
import { POSES, blendPose, copyPose, type Pose, type PoseName } from "../poses";
import { findOutfit } from "../../rules/outfits";
import { makeOutfit } from "../../play/outfit-shapes";
import { makeBuildingMaterials } from "../../world/builder";
import { makeFur } from "./fur";
import { GAITS, GET_UP, HOLD, MOVE_OF, TAKES, gaitMix, holdAt, jumpShape, type Gait, type MoveName } from "./gaits";
import { leaveCoat, takeCoat, type RealModel } from "./model";
import { LEGS, Mover, type Extra } from "./mover";
import { bendWithNeck, makeCollar } from "./neckwear";
import { makeWildFace } from "./wild-face";
import { makeSkin, type RealSkin } from "./skin";

export const REAL_SIZE = { cat: 1, dog: 1.3 };
/** The coats that are the photos themselves: their eyes keep the colour they have there. */
const PHOTOS = ["ginger", "golden"];

/** How much deeper it lies in the water than its paws would have it. */
const SWIMS_DEEP = { cat: 0.152, dog: 0.215 };

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

const layers = new Map<string, Pose>();
/** What a pose adds to a recorded movement: the tail, the face, and for some the head. */
function layerOf(species: Coat["species"], name: PoseName): Pose {
  const key = `${species} ${name}`;
  let layer = layers.get(key);
  if (!layer) {
    const all = POSES[species][name], rest = POSES[species].stand;
    layer = copyPose(rest);
    const keys = ["tailLift", "tailCurl", "tailSwing", "tailSweep", "tailSway", "tailSpeed", "lids", "ears", "mouth"] as (keyof Pose)[];
    if (!MOVE_OF[name]) keys.push("neckPitch", "neckYaw", "headPitch", "headYaw", "headRoll");
    for (const k of keys) layer[k] = all[k];
    layers.set(key, layer);
  }
  return layer;
}

export class RealAnimal implements Creature {
  readonly group = new THREE.Group();
  readonly coat: Coat;
  private readonly size: number;
  private readonly bones: THREE.Bone[];
  private readonly mesh: THREE.SkinnedMesh;
  private readonly fur: THREE.SkinnedMesh;
  private readonly mover: Mover;
  private readonly mane?: THREE.SkinnedMesh;
  private readonly head?: THREE.SkinnedMesh;
  private readonly drag = new THREE.Vector3();
  private readonly skin: RealSkin;
  private readonly cloth = makeBuildingMaterials();
  private readonly trash: { dispose(): void }[] = [];

  private readonly wanted: Pose;
  private readonly current: Pose;
  private readonly shown: Pose;
  private readonly extra: Extra = { neckPitch: 0, neckYaw: 0, headPitch: 0, headYaw: 0, headRoll: 0, roll: 0, side: 0, twist: 0, lift: 0, breath: 0, mouth: 0, ears: 0, tailLift: 0, tailCurl: 0, tailSwing: 0, tailSweep: 0, tailSway: 0 };
  private readonly mix: Record<Gait, number> = { stand: 1, amble: 0, walk: 0, trot: 0, run: 0 };
  private doing: MoveName | "go" | "air" = "go";
  private since = 0;
  private arrived = 1;
  private takes = 1;
  private pace = 0;
  private phase = 0;
  private paddle = 0;
  private weightShift = 0;
  private lastSpeed = 0;
  private gestureTime = 0;
  private gesture: PoseName = "stand";
  private time = Math.random() * 100;
  private wag = 0;
  private turning = 0;
  private squash = 0;
  /** How far the body is pressed down by a landing, and how fast: it gives like a spring. */
  private dip = 0;
  private dipSpeed = 0;
  private footing = 1;
  private fallSpeed = 0;
  private wasInAir = false;
  private nextBlink = 1 + Math.random() * 3;
  private voice = 0;
  private effort = 0;
  private holding = 0;
  private holdTo = 0;
  private glance = 0;
  private glanceTo = 0;
  private nextGlance = 2;

  constructor(readonly look: AnimalLook, private readonly model: RealModel) {
    this.coat = findCoat(look.coat);
    const { species } = this.coat;
    this.size = model.rig === "lion" ? 1.23 : model.rig === "cheetah" ? 1.13 : REAL_SIZE[species];
    this.group.scale.setScalar(this.size);
    this.wanted = copyPose(POSES[species].stand);
    this.current = copyPose(this.wanted);
    this.shown = copyPose(this.wanted);

    const { joints } = model;
    this.bones = joints.map(({ name }) => Object.assign(new THREE.Bone(), { name }));
    joints.forEach(({ parent, at }, i) => {
      const from = parent < 0 ? [0, 0, 0] : joints[parent].at;
      this.bones[i].position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
      if (parent >= 0) this.bones[parent].add(this.bones[i]);
    });
    const body = new THREE.Group();
    body.add(this.bones[0]);
    body.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    const map = takeCoat(model.wildHead ? model.rig + "-wild" : this.coat.id);
    this.skin = makeSkin(model, map, look.eyes || (PHOTOS.includes(this.coat.id) ? null : this.coat.eyes));
    this.mesh = new THREE.SkinnedMesh(model.levels[0], this.skin.material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.fur = new THREE.SkinnedMesh(model.furs[0], makeFur(species, map, this.skin.damp, model.rig));
    this.fur.receiveShadow = true;
    if (model.mane) {
      const hair = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, side: THREE.DoubleSide });
      hair.onBeforeCompile = (shader) => {
        shader.uniforms.uDrag = { value: this.drag };
        shader.uniforms.uWet = this.skin.damp;
        // For subpixel ribbons MSAA can extrapolate vertex colours far outside
        // the triangle. Interpolate at a covered sample to keep the tips stable.
        const centroid = (source: string, stage: "vertex" | "fragment") => {
          for (const kind of ["color", "normal"] as const) {
            const chunk = `${kind}_pars_${stage}` as const;
            source = source.replace(`#include <${chunk}>`, THREE.ShaderChunk[chunk].replaceAll("varying ", "centroid varying "));
          }
          return source;
        };
        shader.vertexShader = centroid(shader.vertexShader, "vertex")
          .replace("#include <common>", "#include <common>\nattribute float along;\nuniform vec3 uDrag;")
          .replace("#include <skinning_vertex>", "#include <skinning_vertex>\ntransformed += uDrag * along * along;");
        // Both sides of a lock carry the same outward-facing groom normal.
        shader.fragmentShader = centroid(shader.fragmentShader, "fragment")
          .replace("#include <common>", "#include <common>\nuniform float uWet;")
          .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - 0.44 * uWet;")
          .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal *= faceDirection;");
      };
      this.mane = new THREE.SkinnedMesh(model.mane[0], hair);
      this.mane.castShadow = this.mane.receiveShadow = true;
      this.trash.push(hair);
    }
    if (model.wildHead) {
      const face = makeWildFace(model.rig, takeCoat("wild-faces"), this.skin, look.eyes);
      this.head = new THREE.SkinnedMesh(model.wildHead, face);
      this.head.castShadow = this.head.receiveShadow = true;
      this.trash.push(face);
    }
    for (const mesh of [this.mesh, this.fur, this.mane, this.head]) {
      if (!mesh) continue;
      mesh.bind(skeleton, new THREE.Matrix4());
      // So that nothing is drawn behind your back. Wide enough for every pose, a leap and a long tail
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), 2);
      body.add(mesh);
    }
    this.group.add(body);
    this.trash.push(skeleton, this.skin.material, this.fur.material as THREE.Material);
    this.mover = new Mover(model, this.bones);
    this.dress(look);
    this.update(0, { speed: 0, turning: 0, isInAir: false, verticalSpeed: 0, pose: "stand", lookYaw: 0, lookPitch: 0 });
  }

  private hang(object: THREE.Object3D, bone: string) {
    if (bone === "neck") {
      const parts = bendWithNeck(object, this.model, this.mesh.skeleton);
      this.mesh.parent!.add(...parts);
      this.trash.push(...parts.map(({ geometry }) => geometry));
      return;
    }
    this.bones[this.model.joints.findIndex(({ name }) => name === bone)].add(object);
    object.traverse((o) => { if (o instanceof THREE.Mesh) this.trash.push(o.geometry); });
  }

  private dress({ outfits = [], collar }: AnimalLook) {
    this.cloth.glow.emissiveIntensity = 1;
    this.trash.push(this.cloth.plain, this.cloth.glow);
    const { fit, joints } = this.model;
    const at = (bone: string) => joints.find(({ name }) => name === bone)!.at;
    let hasNeck = false;
    for (const id of outfits) {
      const outfit = findOutfit(id);
      const made = outfit && makeOutfit(id, outfit.slot, this.coat.species, this.cloth, { fit, at });
      if (!made) continue;
      this.hang(made.object, made.bone);
      hasNeck ||= outfit.slot === "neck";
    }
    if (collar && !hasNeck) {
      const made = makeCollar(fit, at("neck"), collar, this.coat.species === "dog");
      this.trash.push(...made.materials);
      this.hang(made.object, "neck");
    }
  }

  /** The farther away, the fewer triangles. */
  setDistance(metres: number, quality = 1) {
    const from = metres / Math.max(0.35, quality);
    const level = from < 6 && quality > 0.6 ? 0 : from < 18 ? 1 : 2;
    this.mesh.geometry = this.model.levels[level];
    if (this.head && this.model.wildHead && this.model.distantHead) {
      this.head.geometry = from < 9 ? this.model.wildHead : this.model.distantHead;
    }
    if (this.mane && this.model.mane) this.mane.geometry = this.model.mane[level];
    this.fur.visible = from < 22;
    this.fur.geometry = this.model.furs[quality <= 0.6 ? 3 : from < 5 ? 0 : from < 10 ? 1 : 2];
  }

  /** Opens the mouth for a meow or a bark. */
  speak(seconds: number) {
    this.voice = seconds;
  }

  update(dt: number, motion: Motion) {
    this.time += dt;
    const damp = this.skin.damp;
    if (this.mane) {
      const sway = ease(9, dt);
      this.drag.x += (clamp(-motion.turning * 0.006, 0.025) - this.drag.x) * sway;
      this.drag.y += (clamp(-motion.verticalSpeed * 0.004, 0.026) - 0.026 * damp.value - this.drag.y) * sway;
      this.drag.z += (-Math.min(0.04, motion.speed * 0.006) - this.drag.z) * sway;
    }
    const drying = motion.pose === "shake" ? 1.2 : 0.045;
    damp.value += ((motion.isSwimming ? 1 : 0) - damp.value) * ease(motion.isSwimming ? 3.5 : drying, dt);
    const { coat, wanted, current, shown, extra, mover } = this;
    const speed = (motion.isInAir ? motion.speed : motion.groundSpeed ?? motion.speed) / this.size;
    const isStanding = motion.pose === "stand" || speed > 0.15;
    const pose = isStanding || motion.isInAir ? "stand" : motion.pose;

    // The recorded part
    this.moveBody(dt, motion, speed, motion.isInAir ? "air" : motion.isSwimming ? "swim" : MOVE_OF[pose] ?? "go");

    // The live part
    Object.assign(wanted, layerOf(coat.species, pose));
    if (motion.isInAir) wanted.tailLift = motion.verticalSpeed > 0 ? 0.2 : 0.65;
    else if (motion.isSwimming) {
      // Extend the tail behind the hips, just beneath the waterline.
      wanted.tailLift = 0.06;
      wanted.tailCurl = 0.012;
      wanted.tailSway = 0.075;
      wanted.tailSpeed = 3;
      wanted.headPitch += 0.065;
    } else this.lookAround(dt, motion, pose);
    blendPose(current, current, wanted, ease(motion.isInAir ? 13 : isStanding ? 9 : 5, dt));
    Object.assign(shown, current);
    if (this.gesture !== pose) {
      this.gesture = pose;
      this.gestureTime = 0;
    }
    this.gestureTime += dt;
    this.wiggle(pose);
    const { trot, run } = this.mix;
    if (this.doing === "go") {
      if (coat.species === "cat") {
        const quiet = 1 - run;
        shown.tailLift -= quiet * 0.22;
        shown.tailSwing += quiet * (0.36 + 0.13 * Math.sin(this.time * 1.35));
        shown.tailSweep += quiet * 0.045;
      }
      shown.tailLift -= 0.62 * run + 0.1 * trot;
      shown.tailCurl -= 0.1 * run;
      shown.ears += 0.35 * run;
    }
    this.turning += (clamp(motion.turning, 5) - this.turning) * ease(8, dt);
    shown.roll -= this.turning * Math.min(1, speed / 3) * 0.04;
    shown.side += this.turning * 0.085 * (1 - this.mix.stand);
    shown.neckYaw += this.turning * 0.07;
    shown.headYaw += this.turning * 0.12;
    shown.tailSwing += this.turning * 0.13;
    mover.counterTurn = -this.turning * (this.model.rig === "cheetah" ? 0.16 : 0.11);
    // One ear flicks toward the side of a glance while the animal is alert.
    const flick = Math.max(0, Math.sin(this.time * 1.27)) ** 36;
    mover.earBias = pose === "stand" ? 0.12 * this.glance + 0.19 * flick * Math.sin(19 * this.time) : 0;
    this.holdTails(dt, motion);
    mover.tailHold = this.holding;
    this.breathe(dt, speed);

    this.wag += dt * shown.tailSpeed;
    for (const key of Object.keys(extra) as (keyof Extra)[]) if (key in shown) extra[key] = shown[key as keyof Pose];
    extra.breath = Math.sin(this.time * (2.1 + 5 * this.effort)) * (0.012 + 0.012 * this.effort);
    // Acceleration shifts weight rearward, braking loads the shoulders.
    const acceleration = dt > 0 ? (speed - this.lastSpeed) / dt : 0;
    this.lastSpeed = speed;
    const load = this.doing === "go" ? clamp(acceleration * 0.009, 0.075) : 0;
    this.weightShift += (load - this.weightShift) * ease(9, dt);
    extra.neckPitch -= this.weightShift * 0.48;
    extra.headPitch -= this.weightShift * 0.76;
    mover.pitch = this.weightShift;
    this.land(dt);
    extra.lift = -this.dip - (motion.preload ?? 0) * 0.058;
    extra.neckPitch += (motion.preload ?? 0) * 0.09;
    // Landing on the front paws first, the chest goes deeper than the hips
    extra.neckPitch -= this.dip * 1.6;
    extra.headPitch -= this.dip * 0.7;
    const isFooted = !motion.isInAir && !motion.isSwimming;
    this.footing += ((isFooted ? 1 : 0) - this.footing) * ease(isFooted ? 20 : 30, dt);
    mover.feel(dt, this.group, this.mesh.geometry === this.model.levels[2] ? undefined : motion.floor, this.footing);
    mover.apply(extra, this.time, this.wag, () => mover.hold(dt, this.group, this.doing === "go" ? this.turning * this.standsFor * 0.5 : 0, this.isDown));
  }

  /** How many seconds a paw stays down. */
  private standsFor = 0.4;
  /** Whether a paw is on the ground, in the gait that there is most of. */
  private readonly isDown = (leg: number): boolean => {
    const { mix, model: { moves } } = this;
    if (this.doing !== "go" || this.footing < 0.8 || mix.stand > 0.5) return false;
    let most: Gait = "amble";
    for (const gait of GAITS) if (gait !== "stand" && mix[gait] > mix[most]) most = gait;
    const [lands, down] = moves[most].steps![LEGS[leg]];
    return (this.phase - lands + 1) % 1 < down * 0.96;
  };

  private land(dt: number) {
    const heavy = this.coat.species === "dog" ? 1.15 : 1;
    // Small steps, or the spring would break loose on a slow device
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      this.dipSpeed += (-210 / heavy * this.dip - 17 * this.dipSpeed) * step;
      this.dip = Math.max(-0.02, Math.min(0.17, this.dip + this.dipSpeed * step));
    }
  }

  private moveBody(dt: number, motion: Motion, speed: number, next: MoveName | "go" | "air") {
    const { mover, model: { moves, rate }, mix } = this;
    if (next !== this.doing) {
      mover.keep();
      const isLanding = this.doing === "air";
      this.takes = next === "air" ? 0.13 : isLanding ? 0.16 : TAKES[next as MoveName] ?? GET_UP;
      if (next === "go" && !isLanding && speed > 0.05) this.takes = 0.22;
      this.doing = next;
      this.since = this.arrived = 0;
    }
    this.since += dt;

    // Turning on the spot takes small steps too
    const pace = Math.max(speed, Math.min(1, Math.abs(motion.turning) * 0.26));
    this.pace += (pace - this.pace) * ease(12, dt);
    gaitMix(this.coat.species, this.pace, mix);
    const steps = 1 - mix.stand;
    const stride = steps > 0.001 ? (mix.amble * moves.amble.stride + mix.walk * moves.walk.stride + mix.trot * moves.trot.stride + mix.run * moves.run.stride) / steps : moves.amble.stride;
    // Slowing down to a stop it still finishes its step
    const rounds = Math.max(pace / stride, steps < 1 ? steps * 0.8 : 0);
    if (next === "go") {
      if (this.wasInAir && steps > 0.5) {
        const gait = mix.run > 0.5 ? moves.run : mix.trot > 0.5 ? moves.trot : moves.walk;
        this.phase = gait.steps!.frontL[0];
      }
      this.phase = (this.phase + rounds * dt) % 1;
    }
    this.standsFor = Math.min(0.6, (mix.run > 0.5 ? 0.25 : mix.trot > 0.5 ? 0.42 : 0.6) / Math.max(0.5, rounds));

    mover.clear();
    const release = Math.exp(-25 * dt);
    mover.front.multiplyScalar(release);
    mover.hind.multiplyScalar(release);
    if (next === "go") {
      for (const gait of GAITS) {
        const move = moves[gait];
        const frame = gait === "stand" ? this.time * rate : this.phase * move.frames;
        mover.add(move, frame, mix[gait] * (1 - this.squash), true);
      }
      mover.add(moves.crouch, 0, this.squash, false);
    } else if (next === "air") {
      const { rising, frontUp, frontForward, hindUp, hindForward } = jumpShape(motion.verticalSpeed, speed);
      const share = smooth(Math.min(1, this.since / 0.12));
      mover.front.set(0, frontUp * share, frontForward * share);
      mover.hind.set(0, hindUp * share, hindForward * share);
      const ascent = 1 - Math.min(1, Math.max(0, motion.verticalSpeed / 6.5));
      const descent = Math.min(1, Math.max(0, -motion.verticalSpeed / 6.5));
      mover.add(moves.rise, ascent * (moves.rise.frames - 1), rising, false);
      mover.add(moves.fall, descent * (moves.fall.frames - 1), 1 - rising, false);
    } else if (next === "swim") {
      this.paddle = (this.paddle + dt * (0.9 + 0.5 * Math.min(1, speed))) % 1;
      mover.add(moves.swim, this.paddle * moves.swim.frames, 1, true);
      mover.hips.y -= this.model.rig === "cheetah" ? 0.218 : this.model.rig === "lion" ? 0.171 : SWIMS_DEEP[this.coat.species]; // only the back and the head look out
    } else {
      const hold = HOLD[next];
      const isLoop = next === "paw" || next === "nap";
      mover.add(moves[next], hold ? holdAt(hold, this.since) * rate : this.since * rate, 1, isLoop);
      // The paws rotate relative to their pads in these poses. Lower the seated
      // chest with its forelegs so the wrists stay relaxed at full extension.
      const settle = smooth(this.arrived);
      if (next === "sit") {
        const drop = this.model.rig === "dog" ? 0.021 : this.model.rig === "cheetah" ? 0.026 : 0.023;
        mover.hips.y -= drop;
        mover.hind.y = (drop - (this.model.rig === "cat" ? -0.009 : this.model.rig === "cheetah" ? 0.02 : 0.003)) * settle;
      } else if (next === "lie" || (next === "nap" && this.model.rig === "dog")) {
        mover.front.y = 0.02 * settle;
        mover.hind.y = (this.model.rig === "cat" ? -0.003 : -0.021) * settle;
      } else if (next === "stretch") mover.front.y = 0.013 * settle;
    }
    this.arrived = Math.min(1, this.arrived + dt / this.takes);
    if (dt === 0) this.arrived = 1;
    mover.arrive(smooth(this.arrived));

    if (motion.isInAir) this.fallSpeed = Math.max(0, -motion.verticalSpeed);
    else if (this.wasInAir) {
      const absorb = motion.isSwimming ? 0.15 : 1 - 0.45 * mix.run;
      this.squash = Math.min(0.55, this.fallSpeed / 11) * absorb;
      this.dipSpeed += Math.min(3.6, this.fallSpeed * 0.42 * absorb);
    }
    this.wasInAir = motion.isInAir;
    this.squash *= Math.exp(-7 * dt);
  }

  private lookAround(dt: number, motion: Motion, pose: PoseName) {
    if (["nap", "nuzzle", "wash", "eat"].includes(pose) || (pose === "paw" && this.coat.species === "cat")) return;
    const { wanted } = this;
    this.nextGlance -= dt;
    if (this.nextGlance < 0) {
      this.glanceTo = Math.random() < 0.4 ? 0 : (Math.random() - 0.5) * 1.1;
      this.nextGlance = 1.5 + Math.random() * 4;
    }
    const interest = motion.speed > 0.2 ? 0.2 : pose === "paw" ? 0 : 1;
    this.glance += (this.glanceTo * interest - this.glance) * ease(5, dt);
    const yaw = clamp(motion.lookYaw || this.glance, 1.1);
    wanted.headYaw += yaw;
    wanted.neckYaw += yaw * 0.5;
    wanted.headPitch += clamp(motion.lookPitch, 0.6);
    wanted.headRoll -= yaw * 0.08;
  }

  /** The parts of a pose that keep moving. */
  private wiggle(pose: PoseName) {
    const { shown, gestureTime: time } = this;
    const envelope = smooth(Math.min(1, time / 0.16));
    if (pose === "paw" && this.coat.species === "dog") {
      shown.headRoll += 0.1 + Math.sin(time * 1.7) * 0.05;
    } else if (pose === "shake") {
      const strength = envelope * smooth(Math.max(0, Math.min(1, (1.1 - time) / 0.32)));
      const angle = time * (34 - 4 * time);
      shown.roll += Math.sin(angle) * 0.13 * strength;
      shown.twist -= Math.sin(angle + 0.4) * 0.45 * strength;
      shown.headRoll += Math.sin(angle + 1.2) * 0.4 * strength;
      shown.tailSwing += Math.sin(angle - 1.4) * 0.35 * strength;
      shown.ears += (0.5 + Math.sin(angle + 0.6) * 0.6) * strength;
    } else if (pose === "nuzzle") {
      const rub = Math.sin(time * 3.4) * envelope;
      shown.headRoll += rub * 0.16;
      shown.neckYaw += rub * 0.12;
    } else if (pose === "wash") {
      const lick = Math.sin(time * 9) * envelope * smooth(Math.min(1, 2 * (1 + Math.cos(time * 2.2))));
      shown.headPitch += lick * 0.1;
      shown.neckPitch += lick * 0.05;
      shown.mouth = lick > 0.1 ? 0.6 : 0.1;
    } else if (pose === "eat") {
      const chew = Math.sin(time * 11);
      shown.headPitch += chew * 0.04;
      shown.neckPitch += Math.sin(time * 2.6) * 0.06;
      shown.mouth = 0.15 + Math.max(0, chew) * 0.5;
    } else if (pose === "crouch") {
      shown.roll += Math.sin(time * 14) * 0.03; // the wiggle before a pounce
      shown.side += Math.sin(time * 14) * 0.1;
    }
  }

  private holdTails(dt: number, motion: Motion) {
    const { shown } = this;
    this.holding += ((motion.tailTo == null ? 0 : 1) - this.holding) * ease(5, dt);
    if (motion.tailTo != null) this.holdTo = Math.atan2(Math.sin(motion.tailTo + Math.PI), Math.cos(motion.tailTo + Math.PI));
    if (this.holding < 0.01) return;
    // Up and over to the other side, so that the two tips meet
    const share = this.holding;
    shown.tailSwing += (clamp(this.holdTo, 1.75) - shown.tailSwing) * share;
    shown.tailSweep *= 1 - share;
    shown.tailLift += (0.62 - shown.tailLift) * share;
    shown.tailCurl += (0.1 - shown.tailCurl) * share;
    shown.tailSway *= 1 - 0.85 * share;
  }

  /** Blinking, panting and speaking. */
  private breathe(dt: number, speed: number) {
    const { shown } = this;
    this.nextBlink -= dt;
    if (this.nextBlink < 0) this.nextBlink = Math.random() < 0.2 ? 0.3 : 2 + Math.random() * 4;
    const blink = this.nextBlink < 0.16 ? 1 - Math.abs(this.nextBlink - 0.08) / 0.08 : 0;
    this.effort += (Math.min(1, speed / 4) - this.effort) * ease(speed > 3 ? 0.4 : 0.12, dt);
    if (this.coat.species === "dog" && shown.lids < 0.5) {
      shown.mouth += (1 - shown.mouth) * this.effort * 0.8;
      if (shown.mouth > 0.5) shown.mouth += Math.sin(this.time * 15) * 0.07;
    }
    this.voice = Math.max(0, this.voice - dt);
    if (this.voice > 0) {
      shown.mouth = Math.max(shown.mouth, Math.min(1, this.voice * 8));
      shown.headPitch += 0.14 * Math.min(1, this.voice * 5);
    }
    this.skin.setLids(Math.max(shown.lids, blink));
  }

  dispose() {
    this.group.removeFromParent();
    this.trash.forEach((thing) => thing.dispose());
    if (this.model.wildHead) leaveCoat("wild-faces");
    leaveCoat(this.model.wildHead ? this.model.rig + "-wild" : this.coat.id);
  }
}
