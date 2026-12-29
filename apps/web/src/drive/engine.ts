// Runs the car game: physics, your car, the others, the camera and the picture.

import * as THREE from "three";
import { Store } from "@/game/store";
import { Sharpness } from "@/game/rules/sharpness";
import type { Wire } from "@/game/net/wire";
import { CarView, newPoses } from "./car/car-view";
import { disposeCars, loadCars } from "./car/models";
import { DriveInput, type Press } from "./input";
import { Drivers } from "./net/drivers";
import { CarBody, type Help } from "./physics/car";
import { LandBodies, makeShapes } from "./physics/land";
import { PhysicsWorld } from "./physics/world";
import { Mirror } from "./render/mirror";
import { makePicture, useToneCurve } from "./render/picture";
import { findCar, type CarId } from "./rules/cars";
import { Ground } from "./rules/ground";
import { CIRCUIT } from "./rules/circuit";
import { DriveSound } from "./sound/drive-sound";
import { VIEWS, DriveCamera, type ViewId } from "./view/cameras";
import { disposeTrees, loadTrees } from "./world/forest";
import { loadPictures } from "./world/load";
import { disposeProps, loadProps } from "./world/props";
import { Scenery } from "./world/scenery";
import { Sky } from "./world/sky";
import { TyreMarks } from "./world/tyre-marks";

export interface CarChoice { car: CarId; paint: string }
export interface DriveSettings { help: Help; isManual: boolean; view: ViewId }

export interface DriveOptions {
  /** Tells this device apart, and stays the same while the tab is open. */
  id: string;
  choice: CarChoice;
  settings: DriveSettings;
  isTouch: boolean;
  isPhone: boolean;
  volume: number;
  onProgress(share: number): void;
}

/** What the screens show, besides the dials. */
export interface DriveState {
  view: ViewId;
  /** The car lies on its roof or is stuck. */
  needsReset: boolean;
  /** Who drives along. */
  friends: string[];
  /** Something to tell once, such as who came. */
  news: { text: string; at: number } | null;
}

/** The dials. They change in every frame, so whoever draws them reads this. */
export interface Dash { speed: number; rpm: number; redline: number; gear: number; abs: boolean; traction: boolean; stability: boolean; gas: number; brake: number; steer: number; x: number; z: number; heading: number; friend: { name: string; distance: number; side: number } | null }

export interface Drive {
  readonly input: DriveInput;
  readonly screen: Store<DriveState>;
  readonly dash: Dash;
  readonly ground: Ground;
  choose(choice: CarChoice): void;
  change(settings: DriveSettings): void;
  /** Where the panel of the garage is, as a share of the screen that the car moves aside. */
  makeRoom(shift: { x: number; y: number }): void;
  enter(wire: Wire | null, who: { name: string; person: string }): void;
  setVolume(volume: number): void;
  reset(): void;
  /** Keys and buttons that the screens answer to. */
  onPress(press: Press): void;
  dispose(): void;
}

const UPSIDE_DOWN_S = 2;
const HIT = 60; // m/s²; the best tyres and brakes stay far below

async function loadPhysics(): Promise<PhysicsWorld> {
  const { default: init } = await import("jolt-physics/wasm");
  return new PhysicsWorld(await init());
}

