import { IPlayerAdapter, PlayerEventType } from "./base-adapter";
import { VideoTracker } from "./video-tracker";

export class YouTubeAdapter implements IPlayerAdapter {
  private listeners: Array<(event: PlayerEventType, time: number) => void> = [];
  private tracker = new VideoTracker("#movie_player video", (event, time) =>
    this.listeners.forEach((cb) => cb(event, time))
  );

  async init(): Promise<boolean> {
    return this.tracker.start();
  }

  private get videoEl(): HTMLVideoElement | null {
    return this.tracker.video;
  }

  private getMoviePlayer(): any {
    try {
      return (
        document.getElementById("movie_player") ||
        document.querySelector(".html5-video-player")
      );
    } catch (e) {
      return null;
    }
  }

  async play(): Promise<void> {
    const moviePlayer = this.getMoviePlayer();
    if (moviePlayer && typeof moviePlayer.playVideo === "function") {
      try {
        moviePlayer.playVideo();
      } catch (e) {}
    }

    const largePlayBtn = document.querySelector(".ytp-large-play-button, .ytp-cued-thumbnail-overlay-image") as HTMLElement;
    if (largePlayBtn && largePlayBtn.offsetParent !== null) {
      try {
        largePlayBtn.click();
      } catch (e) {}
    }

    const playBtn = document.querySelector(".ytp-play-button, button.player-control-play-pause-icon, .player-controls-middle button") as HTMLElement;
    if (playBtn && this.videoEl?.paused) {
      try {
        playBtn.click();
      } catch (e) {}
    }

    if (this.videoEl && this.videoEl.paused) {
      await this.videoEl.play().catch(() => {});
    }
  }

  async pause(): Promise<void> {
    const moviePlayer = this.getMoviePlayer();
    if (moviePlayer && typeof moviePlayer.pauseVideo === "function") {
      try {
        moviePlayer.pauseVideo();
      } catch (e) {}
    }

    const playBtn = document.querySelector(".ytp-play-button") as HTMLElement;
    if (playBtn && this.videoEl && !this.videoEl.paused) {
      try {
        playBtn.click();
      } catch (e) {}
    }

    if (this.videoEl && !this.videoEl.paused) {
      this.videoEl.pause();
    }
  }

  async seek(timeInSeconds: number): Promise<void> {
    const moviePlayer = this.getMoviePlayer();
    if (moviePlayer && typeof moviePlayer.seekTo === "function") {
      try {
        moviePlayer.seekTo(timeInSeconds, true);
      } catch (e) {}
    }

    if (this.videoEl) {
      this.videoEl.currentTime = timeInSeconds;
    }
  }

  getCurrentTime(): number {
    const moviePlayer = this.getMoviePlayer();
    if (moviePlayer && typeof moviePlayer.getCurrentTime === "function") {
      const t = moviePlayer.getCurrentTime();
      if (typeof t === "number" && !isNaN(t) && t > 0) return t;
    }
    return this.videoEl?.currentTime || 0;
  }

  getDuration(): number {
    const moviePlayer = this.getMoviePlayer();
    if (moviePlayer && typeof moviePlayer.getDuration === "function") {
      const d = moviePlayer.getDuration();
      if (typeof d === "number" && !isNaN(d) && d > 0) return d;
    }
    return this.videoEl?.duration || 0;
  }

  isPlaying(): boolean {
    const moviePlayer = this.getMoviePlayer();
    if (moviePlayer && typeof moviePlayer.getPlayerState === "function") {
      const s = moviePlayer.getPlayerState();
      // 1 = PLAYING, 3 = BUFFERING
      if (s === 1 || s === 3) return true;
      if (s === 2 || s === 0 || s === -1) return false;
    }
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
    const moviePlayer = this.getMoviePlayer();
    if (moviePlayer && typeof moviePlayer.setPlaybackRate === "function") {
      try {
        moviePlayer.setPlaybackRate(rate);
      } catch (e) {}
    }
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
