import { IPlayerAdapter, PlayerEventType } from "./base-adapter";
import { PRIME_SETTLE_MS, PrimeEventFilter } from "./prime-player";
import { VideoTracker } from "./video-tracker";

const PLAYER_VIDEO = "#dv-web-player video, .webPlayerUIContainer video, .rendererContainer video";
const TITLE_PAGE_TRAILER = ".draper-player-container";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class PrimeAdapter implements IPlayerAdapter {
  private listeners: Array<(event: PlayerEventType, time: number) => void> = [];
  private moveId = 0;
  private movesRunning = 0;
  private filter = new PrimeEventFilter(
    (event) => this.emit(event),
    () => this.movesRunning > 0
  );
  private tracker = new VideoTracker(
    PLAYER_VIDEO,
    (type, time) => {
      if (type === "timeupdate" || type === "loadstart") this.emit(type, time);
      else if (this.videoEl) this.filter.handle(type, this.videoEl);
    },
    {
      ignoreInside: TITLE_PAGE_TRAILER,
      events: ["play", "pause", "seeking", "seeked", "timeupdate", "loadstart"],
    }
  );

  async init(): Promise<boolean> {
    return this.tracker.start();
  }

  private get videoEl(): HTMLVideoElement | null {
    return this.tracker.video;
  }

  private emit(event: PlayerEventType, time = this.getCurrentTime()) {
    this.listeners.forEach((cb) => cb(event, time));
  }

  /** Title pages keep an empty player around until a movie is opened. */
  isReady(): boolean {
    return Boolean(this.videoEl && this.videoEl.readyState >= 1);
  }

  /**
   * Prime drops a play() that comes right after a seek, so this starts first, then seeks,
   * and presses play again if Prime still ended up paused.
   */
  async moveTo(time: number | null, playing: boolean): Promise<void> {
    const video = this.videoEl;
    if (!video) return;
    const id = ++this.moveId;
    const isReplaced = () => id !== this.moveId || video !== this.videoEl;

    this.movesRunning++;
    try {
      if (!playing) {
        video.pause();
        if (time !== null) video.currentTime = time;
        await wait(PRIME_SETTLE_MS);
        if (!isReplaced() && !video.paused) video.pause();
        return;
      }

      const startedAt = Date.now();
      if (video.paused) {
        video.play().catch(() => {});
        if (time !== null) await wait(300);
        if (isReplaced()) return;
      }
      if (time !== null) video.currentTime = time + (Date.now() - startedAt) / 1000;
      for (let i = 0; i < 12; i++) {
        await wait(400);
        if (isReplaced()) return;
        if (video.paused) video.play().catch(() => {});
        else if (!video.seeking) return;
      }
    } finally {
      this.movesRunning--;
    }
  }

  async play(): Promise<void> {
    return this.moveTo(null, true);
  }

  async pause(): Promise<void> {
    return this.moveTo(null, false);
  }

  async seek(timeInSeconds: number): Promise<void> {
    return this.moveTo(timeInSeconds, this.isPlaying());
  }

  getCurrentTime(): number {
    return this.videoEl?.currentTime || 0;
  }

  getDuration(): number {
    return this.videoEl?.duration || 0;
  }

  isPlaying(): boolean {
    if (this.filter.playingBeforeSeek !== null) return this.filter.playingBeforeSeek;
    return Boolean(this.videoEl && !this.videoEl.paused && !this.videoEl.ended);
  }

  onStateChange(cb: (event: PlayerEventType, time: number) => void): void {
    this.listeners.push(cb);
  }

  getVolume(): number {
    if (!this.videoEl) return 1;
    return this.videoEl.muted ? 0 : this.videoEl.volume;
  }

  setVolume(volume: number): void {
    if (!this.videoEl) return;
    this.videoEl.volume = volume;
    if (volume > 0) this.videoEl.muted = false;
  }

  setPlaybackRate(rate: number): void {
    if (this.videoEl) {
      try {
        this.videoEl.playbackRate = rate;
      } catch (e) {}
    }
  }

  destroy(): void {
    this.moveId++; // ends a move that is still waiting
    this.tracker.stop();
    this.filter.reset(null);
    this.listeners = [];
  }
}
