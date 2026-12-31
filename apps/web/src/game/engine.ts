// Runs the game: the island, your animal, the others, the camera and the clock.

import * as THREE from "three";
import { keepPhoto, listPhotos } from "./album";
import type { AnimalLook } from "./animal/animal";
import { buildAhead, freeGeometries } from "./animal/body";
import { freeRealAnimals, loadRealAnimals, realModel } from "./animal/real/model";
import { COATS, findCoat } from "./animal/coats";
import { FollowCamera, type Room } from "./follow-camera";
import { Input } from "./input";
import { MouseLook } from "./mouse-look";
import { Partners } from "./net/partners";
import type { Wire } from "@/call/wire";
import { Ball } from "./play/ball";
import { Things } from "./play/things";
import { startPhysics } from "./physics/physics";
import { Balloon } from "./play/balloon";
import { Boat } from "./play/boat";
import { Campfire } from "./play/campfire";
import { Carry } from "./play/carry";
import { Celebrations } from "./play/celebrations";
import { DateNight } from "./play/date-night";
import { Diving } from "./play/diving";
import { Fishing } from "./play/fishing";
import { Home } from "./play/home";
import { Meals } from "./play/meals";
import { Notes } from "./play/notes";
import { Quests, type Compass } from "./play/quests";
import { Paths } from "./play/paths";
import { Race } from "./play/race";
import { Sleep } from "./play/sleep";
import { Stars } from "./play/stars";
import { Shared, emptyScreen, type Frame, type Part, type ScreenState, type Stage } from "./play/stage";
import { Together, makeGrant } from "./play/together";
import { timeOfDay } from "./rules/clock";
import { COTTAGE, RACE_RINGS, RACE_START, CARRY_JOBS } from "./rules/pastimes";
import type { Marks } from "./rules/progress";
import { packRecords, type Records } from "./rules/records";
import { seasonOf } from "./rules/seasons";
import { ALL_CHAPTERS } from "./rules/story";
import { PATH_KEEP_CLEAR } from "./rules/adventures";
import { CAMP_KEEP_CLEAR } from "./rules/camps";
import { PATCHES } from "./rules/food";
import { PLACES, groundHeight } from "./rules/terrain";
import { makePicture } from "./render/picture";
import { drawSurfaces } from "./world/textures/surfaces";
import { BLANKETS, PADS } from "./rules/date";
import { Sharpness } from "./rules/sharpness";
import { SHORE } from "./rules/shore";
import { BELLS, FISH, YARN } from "./rules/treasures";
import { VILLAGERS } from "./rules/villagers";
import { Sound } from "./sound";
import { Store } from "@/call/store";
import { pawSpray } from "./world/paw-spray";
import { Walker, type Steering } from "./walker";
import { makeIsland } from "./world/island";
import { freeRealWorld, loadRealWorld } from "./world/real/assets";

export interface GameOptions {
  look: AnimalLook;
  /** Your name with its emoji, an ID for this tab, and one that stays with this device. */
  name: string;
  id: string;
  person: string;
  /** For trying things out alone: someone who follows you around. */
  friend: AnimalLook | null;
  isTouch: boolean;
  /** A small screen, and less power than a tablet. */
  isPhone: boolean;
  /** Animals that are made from photos, see animal/real. */
  isReal: boolean;
  /** Whether the mouse turns the camera without holding a button. */
  isMouseLook: boolean;
  /** Fixes the time of day, from 0 to 1. */
  time: number | null;
  today: () => Date;
  /** What has been done so far, and what to do when that changes. */
  marks: Marks;
  onSave: (marks: Marks) => void;
  records: Records;
  onSaveRecords: (records: Records) => void;
  volume: number;
}

