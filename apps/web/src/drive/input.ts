// Keyboard, gamepad, touch and tilt, as one set of controls for the car.

import type { Controls, Help } from "./physics/car.ts";

export interface TouchWishes {
  /** From -1 to 1, or null while no finger steers. */
  steer: number | null;
  gas: number;
  brake: number;
  handbrake: number;
  hasHorn: boolean;
}

export type Press = "camera" | "reset" | "gear-up" | "gear-down" | "fullscreen" | "menu" | "events" | "map" | "mouse" | "yes" | "no" | "shift";

const KEYS: Record<string, Press> = { KeyC: "camera", KeyR: "reset", KeyE: "gear-up", KeyQ: "gear-down", KeyF: "fullscreen", Escape: "menu", KeyT: "events", KeyM: "map", KeyL: "mouse", KeyY: "yes", KeyN: "no", Space: "shift" };
const PAD: Record<number, Press> = { 3: "camera", 1: "reset", 5: "gear-up", 4: "gear-down", 9: "menu", 8: "events", 0: "shift" };
// The number pad's arrows, without Num Lock, count as arrows too
const nameOf = (e: KeyboardEvent) => (e.key.startsWith("Arrow") ? e.key : e.code);
const DEAD = 0.09; // a stick at rest is never quite in the middle
const TILT_FULL = 26; // degrees for all of the steering

const clamp = (x: number, from = -1, to = 1) => Math.max(from, Math.min(to, x));
const towards = (from: number, to: number, most: number) => from + clamp(to - from, -most, most);

export class DriveInput {
  /** In a menu nothing drives. */
  isPaused = true;
  readonly touch: TouchWishes = { steer: null, gas: 0, brake: 0, handbrake: 0, hasHorn: false };
  isTilting = false;
  onPress: (press: Press) => void = () => {};
  onLook: (dx: number, dy: number) => void = () => {};
  isLookingBack = false;
  /** The mouse turns the camera without a button held down (see mouse-look.ts). */
  isLooking = false;
  private readonly held = new Set<string>();
  private readonly listeners = new AbortController();
  private steer = 0;
  private gas = 0;
  private brake = 0;
  private tilt: number | null = null;
  private tiltMiddle: number | null = null;
  private padButtons: boolean[] = [];
  private from: { id: number; x: number; y: number } | null = null;

