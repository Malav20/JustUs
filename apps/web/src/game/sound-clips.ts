// The game's sounds during a call on an iPhone or iPad.
//
// As long as a page runs Web Audio, Safari cuts all sound of the page into tiny pieces, which makes a
// call crackle. And Web Audio goes past the part that takes the echo out of the microphone. So during
// a call, short sounds are drawn ahead into small recordings, and played like any other recording.

const HZ = 32000;
const PLAYERS = 5; // so many at once
const MOST_KEPT = 60;

/** Something long may return a function that is called again and again, to hand on what comes next. */
export type Draw = (context: BaseAudioContext, out: AudioNode) => void | (() => void);
export const PORTION_S = 1;

/** Safari's engine: also every other browser on an iPhone or iPad. */
export function isSafariEngine(agent = navigator.userAgent): boolean {
  return /AppleWebKit\//.test(agent) && !/Chrom(e|ium)\/|Android/.test(agent);
}

/** One channel as a WAV file. */
export function toWav(samples: Float32Array, hz: number): ArrayBuffer {
  const file = new ArrayBuffer(44 + samples.length * 2), view = new DataView(file);
  const write = (at: number, text: string) => [...text].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // plain samples
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, hz, true);
  view.setUint32(28, hz * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return file;
}

export class Clips {
  private readonly kept = new Map<string, Promise<string>>();
  private players: HTMLAudioElement[] = [];
  private next = 0;

  /** From a tap: from then on these may play whenever they want. */
  unlock() {
    if (this.players.length) return;
    const nothing = URL.createObjectURL(new Blob([toWav(new Float32Array(64), HZ)], { type: "audio/wav" }));
    this.players = Array.from({ length: PLAYERS }, () => {
      const player = new Audio(nothing);
      player.play().catch(() => {});
      return player;
    });
  }

  /** key names a sound that is always the same: it is drawn only once. */
  async play(key: string, seconds: number, draw: Draw): Promise<HTMLAudioElement | null> {
    if (!this.players.length) return null;
    try {
      let clip = this.kept.get(key);
      if (!clip) {
        clip = this.render(seconds, draw);
        this.kept.set(key, clip);
        clip.catch(() => this.kept.delete(key));
        if (this.kept.size > MOST_KEPT) this.forget(this.kept.keys().next().value!);
      }
      const address = await clip;
      if (!this.players.length) return null; // left meanwhile
      const player = this.players.find((one) => one.ended || one.paused) ?? this.players[this.next++ % PLAYERS];
      player.src = address;
      await player.play();
      return player;
    } catch {
      return null; // one sound less
    }
  }

  private async render(seconds: number, draw: Draw): Promise<string> {
    const context = new OfflineAudioContext(1, Math.ceil(seconds * HZ), HZ);
    const goOn = draw(context, context.destination);
    // All notes of a song at once would keep a phone busy for minutes
    if (goOn) for (let at = PORTION_S; at < seconds; at += PORTION_S) context.suspend(at).then(() => {
      goOn();
      return context.resume();
    }).catch(() => {});
    const samples = (await context.startRendering()).getChannelData(0);
    return URL.createObjectURL(new Blob([toWav(samples, HZ)], { type: "audio/wav" }));
  }

  private forget(key: string) {
    this.kept.get(key)?.then(URL.revokeObjectURL, () => {});
    this.kept.delete(key);
  }

  dispose() {
    this.players.forEach((player) => player.pause());
    this.players = [];
    [...this.kept.keys()].forEach((key) => this.forget(key));
  }
}
