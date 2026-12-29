// The cars, in numbers. Sizes, weights, gears, power and tyres follow what the makers and road tests
// publish; what nobody publishes (springs, grip) is set so that the car reaches the published times.
// In corners they hold more than the cars you can buy: they are set up for the race track, with track tyres
// (about 1.4 g instead of 1.1, and more at speed, see FAST in physics/car.ts) and wings that press them down about as much as those of a 911 GT3 RS.
// tests-drive/figures.test.mjs drives each car and compares.

export type CarId = "porsche" | "bmw";

export interface Axle {
  /** Between the middles of the two wheels, in metres. */
  track: number;
  tyreRadius: number;
  tyreWidth: number;
  /** How often the body would bounce on these springs alone, in one second. */
  rideFrequency: number;
  /** Newton for each metre that one wheel is higher than the other. */
  antiRoll: number;
  /** The most the brake of one wheel can do, in newton metres. */
  brakeTorque: number;
  /** Grip of the tyre along and across its direction, at the load of the standing car. */
  gripAlong: number;
  gripAcross: number;
  /** The angle at which it grips best, in degrees. */
  bestAngle: number;
}

export interface CarSpec {
  id: CarId;
  name: string;
  maker: string;
  /** Ready to drive with one person, in kilograms. */
  mass: number;
  /** The share of the weight on the front wheels. */
  frontWeight: number;
  massHeight: number;
  wheelbase: number;
  length: number;
  width: number;
  height: number;
  /** From the front axle to the front end of the car. */
  frontOverhang: number;
  front: Axle;
  rear: Axle;
  engine: {
    /** Turns a minute and newton metres. */
    torque: [number, number][];
    idle: number;
    redline: number;
    inertia: number;
    /** What the engine itself brakes at the redline without gas. */
    drag: number;
    /** Seconds until the turbos are up. */
    lag: number;
    cylinders: "flat-six" | "straight-six";
  };
  gears: number[];
  reverse: number;
  finalDrive: number;
  /** The share of the torque that arrives at the wheels. */
  efficiency: number;
  shiftTime: number;
  launchRpm: number;
  /** The share of the torque that goes to the front: usually, and at most when the rear has no grip left. */
  frontDrive: { usual: number; most: number };
  /** Air: drag coefficient times front area, and lift the same way. Negative lift presses the car down. */
  dragArea: number;
  liftFront: number;
  liftRear: number;
  /** Turns of the front wheels at most, in degrees. */
  maxSteer: number;
  /** An electronic limit in km/h, if there is one. */
  speedLimit: number | null;
  published: { to100: number; to200: number; topSpeed: number; brake100: number; power: number };
}

