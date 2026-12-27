// Everything a cat or dog can do with its body, as plain numbers, so any pose can blend into any
// other.
// Angles are in radians. Positions are offsets from the resting stance in skeleton.ts.

import { LEGS, type Leg, type Species } from "./skeleton";

const REST = {
  // Hips: offset, and which way they point. A positive pitch lifts the front.
  x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0,
  // Back: each joint up or down, and all of it sideways or twisted
  bend1: 0, bend2: 0, bend3: 0, side: 0, twist: 0,
  // Neck and head, measured from the ground and not from the body
  neckPitch: 0, neckYaw: 0, headPitch: 0, headYaw: 0, headRoll: 0,
  // Feet: x, y, z, and how far the heel is lifted
  frontLX: 0, frontLY: 0, frontLZ: 0, frontLHeel: 0,
  frontRX: 0, frontRY: 0, frontRZ: 0, frontRHeel: 0,
  hindLX: 0, hindLY: 0, hindLZ: 0, hindLHeel: 0,
  hindRX: 0, hindRY: 0, hindRZ: 0, hindRHeel: 0,
  // 1 folds the legs under the body
  tuckFront: 0, tuckHind: 0,
  tailLift: 0.75, tailCurl: 0.13, tailSwing: 0, tailSweep: 0, tailSway: 0.1, tailSpeed: 1.7,
  lids: 0, ears: 0, mouth: 0,
};

export type Pose = typeof REST;
export type PoseName = "stand" | "sit" | "lie" | "nap" | "paw" | "stretch" | "shake" | "crouch" | "nuzzle" | "wash" | "eat";

const KEYS = Object.keys(REST) as (keyof Pose)[];
const pose = (changes: Partial<Pose>): Pose => ({ ...REST, ...changes });

/** The same for both sides. */
function feet(pair: "front" | "hind", x: number, y: number, z: number, heel: number): Partial<Pose> {
  return {
    [`${pair}LX`]: x, [`${pair}LY`]: y, [`${pair}LZ`]: z, [`${pair}LHeel`]: heel,
    [`${pair}RX`]: -x, [`${pair}RY`]: y, [`${pair}RZ`]: z, [`${pair}RHeel`]: heel,
  };
}

const SIT = pose({
  y: -0.222, z: 0.02, pitch: 0.98, bend1: -0.2, bend2: -0.24, bend3: -0.3,
  neckPitch: 0.02, headPitch: 0,
  ...feet("front", -0.022, 0, -0.105, 0),
  ...feet("hind", 0.03, 0, 0.18, -0.5),
  tailLift: -0.2, tailCurl: 0, tailSwing: 0.5, tailSweep: 0.3, tailSway: 0.05,
});

const LOAF = pose({
  y: -0.222, z: 0, pitch: 0.06, bend1: 0.02, bend2: 0, bend3: 0.02,
  neckPitch: 0.1, tuckFront: 1, tuckHind: 1,
  tailLift: -0.4, tailCurl: 0.02, tailSwing: 0.7, tailSweep: 0.34, tailSway: 0.02,
  lids: 0.35,
});

const CAT_POSES: Record<PoseName, Pose> = {
  // Nose in the plate, elbows low
  eat: pose({
    y: -0.05, z: -0.05, pitch: -0.3, bend1: -0.06, bend2: 0.04, bend3: 0.2,
    neckPitch: -1.02, headPitch: -0.72,
    ...feet("front", 0.018, 0, 0.05, 0), ...feet("hind", 0.01, 0, 0.02, 0.05),
    tailLift: 0.35, tailCurl: 0.12, tailSway: 0.14, tailSpeed: 2.4, lids: 0.45, ears: 0.1,
  }),
  stand: REST,
  sit: SIT,
  lie: LOAF,
  nap: pose({
    y: -0.228, x: -0.12, pitch: 0, roll: -0.12, yaw: -0.5, side: 1.9,
    neckPitch: -1.5, neckYaw: 1.9, headPitch: -0.45, headYaw: 2.6, headRoll: 0.2,
    tuckFront: 1, tuckHind: 1,
    tailLift: -0.4, tailCurl: 0, tailSwing: -1.15, tailSweep: -0.4, tailSway: 0,
    lids: 1, ears: 0.15,
  }),
  // Washing its paw
  paw: {
    ...SIT,
    neckPitch: -0.3, headPitch: -0.5, headYaw: 0.16, headRoll: 0.1,
    frontLX: -0.055, frontLY: 0.35, frontLZ: 0.07, frontLHeel: 0.5,
    lids: 0.65,
  },
  stretch: pose({
    y: 0.012, z: -0.06, pitch: -0.5, bend1: -0.12, bend2: 0.12, bend3: 0.42,
    neckPitch: 0.15, headPitch: 0.18,
    ...feet("front", 0.012, 0, 0.17, -0.12),
    ...feet("hind", 0, 0, -0.02, 0.1),
    tailLift: 1.2, tailCurl: 0.16, lids: 1, ears: 0.4, mouth: 1,
  }),
  shake: pose({ y: -0.02, tailLift: 0.4, lids: 0.9, ears: 0.3 }),
  // Cheek to cheek
  nuzzle: pose({ z: 0.03, neckPitch: -0.16, headPitch: -0.1, headYaw: 0.42, neckYaw: 0.2, headRoll: 0.34, lids: 0.92, ears: 0.12, tailLift: 1.15, tailCurl: 0.17, tailSway: 0.16 }),
  // Washing somebody else's ear
  wash: pose({ neckPitch: -0.05, headPitch: 0.02, headYaw: 0.16, headRoll: -0.12, lids: 0.6, tailLift: 0.9, tailCurl: 0.16 }),
  crouch: pose({
    y: -0.1, pitch: -0.05, neckPitch: -0.2, headPitch: 0.05,
    ...feet("hind", 0.01, 0, 0.05, 0.1), ...feet("front", 0, 0, 0.03, 0),
    tailLift: 0.02, tailCurl: 0.02, tailSway: 0.35, ears: 0.1,
  }),
};

