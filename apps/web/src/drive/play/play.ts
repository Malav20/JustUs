// What you can do on the circuit: drive freely, drive for the best time against a ghost, race the other
// one and computer drivers, or a drag race. Each device times its own car, and tells the other its result.

import type * as THREE from "three";
import { Store } from "@/call/store";
import type { CarModels } from "../car/models";
import type { Driver } from "../net/drivers";
import type { SeenCar } from "../net/seen-car";
import type { CarBody, Controls } from "../physics/car";
import type { PhysicsWorld } from "../physics/world";
import { findCar, type CarId } from "../rules/cars";
import type { Ground } from "../rules/ground";
import { LapTimer, SprintTimer, lapTime } from "../rules/laps";
import { lineUp } from "../rules/line-up";
import type { CarState } from "../rules/messages";
import { DRAG_M, Passing, READY_MS, dragLane, gapBetween, gridPlace, isTheirsFirst, type RaceKind, type RaceNews, type RaceSetup } from "../rules/race";
import { racingLine, type RacingLine } from "../rules/racing-line";
import { addBest, bestOf, type Best, type RunKind } from "../rules/records";
import type { Road } from "../rules/roads";
import { shiftZone, type ShiftKind } from "../rules/shift";
import { Trace, TraceRecorder } from "../rules/trace";
import type { DriveSound } from "../sound/drive-sound";
import { StartLights } from "../world/start-lights";
import { Bots } from "./bots";
import { GhostCar } from "./ghost";

export type Mode = "free" | "trial" | RaceKind;
export type GhostChoice = "mine" | "friend" | "none";

/** One driver's line in the result. seconds is null while they still drive, or when they gave up. */
export interface Finisher { name: string; car: CarId; seconds: number | null; best: number | null; speed: number; hasLeft: boolean }
/** others: the friend first, if there is one, then the computer drivers. */
export interface Result { setup: RaceSetup; hasFriend: boolean; mine: Finisher; others: Finisher[]; to100: number | null; isRecord: boolean; shifts: ShiftKind[] }

export type Asked = { id: string; name: string } & RaceSetup;

export interface PlayState {
  mode: Mode;
  phase: "free" | "countdown" | "driving" | "done";
  laps: number;
  /** The other one asks for a race. */
  invite: Asked | null;
  /** You asked, and wait for the answer. */
  asked: Asked | null;
  result: Result | null;
  /** What was chosen for the last race. */
  setup: Omit<RaceSetup, "kind">;
  ghost: GhostChoice;
  bests: Best[];
  shift: { kind: ShiftKind; at: number } | null;
  /** Something about this lap, shown for a moment. */
  hint: { text: string; at: number } | null;
}

/** What changes in every frame. */
export interface PlayDash {
  /** Seconds in this lap, or in the drag race. */
  clock: number | null;
  /** Seconds since the start of the race. */
  total: number | null;
  lap: number;
  isClean: boolean;
  last: number | null;
  best: number | null;
  /** Behind the best lap by so many seconds, at this place. */
  delta: number | null;
  place: number | null;
  /** How many take part. */
  field: number;
  /** Seconds to the car in front, or to the next one when you lead. Positive when you are behind. */
  gap: number | null;
  /** Seconds to the start. */
  count: number | null;
  isWrongWay: boolean;
  zone: { from: number; to: number } | null;
  /** Metres to go in a drag race. */
  toGo: number | null;
}

export interface PlayHost {
  readonly body: CarBody;
  /** Where the car is seen. */
  readonly at: THREE.Vector3;
  readonly turn: THREE.Quaternion;
  readonly me: { id: string; name: string; person: string };
  readonly paint: string;
  readonly friends: Iterable<Driver>;
  readonly physics: PhysicsWorld;
  readonly isRich: boolean;
  put(x: number, z: number, heading: number, speed: number): void;
  send(news: RaceNews | { type: "best"; best: Best }): void;
  sendBot(state: CarState): void;
  setGhostly(isGhostly: boolean): void;
  tell(text: string): void;
  keep(bests: Best[]): void;
  readonly sound: DriveSound;
}