export interface Game {
  readonly input: Input;
  readonly mouse: MouseLook;
  readonly quests: Quests;
  readonly sound: Sound;
  readonly screen: Store<ScreenState>;
  readonly shared: Shared;
  readonly together: Together;
  readonly notes: Notes;
  readonly home: Home;
  readonly meals: Meals;
  readonly fire: Campfire;
  readonly stars: Stars;
  /** Which way your partner is. */
  readonly friendCompass: { current: (Compass & { name: string }) | null };
  /** Which way your own path goes on, see play/paths.ts. */
  readonly pathCompass: { current: Compass | null };
  /** Which way a note is that you haven't read, see play/notes.ts. */
  readonly noteCompass: { current: Compass | null };
  /** Lets you walk, and connects you to the others. */
  enter(wire: Wire | null): void;
  setLook(look: AnimalLook): void;
  /** Shows something on you that only you see. Null puts your own look back. */
  tryOn(look: AnimalLook | null): void;
  /** Keeps you in view next to or above a panel. Null when there is none. */
  makeRoom(room: Room | null): void;
  takePhoto(): void;
  dispose(): void;
}

const PHOTO_WIDTH = 960;
const PHOTO_WAIT_S = 3;
// Trees and rocks leave room for people and things to find
const KEEP_CLEAR = [
  ...ALL_CHAPTERS.flatMap((chapter) => chapter.steps.flatMap((step) => step.spots || [])),
  ...VILLAGERS.flatMap((villager) => [villager.at, ...villager.favour.spots]), ...YARN, ...FISH, ...BELLS,
  ...RACE_RINGS, RACE_START, ...PATH_KEEP_CLEAR, ...CAMP_KEEP_CLEAR, ...BLANKETS, ...PADS.flatMap(({ x, z }) => [-3.5, 0, 3.5].flatMap((dx) => [-3.5, 0, 3.5].map((dz) => ({ x: x + dx, z: z + dz })))), ...PATCHES, ...CARRY_JOBS.flatMap(({ from, to }) => [from, to]),
  ...[-6, 0, 6].flatMap((dx) => [-5, 0, 5, 9].map((dz) => ({ x: COTTAGE.x + dx, z: COTTAGE.z + dz }))),
];
const START = { x: PLACES.village.x, z: PLACES.village.z + 5 };

