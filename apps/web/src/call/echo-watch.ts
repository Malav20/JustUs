// Notices when somebody's device sends my own voice back to me: what I say comes out of their
// loudspeaker, and into their microphone. Then their loudness follows mine, always as much later.

/** How often loudness is measured. */
export const TICK_MS = 100;

/** How long to listen, how much of that I have to talk, and how alike it has to be, so often in a row. */
interface Look { window: number; said: number; alike: number; detail: number; looks: number }
const CAREFUL: Look = { window: 70, said: 28, alike: 0.67, detail: 0.57, looks: 4 };
/** Most echoes are plain to hear: those needn't go on for ten seconds, but only for six. */
const QUICK: Look = { window: 40, said: 22, alike: 0.84, detail: 0.78, looks: 2 };
const LAGS = [1, 14]; // the way there and back takes 0.1 to 1.4 s
const SILENCE_DB = -60;
const LOUD_DB = -42;

const loudness = (level: number) => (level > 0 ? Math.max(SILENCE_DB, 20 * Math.log10(level)) : SILENCE_DB);
const average = (all: number[]) => all.reduce((sum, value) => sum + value, 0) / all.length;

/** How alike two curves are, from -1 to 1. */
function alike(a: number[], b: number[]): number {
  const meanA = average(a), meanB = average(b);
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] - meanA, y = b[i] - meanB;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  // Something that hardly changes says nothing
  return aa < a.length * 9 || bb < b.length * 9 ? 0 : ab / Math.sqrt(aa * bb);
}

/** The ups and downs of single syllables. Taking turns in a talk looks alike without them. */
const details = (all: number[]) => all.map((value, i) => value - average(all.slice(Math.max(0, i - 3), i + 4)));

export class EchoWatch {
  private mine: number[] = [];
  private theirs: number[] = [];
  private readonly last = new Map<Look, { lag: number; looks: number }>();
  /** Whether I hear myself, or null while I haven't said enough to tell. */
  isEcho: boolean | null = null;

  /** Loudness from 0 to 1, once per tick. */
  add(mine: number, theirs: number) {
    this.mine.push(loudness(mine));
    this.theirs.push(loudness(theirs));
    if (this.mine.length > CAREFUL.window + LAGS[1]) {
      this.mine.shift();
      this.theirs.shift();
    }
  }

  /** After a gap in the measurements. */
  reset() {
    this.mine = [];
    this.theirs = [];
    this.last.clear();
    this.isEcho = null;
  }

  /** Call it about twice a second. Only the careful look can tell that there is no echo. */
  check(): boolean | null {
    const isPlain = this.look(QUICK), isEcho = this.look(CAREFUL);
    return (this.isEcho = isPlain || isEcho);
  }

  private look(how: Look): boolean | null {
    const long = how.window + LAGS[1], mine = this.mine.slice(-long), theirs = this.theirs.slice(-long);
    if (mine.length < long) return null;
    const said = mine.slice(0, how.window);
    // Only around my own words: what they say while I am silent is no echo
    const isTalking = said.map((_, i) => said.slice(Math.max(0, i - 2), i + 3).some((db) => db > LOUD_DB));
    const whileTalking = (all: number[]) => all.filter((_, i) => isTalking[i]);
    if (whileTalking(said).length < how.said) { // nothing to go by
      this.last.delete(how);
      return null;
    }
    let best = 0, lag = 0;
    for (let i = LAGS[0]; i <= LAGS[1]; i++) {
      const score = alike(whileTalking(said), whileTalking(theirs.slice(i, i + how.window)));
      if (score > best) [best, lag] = [score, i];
    }
    const isAlike = best > how.alike && alike(whileTalking(details(said)), whileTalking(details(theirs.slice(lag, lag + how.window)))) > how.detail;
    const last = this.last.get(how), looks = !isAlike ? 0 : last && Math.abs(lag - last.lag) <= 1 ? last.looks + 1 : 1;
    this.last.set(how, { lag, looks });
    return isAlike ? looks >= how.looks || null : false;
  }
}