const TRIAL_RUN_UP = 330; // metres to the line, so that the first lap is a flying one too
const ALONE_MS = 4200;
const ANSWER_MS = 40000;
const WRONG_WAY_S = 1;
const newId = () => Math.random().toString(36).slice(2, 10).padEnd(6, "0");

const STRONG_QUIET_S = 3; // without news for so long, this device drives the computer drivers

/** Somebody you race against. bot: the number of a computer driver, and 0 for the friend. */
interface Rival { id: string; bot: number; timer: LapTimer; passing: Passing; finisher: Finisher }

export class Play {
  readonly screen: Store<PlayState>;
  readonly dash: PlayDash = { clock: null, total: null, lap: 0, isClean: true, last: null, best: null, delta: null, place: null, field: 1, gap: null, count: null, isWrongWay: false, zone: null, toGo: null };
  ghost: GhostCar | null = null;
  readonly line: number;
  private readonly road: Road;
  private readonly lights: StartLights;
  private timer: LapTimer;
  private sprint: SprintTimer | null = null;
  private shifts: ShiftKind[] = [];
  private readonly recorder = new TraceRecorder();
  private readonly passing = new Passing();
  private rivals: Rival[] = [];
  private bots: Bots | null = null;
  private racers: RacingLine | null = null;
  /** Both count time from the same moment, so a race runs by the clock and not by the frames. */
  private seconds = 0;
  private startAt = 0;
  private counted = 9;
  private raceId = "";
  private accepted: ({ id: string; until: number } & RaceSetup) | null = null;
  private askedUntil = 0;
  private wrongFor = 0;
  private bestLap: number | null = null;
  /** Whoever lost starts in front the next time. */
  private hasLostLast = false;
  private timeAtBest: ((metres: number) => number | null) | null = null;

  constructor(private readonly host: PlayHost, private readonly scene: THREE.Scene, private readonly models: CarModels, private readonly ground: Ground, bests: Best[]) {
    [this.road] = ground.roads;
    const gantry = ground.place.things?.find(({ model }) => model === "gantry");
    this.line = (gantry && this.road.find(gantry.x, gantry.z)?.along) ?? 0;
    this.timer = new LapTimer(this.road, this.line);
    this.lights = new StartLights(scene, ground, this.line);
    this.screen = new Store<PlayState>({ mode: "free", phase: "free", laps: 0, invite: null, asked: null, result: null, setup: { laps: 3, bots: 3, strength: "medium" }, ghost: "mine", bests, shift: null, hint: null });
  }

  private get state(): PlayState { return this.screen.read(); }
  /** You can't be put on the road, shift or change cars now. */
  get isHeld(): boolean { return this.state.phase === "countdown" || this.state.phase === "done"; }
  get isDrag(): boolean { return this.state.mode === "drag" && this.state.phase !== "free"; }
  private get nose(): number { const { wheelbase, frontOverhang } = this.host.body.spec; return wheelbase / 2 + frontOverhang; }
  private get friend(): Rival | null { return this.rivals.find(({ bot }) => !bot) ?? null; }
  private driverOf({ id }: Rival): Driver | undefined { return [...this.host.friends].find((driver) => driver.id === id); }
  /** The computer drivers, for the sounds, the map and so on. */
  get cars(): readonly SeenCar[] { return this.bots?.all ?? []; }
  private get now(): number { return this.friend ? (performance.now() - this.startAt) / 1000 : this.seconds; }
  private readonly isMine = ({ person, name }: Best) => person === this.host.me.person || name === this.host.me.name;

  /** Best times: yours in this car, or the friend's quickest. */
  find(kind: RunKind, who: "mine" | "friend"): Best | null {
    const { bests } = this.state;
    return who === "mine" ? bestOf(bests, kind, this.isMine, this.host.body.spec.id) : bestOf(bests, kind, (best) => !this.isMine(best));
  }