  constructor(canvas: HTMLElement) {
    const { signal } = this.listeners;
    window.addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return;
      const code = nameOf(e);
      if (code === "Space" || code.startsWith("Arrow")) { if (!this.isPaused) e.preventDefault(); }
      if (e.repeat) return;
      this.held.add(code);
      if (KEYS[code]) this.onPress(KEYS[code]);
    }, { signal });
    window.addEventListener("keyup", (e) => { this.held.delete(e.code); this.held.delete(nameOf(e)); }, { signal });
    window.addEventListener("blur", () => { this.held.clear(); this.from = null; }, { signal });

    canvas.addEventListener("pointerdown", (e) => {
      if (this.from) return;
      this.from = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { canvas.setPointerCapture(e.pointerId); } catch {} // the finger may be gone already
    }, { signal });
    canvas.addEventListener("pointermove", (e) => {
      if (e.pointerId !== this.from?.id) return;
      this.onLook(e.clientX - this.from.x, e.clientY - this.from.y);
      this.from.x = e.clientX;
      this.from.y = e.clientY;
    }, { signal });
    for (const type of ["pointerup", "pointercancel"] as const) canvas.addEventListener(type, (e) => { if (e.pointerId === this.from?.id) this.from = null; }, { signal });
    // Neither a pinch nor a swipe may move the page
    document.addEventListener("gesturestart", (e) => e.preventDefault(), { signal, passive: false });
    document.addEventListener("touchmove", (e) => { if (!(e.target as Element | null)?.closest?.("[data-scrolls]")) e.preventDefault(); }, { signal, passive: false });

    window.addEventListener("deviceorientation", ({ beta, gamma }) => {
      if (beta === null || gamma === null) return;
      // How far the screen is turned like a steering wheel, whichever way it is held
      const angle = (window.screen.orientation?.angle ?? Number((window as { orientation?: number }).orientation ?? 0)) % 360;
      const g = (gamma * Math.PI) / 180, b = (beta * Math.PI) / 180;
      const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b); // where up is, seen from the device
      const turned = Math.atan2(x, y) - (angle * Math.PI) / 180;
      this.tilt = (Math.atan2(Math.sin(turned), Math.cos(turned)) * 180) / Math.PI;
    }, { signal });
  }

  look(dx: number, dy: number) { this.onLook(dx, dy); }

  /** The way it is held now is straight ahead. */
  centreTilt() { this.tiltMiddle = null; }

  private on = (...codes: string[]) => (codes.some((code) => this.held.has(code)) ? 1 : 0);

  get hasHorn(): boolean {
    return !this.isPaused && (this.on("KeyH") > 0 || this.touch.hasHorn || Boolean(this.padButtons[10]));
  }

  private readPad(): { steer: number; gas: number; brake: number; handbrake: number } | null {
    const pad = navigator.getGamepads?.().find((one) => one?.connected && one.mapping === "standard");
    if (!pad) return null;
    pad.buttons.forEach(({ pressed }, i) => {
      if (pressed && !this.padButtons[i] && PAD[i]) this.onPress(PAD[i]);
      this.padButtons[i] = pressed;
    });
    const raw = pad.axes[0] ?? 0, away = Math.max(0, (Math.abs(raw) - DEAD) / (1 - DEAD));
    // Finer around the middle
    return { steer: Math.sign(raw) * away ** 1.6, gas: pad.buttons[7]?.value ?? 0, brake: pad.buttons[6]?.value ?? 0, handbrake: pad.buttons[0]?.pressed ? 1 : 0 };
  }

  /** Once a frame. speed in m/s, drift as in CarBody. */
  drive(dt: number, controls: Controls, speed: number, settings: { help: Help; isManual: boolean }) {
    controls.help = settings.help;
    controls.isManual = settings.isManual;
    const pad = this.readPad(), { touch } = this;
    this.isLookingBack = !this.isPaused && this.on("KeyB") > 0;
    if (this.isPaused) {
      this.steer = this.gas = 0;
      Object.assign(controls, { gas: 0, brake: Math.abs(speed) > 0.3 ? 0.6 : 0, handbrake: 1, steer: 0 });
      return;
    }
    const keySteer = this.on("KeyD", "ArrowRight") - this.on("KeyA", "ArrowLeft");
    let steer: number | null = null;
    if (keySteer) steer = null;
    else if (touch.steer !== null) steer = touch.steer;
    else if (pad && Math.abs(pad.steer) > 0) steer = pad.steer;
    else if (this.isTilting && this.tilt !== null) {
      this.tiltMiddle ??= Math.abs(this.tilt) < 25 ? this.tilt : 0;
      const off = clamp((this.tilt - this.tiltMiddle) / TILT_FULL);
      steer = Math.sign(off) * Math.max(0, Math.abs(off) - 0.03) ** 1.25;
    }
    if (steer !== null) this.steer = towards(this.steer, clamp(steer), 9 * dt);
    else {
      // A key is all or nothing: the wheel turns towards it, slower at speed, and quicker back
      const isBack = !keySteer || Math.sign(keySteer) !== Math.sign(this.steer);
      const rate = (isBack ? 8.5 : 6) / (1 + Math.abs(speed) * 0.006);
      this.steer = towards(this.steer, keySteer, rate * dt);
    }
    // Keys and the buttons on the screen are all or nothing, so the pedal goes down over a moment
    const keyGas = this.on("KeyW", "ArrowUp") || touch.gas, keyBrake = this.on("KeyS", "ArrowDown") || touch.brake;
    this.gas = keyGas ? towards(this.gas, 1, 6 * dt) : towards(this.gas, 0, 12 * dt);
    this.brake = keyBrake ? towards(this.brake, 1, 7 * dt) : towards(this.brake, 0, 14 * dt);
    controls.steer = this.steer;
    controls.gas = Math.max(this.gas, pad?.gas ?? 0);
    controls.brake = Math.max(this.brake, pad?.brake ?? 0);
    controls.handbrake = Math.max(this.on("Space"), touch.handbrake, pad?.handbrake ?? 0);
  }

  dispose() {
    this.listeners.abort();
  }
}

type TiltEvent = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<"granted" | "denied"> };

/** iPads and iPhones ask first, and only from a tap. */
export async function mayTilt(): Promise<boolean> {
  if (typeof DeviceOrientationEvent === "undefined") return false;
  const { requestPermission } = DeviceOrientationEvent as TiltEvent;
  if (!requestPermission) return true;
  try {
    return (await requestPermission()) === "granted";
  } catch {
    return false;
  }
}