/** The bodies are built by workers while the island goes up, and then waited for. */
export async function startGame(canvas: HTMLCanvasElement, options: GameOptions): Promise<Game> {
  // You or your partner may become any of them
  const bodies = options.isReal ? loadRealAnimals(options.isTouch) : buildAhead(COATS);
  const { isTouch, isPhone, name, person } = options;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: isTouch, powerPreference: "high-performance" });
  const surfaces = drawSurfaces(renderer, isTouch ? 256 : 512, isTouch ? 4 : 8);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.CustomToneMapping; // see render/tone.ts
  const scene = new THREE.Scene();
  const quality = isPhone ? { shadowSize: 1536, grass: 0.3, flakes: 260, isRich: false } : isTouch ? { shadowSize: 2048, grass: 0.45, flakes: 420, isRich: false } : { shadowSize: 3072, grass: 1, flakes: 1000, isRich: true };
  const furDetail = isPhone ? 0.35 : isTouch ? 0.5 : 0.82; // the share of the hair layers that is drawn close by
  // Without its photos and models, the island looks like it used to: drawn by code
  const real = options.isReal ? await loadRealWorld(isTouch).catch((trouble) => {
    console.warn("The real island could not be loaded", trouble);
    freeRealAnimals();
    return null;
  }) : null;
  const island = makeIsland(scene, quality, seasonOf(options.today()), KEEP_CLEAR, real);
  const gravity = real ? startPhysics(island.solids).catch((trouble) => {
    console.warn("Things won't roll and tumble", trouble);
    return null;
  }) : null;
  const input = new Input(canvas);
  input.isPaused = true; // until you enter
  const mouse = new MouseLook(canvas, input, !isTouch, options.isMouseLook);
  const view = new FollowCamera(island.solids);
  let look = options.look;

  // A row of five spots, so that two rarely get the same one (see startApart)
  const beside = (parseInt(options.id.slice(0, 4), 36) % 5) - 2;
  if (real) await bodies;
  if (!realModel("cat") || !realModel("dog")) await buildAhead([look, ...VILLAGERS, ...(options.friend ? [options.friend] : [])].map(({ coat }) => findCoat(coat)));
  // Loose things roll and tumble with the real animals only: the others stay as they are for now
  const physics = await gravity;
  island.solids.loose = physics;
  const me = new Walker(scene, island.solids, look, START.x + beside * 0.9, START.z);
  me.heading = Math.PI;
  me.key = "me";
  const spray = real && pawSpray(scene, isTouch ? 64 : 128);
  view.reset(Math.PI);
  const friend = options.friend && new Walker(scene, island.solids, options.friend, START.x + 1.6, START.z + 0.6);
  if (friend) friend.key = "friend";
  const follow = friend && makeCompanion(friend);

  const sound = new Sound(options.volume);
  const screen = new Store<ScreenState>(emptyScreen(options.records));
  const quests = new Quests(scene, island, me, sound, options.marks, {
    onSave: options.onSave,
    onAdd: (marks) => partners.send({ type: "marks", marks }),
  });
  const shared = new Shared(options.records, person, screen, options.onSaveRecords, (news) => partners.send({ type: "records", records: packRecords(news) }));

  const listPartners = () => screen.show({ partners: [...partners.all.values()].map((p) => ({ id: p.id, name: p.name, isAway: p.isAway })) });
  const partners = new Partners(scene, island.solids, options.id, {
    name, person,
    look: () => look,
    marks: () => quests.read().marks,
    records: () => shared.all,
    onShared: (marks, records, who) => {
      quests.join(marks, who);
      shared.join(records);
    },
    onArrive: (partner) => {
      listPartners();
      quests.toast("👋", `${partner.name} is here!`);
      sound.play("level");
      ball.tellAll();
      things?.tellAll();
    },
    onLeave: (partner) => {
      physics?.removeAnimal(partner.id);
      together.leave(partner);
      carry.leave(partner.id);
      parts.forEach((part) => part.onGone?.(partner.id));
      listPartners();
      quests.toast("🌙", `${partner.name} has gone home`);
    },
    onOldVersion: () => quests.toast("🔄", "One of you has an older version of the island. Reload the page on both devices"),
  });
  partners.on("away", listPartners);

  // Where you are until your first step. If two of you start on one spot, the later ID moves over
  let start: THREE.Vector3 | null = me.position.clone();
  const startApart = () => {
    if (!start) return;
    if (Math.hypot(me.position.x - start.x, me.position.z - start.z) > 0.05) start = null;
    else if ([...partners.all.values()].some((p) => p.hasArrived && p.id < options.id && p.position.distanceTo(me.position) < 0.8)) {
      me.placeAt(start.x + 0.9, start.z);
      start.copy(me.position);
    }
  };

  const clock: Stage["clock"] = { ahead: 0, mood: null };
  let mood = 0, moodShare = 0;
  const base = { scene, island, me, partners, quests, sound, shared, screen, name, person, view, input, clock };
  const stage: Stage = { ...base, grant: makeGrant(base) };
  const together = new Together(stage);
  const carry = new Carry(stage);
  const ball = new Ball(stage, physics);
  const things = physics && new Things(stage, physics);
  const race = new Race(stage);
  const notes = new Notes(stage);
  const home = new Home(stage, (heading) => {
    view.reset(heading);
    view.distance = Math.min(view.distance, 5);
  });
  const meals = new Meals(stage);
  const fire = new Campfire(stage);
  const stars = new Stars(stage);
  const paths = new Paths(stage);
  const parts: Part[] = [paths, new Fishing(stage), race, ball, carry, together, notes, home, new Celebrations(stage, options.today), new Boat(stage), new Diving(stage), fire, meals, new Sleep(stage), new Balloon(stage), stars, new DateNight(stage), ...(things ? [things] : [])];
  let ownedFor = quests.read().marks;
  quests.subscribe(() => {
    const { marks } = quests.read();
    if (marks === ownedFor) return;
    ownedFor = marks;
    home.refresh(); // there may be new furniture
  });
  listPhotos().then((photos) => { if (photos[0]) home.setPicture(photos[0].data); });

  // Development-only inspection route, isolated from saved progress and live games.
  const tour = new AbortController();
  if (process.env.NODE_ENV === "development") {
    const query = new URLSearchParams(location.search);
    if (query.has("local") && query.has("fresh") && query.has("tour")) {
      const views = [[-99, 78, -1.8], [6, 122, 0], [20, 21, 1.5], [-58, -34, 2], [6, 87, Math.PI], [-73, 81, -0.79], [-58, 72, Math.PI], [-69, 79, 0], [-86, 83, 0]];
      let index = 0;
      const visit = () => {
        const [x, z, heading] = views[index++ % views.length];
        me.placeAt(x, z);
        me.heading = heading;
        view.reset(heading);
      };
      visit();
      window.addEventListener("keydown", event => {
        if (event.code === "F8" && !event.repeat && !me.seat) visit();
      }, { signal: tour.signal });
    }
  }

  // ── photos ────────────────────────────────────────────────────────────────
  let photoIn: number | null = null;
  const snap = () => {
    picture.render();
    const small = document.createElement("canvas");
    const share = Math.min(1, PHOTO_WIDTH / canvas.width);
    small.width = Math.round(canvas.width * share);
    small.height = Math.round(canvas.height * share);
    small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
    const photo = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: Date.now(), data: small.toDataURL("image/jpeg", 0.82) };
    sound.play("jump", 2.4);
    screen.show({ flashes: screen.read().flashes + 1 });
    keepPhoto(photo).then((isKept) => {
      quests.toast("📸", isKept ? "It's in your album" : "This browser can't keep photos");
      if (isKept) screen.show({ photos: screen.read().photos + 1 });
    });
    home.setPicture(photo.data);
    partners.send({ type: "photo", ...photo });
    quests.add("photo-once");
    const nearest = partners.nearest(me.position);
    if (!nearest || nearest.distance > 30) return;
    const isSeen = (at: THREE.Vector3) => {
      const p = at.clone().add(new THREE.Vector3(0, 0.6, 0)).project(view.camera);
      return Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95 && p.z < 1;
    };
    if (isSeen(me.position) && isSeen(nearest.partner.position)) stage.grant("photo");
  };
  partners.on("smile", (partner) => {
    quests.toast("📸", `${partner.name} is taking a photo. Smile!`);
    sound.play("find");
  });
  partners.on("photo", (partner, { id, at, data }) => {
    keepPhoto({ id, at, data }).then((isKept) => { if (isKept) screen.show({ photos: screen.read().photos + 1 }); });
    home.setPicture(data);
    quests.toast("🖼️", `${partner.name} took a photo. It's in your album, too`);
  });

  // ── the picture on the screen ─────────────────────────────────────────────
  const most = isPhone ? 1.1e6 : isTouch ? 5.7e6 : 9.5e6; // pixels: enough for a small screen, a big tablet, and a little more than 4K
  const sharpness = new Sharpness(() => devicePixelRatio, () => Math.sqrt(most / Math.max(1, canvas.clientWidth * canvas.clientHeight)), quality.isRich);
  const picture = makePicture(renderer, scene, view.camera, !isTouch, Boolean(real));
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    picture.setSize(width, height, sharpness.current);
    picture.setExtras(sharpness.extras);
    view.camera.aspect = width / Math.max(1, height);
    // On a narrow screen, look wider so that as much fits in
    view.camera.fov = view.camera.aspect < 1 ? 62 : 48;
    view.camera.updateProjectionMatrix();
  };
  const resizer = new ResizeObserver(resize);
  resizer.observe(canvas);
  resize();
  await picture.prepare();

  const friendCompass: Game["friendCompass"] = { current: null };
  let drawnAt = 0;
  const timer = new THREE.Timer();
  timer.connect(document); // no leap in time after the page was hidden
  renderer.setAnimationLoop((now) => {
    if (sharpness.isTooSoon((now - drawnAt) / 1000)) return;
    drawnAt = now;
    timer.update(now);
    // Never backwards: the first frame can carry a time from before the timer started
    const dt = Math.max(0, Math.min(0.05, timer.getDelta()));
    const seconds = timer.getElapsed();
    if (sharpness.measure(timer.getDelta())) resize();

    input.isBusy = Boolean(quests.read().popup) || Boolean(screen.read().cover);
    const wishes = input.takeWishes();
    const { move } = input;
    const sin = Math.sin(view.yaw), cos = Math.cos(view.yaw);
    if (wishes.pose && !screen.read().pair) me.takePose(wishes.pose);
    if (wishes.isSpeaking) {
      me.animal.speak(0.45);
      sound.speak(me.animal.coat.species);
      partners.send({ type: "speak" });
    }
    const wasSwimming = me.isSwimming;
    const wasInAir = me.motion.isInAir;
    let steering: Steering = { x: sin * move.y - cos * move.x, z: cos * move.y + sin * move.x, isRunning: input.isRunning, isJumping: wishes.isJumping };
    if (physics) {
      physics.snow = island.sky.uniforms.uSnow.value;
      for (const [key, animal] of [["me", me] as const, ...partners.all, ...(friend ? [["friend", friend] as const] : [])]) {
        // Whoever rides or swims under water pushes nothing
        if (animal.isDiving || ("seat" in animal && animal.seat) || ("hasArrived" in animal && !animal.hasArrived)) physics.removeAnimal(key);
        else physics.moveAnimal(key, animal.position.x, animal.position.y, animal.position.z, animal.heading, animal.size);
      }
      physics.step(dt);
    }
    const dark = island.sky.uniforms.uDark.value;
    const frame: Frame = { dt, seconds, dark, camera: view.camera.position, steering, isSpeaking: wishes.isSpeaking };
    for (const part of parts) {
      frame.steering = steering;
      steering = part.update(frame) ?? steering;
    }
    me.update(dt, steering);
    island.contact(me.animal.group);
    if (!wasInAir && me.motion.verticalSpeed > 0) sound.play("jump");
    spray?.update(dt, me, island.sky.uniforms.uSnow.value);
    partners.update(dt, me, view.camera.position, furDetail);
    startApart();
    if (friend && follow) {
      friend.update(dt, follow(dt, me));
      friend.animal.setDistance(view.camera.position.distanceTo(friend.position), furDetail);
    }
    view.update(dt, me, input);
    me.animal.setDistance(view.camera.position.distanceTo(me.position), furDetail);
    if (me.isSwimming && !wasSwimming) sound.play("splash");

    quests.target = parts.reduce<Part["target"]>((target, part) => target ?? part.target, null) ?? null;
    quests.update(dt, seconds, view.camera.position, view.yaw, wishes.isUsing, wishes.isSpeaking, furDetail, input.isPaused ? [] : parts.flatMap((part) => part.offers?.() ?? []));
    const nearest = partners.nearest(me.position);
    if (!nearest || nearest.partner.isShy) friendCompass.current = null;
    else {
      const { position, name: who } = nearest.partner;
      const towards = Math.atan2(position.x - me.position.x, position.z - me.position.z);
      friendCompass.current = { name: who, turn: Math.atan2(Math.sin(view.yaw - towards), Math.cos(view.yaw - towards)), metres: Math.hypot(position.x - me.position.x, position.z - me.position.z) };
    }

    const isOutside = me.position.y < 200;
    const out = Math.min(Math.hypot(me.position.x, me.position.z), Math.hypot(me.position.x - SHORE.x, me.position.z - SHORE.z) + 22);
    if (me.isDiving) sound.setSurroundings(0.5, 0, 0);
    else sound.setSurroundings(isOutside ? Math.max(0.12, Math.min(1, (out - 80) / 45)) : 0.03, isOutside ? Math.min(1, 0.35 + me.position.y / 22) : 0, isOutside ? dark * Math.max(0, 1 - Math.max(0, out - 90) / 30) : 0);
    const realTime = options.time ?? timeOfDay(Date.now() + clock.ahead);
    if (clock.mood !== null) mood = moodShare < 0.01 ? clock.mood : mood + (clock.mood - mood) * (1 - Math.exp(-3 * dt));
    moodShare += ((clock.mood === null ? 0 : 1) - moodShare) * (1 - Math.exp(-0.9 * dt));
    // The short way round, over noon or over midnight
    const toMood = ((mood - realTime + 1.5) % 1) - 0.5;
    island.update((realTime + (moodShare < 0.004 ? 0 : toMood * moodShare) + 1) % 1, seconds, me.position, view.camera, me.isSwimming ? me.motion.speed : -1);
    if (photoIn !== null) {
      const before = Math.ceil(photoIn);
      photoIn -= dt;
      if (Math.ceil(photoIn) !== before && photoIn > 0) sound.play("talk", 1.2);
      if (photoIn > 0) screen.show({ clock: { icon: "📸", text: "Smile!", seconds: Math.ceil(photoIn) } });
      else {
        photoIn = null;
        screen.show({ clock: null });
        snap();
      }
    }
    picture.render();
  });

  const game: Game = {
    input, mouse, quests, sound, screen, shared, together, notes, home, meals, fire, stars, friendCompass, pathCompass: paths.compass, noteCompass: notes.compass,
    enter(wire) {
      input.isPaused = false;
      if (!wire) return;
      sharpness.startCall();
      resize();
      partners.connect(wire);
    },
    setLook(next) {
      look = next;
      me.setLook(next);
      partners.shareLook();
    },
    tryOn(other) { me.setLook(other ?? look); },
    makeRoom(room) { view.room = room; },
    takePhoto() {
      if (photoIn !== null) return;
      photoIn = PHOTO_WAIT_S;
      partners.send({ type: "smile" });
    },
    dispose() {
      renderer.setAnimationLoop(null);
      tour.abort();
      timer.dispose();
      resizer.disconnect();
      mouse.dispose();
      input.dispose();
      partners.dispose();
      parts.forEach((part) => part.dispose());
      island.solids.loose = null;
      physics?.dispose();
      quests.dispose();
      sound.dispose();
      spray?.dispose();
      me.dispose();
      friend?.dispose();
      island.dispose();
      if (real) freeRealWorld(real);
      freeGeometries();
      freeRealAnimals();
      picture.dispose();
      surfaces.dispose();
      renderer.dispose();
    },
  };
  if (process.env.NODE_ENV === "development") Object.assign(window, { game: { ...game, renderer, picture, scene, view, me, friend, island, options, partners, parts, carry, ball, things, physics, race, stage, groundHeight } });
  return game;
}

/** Runs after you, and sits down when you rest. */
function makeCompanion(friend: Walker): (dt: number, me: Walker) => Steering {
  let restedFor = 0;
  return (dt, me) => {
    const dx = me.position.x - friend.position.x, dz = me.position.z - friend.position.z;
    const gap = Math.hypot(dx, dz);
    if (gap > 30) friend.placeAt(me.position.x + 1.5, me.position.z + 1.5);
    const isComing = gap > (friend.motion.speed > 0.1 ? 1.7 : 3);
    restedFor = isComing ? 0 : restedFor + dt;
    if (restedFor > 2 && friend.motion.pose === "stand") friend.takePose("sit");
    const share = isComing ? 1 / gap : 0;
    const isBelow = isComing && me.position.y - friend.position.y > 0.5;
    return { x: dx * share, z: dz * share, isRunning: gap > 5, isJumping: isBelow && !friend.motion.isInAir };
  };
}
