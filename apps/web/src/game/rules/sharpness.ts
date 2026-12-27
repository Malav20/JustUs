// How many pixels to draw for each point of the screen. More is sharper, and above the screen's own
// number the edges get smoother. Every change is a trial: it stays only if it did what it was for.
// Slow frames often have another cause (loading, a tablet saving power), and then drawing less
// would only blur the picture.
//
// During a video call the graphics chip has to unpack and show the faces, too. If the game takes all
// of it, they stutter. So then it asks for full speed, and leaves some room below what is possible.

const SMOOTH_S = 1 / 48; // up to here there may be time for more
const SLOW_S = 1 / 45;
const FULL_S = 1 / 58; // faster than this makes no difference to the eye
const STEP = 1.25;
const SETTLE_S = 0.3; // the first frames in a new size take longer
const WATCH_S = 0.8;
const START_S = 2; // everything still loads
const CALL_SMOOTH_S = 1 / 56;
const CALL_SLOW_S = 1 / 54;
const CALL_ROOM = 1.12; // a fifth fewer pixels than would just fit
const CALL_FRAME_S = 0.0095;
const AWAY_S = 0.25; // the page was hidden, or something big was built

interface Level {
  size: number;
  extras: boolean;
}

const rank = ({ size, extras }: Level) => size + (extras ? 100 : 0);

export class Sharpness {
  private wanted: number;
  /** Whether effects that cost a lot are drawn, such as contact shadows. */
  extras: boolean;
  private readonly hasExtras: boolean;
  private readonly screen: () => number;
  private readonly room: () => number;
  private isCalling = false;
  private waitFor = START_S;
  private watched = 0;
  private readonly frames: number[] = [];
  private trial: { from: Level; before: number; isMore: boolean } | null = null;
  /** Frames take this long whatever the sharpness. */
  private pace = 0;
  private ceiling = Infinity;
  private ceilingFor = 0;
  private refusals = 0;

  /**
   * screen: the pixels it has for each point (devicePixelRatio), which changes with the monitor.
   * room: what still fits into the memory for pictures of this size.
   */
  constructor(screen: () => number, room: () => number = () => Infinity, hasExtras = false) {
    this.screen = screen;
    this.room = room;
    this.hasExtras = hasExtras;
    this.extras = hasExtras;
    this.wanted = this.plain;
  }

  /** Good enough on this screen. Beyond that the edges get smoother. */
  private get plain(): number {
    return Math.min(this.best, Math.max(1, this.screen() * 0.75));
  }

  get current(): number {
    return Math.min(this.wanted, this.isCalling ? this.best * CALL_ROOM : this.best);
  }

  /** From now on a video call needs its share. */
  startCall() {
    this.isCalling = true;
    this.wanted = Math.min(this.wanted, this.best);
    this.trial = null;
    this.ceiling = Infinity;
    this.watch(START_S);
  }

  /** Too soon after the last picture, for screens that show 120 a second and more. Next to a call half of them will do. */
  isTooSoon(seconds: number): boolean {
    return this.isCalling && seconds < CALL_FRAME_S;
  }

  get best(): number {
    const { isCalling } = this;
    return Math.min(isCalling ? 1.75 : 2, Math.max(1, this.screen()) * (isCalling ? 1.25 : 1.5), Math.max(1, this.room()));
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
    const before = this.current, hadExtras = this.extras;
    this.decide(usual);
    const hasChanged = this.current !== before || this.extras !== hadExtras;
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
      const good = this.isCalling ? this.withRoom(trial.from) : trial.from;
      this.take(good);
      this.ceiling = rank(good);
      this.ceilingFor = (this.isCalling ? 120 : 40) * 2 ** Math.min(4, this.refusals++); // try again, but ever more rarely
      return;
    }
    if (this.isCalling && this.wanted > this.best + 0.01) {
      // It was only to see whether there is room above the best, and there is
      this.take({ size: this.best, extras: this.extras });
      this.ceiling = rank({ size: this.best, extras: this.extras });
      this.ceilingFor = 120;
      return;
    }
    if (trial && !trial.isMore && usual > trial.before * 0.92) {
      this.take(trial.from);
      this.pace = usual;
      return;
    }
    const isAtPace = usual < this.pace * 1.15;
    if (usual > (this.isCalling ? CALL_SLOW_S : SLOW_S) && !isAtPace) this.tryOut(this.lower({ size: this.current, extras: this.extras }, STEP), usual, false);
    else if (usual < (this.isCalling ? CALL_SMOOTH_S : SMOOTH_S) || isAtPace) this.tryOut(this.higher(), usual, true);
  }

  // The steps from the least to the most: coarser than the screen, as fine as the screen, with the
  // extra effects, and finer than the screen
  private lower({ size, extras }: Level, step: number): Level {
    const { plain } = this;
    if (extras && size <= plain + 0.02) return { size, extras: false };
    return { size: Math.max(extras ? plain : this.least, size / step), extras };
  }

  /** This just fits, so for a call it is one step too much. But never blurred only for that. */
  private withRoom(level: Level): Level {
    const { size, extras } = this.lower(level, CALL_ROOM);
    return { size: Math.max(size, Math.min(level.size, Math.max(1, this.plain * 0.8))), extras };
  }

  private higher(): Level {
    const { current: size, extras, plain, best } = this;
    const step = this.isCalling ? CALL_ROOM : STEP;
    if (this.hasExtras && !extras) return size < plain - 0.02 ? { size: Math.min(plain, size * step), extras } : { size, extras: true };
    if (this.isCalling && size > best - 0.02) return { size: best * CALL_ROOM, extras };
    return { size: Math.min(best, size * step), extras };
  }

  private take({ size, extras }: Level) {
    this.wanted = size;
    this.extras = extras;
  }

  private tryOut(next: Level, before: number, isMore: boolean) {
    if ((Math.abs(next.size - this.current) < 0.02 && next.extras === this.extras) || rank(next) > this.ceiling + 0.01) return;
    this.trial = { from: { size: this.current, extras: this.extras }, before, isMore };
    this.take(next);
  }
}
