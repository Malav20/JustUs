// Keyboard, mouse and touch, as one set of wishes that the game picks up every frame.

import type { PoseName } from "./animal/poses";

const POSE_KEYS: Record<string, PoseName> = {
  Digit1: "sit", Digit2: "lie", Digit3: "nap", Digit4: "paw", Digit5: "stretch", Digit6: "shake",
};

export class Input {
  /** While a menu is open, the animal stays where it is. */
  isPaused = false;
  /** The same, while somebody talks or a letter is open. */
  isBusy = false;
  /** The mouse turns the camera without a button held down (see mouse-look.ts). */
  isLooking = false;
  private readonly held = new Set<string>();
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private readonly stick = { x: 0, y: 0 };
  /** The up and down buttons on the screen: 1, -1 or 0. */
  private lift = 0;
  private wantsJump = false;
  private jumpedAt = -Infinity;
  private wantsUse = false;
  private pose: PoseName | null = null;
  private wantsVoice = false;
  private dragged = { x: 0, y: 0, zoom: 0 };
  private readonly listeners = new AbortController();

  constructor(canvas: HTMLElement) {
    const { signal } = this.listeners;
    window.addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.ctrlKey || e.metaKey || e.altKey || this.isHeld) return;
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.repeat) return;
      this.held.add(e.code);
      if (e.code === "Space") this.jump();
      if (e.code === "KeyE") this.use();
      if (e.code === "KeyF") this.speak();
      if (POSE_KEYS[e.code]) this.takeUp(POSE_KEYS[e.code]);
    }, { signal });
    window.addEventListener("keyup", (e) => this.held.delete(e.code), { signal });
    window.addEventListener("blur", () => { this.held.clear(); this.pointers.clear(); this.lift = 0; }, { signal });

    canvas.addEventListener("pointerdown", (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { canvas.setPointerCapture(e.pointerId); } catch {} // the finger may be gone already
    }, { signal });
    canvas.addEventListener("pointermove", (e) => {
      const from = this.pointers.get(e.pointerId);
      if (!from) return;
      if (this.pointers.size === 1) {
        this.look(e.clientX - from.x, e.clientY - from.y);
      } else {
        // Two fingers: closer together or further apart
        const other = [...this.pointers].find(([id]) => id !== e.pointerId)![1];
        const before = Math.hypot(from.x - other.x, from.y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        this.dragged.zoom += (before - after) * 4;
      }
      from.x = e.clientX;
      from.y = e.clientY;
    }, { signal });
    for (const type of ["pointerup", "pointercancel"] as const) {
      canvas.addEventListener(type, (e) => { this.pointers.delete(e.pointerId); }, { signal });
    }
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.dragged.zoom += e.deltaY;
    }, { signal, passive: false });
    // Safari zooms the page on a pinch unless told not to
    document.addEventListener("gesturestart", (e) => e.preventDefault(), { signal, passive: false });
  }

  private get isHeld(): boolean {
    return this.isPaused || this.isBusy;
  }

  // For buttons on the screen
  jump() {
    this.wantsJump = true;
    this.jumpedAt = performance.now();
  }
  climb(lift: number) { this.lift = lift; }
  use() { this.wantsUse = true; }
  speak() { this.wantsVoice = true; }
  takeUp(pose: PoseName) { this.pose = pose; }
  steer(x: number, y: number) {
    this.stick.x = x;
    this.stick.y = y;
  }

  /** Sideways and forward, each from -1 to 1. */
  get move(): { x: number; y: number } {
    if (this.isHeld) return { x: 0, y: 0 };
    const on = (...codes: string[]) => (codes.some((code) => this.held.has(code)) ? 1 : 0);
    const x = on("KeyD", "ArrowRight") - on("KeyA", "ArrowLeft");
    const y = on("KeyW", "ArrowUp") - on("KeyS", "ArrowDown");
    if (!x && !y) return { ...this.stick };
    const length = Math.hypot(x, y);
    return { x: x / length, y: y / length };
  }

  /** A diver goes up for as long as Space is held, and for a moment after each tap on the button. */
  get isRising(): boolean {
    return !this.isHeld && (this.held.has("Space") || performance.now() - this.jumpedAt < 650);
  }

  /** In the balloon: 1 is up, -1 is down, for as long as it is held. */
  get climbing(): number {
    if (this.isHeld) return 0;
    const on = (...codes: string[]) => (codes.some((code) => this.held.has(code)) ? 1 : 0);
    return on("Space") - on("ShiftLeft", "ShiftRight") || this.lift;
  }

  get isRunning(): boolean {
    return this.held.has("ShiftLeft") || this.held.has("ShiftRight") || Math.hypot(this.stick.x, this.stick.y) > 0.92;
  }

  look(x: number, y: number) {
    this.dragged.x += x;
    this.dragged.y += y;
  }

  /** You are pointing the camera yourself, so it must not swing back on its own. */
  get isAiming(): boolean {
    return this.isLooking || this.pointers.size > 0;
  }

  /** What was asked for since the last frame. */
  takeWishes() {
    const wishes = { isJumping: this.wantsJump, isUsing: this.wantsUse, isSpeaking: this.wantsVoice, pose: this.pose };
    this.wantsJump = this.wantsUse = this.wantsVoice = false;
    this.pose = null;
    return this.isHeld ? { isJumping: false, isUsing: false, isSpeaking: false, pose: null } : wishes;
  }

  takeDrag(): { x: number; y: number; zoom: number } {
    const drag = this.dragged;
    this.dragged = { x: 0, y: 0, zoom: 0 };
    return drag;
  }

  dispose() {
    this.listeners.abort();
  }
}