  private hint(text: string) { this.screen.show({ hint: { text, at: Date.now() } }); }

  // ── starting and ending ───────────────────────────────────────────────────
  /** isInFront: before the friend, on the grid. isDriving: this device looks after the computer drivers. */
  private begin(mode: Mode, race: Omit<RaceSetup, "kind">, startAt: number, isInFront: boolean, friend: Driver | null, isDriving = true) {
    const { host, road, line, nose } = this, bots = mode === "circuit" ? race.bots : 0, laps = mode === "trial" ? 0 : race.laps;
    this.clear();
    this.startAt = startAt;
    this.seconds = -(startAt - performance.now()) / 1000;
    this.counted = 9;
    if (!friend) this.raceId = newId();
    const rival = (id: string, bot: number, name: string, car: CarId): Rival => ({ id, bot, timer: new LapTimer(road, line), passing: new Passing(), finisher: { name, car, seconds: null, best: null, speed: 0, hasLeft: false } });
    const entrants = lineUp(this.raceId, bots, [{ car: host.body.spec.id, paint: host.paint }, ...(friend ? [friend.choice] : [])]);
    this.rivals = [...(friend ? [rival(friend.id, 0, friend.name, friend.view.spec.id)] : []), ...entrants.map(({ number, name, car }) => rival(`bot${number}`, number, name, car))];
    // The computer drivers start in front, so that you have somebody to overtake
    const place = bots + (friend && !isInFront ? 1 : 0);
    let along: number, across = 0;
    if (mode === "trial") along = line - TRIAL_RUN_UP;
    else if (mode === "drag") [along, across] = [line - DRAG_M - nose, dragLane(place)];
    else { const grid = gridPlace(place, nose); [along, across] = [line - grid.before, grid.across]; }
    const at = road.at(along, across);
    host.setGhostly(!friend);
    host.put(at.x, at.z, at.heading, 0);
    if (bots) this.bots = this.makeBots(entrants, race, isDriving ? null : friend);
    if (mode === "drag") this.sprint = new SprintTimer(DRAG_M);
    this.screen.show({ mode, laps, phase: "countdown", result: null, invite: null, asked: null, shift: null, hint: null, ...(mode === "circuit" && { setup: { laps, bots: race.bots, strength: race.strength } }) });
    if (!this.rivals.length) this.makeGhost();
  }

  private makeBots(entrants: ReturnType<typeof lineUp>, { strength }: Pick<RaceSetup, "strength">, driver: Driver | null): Bots {
    const { host, scene, models, ground, road, line } = this;
    this.racers ??= racingLine(road);
    const places = entrants.map(({ car }, i) => {
      const { wheelbase, frontOverhang } = findCar(car), grid = gridPlace(i, wheelbase / 2 + frontOverhang);
      return road.at(line - grid.before, grid.across);
    });
    const players = () => [...(this.state.phase === "done" ? [] : [host.body]), ...[...host.friends].filter(({ id, state }) => id === this.friend?.id && !state?.isGhost).map(({ body }) => body)]
      .map(({ position, velocity }) => ({ x: position.x, z: position.z, vx: velocity.x, vz: velocity.z }));
    return new Bots({
      scene, models, ground, road, players, line: this.racers, physics: host.physics, isRich: host.isRich,
      tell: (state) => { if (this.friend) host.sendBot(state); },
      onMoved: (number, x, z) => this.rivals.find(({ bot }) => bot === number)?.timer.moveTo(x, z),
    }, entrants, strength, places, driver?.guess.clock ?? null);
  }

  private clear() {
    this.ghost?.dispose();
    this.bots?.dispose();
    this.host.body.setGhost(false);
    this.rivals = [];
    this.ghost = this.sprint = this.bots = this.bestLap = null;
    this.timer = new LapTimer(this.road, this.line);
    this.recorder.clear();
    this.passing.clear();
    this.wrongFor = 0;
    this.shifts = [];
    this.accepted = null;
    Object.assign(this.dash, { last: null, lap: 0, clock: null, total: null, delta: null, place: null, gap: null });
    this.setReference(null);
  }