export const CARS: Record<CarId, CarSpec> = {
  porsche: {
    id: "porsche",
    name: "911 Turbo S",
    maker: "Porsche",
    mass: 1715,
    frontWeight: 0.39,
    massHeight: 0.46,
    wheelbase: 2.45,
    length: 4.535,
    width: 1.9,
    height: 1.303,
    frontOverhang: 1.01,
    front: { track: 1.583, tyreRadius: 0.343, tyreWidth: 0.255, rideFrequency: 2.05, antiRoll: 11000, brakeTorque: 4600, gripAlong: 1.48, gripAcross: 1.42, bestAngle: 6.5 },
    rear: { track: 1.6, tyreRadius: 0.361, tyreWidth: 0.315, rideFrequency: 2.2, antiRoll: 6000, brakeTorque: 3300, gripAlong: 1.56, gripAcross: 1.6, bestAngle: 6 },
    engine: {
      torque: [[900, 260], [1500, 460], [2000, 640], [2500, 800], [4000, 800], [5000, 785], [6000, 738], [6750, 676], [7200, 610], [7400, 0]],
      idle: 800, redline: 7200, inertia: 0.16, drag: 95, lag: 0.16, cylinders: "flat-six",
    },
    gears: [4.89, 3.17, 2.15, 1.56, 1.18, 0.94, 0.76, 0.61],
    reverse: 3.99,
    finalDrive: 3.02,
    efficiency: 0.9,
    shiftTime: 0.06,
    launchRpm: 4500,
    frontDrive: { usual: 0.22, most: 0.5 },
    dragArea: 0.75,
    liftFront: -0.36,
    liftRear: -0.64,
    maxSteer: 36,
    speedLimit: null,
    published: { to100: 2.7, to200: 8.9, topSpeed: 330, brake100: 30.5, power: 650 },
  },
  bmw: {
    id: "bmw",
    name: "M4 Competition",
    maker: "BMW",
    mass: 1850,
    frontWeight: 0.54,
    massHeight: 0.5,
    wheelbase: 2.857,
    length: 4.794,
    width: 1.887,
    height: 1.393,
    frontOverhang: 0.89,
    front: { track: 1.617, tyreRadius: 0.338, tyreWidth: 0.275, rideFrequency: 2.0, antiRoll: 11000, brakeTorque: 4500, gripAlong: 1.36, gripAcross: 1.4, bestAngle: 6.5 },
    rear: { track: 1.605, tyreRadius: 0.34, tyreWidth: 0.285, rideFrequency: 2.1, antiRoll: 8000, brakeTorque: 2900, gripAlong: 1.36, gripAcross: 1.52, bestAngle: 6 },
    engine: {
      torque: [[900, 240], [1500, 400], [2000, 540], [2750, 650], [5500, 650], [6250, 573], [7200, 470], [7400, 0]],
      idle: 750, redline: 7200, inertia: 0.18, drag: 85, lag: 0.2, cylinders: "straight-six",
    },
    gears: [5.0, 3.2, 2.143, 1.72, 1.313, 1.0, 0.823, 0.64],
    reverse: 3.478,
    finalDrive: 3.15,
    efficiency: 0.9,
    shiftTime: 0.12,
    launchRpm: 3000,
    frontDrive: { usual: 0.08, most: 0.45 },
    dragArea: 0.765,
    liftFront: -0.42,
    liftRear: -0.5,
    maxSteer: 38,
    speedLimit: 290,
    published: { to100: 3.5, to200: 11.8, topSpeed: 290, brake100: 33.5, power: 510 },
  },
};

export const CAR_IDS = Object.keys(CARS) as CarId[];

export const findCar = (id: string): CarSpec => CARS[id as CarId] ?? CARS.porsche;

/** Reads a curve made of points, straight between them and level outside. */
export function onCurve(points: [number, number][], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x > x1) continue;
    const [x0, y0] = points[i - 1];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return points[points.length - 1][1];
}

/** What the car is painted in. The makers' names for the colours. */
export const PAINTS: Record<CarId, { id: string; name: string; color: string; metal: number }[]> = {
  porsche: [
    { id: "chalk", name: "Chalk", color: "#c9c8c0", metal: 0 },
    { id: "gt-silver", name: "GT Silver", color: "#a3a6a8", metal: 0.75 },
    { id: "guards-red", name: "Guards Red", color: "#b5080c", metal: 0 },
    { id: "shark-blue", name: "Shark Blue", color: "#0a5fae", metal: 0 },
    { id: "racing-yellow", name: "Racing Yellow", color: "#f0b400", metal: 0 },
    { id: "jet-black", name: "Jet Black", color: "#0b0c0e", metal: 0.5 },
  ],
  bmw: [
    { id: "sao-paulo", name: "São Paulo Yellow", color: "#d5c800", metal: 0 },
    { id: "isle-of-man", name: "Isle of Man Green", color: "#0d5a35", metal: 0.65 },
    { id: "toronto-red", name: "Toronto Red", color: "#96101a", metal: 0.6 },
    { id: "portimao", name: "Portimao Blue", color: "#17529b", metal: 0.65 },
    { id: "brooklyn", name: "Brooklyn Grey", color: "#7d8184", metal: 0.6 },
    { id: "alpine", name: "Alpine White", color: "#e6e8e8", metal: 0 },
  ],
};

export const findPaint = (car: CarId, id: string) => PAINTS[car].find((paint) => paint.id === id) ?? PAINTS[car][0];
