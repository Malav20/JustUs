// The voice of an engine, out of recordings of real cars. Runs in the browser's audio thread
// (src/drive/sound/drive-sound.ts). models/drive/engine-sounds.py makes the recordings.
//
// Each car has two runs through its engine speeds: with the foot on the gas and off it. We know where every
// cycle of the engine (two turns, six firings) begins in them. To hold any speed, short pieces from around
// that speed are played one after the other. Each fades into the next in step with the firing, so that no
// seam is heard, and they follow the engine cycle by cycle, so that the pitch is always exactly right.

const FADE_S = 0.09; // how long one piece takes to fade into the next

/** A filter that lets one tone through. */
class Tone {
  constructor(hz, sharp) {
    const w = (2 * Math.PI * hz) / sampleRate, alpha = Math.sin(w) / (2 * sharp), a0 = 1 + alpha;
    this.b = alpha / a0;
    this.a1 = (-2 * Math.cos(w)) / a0;
    this.a2 = (1 - alpha) / a0;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }
  next(x) {
    const y = this.b * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** One run. sound: the samples, marks: at which of them each cycle begins, rpm: the engine speed there. */
class Run {
  constructor({ sound, marks, rpm }) {
    Object.assign(this, { sound, marks, rpm, last: marks.length - 1, rises: rpm[rpm.length - 1] > rpm[0] });
  }
  /** The first cycle that is at least this far along. */
  find(rpm) {
    let low = 0, high = this.last;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.rises ? this.rpm[middle] < rpm : this.rpm[middle] > rpm) low = middle + 1;
      else high = middle;
    }
    return low;
  }
  /** The sound at a place counted in cycles. */
  read(cycle) {
    const c = Math.max(0, Math.min(this.last - 0.001, cycle)), k = c | 0, from = this.marks[k];
    const at = from + (c - k) * (this.marks[k + 1] - from), i = Math.max(1, Math.min(this.sound.length - 3, at | 0)), f = at - i;
    const { sound } = this, a = sound[i - 1], b = sound[i], d = sound[i + 1], e = sound[i + 2];
    return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
  }
}

/** Pieces of a run, one fading into the next. */
class Player {
  constructor(run, roll, ahead) {
    Object.assign(this, { run, roll, ahead, long: 0 });
  }
  /** Where the next piece begins, in cycles before or after the engine's own count. */
  pick(turn, rpm) {
    const { run, roll } = this, near = 0.025;
    let from = run.find(rpm * (run.rises ? 1 - near : 1 + near)), to = run.find(rpm * (run.rises ? 1 + near : 1 - near));
    // Always some choice, or the same few cycles would come again and again and hum
    const spare = 8 - (to - from);
    if (spare > 0) { from -= spare >> 1; to += spare - (spare >> 1); }
    const most = Math.max(0, run.last - 2 * this.long - 1);
    const cycle = Math.max(0, Math.min(most, Math.round(from + roll() * (to - from)) - this.long));
    return cycle - Math.floor(turn);
  }
  next(turn, rpm) {
    if (!this.long || turn >= this.from + this.long) {
      const isFirst = !this.long;
      this.long = Math.max(2, Math.round((FADE_S * rpm) / 120));
      this.old = isFirst ? this.pick(turn, rpm) : this.new;
      this.new = this.pick(turn, rpm);
      this.from = turn - (isFirst ? this.ahead * this.long : 0);
    }
    const share = Math.min(1, (turn - this.from) / this.long), fresh = share * share * (3 - 2 * share);
    return this.run.read(turn + this.old) * (1 - fresh) + this.run.read(turn + this.new) * fresh;
  }
}

class EngineVoice extends AudioWorkletProcessor {
  constructor({ processorOptions: { pull, coast } }) {
    super();
    this.seed = 1;
    const roll = () => this.roll();
    // Two of each, half a piece apart: one is always in the middle of a piece while the other changes
    this.players = [new Run(pull), new Run(coast)].map((run) => [new Player(run, roll, 0), new Player(run, roll, 0.5)]);
    this.turn = 0;
    this.wanted = { rpm: 800, gas: 0, boost: 0, redline: 7200, idle: 800 };
    this.now = { rpm: 800, gas: 0, boost: 0 };
    this.port.onmessage = ({ data }) => {
      if (data === "stop") this.isOver = true;
      else Object.assign(this.wanted, data);
    };
    this.cut = 0;
    this.spark = 1;
    this.pop = 0;
    this.popTone = new Tone(170, 0.8);
    this.whistle = 0;
  }

  roll() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  process(_inputs, [out]) {
    if (this.isOver) return false;
    if (this.wanted.isFar) return true; // nobody could hear it
    const { wanted, now, players: [pull, coast] } = this, left = out[0], right = out[1] ?? out[0];
    const quick = 1 - Math.exp(-1 / (sampleRate * 0.012)), slowly = 1 - Math.exp(-1 / (sampleRate * 0.05)), atOnce = 1 - Math.exp(-1 / (sampleRate * 0.0015));
    const burst = Math.floor(0.028 * sampleRate);
    for (let i = 0; i < left.length; i++) {
      now.rpm += (wanted.rpm - now.rpm) * quick;
      now.gas += (wanted.gas - now.gas) * slowly;
      now.boost += (wanted.boost - now.boost) * slowly * 0.4;
      const { rpm, gas } = now, high = Math.max(0, Math.min(1, (rpm - wanted.idle) / (wanted.redline - wanted.idle)));
      const before = Math.floor(this.turn * 6);
      this.turn += rpm / 120 / sampleRate;

      // At the limit the ignition is cut in quick bursts
      if (this.cut > 0) this.cut--;
      else if (wanted.gas > 0.5 && rpm > wanted.redline - 60) this.cut = burst;
      this.spark += ((this.cut > burst * 0.5 ? 0.3 : 1) - this.spark) * atOnce;

      // More gas, more of the one run and less of the other. Off the gas an engine gets quieter, but not at idle
      const share = Math.min(1, gas * 1.6), on = Math.sin((share * Math.PI) / 2) * (0.72 + 0.28 * gas) * this.spark, off = Math.cos((share * Math.PI) / 2) * (1 - 0.45 * Math.min(1, high * 3));
      let l = 0, r = 0;
      if (on > 0.001) {
        const a = pull[0].next(this.turn, rpm), b = pull[1].next(this.turn, rpm);
        l += (a * 0.64 + b * 0.36) * on;
        r += (b * 0.64 + a * 0.36) * on;
      }
      if (off > 0.001) {
        const a = coast[0].next(this.turn, rpm), b = coast[1].next(this.turn, rpm);
        l += (a * 0.64 + b * 0.36) * off;
        r += (b * 0.64 + a * 0.36) * off;
      }

      // What the recorded cars didn't have: turbos, and unburnt fuel that burns in the pipe off the gas
      const noise = this.roll() * 2 - 1;
      this.whistle += (2 * Math.PI * (2600 + 5200 * now.boost)) / sampleRate;
      if (this.whistle > 6.2832) this.whistle -= 6.2832;
      const turbo = (Math.sin(this.whistle) + noise * 0.5) * 0.006 * now.boost * now.boost;
      if (gas < 0.12 && rpm > 3600 && Math.floor(this.turn * 6) > before && this.roll() < 0.04 * high) this.pop = 0.5 + this.roll();
      this.pop *= 0.9965;
      const bang = this.pop > 0.01 ? this.popTone.next(noise * this.pop * 1.6) : 0;
      left[i] = l + turbo + bang;
      right[i] = r + turbo + bang;
    }
    return true;
  }
}

registerProcessor("engine-voice", EngineVoice);