  /** Against yourself, against the friend's best time, or alone. */
  chooseGhost(ghost: GhostChoice) {
    this.screen.show({ ghost });
    if (this.state.mode === "trial" || (this.state.mode === "drag" && !this.rivals.length)) this.makeGhost();
  }

  private makeGhost() {
    this.ghost?.dispose();
    this.ghost = null;
    const { ghost, mode } = this.state, kind = mode === "drag" ? "drag" : "lap", best = ghost === "none" ? null : this.find(kind, ghost);
    if (best) this.ghost = new GhostCar(this.scene, this.models, best);
    if (this.ghost && kind === "drag") {
      // In the lane next to yours, whichever it had
      const first = this.ghost.trace.at(0)!, spot = this.road.find(first.x, first.z);
      if (spot) {
        const there = this.road.at(spot.along, dragLane(1));
        this.ghost.shift = { x: there.x - first.x, z: there.z - first.z };
      }
    }
    this.setReference(best);
  }

  /** The best lap that yours is compared with, while you drive it. */
  private setReference(best: Best | null) {
    const lap = best?.kind === "lap" ? best : this.host.me.person ? this.find("lap", "mine") : null, { road, line } = this;
    this.dash.best = lap?.seconds ?? null;
    this.timeAtBest = (lap && Trace.read(lap.trace, lap.seconds)?.timeAt((x, z) => {
      const spot = road.find(x, z);
      return spot && (spot.along - line + road.length) % road.length;
    })) ?? null;
  }

  startTrial() {
    this.quit();
    this.begin("trial", this.state.setup, performance.now() + ALONE_MS, true, null);
  }

  /** Asks the other one. A drag race also works alone, against a ghost, and a race against computer drivers. */
  startRace(setup: RaceSetup, isAlone = false) {
    const [friend] = this.host.friends;
    this.quit();
    if (isAlone || !friend) {
      if (setup.kind === "drag" || setup.bots) this.begin(setup.kind, setup, performance.now() + ALONE_MS, true, null);
      return;
    }
    const id = newId();
    this.askedUntil = performance.now() + ANSWER_MS;
    this.screen.show({ asked: { id, name: friend.name, ...setup } });
    this.host.send({ type: "race", id, step: "invite", ...setup });
  }

  answer(isYes: boolean) {
    const { invite } = this.state;
    if (!invite) return;
    if (isYes) {
      this.quit();
      this.accept(invite);
    } else this.host.send({ type: "race", id: invite.id, step: "no" });
    this.screen.show({ invite: null });
  }

  private accept({ id, kind, laps, bots, strength }: { id: string } & RaceSetup) {
    this.accepted = { id, kind, laps, bots, strength, until: performance.now() + 8000 };
    this.host.send({ type: "race", id, step: "yes", isStrong: this.host.isRich });
  }

  /** Back to driving freely, from wherever you are. */
  quit() {
    const { phase, asked } = this.state;
    if (asked) this.host.send({ type: "race", id: asked.id, step: "quit" });
    // After the finish it matters only to whoever has to look after the computer drivers now
    if (this.friend && (phase !== "done" || this.bots?.isMine)) this.host.send({ type: "race", id: this.raceId, step: "quit" });
    this.screen.show({ asked: null });
    if (phase === "free") return;
    this.clear();
    this.host.setGhostly(false);
    this.screen.show({ mode: "free", phase: "free", laps: 0, result: null, shift: null, hint: null });
  }

