import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrimeAdapter } from "./prime-adapter";

/** Acts like Prime's player: pauses around seeks, and cancels a play() made during a paused one. */
class FakePrimeVideo extends EventTarget {
  paused = true;
  ended = false;
  seeking = false;
  readyState = 4;
  isConnected = true;
  private position = 0;

  constructor(private readonly parent: string) {
    super();
  }
  closest(selector: string) {
    return selector === this.parent ? {} : null;
  }
  private fire(type: string) {
    this.dispatchEvent(new Event(type));
  }
  get currentTime() {
    return this.position;
  }
  set currentTime(time: number) {
    this.position = time;
    this.seeking = true;
    const wasPlaying = !this.paused;
    this.fire("seeking");
    if (!wasPlaying) {
      setTimeout(() => (this.seeking = false), 350);
      return;
    }
    this.paused = true;
    this.fire("pause");
    setTimeout(() => {
      this.seeking = false;
      this.fire("seeked");
      this.paused = false;
      this.fire("play");
    }, 200);
  }
  async play() {
    if (!this.paused) return;
    this.paused = false;
    this.fire("play");
    if (this.seeking) {
      this.paused = true;
      this.fire("pause");
      throw new Error("AbortError");
    }
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.fire("pause");
  }
}

describe("PrimeAdapter", () => {
  const trailer = new FakePrimeVideo(".draper-player-container");
  let player: FakePrimeVideo | null;
  let adapter: PrimeAdapter;
  let events: string[];

  beforeEach(async () => {
    vi.useFakeTimers();
    player = new FakePrimeVideo("#dv-web-player");
    vi.stubGlobal("document", {
      querySelector: () => player,
      querySelectorAll: () => (player ? [trailer, player] : [trailer]),
    });
    adapter = new PrimeAdapter();
    events = [];
    adapter.onStateChange((event) => events.push(event));
  });
  afterEach(() => {
    adapter.destroy();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waits for the real player instead of using the trailer", async () => {
    const real = player;
    player = null;
    const found = vi.fn();
    adapter.init().then(found);
    await vi.advanceTimersByTimeAsync(3000);
    expect(found).not.toHaveBeenCalled();
    player = real;
    await vi.advanceTimersByTimeAsync(1000);
    expect(found).toHaveBeenCalledWith(true);
  });

  it("ends up playing at the new position after a remote play", async () => {
    await adapter.init();
    const done = adapter.moveTo(30, true);
    await vi.advanceTimersByTimeAsync(6000);
    await done;
    expect(player!.paused).toBe(false);
    expect(player!.currentTime).toBeGreaterThanOrEqual(30);
  });

  it("keeps trying when Prime cancels the first play", async () => {
    await adapter.init();
    player!.currentTime = 30; // a paused seek is still under way
    const done = adapter.moveTo(null, true);
    await vi.advanceTimersByTimeAsync(6000);
    await done;
    expect(player!.paused).toBe(false);
  });

  it("lets a remote pause win over a play that is still running", async () => {
    await adapter.init();
    const play = adapter.moveTo(30, true);
    await vi.advanceTimersByTimeAsync(350);
    const pause = adapter.moveTo(31, false);
    await vi.advanceTimersByTimeAsync(6000);
    await Promise.all([play, pause]);
    expect(player!.paused).toBe(true);
    expect(player!.currentTime).toBe(31);
  });

  it("reports a jump by the user as one seek, and stays 'playing' meanwhile", async () => {
    await adapter.init();
    await player!.play();
    events.length = 0;
    player!.currentTime = 50;
    expect(adapter.isPlaying()).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(events).toEqual(["seeked"]);
  });

  it("still reports real plays and pauses, and a pause made during a jump", async () => {
    await adapter.init();
    await player!.play();
    player!.pause();
    expect(events).toEqual(["play", "pause"]);
    await player!.play();
    events.length = 0;
    player!.currentTime = 60;
    await vi.advanceTimersByTimeAsync(300);
    player!.pause();
    await vi.advanceTimersByTimeAsync(2000);
    expect(events).toEqual(["seeked", "pause"]);
  });

  it("is not ready until a movie is open", async () => {
    await adapter.init();
    expect(adapter.isReady()).toBe(true);
    player!.readyState = 0;
    expect(adapter.isReady()).toBe(false);
  });
});