export async function startDrive(canvas: HTMLCanvasElement, options: DriveOptions): Promise<Drive> {
  const { isTouch, isPhone } = options;
  const isRich = !isTouch;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: isTouch, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMappingExposure = 1.25;
  useToneCurve(renderer);
  // near and mid: metres up to where trees are whole models, and light ones
  const quality = isPhone ? { shadowSize: 1024, shadowReach: 60, forest: { share: 0.3, near: 0, mid: 55, isRich, shadows: 0 }, props: { near: 0, far: 260, hasShadows: false }, grass: [], tyres: { puffs: 90, marks: 900 } }
    : isTouch ? { shadowSize: 1536, shadowReach: 110, forest: { share: 0.55, near: 0, mid: 110, isRich, shadows: 70 }, props: { near: 12, far: 450, hasShadows: true }, grass: [{ reach: 26, from: 0, per: 3, cards: 2, wide: 0.42 }], tyres: { puffs: 170, marks: 2500 } }
      : { shadowSize: 3072, shadowReach: 210, forest: { share: 1, near: 85, mid: 190, isRich, shadows: 150 }, props: { near: 45, far: 800, hasShadows: true }, grass: [{ reach: 20, from: 0, per: 11, cards: 3, wide: 0.34 }, { reach: 70, from: 19, per: 2.6, cards: 2, wide: 0.7 }], tyres: { puffs: 460, marks: 9000 } };

  const loaded = { pictures: 0, cars: 0 }, sharpest = Math.min(isPhone ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  const progress = (what: keyof typeof loaded) => (share: number) => { loaded[what] = share; options.onProgress(loaded.pictures * 0.5 + loaded.cars * 0.3); };
  const [physics, pictures, models, trees, props] = await Promise.all([loadPhysics(), loadPictures({ isSmall: isPhone, isRich, hasGrass: !isPhone, sharpness: sharpest }, progress("pictures")), loadCars(isPhone ? "phone" : isTouch ? "tablet" : "pc", sharpest, progress("cars")), loadTrees(isRich, sharpest), loadProps(isRich, sharpest)]);
  const pause = () => new Promise((done) => setTimeout(done, 0)); // lets the page breathe
  const ground = new Ground(CIRCUIT);
  await pause();
  const shapes = makeShapes(ground);
  await pause();
  const land = new LandBodies(physics, ground, shapes);
  options.onProgress(0.88);
  await pause();

  const scene = new THREE.Scene();
  const sky = new Sky(renderer, scene, pictures.sky, quality);
  const scenery = new Scenery(scene, ground, shapes, pictures.ground, pictures.land, trees, props, land, physics, quality);
  const tyres = new TyreMarks(scene, pictures.smoke, sky, (x, y, z) => physics.surfaceAt(x, y, z), quality.tyres);
  const view = new DriveCamera();
  view.view = options.settings.view;
  const screen = new Store<DriveState>({ view: view.view, needsReset: false, friends: [], news: null });
  const input = new DriveInput(canvas);
  let settings = options.settings;
  options.onProgress(0.95);

  // ── your car ──────────────────────────────────────────────────────────────
  // Where you start depends on your ID, so that two rarely stand on one spot
  const starts = ground.place.starts;
  let start = starts[parseInt(options.id.slice(0, 4), 36) % starts.length];
  let choice = options.choice;
  const mirror = isRich && renderer.extensions.has("EXT_color_buffer_float") ? new Mirror(renderer, scene, {
    before(camera) {
      camera.updateMatrixWorld();
      car.group.visible = false;
      tyres.setShown(false);
      sky.showSun(false);
      scenery.readyForMirror(camera);
    },
    after() {
      car.group.visible = true;
      tyres.setShown(true);
      sky.showSun(true);
      scenery.readyForMirror(null);
    },
  }) : null;
  let car = new CarView(findCar(choice.car), models, choice.paint, isRich, mirror?.live);
  const standAt = () => ({ x: start.x, y: ground.heightAt(start.x, start.z) + 0.02, z: start.z });
  let body = new CarBody(physics, car.spec, standAt(), start.heading);
  let poses = newPoses();
  scene.add(car.group);
  view.reset(start.heading + 2.5, 0);

  let who = { name: "", person: "" }, isDriving = false;
  const sound = new DriveSound(options.volume);
  const tell = (text: string) => screen.show({ news: { text, at: Date.now() } });
  const showFriends = () => screen.show({ friends: [...drivers.all.values()].map(({ name }) => name) });
  const drivers = new Drivers(scene, physics, options.id, {
    get name() { return who.name; },
    get person() { return who.person; },
    choice: () => choice,
    onArrive: ({ name, view: { spec } }) => { showFriends(); tell(`${name} is here, in a ${spec.name}`); },
    onLeave: ({ name }) => { showFriends(); tell(`${name} left`); },
    onOldVersion: () => tell("The other device has another version of the game. Reload both."),
  }, models, isRich);

  const choose = (next: CarChoice) => {
    if (next.car === choice.car) car.repaint(next.paint);
    else {
      // While driving, the other car stands where the first one was
      const { x, y, z } = body.position, place = isDriving ? { x, y: y + 0.05, z } : standAt();
      const heading = isDriving ? Math.atan2(body.ahead.x, body.ahead.z) : start.heading;
      car.dispose();
      body.dispose();
      car = new CarView(findCar(next.car), models, next.paint, isRich, mirror?.live);
      body = new CarBody(physics, car.spec, place, heading);
      drivers.makeWay();
      poses = newPoses();
      scene.add(car.group);
    }
    choice = next;
    drivers.shareChoice();
  };

  /** Back on the road that is nearest, standing, or on the open area. */
  const reset = () => {
    const { x, z } = body.position;
    const spot = ground.nearest(x, z);
    const heading = Math.atan2(body.ahead.x, body.ahead.z);
    let to: { x: number; y: number; z: number; heading: number };
    if (ground.outsidePads(x, z) < 6 || !spot) to = { ...standAt(), heading: start.heading };
    else {
      const at = spot.road.at(spot.along);
      const isAgainst = Math.cos(at.heading - heading) < 0;
      to = { ...at, heading: at.heading + (isAgainst ? Math.PI : 0) };
    }
    body.placeAt({ x: to.x, y: to.y + 0.03, z: to.z }, to.heading);
    view.reset(to.heading, to.y);
    drivers.makeWay();
    screen.show({ needsReset: false });
  };

  /** Two who came in on the same spot: one of them, the same for both devices, takes a free one. */
  const stepAside = () => {
    if (!isDriving || body.velocity.lengthSq() > 1) return;
    const others = [...drivers.all.values()].filter((driver) => driver.hasArrived);
    if (!others.some((driver) => !driver.isApart && driver.id < options.id && driver.body.position.distanceTo(body.position) < 2.5 && driver.body.velocity.lengthSq() < 1)) return;
    const free = starts.find(({ x, z }) => others.every(({ body: { position } }) => Math.hypot(position.x - x, position.z - z) > 3));
    if (!free) return;
    start = free;
    body.placeAt(standAt(), start.heading);
    view.reset(start.heading, body.position.y);
    drivers.makeWay();
  };

  const changeView = (next: ViewId) => {
    view.view = next;
    if (next === "behind") view.reset(Math.atan2(body.ahead.x, body.ahead.z), body.position.y);
    screen.show({ view: next });
  };
  input.onPress = (press) => {
    if (press === "camera") changeView(VIEWS[(VIEWS.indexOf(view.view) + 1) % VIEWS.length]);
    if (press === "reset" && !input.isPaused) reset();
    if (press === "gear-up" && !input.isPaused) body.gearbox.shiftBy(1, body.speed);
    if (press === "gear-down" && !input.isPaused) body.gearbox.shiftBy(-1, body.speed);
    game.onPress(press);
  };
  input.onLook = (dx, dy) => view.look(-dx * 0.0052, dy * 0.0035);

  // ── the picture on the screen ─────────────────────────────────────────────
  const most = isPhone ? 1.1e6 : isTouch ? 4.2e6 : 9.5e6; // pixels
  const sharpness = new Sharpness(() => devicePixelRatio, () => Math.sqrt(most / Math.max(1, canvas.clientWidth * canvas.clientHeight)), isRich);
  const picture = makePicture(renderer, scene, view.camera, sky.sun, isRich);
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    picture.setSize(width, height, sharpness.current);
    picture.setExtras(sharpness.extras);
    view.setAspect(width / Math.max(1, height));
  };
  const resizer = new ResizeObserver(resize);
  resizer.observe(canvas);
  resize();

  const dash: Dash = { speed: 0, rpm: 800, redline: 7200, gear: 1, abs: false, traction: false, stability: false, gas: 0, brake: 0, steer: 0, x: 0, z: 0, heading: 0, friend: null };
  let shift = { x: 0, y: 0 }, brakeLight = 0, turnedOverFor = 0;

  const frame = (dt: number) => {
    input.drive(dt, body.controls, body.speed, settings);
    view.isLookingBack = input.isLookingBack;
    physics.advance(dt);
    body.show(car.group.position, car.group.quaternion, poses);
    car.group.updateMatrixWorld();
    const isOnGround = body.wheels.some((wheel) => wheel.hasContact);
    brakeLight += ((body.controls.brake > 0.04 && isDriving ? 1 : 0) - brakeLight) * Math.min(1, dt * 22);
    car.update(poses, { lamps: 1, brake: brakeLight, isFlying: !isOnGround || body.up.y < 0.7 });
    if (isDriving) view.update(dt, body, car, (x, z) => ground.heightAt(x, z));
    else view.orbit(dt, car.group.position, shift);
    view.camera.updateMatrixWorld();
    mirror?.update(car.group.position, body.up);
    scenery.update(dt, view.camera);
    drivers.update(dt, body, view.camera.position, input.hasHorn);
    tyres.update(dt, body, drivers.all.values(), view.camera);
    stepAside();
    // Only a crash changes the speed this much in one step
    if (isDriving && body.hardest > HIT) sound.hit((body.hardest - HIT) * 0.03);
    body.hardest = 0;
    sound.update(dt, body, view.view, isDriving, input.hasHorn, view.camera, drivers.all.values());
    const near = drivers.nearest(body.position);
    if (near) {
      const to = near.driver.position, way = Math.atan2(to.x - body.position.x, to.z - body.position.z) - Math.atan2(body.ahead.x, body.ahead.z);
      dash.friend = { name: near.driver.name, distance: near.distance, side: -Math.atan2(Math.sin(way), Math.cos(way)) };
    } else dash.friend = null;

    Object.assign(dash, {
      speed: Math.abs(body.speed) * 3.6, rpm: body.rpm, redline: car.spec.engine.redline, gear: body.gearbox.gear, gas: body.controls.gas, brake: body.controls.brake, steer: body.controls.steer,
      ...body.isHelping, x: body.position.x, z: body.position.z, heading: Math.atan2(body.ahead.x, body.ahead.z),
    });
    turnedOverFor = isDriving && body.up.y < 0.35 && body.velocity.lengthSq() < 9 ? turnedOverFor + dt : 0;
    const needsReset = turnedOverFor > UPSIDE_DOWN_S || body.position.y < -40;
    if (needsReset !== screen.read().needsReset) screen.show({ needsReset });
  };

  frame(0.001);
  await picture.prepare();
  options.onProgress(1);

  let drawnAt = 0;
  const timer = new THREE.Timer();
  timer.connect(document); // no leap in time after the page was hidden
  renderer.setAnimationLoop((now) => {
    if (sharpness.isTooSoon((now - drawnAt) / 1000)) return;
    drawnAt = now;
    timer.update(now);
    const dt = Math.max(0, Math.min(0.1, timer.getDelta()));
    if (sharpness.measure(timer.getDelta())) resize();
    frame(dt);
    const friend = drivers.nearest(body.position)?.driver;
    picture.render({ dt, cars: [car.moving("me"), ...(friend ? [friend.view.moving(friend.id)] : [])], wheels: car.turningWheels(poses) });
  });

  const game = {
    input, screen, dash, ground, choose, reset,
    onPress: (_press: Press) => {},
    change(next: DriveSettings) {
      if (next.view !== view.view) changeView(next.view);
      settings = next;
    },
    makeRoom(next: { x: number; y: number }) { shift = next; },
    setVolume: (volume: number) => sound.setVolume(volume),
    enter(wire: Wire | null, me: { name: string; person: string }) {
      isDriving = true;
      who = me;
      input.isPaused = false;
      view.camera.clearViewOffset();
      view.reset(Math.atan2(body.ahead.x, body.ahead.z), body.position.y);
      if (!wire) return;
      drivers.connect(wire);
      sharpness.startCall();
      resize();
    },
    dispose() {
      renderer.setAnimationLoop(null);
      timer.dispose();
      resizer.disconnect();
      input.dispose();
      sound.dispose();
      drivers.dispose();
      car.dispose();
      disposeCars(models);
      body.dispose();
      mirror?.dispose();
      tyres.dispose();
      scenery.dispose();
      disposeTrees(trees);
      disposeProps(props);
      land.dispose();
      sky.dispose();
      picture.dispose();
      Object.values(pictures.ground).forEach(({ color, shape }) => { color.dispose(); shape.dispose(); });
      physics.dispose();
      renderer.dispose();
    },
  };
  if (process.env.NODE_ENV === "development") Object.assign(window, { drive: { ...game, renderer, scene, view, physics, sky, picture, get body() { return body; }, get car() { return car; }, drivers, sound } });
  return game;
}
