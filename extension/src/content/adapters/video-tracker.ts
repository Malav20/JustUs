const DEFAULT_EVENTS = ["play", "pause", "seeked", "timeupdate"] as const;
const CHECK_INTERVAL_MS = 1000;

/**
 * Follows the page's main <video>. Streaming sites replace the element (next episode,
 * browse page to player), so this keeps looking instead of binding once.
 */
export class VideoTracker<E extends string = (typeof DEFAULT_EVENTS)[number]> {
  public video: HTMLVideoElement | null = null;

  private timer: ReturnType<typeof setInterval> | null = null;
  private resolveStart: ((found: boolean) => void) | null = null;
  private readonly events: readonly string[];

  /**
   * @param mainSelector the site's real player, preferred over previews and trailers
   * @param options.ignoreInside videos in here are never picked
   */
  constructor(
    private readonly mainSelector: string | null,
    private readonly onEvent: (event: E, time: number) => void,
    private readonly options: { ignoreInside?: string; events?: readonly E[] } = {}
  ) {
    this.events = options.events ?? DEFAULT_EVENTS;
  }

  /** Resolves true once a video is found, or false if stopped before that. */
  start(): Promise<boolean> {
    return new Promise((resolve) => {
      this.resolveStart = resolve;
      this.timer = setInterval(() => this.check(), CHECK_INTERVAL_MS);
      this.check();
    });
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.bind(null);
    this.settle(false);
  }

  private check() {
    const main = this.mainSelector ? document.querySelector<HTMLVideoElement>(this.mainSelector) : null;
    if (main) {
      if (main !== this.video) this.bind(main);
    } else if (!this.video?.isConnected) {
      this.bind(this.findAnyVideo());
    }
    if (this.video) this.settle(true);
  }

  private findAnyVideo(): HTMLVideoElement | null {
    const { ignoreInside } = this.options;
    const videos = Array.from(document.querySelectorAll("video"));
    return videos.find((v) => !ignoreInside || !v.closest(ignoreInside)) ?? null;
  }

  private settle(found: boolean) {
    this.resolveStart?.(found);
    this.resolveStart = null;
  }

  private bind(video: HTMLVideoElement | null) {
    this.events.forEach((type) => this.video?.removeEventListener(type, this.handleEvent));
    this.video = video;
    this.events.forEach((type) => this.video?.addEventListener(type, this.handleEvent));
  }

  private handleEvent = (e: Event) => {
    if (this.video) this.onEvent(e.type as E, this.video.currentTime);
  };
}
