// The voice of an engine, worked out live: six cylinders fire one after the other into two exhausts,
// whose pipes and silencers ring. Runs in the browser's audio thread (src/drive/sound/engine-sound.ts).

const VOICES = {
  // Boxer with short pipes: hoarse and even, howls at the top
  "flat-six": { pipes: [0.0088, 0.0097], ring: 0.62, uneven: [1, 0.78, 1.14, 0.9, 1.05, 0.82], tones: [[95, 1.1, 1.0], [205, 1.6, 0.95], [430, 2.0, 0.75], [880, 2.2, 0.6], [1750, 1.6, 0.3]], rasp: 0.5, breath: 0.9, hum: 0.16, low: 0.0034 },
  // Straight six with long pipes: smoother below, metallic above
  "straight-six": { pipes: [0.0171, 0.0179], ring: 0.7, uneven: [1, 0.94, 0.88, 1.08, 0.92, 1.04], tones: [[78, 1.2, 1.1], [160, 1.8, 1.0], [330, 2.4, 0.6], [1180, 3.2, 0.62], [2350, 2.4, 0.34]], rasp: 0.85, breath: 0.6, hum: 0.07, low: 0.0042 },
};

/** A filter that lets one tone through. */
class Tone {
  constructor(hz, sharp, gain) {
    const w = (2 * Math.PI * hz) / sampleRate, alpha = Math.sin(w) / (2 * sharp), a0 = 1 + alpha;
    this.b = (alpha / a0) * gain;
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

class EngineVoice extends AudioWorkletProcessor {
  constructor({ processorOptions: { voice } }) {
    super();
    this.voice = VOICES[voice] ?? VOICES["flat-six"];
    const { pipes, tones } = this.voice;
    this.turn = 0;
    this.wanted = { rpm: 800, gas: 0, boost: 0, redline: 7200 };
    this.now = { rpm: 800, gas: 0, boost: 0 };
    this.port.onmessage = ({ data }) => {
      if (data === "stop") this.isOver = true;
      else Object.assign(this.wanted, data);
    };
    // The pressure of each cylinder in its pipe: rises at once and falls off
    this.press = new Float32Array(6);
    this.rise = new Float32Array(6);
    this.next = 0;
    this.bank = new Float32Array(2);
    this.outs = new Float32Array(2);
    this.hiss = 0;
    this.lines = pipes.map((seconds) => ({ line: new Float32Array(Math.ceil(seconds * sampleRate) + 2), at: 0, soft: 0, long: Math.floor(seconds * sampleRate) }));
    this.tones = pipes.map((_, i) => tones.map(([hz, sharp, gain]) => new Tone(hz * (1 + i * 0.03), sharp, gain)));
    this.air = [new Tone(620, 0.8, 1), new Tone(1500, 0.9, 0.7)];
    this.level = this.slow = this.last = 0;
    this.pop = 0;
    this.popTone = new Tone(170, 0.8, 1);
    this.whistle = 0;
    this.cut = 0;
    this.seed = 1;
  }

  roll() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  process(_inputs, [out]) {
    if (this.isOver) return false;
    if (this.wanted.isFar) return true; // nobody could hear it
    const { voice, wanted, now, press, rise, lines, tones } = this, left = out[0], right = out[1] ?? out[0];
    const quick = 1 - Math.exp(-1 / (sampleRate * 0.012)), slowly = 1 - Math.exp(-1 / (sampleRate * 0.05));
    const fall = Math.exp(-1 / (sampleRate * voice.low)), start = 1 - Math.exp(-1 / (sampleRate * 0.00022));
    const { bank, outs } = this;
    for (let i = 0; i < left.length; i++) {
      now.rpm += (wanted.rpm - now.rpm) * quick;
      now.gas += (wanted.gas - now.gas) * slowly;
      now.boost += (wanted.boost - now.boost) * slowly * 0.4;
      const { rpm, gas } = now, high = Math.min(1, rpm / 7000);
      // At the limit the ignition is cut in quick bursts
      if (wanted.gas > 0.5 && rpm > wanted.redline - 60) this.cut = 0.028 * sampleRate;
      const isCut = this.cut > 0 && (this.cut-- | 0) % Math.floor(0.028 * sampleRate) > 0.009 * sampleRate;

      this.turn += (rpm / 120) * 6 / sampleRate;
      if (this.turn >= 1) {
        this.turn -= 1;
        this.next = (this.next + 1) % 6;
        const strength = (0.36 + 0.64 * gas) * (0.7 + 0.5 * high) * (isCut ? 0.12 : 1);
        rise[this.next] = voice.uneven[this.next] * strength * (0.93 + 0.14 * this.roll());
        // Unburnt fuel burns in the pipe when the foot leaves the gas
        if (gas < 0.12 && rpm > 3600 && this.roll() < 0.05 * high) this.pop = 0.6 + this.roll();
      }
      bank[0] = bank[1] = 0;
      for (let k = 0; k < 6; k++) {
        press[k] += (rise[k] - press[k]) * start;
        rise[k] *= fall;
        bank[k & 1] += press[k];
      }
      const noise = this.roll() * 2 - 1;
      this.hiss += (noise - this.hiss) * 0.16; // duller, as gas in a pipe is
      for (let b = 0; b < 2; b++) {
        const pipe = lines[b], back = pipe.line[pipe.at];
        // The wave runs to the end of the pipe, turns round and comes back softer
        pipe.soft += (back - pipe.soft) * 0.42;
        const wave = bank[b] * (1 + this.hiss * 0.34 * (0.3 + gas)) - pipe.soft * voice.ring;
        pipe.line[pipe.at] = wave;
        pipe.at = (pipe.at + 1) % pipe.long;
        let sum = wave * 0.16;
        for (const tone of tones[b]) sum += tone.next(wave);
        // Loud gas rasps
        const drive = 1.2 + voice.rasp * 3.4 * gas * (0.35 + high);
        outs[b] = Math.tanh(sum * drive) / (0.5 + drive * 0.3);
      }
      // Air rushing in, in the rhythm of the cylinders
      const puff = 0.45 + 0.55 * Math.sin(this.turn * 2 * Math.PI);
      const breath = (this.air[0].next(noise) + this.air[1].next(noise)) * voice.breath * (0.02 + 0.2 * gas) * (0.15 + high) * puff;
      this.whistle += (2 * Math.PI * (2600 + 5200 * now.boost)) / sampleRate;
      if (this.whistle > 6.2832) this.whistle -= 6.2832;
      const turbo = (Math.sin(this.whistle) + noise * 0.5) * 0.012 * now.boost * now.boost;
      const hum = Math.sin((this.next + this.turn) / 6 * 2 * Math.PI * 9) * voice.hum * 0.12 * high;
      this.pop *= 0.9965;
      const bang = this.pop > 0.01 ? this.popTone.next(noise * this.pop * 5) : 0;
      const middle = breath + turbo + hum + bang;
      const l = outs[0] * 0.72 + outs[1] * 0.4 + middle, r = outs[1] * 0.72 + outs[0] * 0.4 + middle;
      // No standing pressure on the speakers
      this.slow += ((l + r) / 2 - this.slow) * 0.0015;
      left[i] = (l - this.slow) * 0.5;
      right[i] = (r - this.slow) * 0.5;
    }
    return true;
  }
}

registerProcessor("engine-voice", EngineVoice);