const DOG = { tailLift: 0.42, tailCurl: 0.09, tailSway: 0.3, tailSpeed: 9, mouth: 0.4 };

const DOG_SIT = pose({
  ...DOG,
  y: -0.318, z: 0.02, pitch: 0.98, bend1: -0.18, bend2: -0.22, bend3: -0.32,
  ...feet("front", -0.02, 0, -0.105, 0),
  ...feet("hind", 0.045, 0, 0.22, -0.5),
  tailLift: -0.2, tailCurl: 0, tailSway: 0.22,
});

const DOG_LIE = pose({
  ...DOG,
  y: -0.325, pitch: 0.05, bend1: 0.02, bend3: 0.06,
  neckPitch: 0.06, headPitch: 0.03, tuckHind: 1,
  ...feet("front", 0.012, 0, 0.2, -0.15),
  tailLift: -0.4, tailCurl: 0, tailSwing: 0.25, tailSweep: 0.1, tailSway: 0.16, tailSpeed: 6,
});

const DOG_POSES: Record<PoseName, Pose> = {
  // The same, with a tail that can't keep still
  eat: pose({
    ...DOG,
    y: -0.12, z: -0.05, pitch: -0.42, bend1: -0.08, bend2: 0.04, bend3: 0.26,
    neckPitch: -1.34, headPitch: -0.78,
    ...feet("front", 0.04, 0, 0.1, 0), ...feet("hind", 0.01, 0, 0.02, 0.05),
    tailLift: 0.8, tailCurl: 0.1, tailSway: 0.5, tailSpeed: 14, lids: 0.35, ears: 0.1,
  }),
  stand: pose(DOG),
  sit: DOG_SIT,
  lie: DOG_LIE,
  // Chin on the paws
  nap: {
    ...DOG_LIE,
    pitch: -0.02, neckPitch: -1.22, headPitch: -0.12, headRoll: 0.06,
    tailSway: 0.01, tailSpeed: 1.2, lids: 1, mouth: 0,
  },
  // Gives a paw
  paw: {
    ...DOG_SIT,
    headRoll: 0.16, headPitch: 0.06, twist: -0.08,
    frontRX: -0.01, frontRY: 0.27, frontRZ: 0.13, frontRHeel: 0.35,
    tailSpeed: 13,
  },
  // Bows to ask for a game
  stretch: pose({
    ...DOG,
    y: 0, z: -0.06, pitch: -0.52, bend1: -0.1, bend2: 0.1, bend3: 0.4,
    neckPitch: 0.2, headPitch: 0.22,
    ...feet("front", 0.015, 0, 0.2, -0.15),
    tailLift: 1.1, tailCurl: 0.08, tailSway: 0.5, tailSpeed: 16, mouth: 0.75,
  }),
  shake: pose({ ...DOG, y: -0.02, lids: 0.9, ears: 0.9, mouth: 0.1 }),
  // Bends down a little: a dog is the bigger one
  nuzzle: pose({ ...DOG, neckPitch: -0.62, headPitch: -0.22, headYaw: 0.42, neckYaw: 0.2, headRoll: 0.32, lids: 0.92, ears: 0.1, mouth: 0.15, tailSway: 0.42, tailSpeed: 12 }),
  wash: pose({ ...DOG, neckPitch: -0.5, headPitch: -0.12, headYaw: 0.14, headRoll: -0.12, lids: 0.6, mouth: 0.7, tailSway: 0.4, tailSpeed: 12 }),
  crouch: pose({
    ...DOG,
    y: -0.12, pitch: -0.12, neckPitch: -0.1, headPitch: 0.12,
    ...feet("hind", 0.01, 0, 0.04, 0.1), ...feet("front", 0, 0, 0.05, 0),
    tailLift: 0.7, tailSway: 0.45, tailSpeed: 15, mouth: 0.6,
  }),
};

