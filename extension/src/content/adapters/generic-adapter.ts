import { IPlayerAdapter, PlayerEventType } from "./base-adapter";
import { VideoTracker } from "./video-tracker";

export class GenericAdapter implements IPlayerAdapter {
  private listeners: Array<(event: PlayerEventType, time: number) => void> = [];
  private tracker = new VideoTracker(null, (event, time) =>
    this.listeners.forEach((cb) => cb(event, time))
  );

  async init(): Promise<boolean> {
    return this.tracker.start();
  }

  private get videoEl(): HTMLVideoElement | null {
    return this.tracker.video;
  }

  async play(): Promise<void> {
    if (this.videoEl) {
      await this.videoEl.play().catch(() => {});
    }
  }

  async pause(): Promise<void> {
    if (this.videoEl) {
      this.videoEl.pause();
    }
  }

  async seek(timeInSeconds: number): Promise<void> {
    if (this.videoEl) {
      this.videoEl.currentTime = timeInSeconds;
    }
  }

  getCurrentTime(): number {
    return this.videoEl?.currentTime || 0;
  }

  getDuration(): number {
    return this.videoEl?.duration || 0;
  }

  isPlaying(): boolean {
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
    this.tracker.stop();
    this.listeners = [];
  }
}
