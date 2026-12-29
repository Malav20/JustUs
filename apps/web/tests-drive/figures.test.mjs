// Drives both cars and compares them with what makers and road tests publish.
import assert from "node:assert/strict";
import test from "node:test";
import { CARS } from "../src/drive/rules/cars.ts";
import { SURFACES } from "../src/drive/rules/surfaces.ts";
import { STEP } from "../src/drive/physics/world.ts";
import { track } from "./drive.mjs";

const near = (real, wanted, share, what) => assert.ok(Math.abs(real - wanted) <= wanted * share, `${what}: ${real.toFixed(2)}, published ${wanted}`);
const DEGREES = 180 / Math.PI;

function brakeFrom(id, kmh, help, options) {
  const { car, run } = track(id, options);
  car.controls.help = help;
  car.placeAt({ x: 0, y: 0, z: 0 }, 0, kmh / 3.6);
  const from = car.position.z;
  run(20, (c) => { c.brake = 1; }, () => car.speed < 0.2);
  return car.position.z - from;
}

function circle(id, kmh, options) {
  const { car, run } = track(id, options);
  car.placeAt({ x: 0, y: 0, z: 0 }, 0, kmh / 3.6);
  let sum = 0, count = 0, lean = 0;
  run(8, (c, _, t) => {
    c.steer = Math.min(1, t / 1.5);
    c.gas = car.speed < kmh / 3.6 ? 0.55 : 0.1;
    if (t < 4) return;
    sum += (car.speed * Math.abs(car.spin.y)) / 9.81;
    lean += Math.asin(car.side.y) * DEGREES;
    count++;
  });
  return { grip: sum / count, lean: lean / count };
}

