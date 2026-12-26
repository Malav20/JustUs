import { PlayerEventType } from "./base-adapter";

export const PRIME_SETTLE_MS = 500;
const PRIME_MAX_SEEK_MS = 10_000;

type ReportedEvent = Extract<PlayerEventType, "play" | "pause" | "seeked">;

/**
 * Prime pauses and resumes itself around every seek. Without this filter each jump would
 * tell the party about a pause and a play that nobody made.
 * Mirrors watchPrimePlayer in apps/web/party-overlay/modules/prime-player.js.
 */
export class PrimeEventFilter {
  /** Play state from before the seek in progress, or null when there is none. */
  public playingBeforeSeek: boolean | null = null;

  private video: HTMLVideoElement | null = null;
  private lastPlaying = false;
  private seekStartedAt = 0;
  private isOwnSeek = false;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * @param report receives what the user did
   * @param isMoving whether the extension itself is moving the player right now
   */
  constructor(
    private readonly report: (event: ReportedEvent) => void,
    private readonly isMoving: () => boolean
  ) {}

  handle(type: string, video: HTMLVideoElement): void {
    if (video !== this.video) this.reset(video);

    if (this.playingBeforeSeek === null) {
      if (type === "play" || type === "pause") {
        this.lastPlaying = type === "play";
        this.report(type);
        return;
      }
      if (type !== "seeking") return;
      this.playingBeforeSeek = this.lastPlaying;
      this.seekStartedAt = Date.now();
      this.isOwnSeek = false;
    }
    if (this.isMoving()) this.isOwnSeek = true;
    this.settleLater();
  }

  /** Starts over for a video, or stops when given null. */
  reset(video: HTMLVideoElement | null): void {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.video = video;
    this.playingBeforeSeek = null;
    this.lastPlaying = Boolean(video && !video.paused);
  }

  private settleLater() {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => this.settle(), PRIME_SETTLE_MS);
  }

  private settle() {
    if (!this.video) return;
    // Still buffering the new position. (A paused player never reports the seek as done.)
    const isBuffering = this.video.seeking && this.playingBeforeSeek;
    if (isBuffering && Date.now() - this.seekStartedAt < PRIME_MAX_SEEK_MS) {
      this.settleLater();
      return;
    }
    const wasPlaying = this.playingBeforeSeek;
    this.playingBeforeSeek = null;
    this.lastPlaying = !this.video.paused;
    if (this.isOwnSeek || this.isMoving()) return;
    this.report("seeked");
    if (this.lastPlaying !== wasPlaying) this.report(this.lastPlaying ? "play" : "pause");
  }
}