  // ── news from the other device ────────────────────────────────────────────
  hear(driver: Driver, news: RaceNews) {
    const { asked, invite, phase } = this.state, now = performance.now();
    if (news.step === "invite") {
      if (this.friend && phase !== "done") return this.host.send({ type: "race", id: news.id, step: "no" });
      if (asked) {
        // Both asked at once: that is a yes from both
        if (!isTheirsFirst(this.host.me.id, driver.id)) return;
        this.screen.show({ asked: null });
        return this.accept(news);
      }
      this.host.sound.beep(740, 0.3);
      this.screen.show({ invite: { id: news.id, name: driver.name, kind: news.kind, laps: news.laps, bots: news.bots, strength: news.strength } });
      return;
    }
    if (news.step === "yes" && asked?.id === news.id) {
      const startAt = now + READY_MS, isFirst = this.hasLostLast, isDriving = this.host.isRich || !news.isStrong;
      this.host.send({ type: "race", id: news.id, step: "go", at: startAt, isFirst, isDriving });
      this.raceId = news.id;
      this.begin(asked.kind, asked, startAt, isFirst, driver, isDriving);
    }
    if (news.step === "go" && this.accepted?.id === news.id) {
      const race = this.accepted;
      this.raceId = news.id;
      this.begin(race.kind, race, news.at - driver.guess.clock.ahead, !news.isFirst, driver, !news.isDriving);
    }
    if (news.step === "no" && asked?.id === news.id) {
      this.screen.show({ asked: null });
      this.host.tell(`${driver.name} doesn't want to race now`);
    }
    if (news.step === "quit") {
      if (invite?.id === news.id) this.screen.show({ invite: null });
      if (this.accepted?.id === news.id) this.accepted = null;
      if (this.friend && news.id === this.raceId) this.friendLeft("gave up");
    }
    if (!this.friend || news.id !== this.raceId) return;
    if (news.step === "done") this.arrived(this.friend, news.seconds, news.best, news.speed);
    if (news.step === "drive") this.bots?.follow(driver.guess.clock);
    const bot = news.step === "bot" && this.rivals.find((rival) => rival.bot === news.bot);
    if (bot && news.step === "bot") this.arrived(bot, news.seconds, news.best);
  }

  /** Where a computer driver is that the other device drives. */
  hearBot(from: Driver, number: number, state: CarState) {
    if (from.id === this.friend?.id && this.rivals.some(({ bot }) => bot === number)) this.bots?.hear(number, state);
  }

  /** One of the others is over the line. */
  private arrived({ bot, finisher }: Rival, seconds: number, best: number, speed = 0) {
    if (finisher.seconds !== null) return;
    Object.assign(finisher, { seconds, best: best || null, speed });
    if (bot) this.bots?.finish(bot);
    this.showResult();
  }

  /** Somebody closed the game or lost the connection. */
  left(id: string, name: string) {
    if (this.state.invite?.name === name) this.screen.show({ invite: null });
    if (this.state.asked?.name === name) this.screen.show({ asked: null });
    if (this.friend?.id === id) this.friendLeft("left");
  }

  private friendLeft(how: string) {
    const { finisher } = this.friend!;
    if (this.state.phase !== "countdown") this.bots?.takeOver(this.now);
    if (finisher.seconds !== null || finisher.hasLeft) return;
    finisher.hasLeft = true;
    this.host.tell(`${finisher.name} ${how}`);
    if (this.state.phase === "countdown") this.quit();
    else this.showResult();
  }

  hearBest(best: Best) {
    const { bests } = this.state, next = addBest(bests, best);
    if (next !== bests) this.keep(next);
  }

  shareBests() {
    for (const best of this.state.bests.slice(0, 8)) this.host.send({ type: "best", best });
  }

  private keep(bests: Best[]) {
    this.screen.show({ bests });
    this.host.keep(bests);
  }

  /** Keeps a run if it is your best one, and tells the other device. */
  private record(kind: RunKind, seconds: number): boolean {
    const { me, body, paint } = this.host, { bests } = this.state;
    if (!me.person) return false;
    const best: Best = { kind, person: me.person, name: me.name, car: body.spec.id, paint, seconds: Math.round(seconds * 1000) / 1000, trace: this.recorder.pack() };
    if (!Trace.read(best.trace, best.seconds)) return false; // it was interrupted
    const old = this.find(kind, "mine"), next = addBest(bests, best);
    if (next === bests) return false;
    this.keep(next);
    this.host.send({ type: "best", best });
    return !old || best.seconds < old.seconds;
  }

