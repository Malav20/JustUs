// How many pixels to draw for each point of the screen. More is sharper, and above the screen's own
// number the edges get smoother. Every change is a trial: it stays only if it did what it was for.
// Slow frames often have another cause (loading, a tablet saving power), and then drawing less
// would only blur the picture.

const SMOOTH_S = 1 / 48; // up to here there may be time for more
const SLOW_S = 1 / 45;
const FULL_S = 1 / 58; // faster than this makes no difference to the eye
const STEP = 1.25;
const SETTLE_S = 0.3; // the first frames in a new size take longer
const WATCH_S = 0.8;
const START_S = 2; // everything still loads
const AWAY_S = 0.25; // the page was hidden, or something big was built

export class Sharpness {
  private wanted: number;
  private readonly screen: () => number;
  private readonly room: () => number;
  private waitFor = START_S;
  private watched = 0;
  private readonly frames: number[] = [];
  private trial: { from: number; before: number; isMore: boolean } | null = null;
  /** Frames take this long whatever the sharpness. */
  private pace = 0;
  private ceiling = Infinity;
  private ceilingFor = 0;
  private refusals = 0;

  /**
   * screen: the pixels it has for each point (devicePixelRatio), which changes with the monitor.
   * room: what still fits into the memory for pictures of this size.
   */
  constructor(screen: () => number, room: () => number = () => Infinity) {
    this.screen = screen;
    this.room = room;
    this.wanted = Math.min(this.best, Math.max(1, screen() * 0.75));
  }

  get current(): number {
    return Math.min(this.wanted, this.best);
  }

  get best(): number {
    return Math.min(2, Math.max(1, this.screen()) * 1.5, Math.max(1, this.room()));
  }

  get least(): number {
    return Math.min(1.2, Math.max(0.8, this.screen() * 0.6));
  }

  /** Give it the length of every frame. True when the size has to change. */
  measure(seconds: number): boolean {
    if (seconds > AWAY_S) {
      this.watch(SETTLE_S);
      return false;
    }
    this.ceilingFor -= seconds;
    if (this.ceilingFor < 0) this.ceiling = Infinity;
    if (this.waitFor > 0) {
      this.waitFor -= seconds;
      return false;
    }
    this.frames.push(seconds);
    this.watched += seconds;
    if (this.watched < WATCH_S || this.frames.length < 12) return false;
    // The middle one, so that a single hitch doesn't count
    const usual = this.frames.sort((a, b) => a - b)[this.frames.length >> 1];
    const before = this.current;
    this.decide(usual);
    const hasChanged = this.current !== before;
    this.watch(hasChanged ? SETTLE_S : 0);
    return hasChanged;
  }

  private watch(waitFor: number) {
    this.waitFor = Math.max(this.waitFor, waitFor);
    this.watched = 0;
    this.frames.length = 0;
  }

  private decide(usual: number) {
    const { trial } = this;
    this.trial = null;
    this.wanted = this.current;
    if (trial?.isMore && usual > FULL_S && usual > trial.before * 1.15) {
      this.wanted = trial.from;
      this.ceiling = trial.from;
      this.ceilingFor = 40 * 2 ** Math.min(4, this.refusals++); // try again, but ever more rarely
      return;
    }
    if (trial && !trial.isMore && usual > trial.before * 0.92) {
      this.wanted = trial.from;
      this.pace = usual;
      return;
    }
    const isAtPace = usual < this.pace * 1.15;
    if (usual > SLOW_S && !isAtPace) this.tryOut(Math.max(this.least, this.current / STEP), usual);
    else if (usual < SMOOTH_S || isAtPace) this.tryOut(Math.min(this.best, this.ceiling, this.current * STEP), usual);
  }

  private tryOut(next: number, before: number) {
    if (Math.abs(next - this.current) < 0.02) return;
    this.trial = { from: this.current, before, isMore: next > this.current };
    this.wanted = next;
  }
}