for (const { id, name, published, spec = CARS[id] } of Object.values(CARS)) {
  test(`${name}: stands still and level`, () => {
    const { car, run } = track(id);
    run(3);
    assert.ok(Math.abs(car.position.z) < 0.02 && Math.abs(car.position.y) < 0.01 && Math.abs(car.ahead.y) < 0.003);
    near(car.wheels.reduce((sum, wheel) => sum + wheel.load, 0), spec.mass * 9.81, 0.02, "weight");
    near((car.wheels[0].load + car.wheels[1].load) / (spec.mass * 9.81), spec.frontWeight, 0.02, "front weight");
  });

  test(`${name}: acceleration and top speed`, () => {
    const { car, run } = track(id);
    run(1, (c) => { c.gas = 1; c.brake = 1; });
    assert.ok(Math.abs(car.position.z) < 0.3, "it waits on the brake");
    const at = {};
    run(80, (c, _, t) => {
      c.brake = 0;
      for (const kmh of [100, 200]) if (car.speed * 3.6 >= kmh) at[kmh] ??= t;
    });
    near(at[100], published.to100, 0.1, "0 to 100");
    near(at[200], published.to200, 0.1, "0 to 200");
    near(car.speed * 3.6, published.topSpeed, 0.04, "top speed");
  });

  test(`${name}: brakes, and better with ABS and on a dry road`, () => {
    const dry = brakeFrom(id, 100, "sport");
    // On its track tyres it stops a little earlier than the car you can buy
    assert.ok(dry < published.brake100 && dry > published.brake100 * 0.86, `100 to 0: ${dry.toFixed(1)} m, published ${published.brake100}`);
    assert.ok(brakeFrom(id, 100, "off") > dry * 1.05);
    assert.ok(brakeFrom(id, 100, "sport", { wetness: 1 }) > dry * 1.25);
    assert.ok(brakeFrom(id, 60, "sport", { surface: SURFACES.gravel }) < 45, "gravel stops it");
  });

  test(`${name}: grip in corners, and leans like a sports car`, () => {
    // At speed it holds more than any road car, so that fast bends can be driven fast
    for (const [kmh, least, most] of [[60, 1.4, 1.9], [100, 1.8, 2.3], [200, 2.9, 3.7]]) {
      const { grip, lean } = circle(id, kmh);
      assert.ok(grip > least && grip < most, `${grip.toFixed(2)} g at ${kmh}`);
      // Also notices when Jolt's anti-roll bars change, see BAR_ERROR in car.ts
      assert.ok(lean > 1.2 && lean < 3, `${lean.toFixed(2)} degrees at ${kmh}`);
    }
    const wet = circle(id, 60, { wetness: 1 }).grip;
    assert.ok(wet < 1.3, `${wet.toFixed(2)} g in the wet`);
    assert.ok(circle(id, 220).grip > circle(id, 60).grip + 0.12, "the wings press it down at speed");
  });

  for (const help of ["easy", "sport"]) test(`${name}: holding an arrow key at speed turns it without a slide, in ${help}`, () => {
    for (const kmh of [120, 170, 220]) {
      const { car, run } = track(id);
      car.controls.help = help;
      car.placeAt({ x: 0, y: 0, z: 0 }, 0, kmh / 3.6);
      let steer = 0, worst = 0, turned = 0, after = 0;
      run(5, (c, _, t) => {
        steer = t < 3 ? Math.min(1, steer + STEP * 1.6) : Math.max(0, steer - STEP * 2.8);
        Object.assign(c, { steer, gas: 0.7 });
        worst = Math.max(worst, Math.abs(car.drift) * DEGREES);
        if (t > 1.5 && t < 3) turned = Math.max(turned, (car.speed * Math.abs(car.spin.y)) / 9.81);
        if (t > 4) after = Math.max(after, Math.abs(car.drift) * DEGREES);
      });
      assert.ok(worst < 5.5 && turned > 1.6 && after < 1.3, `${kmh} km/h: ${worst.toFixed(1)} degrees, ${turned.toFixed(2)} g, ${after.toFixed(1)} degrees afterwards`);
    }
  });

  for (const help of ["easy", "sport"]) test(`${name}: a turn builds up once and then holds, in ${help}`, () => {
    for (const kmh of [70, 110, 160, 220]) {
      const { car, run } = track(id), turning = [];
      car.controls.help = help;
      car.placeAt({ x: 0, y: 0, z: 0 }, 0, kmh / 3.6);
      let steer = 0;
      run(2, (c) => {
        steer = Math.min(1, steer + (5.6 / (1 + car.speed * 0.011)) * STEP);
        Object.assign(c, { steer, gas: 0.2 });
        turning.push(Math.abs(car.spin.y) * DEGREES);
      });
      const at = (t) => turning[Math.round(t / STEP)], held = turning.slice(-60).reduce((a, b) => a + b) / 60;
      assert.ok(at(0.3) > held * 0.7, `${kmh} km/h: only ${at(0.3).toFixed(0)} of ${held.toFixed(0)} degrees a second after 0.3 s`);
      const most = Math.max(...turning), least = Math.min(...turning.slice(Math.round(0.4 / STEP)));
      assert.ok(most < held * 1.3 && least > held * 0.85, `${kmh} km/h: between ${least.toFixed(0)} and ${most.toFixed(0)}, held ${held.toFixed(0)}`);
    }
  });

  test(`${name}: it still turns while it brakes`, () => {
    const turned = (brake) => {
      const { car, run } = track(id);
      car.placeAt({ x: 0, y: 0, z: 0 }, 0, 110 / 3.6);
      run(1, (c, _, t) => Object.assign(c, { steer: Math.min(1, t * 4), brake, gas: 0 }));
      return Math.abs(Math.atan2(car.velocity.x, car.velocity.z)) * DEGREES;
    };
    const rolling = turned(0), braking = turned(1);
    assert.ok(braking > rolling * 0.75, `${braking.toFixed(0)} degrees while braking, ${rolling.toFixed(0)} rolling`);
  });

  test(`${name}: somebody hammering the arrow keys at 130 km/h doesn't spin in Easy`, () => {
    const { car, run } = track(id);
    car.controls.help = "easy";
    car.placeAt({ x: 0, y: 0, z: 0 }, 0, 36);
    let worst = 0;
    run(9, (c, _, t) => {
      c.steer = Math.floor(t / 0.9) % 2 ? -1 : 1;
      c.gas = 0.6;
      worst = Math.max(worst, Math.abs(car.drift) * DEGREES);
    });
    assert.ok(worst < 14, `${worst.toFixed(1)} degrees`);
    assert.ok(car.up.y > 0.97 && car.speed > 15);
  });

  test(`${name}: without help, too much gas on a wet road brings the rear round, and the handbrake always`, () => {
    const slide = (help, handbrake) => {
      const { car, run } = track(id, { wetness: handbrake ? 0 : 1 });
      car.controls.help = help;
      car.placeAt({ x: 0, y: 0, z: 0 }, 0, 16);
      let worst = 0;
      run(4, (c, _, t) => {
        c.steer = 0.8;
        c.gas = handbrake ? 0 : t > 0.8 ? 1 : 0.2;
        c.handbrake = handbrake && t > 0.8 && t < 1.8 ? 1 : 0;
        worst = Math.max(worst, Math.abs(car.drift) * DEGREES);
      });
      return worst;
    };
    assert.ok(slide("off", false) > slide("easy", false) + 3, `${slide("off", false).toFixed(0)} and ${slide("easy", false).toFixed(0)}`);
    assert.ok(slide("sport", true) > 15, `handbrake: ${slide("sport", true).toFixed(0)}`);
  });

  test(`${name}: the handbrake starts a drift that can be held, at any speed, and never spins the car`, () => {
    for (const help of ["easy", "sport", "off"]) for (const kmh of [60, 100, 160, 220]) {
      const { car, run } = track(id), said = `${help}, ${kmh} km/h`;
      car.controls.help = help;
      car.placeAt({ x: 0, y: 0, z: 0 }, 0, kmh / 3.6);
      let worst = 0, least = 90;
      run(4, (c, _, t) => {
        const angle = -car.drift * DEGREES;
        Object.assign(c, { steer: Math.min(0.6, t * 5), handbrake: t > 0.2 && t < 0.8 ? 1 : 0, gas: t > 0.8 ? 1 : 0, brake: 0 });
        worst = Math.max(worst, Math.abs(angle));
        if (t > 2) least = Math.min(least, angle);
      });
      assert.ok(worst < 42, `${said}: ${worst.toFixed(0)} degrees`);
      assert.ok(least > (help === "easy" ? 4 : 11), `${said}: only ${least.toFixed(0)} degrees while it is held`);
      assert.ok(Math.max(car.wheels[2].sliding, car.wheels[3].sliding) > (help === "easy" ? 0.8 : 1.8), `${said}: the rear tyres slide`);
      // Off the gas and with straight wheels it goes straight again
      run(1.5, (c) => Object.assign(c, { steer: 0, gas: 0 }));
      assert.ok(Math.abs(car.drift) * DEGREES < 4, `${said}: ${(car.drift * DEGREES).toFixed(0)} degrees afterwards`);
    }
  });

  test(`${name}: a U-turn fits on the track, even with the gas held down`, () => {
    for (const help of ["easy", "sport"]) for (const [kmh, room] of [[0, 12], [30, 12], [50, 22.5]]) {
      const { car, run } = track(id);
      car.controls.help = help;
      car.placeAt({ x: 0, y: 0, z: 0 }, 0, kmh / 3.6);
      let turned = 0, wide = 0, steer = 0;
      const seconds = run(8, (c) => {
        Object.assign(c, { steer: steer = Math.min(1, steer + 6 * STEP), gas: 1, brake: 0 });
        turned += Math.abs(car.spin.y) * STEP;
        wide = Math.max(wide, Math.abs(car.position.x));
      }, () => turned >= Math.PI);
      assert.ok(wide < room && seconds < 4, `${help}, from ${kmh} km/h: ${wide.toFixed(1)} m wide, ${seconds.toFixed(1)} s`);
    }
  });

  test(`${name}: the handbrake and a full wheel turn it round, but not at high speed`, () => {
    const pull = (kmh) => {
      const { car, run } = track(id);
      car.placeAt({ x: 0, y: 0, z: 0 }, 0, kmh / 3.6);
      let turned = 0, most = 0;
      const drive = (wishes) => (c) => { Object.assign(c, { brake: 0, ...wishes }); turned += -car.spin.y * STEP * DEGREES; most = Math.max(most, turned); };
      run(0.1, drive({ steer: 1, gas: 0, handbrake: 0 }));
      const isRound = run(2, drive({ steer: 1, gas: 0, handbrake: 1 }), () => turned > 165) < 2, drift = Math.abs(car.drift) * DEGREES;
      run(2.5, drive({ steer: 0, gas: 1, handbrake: 0 }));
      return { isRound, turned, most, drift, speed: car.speed };
    };
    for (const kmh of [50, 65]) {
      const { isRound, turned, most } = pull(kmh);
      assert.ok(isRound && turned > 160 && most < 200, `${kmh} km/h: ${turned.toFixed(0)} degrees, at most ${most.toFixed(0)}`);
    }
    for (const kmh of [110, 180]) {
      const { isRound, drift, speed } = pull(kmh);
      assert.ok(!isRound && drift < 45 && speed > 8, `${kmh} km/h: it spins, ${drift.toFixed(0)} degrees`);
    }
  });

  test(`${name}: the handbrake tightens a bend, and doesn't make the car slide straight on`, () => {
    for (const help of ["easy", "sport"]) for (const kmh of [90, 120, 160]) {
      const bent = (handbrake) => {
        const { car, run } = track(id);
        car.controls.help = help;
        car.placeAt({ x: 0, y: 0, z: 0 }, 0, kmh / 3.6);
        run(1.5, (c, _, t) => Object.assign(c, { steer: Math.min(1, t * 5), brake: 0, handbrake: handbrake && t > 0.2 && t < 0.7 ? 1 : 0, gas: t > 0.7 ? 1 : 0.3 }));
        return { path: -Math.atan2(car.velocity.x, car.velocity.z) * DEGREES, kmh: car.speed * 3.6 };
      };
      const [rolling, drifting] = [bent(false), bent(true)];
      assert.ok(drifting.path > rolling.path * 0.95, `${help}, ${kmh} km/h: ${drifting.path.toFixed(0)} degrees with the handbrake, ${rolling.path.toFixed(0)} without`);
      assert.ok(drifting.kmh > kmh * 0.7, `${help}: a drift from ${kmh} km/h carries its speed, ${drifting.kmh.toFixed(0)}`);
    }
  });

  test(`${name}: more steering is more angle and a tighter path in a drift`, () => {
    const drift = (into) => {
      const { car, run } = track(id);
      car.placeAt({ x: 0, y: 0, z: 0 }, 0, 30);
      let before = 0;
      run(3, (c, _, t) => {
        Object.assign(c, { steer: t < 1 ? 0.7 : into, handbrake: t > 0.1 && t < 0.6 ? 1 : 0, gas: t > 0.6 ? 1 : 0, brake: 0 });
        if (t < 2) before = Math.atan2(car.velocity.x, car.velocity.z);
      });
      return { angle: -car.drift * DEGREES, path: (before - Math.atan2(car.velocity.x, car.velocity.z)) * DEGREES };
    };
    const [little, half, full] = [0.35, 0.65, 1].map(drift);
    assert.ok(half.angle > little.angle + 3 && full.angle > half.angle + 3, `${[little, half, full].map(({ angle }) => angle.toFixed(0))} degrees`);
    assert.ok(half.path > little.path + 4 && full.path > half.path + 4, `${[little, half, full].map(({ path }) => path.toFixed(0))} degrees a second`);
  });

  test(`${name}: a drift swings over to the other side, and the handbrake alone keeps the car straight`, () => {
    const { car, run } = track(id);
    car.placeAt({ x: 0, y: 0, z: 0 }, 0, 26);
    run(2.2, (c, _, t) => Object.assign(c, { steer: 0.7, handbrake: t < 0.6 ? 1 : 0, gas: t > 0.6 ? 1 : 0, brake: 0 }));
    assert.ok(-car.drift * DEGREES > 12, `right: ${(-car.drift * DEGREES).toFixed(0)}`);
    let worst = 0;
    run(2.6, (c) => { c.steer = -0.8; worst = Math.max(worst, Math.abs(car.drift) * DEGREES); });
    assert.ok(car.drift * DEGREES > 10 && worst < 45, `left: ${(car.drift * DEGREES).toFixed(0)}, at most ${worst.toFixed(0)}`);
    const next = track(id);
    next.car.placeAt({ x: 0, y: 0, z: 0 }, 0, 50);
    let most = 0;
    next.run(2, (c) => { Object.assign(c, { steer: 0, handbrake: 1, gas: 0, brake: 0 }); most = Math.max(most, Math.abs(next.car.drift) * DEGREES); });
    assert.ok(most < 4 && next.car.speed < 42, `straight: ${most.toFixed(1)} degrees, ${next.car.speed.toFixed(0)} m/s`);
  });

  test(`${name}: reverses, and goes forward again`, () => {
    const { car, run } = track(id);
    run(3, (c) => { c.brake = 1; });
    assert.ok(car.gearbox.gear === -1 && car.speed < -3, `${car.speed}`);
    run(5, (c) => { c.brake = 0; c.gas = 1; });
    assert.ok(car.gearbox.gear > 0 && car.speed > 5);
  });

  test(`${name}: shifts by hand, but never so that the engine breaks`, () => {
    const { car, run } = track(id);
    car.placeAt({ x: 0, y: 0, z: 0 }, 0, 50);
    car.controls.isManual = true;
    const { gear } = car.gearbox;
    assert.equal(car.gearbox.shiftBy(1, car.speed), true);
    run(0.3, (c) => { c.gas = 0.5; });
    assert.equal(car.gearbox.gear, gear + 1);
    while (car.gearbox.shiftBy(-1, car.speed));
    assert.ok(car.gearbox.rpmAt(car.speed) <= spec.engine.redline + 150);
  });
}

test("drives the same however fast the screen is", () => {
  const places = [30, 60, 144].map((rate) => {
    const { car, world } = track("porsche");
    Object.assign(car.controls, { gas: 0.8, steer: 0.2 });
    for (let i = 0; i < rate * 4; i++) world.advance(1 / rate);
    return car.position.clone();
  });
  assert.ok(places[0].distanceTo(places[1]) < 40 * STEP * 2 && places[2].distanceTo(places[1]) < 40 * STEP * 2, places.map((p) => p.toArray().map((x) => x.toFixed(2))).join(" | "));
});