  // ── while driving ─────────────────────────────────────────────────────────
  /** Between what the driver wants and what the car does. */
  hold(controls: Controls) {
    const { phase } = this.state, { body } = this.host;
    if (phase === "countdown") Object.assign(controls, { brake: 0, handbrake: 1 }); // the gas may already turn up the engine
    if (phase === "driving" && this.isDrag) controls.handbrake = 0;
    if (phase !== "done") return;
    // It slows down by itself, along the road, while you read the result
    const { x, z } = body.position, spot = this.road.find(x, z);
    const ahead = spot && this.road.at(spot.along + 10 + body.speed * 0.6, Math.max(-5, Math.min(5, spot.across)));
    const off = ahead ? Math.atan2(ahead.x - x, ahead.z - z) - Math.atan2(body.ahead.x, body.ahead.z) : 0;
    const isStanding = Math.abs(body.speed) < 1;
    Object.assign(controls, { gas: 0, brake: isStanding ? 0 : 0.45, handbrake: isStanding ? 1 : 0, steer: Math.max(-1, Math.min(1, -Math.atan2(Math.sin(off), Math.cos(off)) * 2.2)) });
  }

  /** Shifts up, and says how well that was. */
  shiftUp() {
    const kind = this.host.body.shiftUp();
    if (!kind) return;
    this.shifts.push(kind);
    this.screen.show({ shift: { kind, at: Date.now() } });
    this.host.sound.beep({ early: 300, perfect: 1180, late: 220 }[kind], kind === "perfect" ? 0.14 : 0.2, 0.1);
  }

  /** The car was put somewhere, or is another one now. */
  moved() {
    const { x, z } = this.host.body.position;
    this.timer.moveTo(x, z);
  }

  changedCar() {
    this.quit();
    this.timer.isClean = false;
    this.setReference(null);
  }

  update(dt: number, eye: THREE.Vector3) {
    const { host, dash, timer, rivals } = this, { phase, mode, laps, asked } = this.state, { body, at, turn } = host;
    this.seconds += dt;
    if (asked && performance.now() > this.askedUntil) {
      this.host.send({ type: "race", id: asked.id, step: "quit" });
      this.screen.show({ asked: null });
      host.tell(`${asked.name} didn't answer`);
    }
    if (this.accepted && performance.now() > this.accepted.until) this.accepted = null;
    const now = this.now;
    dash.count = phase === "countdown" || (phase === "driving" && now < 1.2) ? -now : null;
    if (phase === "countdown") this.countDown(now);
    this.lights.show({ kind: mode === "drag" ? "drag" : "circuit", count: mode === "free" ? null : dash.count }, mode === "drag");

    const pose = { x: at.x, y: at.y, z: at.z, qx: turn.x, qy: turn.y, qz: turn.z, qw: turn.w, steer: body.wheels[0].steer };
    if (mode === "drag") this.driveSprint(now, pose);
    else this.driveLaps(now, pose);

    if (rivals.length) this.compare(now, dt, eye);
    else dash.place = dash.gap = null;
    dash.zone = mode === "drag" ? shiftZone(body.spec, body.gearbox.gear) : null;
    const spot = mode !== "free" && phase === "driving" ? this.road.find(at.x, at.z) : null;
    const against = spot ? body.velocity.x * Math.sin(this.road.at(spot.along).heading) + body.velocity.z * Math.cos(this.road.at(spot.along).heading) : 0;
    this.wrongFor = against < -3 ? this.wrongFor + dt : 0;
    dash.isWrongWay = this.wrongFor > WRONG_WAY_S;
    this.ghost?.update(dt, mode === "drag" ? Math.max(0, now) : timer.lap ? now - timer.began : null, eye);
  }

