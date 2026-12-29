// The mouse turns the camera by itself, without a button held down. The browser hides the pointer
// and hands over its movements ("pointer lock"). Esc always gives the pointer back: the browser
// sees to that. A menu gets the pointer too, and looking around goes on when it closes. Paw Island
// and the car game both use it.

import { Store } from "@/call/store";

/** What the mouse steers. */
export interface Looker { isLooking: boolean; readonly isPaused: boolean; look(dx: number, dy: number): void }

export interface MouseState {
  /** Not on touch screens. */
  canLook: boolean;
  /** Switched on by the player. It then starts with a click on the picture. */
  isWanted: boolean;
  /** The pointer is hidden, and the mouse turns the camera. */
  isLooking: boolean;
  /** This browser won't hide the pointer. Dragging works all the same. */
  isRefused: boolean;
}

const SPEED = 0.5; // compared with dragging: a free mouse travels further
const AFTER_ESC_MS = 2000; // for a moment after Esc, browsers refuse as well
const JUMP_PX = 400; // Chrome on Windows now and then reports one huge step that never happened

export class MouseLook {
  readonly state: Store<MouseState>;
  private hasMenu = false;
  private goesOnLater = false;
  private freedAt = -Infinity;
  private readonly listeners = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement, private readonly input: Looker, hasMouse: boolean, isWanted: boolean) {
    this.state = new Store<MouseState>({ canLook: hasMouse && "requestPointerLock" in canvas, isWanted, isLooking: false, isRefused: false });
    if (!this.state.read().canLook) return;
    const { signal } = this.listeners;
    document.addEventListener("pointerlockchange", () => {
      const isLooking = document.pointerLockElement === canvas;
      input.isLooking = isLooking;
      this.state.show({ isLooking, isRefused: false });
      if (!isLooking) this.freedAt = performance.now();
      if (isLooking && this.hasMenu) this.pause(); // it opened in the meantime
    }, { signal });
    document.addEventListener("pointerlockerror", () => {
      if (performance.now() - this.freedAt > AFTER_ESC_MS) this.state.show({ isRefused: true });
    }, { signal });
    canvas.addEventListener("pointerdown", (e) => {
      const { isWanted, isLooking } = this.state.read();
      if (e.pointerType === "mouse" && e.button === 0 && isWanted && !isLooking && !this.hasMenu && !input.isPaused) this.start();
    }, { signal });
    canvas.addEventListener("mousemove", (e) => {
      if (!this.state.read().isLooking || Math.max(Math.abs(e.movementX), Math.abs(e.movementY)) > JUMP_PX) return;
      input.look(e.movementX * SPEED, e.movementY * SPEED);
    }, { signal });
  }

  /** Between looking around and having the pointer. Returns whether it is switched on now. */
  toggle(): boolean {
    const { canLook, isLooking, isWanted } = this.state.read();
    if (!canLook || this.hasMenu) return isWanted;
    this.state.show({ isWanted: !isLooking });
    if (isLooking) document.exitPointerLock();
    else this.start();
    return !isLooking;
  }

  /** Starts looking around without a click on the picture: right after another click. */
  begin() {
    const { canLook, isWanted, isLooking } = this.state.read();
    if (canLook && isWanted && !isLooking && !this.hasMenu) this.start();
  }

  /** Something to click on has opened or closed. */
  setMenu(hasMenu: boolean) {
    this.hasMenu = hasMenu;
    if (hasMenu && this.state.read().isLooking) this.pause();
    if (hasMenu || !this.goesOnLater) return;
    this.goesOnLater = false;
    if (this.state.read().isWanted) this.start();
  }

  private pause() {
    this.goesOnLater = true;
    document.exitPointerLock();
  }

  private async start() {
    try {
      await this.canvas.requestPointerLock();
    } catch {
      // "pointerlockerror" tells the same, in every browser
    }
  }

  dispose() {
    this.listeners.abort();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }
}
