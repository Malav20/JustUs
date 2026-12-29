// Notices when somebody's device sends my own voice back to me: what I say comes out of their
// loudspeaker, and into their microphone. Then their loudness follows mine, always as much later.

/** How often loudness is measured. */
export const TICK_MS = 100;

const WINDOW = 70; // 7 s
const LAGS = [1, 14]; // the way there and back takes 0.1 to 1.4 s
const SILENCE_DB = -60;
const LOUD_DB = -42;
const LEAST_SAID = 28; // measurements while I talk, or there is nothing to go by
const ALIKE = 0.67;
const ALIKE_IN_DETAIL = 0.57;
const LOOKS = 4; // so often in a row, with the same delay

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
  private lag = 0;
  private looks = 0;
  /** Whether I hear myself, or null while I haven't said enough to tell. */
  isEcho: boolean | null = null;

  /** Loudness from 0 to 1, once per tick. */
  add(mine: number, theirs: number) {
    this.mine.push(loudness(mine));
    this.theirs.push(loudness(theirs));
    if (this.mine.length > WINDOW + LAGS[1]) {
      this.mine.shift();
      this.theirs.shift();
    }
  }

  /** After a gap in the measurements. */
  reset() {
    this.mine = [];
    this.theirs = [];
    this.looks = 0;
    this.isEcho = null;
  }

  /** Call it about twice a second. */
  check(): boolean | null {
    const { mine, theirs } = this;
    if (mine.length < WINDOW + LAGS[1]) return (this.isEcho = null);
    const said = mine.slice(0, WINDOW);
    // Only around my own words: what they say while I am silent is no echo
    const isTalking = said.map((_, i) => said.slice(Math.max(0, i - 2), i + 3).some((db) => db > LOUD_DB));
    const whileTalking = (all: number[]) => all.filter((_, i) => isTalking[i]);
    if (whileTalking(said).length < LEAST_SAID) {
      this.looks = 0;
      return (this.isEcho = null);
    }
    let best = 0, lag = 0;
    for (let i = LAGS[0]; i <= LAGS[1]; i++) {
      const score = alike(whileTalking(said), whileTalking(theirs.slice(i, i + WINDOW)));
      if (score > best) [best, lag] = [score, i];
    }
    const isAlike = best > ALIKE && alike(whileTalking(details(said)), whileTalking(details(theirs.slice(lag, lag + WINDOW)))) > ALIKE_IN_DETAIL;
    this.looks = isAlike ? (Math.abs(lag - this.lag) <= 1 ? this.looks + 1 : 1) : 0;
    this.lag = lag;
    return (this.isEcho = isAlike ? this.looks >= LOOKS || null : false);
  }
}