  private countDown(now: number) {
    const count = Math.ceil(-now);
    if (count < this.counted && count <= 3 && count > 0) this.host.sound.beep(520);
    this.counted = Math.min(this.counted, count);
    if (now < 0) return;
    this.host.sound.beep(1040, 0.5);
    this.screen.show({ phase: "driving" });
  }

  private driveSprint(now: number, pose: Parameters<TraceRecorder["add"]>[1]) {
    const { sprint, host, dash, road, line } = this, { phase } = this.state;
    if (!sprint || phase === "countdown") { dash.toGo = DRAG_M; dash.clock = 0; return; }
    const spot = road.find(pose.x, pose.z), metres = spot ? spot.along + this.nose - (line - DRAG_M) : sprint.distance;
    if (sprint.seconds === null) this.recorder.add(Math.max(0, now), pose);
    const isDone = phase === "driving" && sprint.update(metres, Math.max(0, now), host.body.speed);
    dash.clock = sprint.seconds ?? now;
    dash.toGo = Math.max(0, DRAG_M - metres);
    if (isDone) this.finish(sprint.seconds!, 0, sprint.speed, this.record("drag", sprint.seconds!));
  }

  private driveLaps(now: number, pose: Parameters<TraceRecorder["add"]>[1]) {
    const { timer, dash, host } = this, { mode, phase, laps } = this.state;
    if (timer.lap) this.recorder.add(now - timer.began, pose);
    for (const event of phase === "countdown" ? [] : timer.update(pose.x, pose.z, now)) {
      if (event.type === "line") {
        if (event.lap) this.lapDone(event);
        this.recorder.clear();
        this.recorder.add(Math.max(0, now - event.at), pose);
        if (phase === "driving" && laps && event.lap === laps) this.finish(event.at, this.bestLap ?? 0, host.body.speed * 3.6, false);
      }
      if (event.type === "wide" && mode === "trial") this.hint("Off the track: this lap doesn't count");
      if (event.type === "cut" && mode === "circuit" && phase === "driving") {
        const to = this.road.at(this.line + timer.lastGood);
        host.put(to.x, to.z, to.heading, 20);
        this.hint("That was a shortcut: back to where you left the track");
        break;
      }
    }
    dash.lap = timer.lap;
    dash.isClean = timer.isClean;
    dash.clock = timer.lap ? now - timer.began : null;
    dash.total = laps ? Math.max(0, now) : null;
    dash.toGo = null;
    const then = timer.lap && dash.clock !== null ? this.timeAtBest?.(timer.inLap) ?? null : null;
    dash.delta = then === null ? null : dash.clock! - then;
  }

  private driveBots(dt: number, now: number, eye: THREE.Vector3) {
    const { bots, friend, host } = this, { laps, phase } = this.state;
    if (!bots) return;
    const driver = friend && !friend.finisher.hasLeft ? this.driverOf(friend) : undefined;
    if (!bots.isMine && driver && now > 0 && (driver.isAway || driver.guess.age(performance.now()) > STRONG_QUIET_S)) {
      bots.takeOver(now);
      host.send({ type: "race", id: this.raceId, step: "drive" });
    }
    bots.update(dt, now, host.body.position, eye, phase === "done");
    for (const rival of this.rivals) {
      const { bot, timer, finisher } = rival;
      if (!bot || now < 0) continue;
      const car = bots.of(bot);
      if (!car.hasArrived) continue;
      for (const event of timer.update(car.position.x, car.position.z, now)) {
        if (event.type !== "line" || !event.lap || finisher.seconds !== null) continue;
        if (event.isClean) finisher.best = Math.min(finisher.best ?? Infinity, event.seconds);
        // Whoever drives it decides when it was over the line
        if (event.lap !== laps || !bots.isMine) continue;
        const seconds = event.at, best = finisher.best ?? 0;
        this.arrived(rival, seconds, best);
        if (friend) host.send({ type: "race", id: this.raceId, step: "bot", bot, seconds, best });
      }
    }
  }

