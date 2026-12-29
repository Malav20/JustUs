// Notices when somebody's picture has frozen, and says what to try next. It starts with what is
// quick and can't be seen, and only ends with a new connection.

/** Numbers that only grow while everything is fine. */
export interface Look {
  /** Seconds. */
  now: number;
  /** Pictures that the screen has shown, that were unpacked, and bytes that have arrived. */
  shown: number;
  decoded: number;
  bytes: number;
}

/**
 * play: start the video again, which iPads stop whenever the sound changes. If it isn't stopped, renew it.
 * renew: hand it the picture anew. again: ask the server for it again.
 * ask: let the other device start its camera again. rejoin: come back with a new connection.
 */
export type Cure = "play" | "renew" | "again" | "ask" | "rejoin";

const FROZEN_S = 2.6;
const HEALTHY_S = 8; // after that a cure has worked
const WAITS_S = [2.2, 3, 4, 5, 7, 10, 15, 30];

const NOT_SHOWN: Cure[] = ["play", "renew", "again", "renew", "ask", "rejoin"];
const NOT_UNPACKED: Cure[] = ["again", "ask", "again", "rejoin"];
const NOT_ARRIVING: Cure[] = ["ask", "again", "ask", "rejoin"];

export class PictureWatch {
  private last: Look | null = null;
  private shownAt = 0;
  private decodedAt = 0;
  private bytesAt = 0;
  private tries = 0;
  private triedAt = -Infinity;

  /** Whether somebody has to wait for the picture right now. */
  get isFrozen(): boolean {
    return this.tries > 0;
  }

  /** Whether the line brings something, even if it can't be seen. */
  get isArriving(): boolean {
    return this.last !== null && this.last.now - this.bytesAt < FROZEN_S;
  }

  /** After a break, such as a hidden page or a camera that was off. */
  reset() {
    this.last = null;
    this.tries = 0;
    this.triedAt = -Infinity;
  }

  /** Call it about once a second. */
  check(look: Look): Cure | null {
    const { last } = this;
    this.last = look;
    const { now } = look;
    if (!last) {
      this.shownAt = this.decodedAt = this.bytesAt = now;
      return null;
    }
    // A new connection counts from the start again, so every change is a sign of life
    if (look.shown !== last.shown) this.shownAt = now;
    if (look.decoded !== last.decoded) this.decodedAt = now;
    if (look.bytes !== last.bytes) this.bytesAt = now;
    if (now - this.shownAt < FROZEN_S) {
      if (now - this.triedAt > HEALTHY_S) this.tries = 0;
      return null;
    }
    if (now - this.triedAt < WAITS_S[Math.min(this.tries, WAITS_S.length) - 1]) return null;
    const cures = now - this.decodedAt < FROZEN_S ? NOT_SHOWN : now - this.bytesAt < FROZEN_S ? NOT_UNPACKED : NOT_ARRIVING;
    const cure = cures[Math.min(this.tries, cures.length - 1)];
    this.tries++;
    this.triedAt = now;
    return cure;
  }
}