export const POSES: Record<Species, Record<PoseName, Pose>> = { cat: CAT_POSES, dog: DOG_POSES };

const JUMP_UP = pose({
  pitch: 0.34, bend1: 0.06, bend3: 0.08, neckPitch: 0.1, headPitch: 0.08,
  ...feet("front", 0, 0.13, 0.1, 0.9), ...feet("hind", 0, 0.01, -0.17, 1.0),
  tailLift: 0.2, tailCurl: -0.05, ears: 0.25,
});
const JUMP_DOWN = pose({
  pitch: -0.26, bend1: -0.05, neckPitch: 0.06, headPitch: -0.05,
  ...feet("front", 0, 0.0, 0.07, 0.35), ...feet("hind", 0, 0.12, 0.04, 0.5),
  tailLift: 0.95, tailCurl: 0.05, ears: 0.1,
});

export function blendPose(into: Pose, a: Pose, b: Pose, t: number): Pose {
  for (const key of KEYS) into[key] = a[key] + (b[key] - a[key]) * t;
  return into;
}

export const copyPose = (from: Pose): Pose => ({ ...from });

/** In the air, from pushing off (rising) to reaching for the ground (falling). */
export function airPose(into: Pose, verticalSpeed: number): Pose {
  return blendPose(into, JUMP_DOWN, JUMP_UP, Math.max(0, Math.min(1, 0.5 + verticalSpeed / 7)));
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

export const WALK_SPEED = 1.5;
export const RUN_SPEED = 5.6;

/** 0 when walking, 1 at a full gallop. */
export const runShare = (speed: number) => smooth(Math.max(0, Math.min(1, (speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED))));

/** How far the cat gets in one round of all four feet. */
export const strideLength = (speed: number) => mix(0.64, 1.75, runShare(speed));

// When each foot lands within a round: one after the other in a walk, in pairs in a gallop
const LANDS: Record<Leg, [walk: number, run: number]> = {
  hindL: [0, 0], frontL: [0.25, 0.47], hindR: [0.5, 0.1], frontR: [0.75, 0.57],
};

/** Adds steps to a standing pose. phase counts rounds; amount fades them in and out. */
export function addSteps(p: Pose, phase: number, speed: number, amount: number) {
  const run = runShare(speed);
  const onGround = mix(0.64, 0.36, run);
  const travel = Math.min(strideLength(speed) * onGround, mix(0.36, 0.56, run)) * amount;
  const lift = mix(0.06, 0.13, run) * amount;

  for (const leg of LEGS) {
    const t = (((phase + mix(...LANDS[leg], run)) % 1) + 1) % 1;
    const isFront = leg.startsWith("front");
    if (t < onGround) {
      const s = t / onGround;
      p[`${leg}Z`] += travel * (0.5 - s);
      p[`${leg}Heel`] += Math.max(0, s - 0.55) * mix(0.9, 1.7, run) * amount;
    } else {
      const s = (t - onGround) / (1 - onGround);
      p[`${leg}Z`] += travel * (smooth(s) - 0.5);
      p[`${leg}Y`] += lift * Math.sin(Math.PI * s) * (isFront ? 1.15 : 1);
      p[`${leg}Heel`] += Math.sin(Math.PI * Math.min(1, s * 1.15)) * mix(0.75, 1.25, run) * amount;
    }
    p[`${leg}X`] += (leg.endsWith("L") ? -0.022 : 0.022) * amount; // paws land closer to the middle
  }

  const turn = Math.PI * 2 * phase;
  const walk = (1 - run) * amount;
  const gallop = run * amount;
  p.y += walk * 0.007 * Math.cos(turn * 2) - walk * 0.008 + gallop * (0.032 * Math.sin(turn + 0.6) - 0.02);
  p.roll += walk * 0.035 * Math.sin(turn);
  p.yaw += walk * 0.05 * Math.cos(turn);
  p.side -= walk * 0.1 * Math.cos(turn);
  p.pitch += gallop * 0.13 * Math.sin(turn + 2.2);
  const flex = gallop * Math.sin(turn + 0.4);
  p.bend1 += flex * -0.13;
  p.bend2 += flex * -0.1;
  p.bend3 += flex * 0.07;
  p.neckPitch += -0.1 * gallop + 0.05 * flex + walk * 0.02 * Math.cos(turn * 2);
  p.headPitch += 0.04 * flex;
  p.tailLift += -0.62 * gallop;
  p.tailCurl += -0.1 * gallop;
  p.tailSway += 0.06 * amount;
  p.ears += 0.3 * gallop;
}