  private lapDone({ seconds, isClean }: { seconds: number; isClean: boolean }) {
    const { dash } = this, { mode, ghost } = this.state;
    dash.last = seconds;
    if (!isClean) return;
    this.bestLap = Math.min(this.bestLap ?? Infinity, seconds);
    if (!this.record("lap", seconds)) return;
    this.hint(`Your best lap: ${lapTime(seconds)}`);
    this.host.sound.beep(1320, 0.35, 0.12);
    if (mode === "trial" && ghost === "mine") this.makeGhost();
    else if (mode !== "trial" || ghost === "none") this.setReference(null);
  }

  /** Where the others are, as this device sees them. Who won is decided by what each one timed. */
  private compare(now: number, dt: number, eye: THREE.Vector3) {
    this.driveBots(dt, now, eye);
    const { dash, timer, passing, sprint, rivals } = this, { phase, mode } = this.state, isDrag = mode === "drag";
    dash.field = rivals.length + 1;
    if (phase === "done" || now < 0) return;
    for (const rival of rivals) {
      const driver = rival.bot ? null : this.driverOf(rival);
      if (driver) {
        const { x, z } = driver.position;
        if (isDrag) {
          const spot = this.road.find(x, z), { wheelbase, frontOverhang } = driver.view.spec;
          rival.timer.lastGood = spot ? spot.along + wheelbase / 2 + frontOverhang - (this.line - DRAG_M) : 0;
        } else rival.timer.update(x, z, now);
      }
      rival.passing.add(this.distanceOf(rival), now);
    }
    const mine = { distance: isDrag ? sprint?.distance ?? 0 : timer.distance, passing };
    passing.add(mine.distance, now);
    const racing = rivals.filter(({ finisher }) => !finisher.hasLeft && finisher.seconds === null), ahead = racing.filter((rival) => this.distanceOf(rival) > mine.distance);
    dash.place = 1 + rivals.filter(({ finisher }) => finisher.seconds !== null).length + ahead.length;
    // The nearest in front, or the first one behind
    const [next] = ahead.length ? ahead.sort((a, b) => this.distanceOf(a) - this.distanceOf(b)) : dash.place === 1 ? racing.sort((a, b) => this.distanceOf(b) - this.distanceOf(a)) : [];
    dash.gap = next ? gapBetween(mine, { distance: this.distanceOf(next), passing: next.passing }, now) : null;
  }

  private distanceOf({ timer }: Rival): number { return this.state.mode === "drag" ? timer.lastGood : timer.distance; }

  // ── the result ────────────────────────────────────────────────────────────
  private finish(seconds: number, best: number, speed: number, isRecord: boolean) {
    const { host, sprint, friend } = this, { mode, laps, setup } = this.state;
    if (friend) host.send({ type: "race", id: this.raceId, step: "done", seconds, best, speed: Math.abs(speed) });
    host.setGhostly(true); // you stand at the side now, and nobody should drive into you
    if (this.bots) host.body.setGhost(true);
    host.sound.beep(880, 0.6);
    const mine: Finisher = { name: host.me.name, car: host.body.spec.id, seconds, best: best || null, speed, hasLeft: false };
    this.screen.show({ phase: "done", result: { setup: { ...setup, kind: mode as RaceKind, laps }, hasFriend: Boolean(friend), mine, others: [], to100: sprint?.to100 ?? null, isRecord, shifts: this.shifts } });
    this.showResult();
  }

  private showResult() {
    const { result } = this.state, { friend, rivals } = this;
    if (!result || !rivals.length) return;
    this.screen.show({ result: { ...result, others: rivals.map(({ finisher }) => ({ ...finisher })) } });
    if (friend && friend.finisher.seconds !== null) this.hasLostLast = result.mine.seconds! > friend.finisher.seconds;
  }

  dispose() {
    this.clear();
    this.lights.dispose();
  }
}
