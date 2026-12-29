// Ends an echo by itself. When somebody's device sends my own voice back, that person is quieter while
// I talk, at once, and their device is asked to take its microphone anew: until now they had to load
// the page again for that. See echo-watch.ts for how it is noticed.

import { EchoWatch, TICK_MS } from "./echo-watch.ts";
import { inTime } from "./patience.ts";

export interface EchoHost {
  mine(): RTCRtpSender | undefined;
  others(): [id: string, receiver: RTCRtpReceiver][];
  duck(id: string, isDucked: boolean): void;
  /** The volume that is part of what the browser measures. */
  volume(id: string): number;
  /** Asks a device to do something about it. */
  ask(id: string): void;
}

interface Meter { energy: number; seconds: number }
interface Ear { watch: EchoWatch; meter: Meter | null; volume: number; level: number; isEcho: boolean; goodSince: number; askedAt: number; asks: number }

const LOUD = 0.006;
const TAIL_MS = 1300; // so long after my last word its echo may still come
const ASK_EVERY_MS = 25000; // the microphone needs a moment, and then has to be listened to
const MOST_ASKS = 4;
const GOOD_MS = 6000;

/** The browser adds up the energy of every sound: the difference is how loud it was in between. */
async function read(from: RTCRtpSender | RTCRtpReceiver, type: string): Promise<Meter | null> {
  const stats = await inTime(from.getStats(), 1);
  let meter: Meter | null = null;
  stats?.forEach((entry) => {
    if (entry.type === type && typeof entry.totalAudioEnergy === "number") meter = { energy: entry.totalAudioEnergy, seconds: entry.totalSamplesDuration };
  });
  return meter;
}

function levelSince(last: Meter, now: Meter): number {
  const seconds = now.seconds - last.seconds;
  return seconds > 0 ? Math.sqrt(Math.max(0, now.energy - last.energy) / seconds) : 0;
}

export class EchoGuard {
  private readonly host: EchoHost;
  private readonly ears = new Map<string, Ear>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private mine: { sender: RTCRtpSender; meter: Meter } | null = null;
  private isMeasuring = false;
  private ticks = 0;
  private at = 0;
  private saidAt = -Infinity;

  constructor(host: EchoHost) {
    this.host = host;
  }

  start() {
    this.timer ??= setInterval(() => this.tick(), TICK_MS);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.ears.clear();
    this.mine = null;
  }

  /** Whether I hear myself through this person right now. */
  hears(id: string): boolean {
    return this.ears.get(id)?.isEcho ?? false;
  }

  private async tick() {
    if (this.isMeasuring) return;
    const { host } = this;
    const sender = host.mine(), others = host.others();
    if (!sender || !others.length) {
      this.mine = null;
      this.ears.forEach((ear, id) => { if (ear.isEcho) host.duck(id, false); ear.watch.reset(); });
      return;
    }
    this.isMeasuring = true;
    try {
      const [mine, ...theirs] = await Promise.all([read(sender, "media-source"), ...others.map(([, receiver]) => read(receiver, "inbound-rtp"))]);
      const now = performance.now(), hasGap = now - this.at > 3 * TICK_MS;
      this.at = now;
      const last = this.mine?.sender === sender ? this.mine.meter : null;
      this.mine = mine && { sender, meter: mine };
      const level = mine && last ? levelSince(last, mine) : null;
      if (level !== null && level > LOUD) this.saidAt = now;
      this.ticks++;
      others.forEach(([id], i) => this.listen(id, level, theirs[i], hasGap, now));
      for (const id of this.ears.keys()) if (!others.some(([other]) => other === id)) this.ears.delete(id);
    } finally {
      this.isMeasuring = false;
    }
  }

  private listen(id: string, mine: number | null, meter: Meter | null, hasGap: boolean, now: number) {
    let ear = this.ears.get(id);
    if (!ear) this.ears.set(id, (ear = { watch: new EchoWatch(), meter: null, volume: 1, level: 0, isEcho: false, goodSince: 0, askedAt: -Infinity, asks: 0 }));
    const last = ear.meter;
    ear.meter = meter;
    const volume = this.host.volume(id), hasTurned = volume !== ear.volume;
    ear.volume = volume;
    if (mine === null || !meter || !last || hasGap || volume < 0.0005) return ear.watch.reset();
    // While the volume changes, there is no telling what was measured
    if (!hasTurned) ear.level = levelSince(last, meter) / volume;
    ear.watch.add(mine, ear.level);
    if (this.ticks % 5 === 0) this.judge(id, ear, now);
    if (ear.isEcho) this.host.duck(id, now - this.saidAt < TAIL_MS);
  }

  private judge(id: string, ear: Ear, now: number) {
    const isEcho = ear.watch.check();
    if (isEcho) {
      ear.goodSince = 0;
      if (!ear.isEcho) console.warn("[JustUS] Echo: my own voice comes back");
      ear.isEcho = true;
      if (now - ear.askedAt > ASK_EVERY_MS && ear.asks < MOST_ASKS) {
        ear.askedAt = now;
        ear.asks++;
        this.host.ask(id);
      }
    } else if (isEcho === false && ear.isEcho) {
      ear.goodSince ||= now;
      if (now - ear.goodSince < GOOD_MS) return;
      ear.isEcho = false;
      ear.asks = 0;
      this.host.duck(id, false);
    } else if (isEcho === false && now - ear.askedAt > 4 * ASK_EVERY_MS) ear.asks = 0;
  }
}
