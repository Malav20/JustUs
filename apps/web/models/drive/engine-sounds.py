"""Makes the engine sounds in public/drive/sound from three recordings of real cars.

    python -P engine-sounds.py <folder with the recordings> <folder to write to>

The recordings (Freesound, not in the repository; see README.md for who made them):
    148780 a Porsche 911 Carrera S, 415276 a BMW M3, 335345 a BMW M4 at idle

Every car gets two runs through its engine speeds: "pull" (foot on the gas) and "coast" (foot off it). A run is
put together from the best stretches of a recording. The engine is followed turn by turn, so that stretches
join in step, and the game knows at which sample every cycle (two turns, six firings) begins: marks.json.
public/drive/engine-voice.js plays them. Needs ffmpeg, numpy, scipy and soundfile.
"""
import glob
import hashlib
import json
import os
import subprocess
import sys

import numpy as np
import soundfile as sf
from scipy.fft import next_fast_len
from scipy.signal import fftconvolve, resample_poly

RATE = 48000  # while working
OUT = 32000  # in the game
# How strongly each multiple of the engine speed counts when looking for it. Six cylinders fire 3 times a turn.
ORDERS = ((0.5, 0.3), (1, 0.3), (1.5, 0.8), (2, 0.2), (2.5, 0.3), (3, 1), (4.5, 0.7), (6, 0.7), (7.5, 0.4), (9, 0.4), (12, 0.2))
IDLE = 750


def smooth(values, wide):
    """Rounds off a line of values with a bell curve. The ends count on for ever."""
    values = np.asarray(values, float)
    edge = int(4 * wide) + 1
    long = np.pad(values, edge, mode="edge")
    size = next_fast_len(len(long), real=True)
    bell = np.exp(-2 * (np.pi * np.fft.rfftfreq(size) * wide) ** 2)
    return np.fft.irfft(np.fft.rfft(long, size) * bell, size)[edge:edge + len(values)]


def load(folder, number):
    path = glob.glob(os.path.join(folder, f"{number}__*"))[0]
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


class Stretch:
    """A piece of a recording in which the engine speed is known: guide is a rough [(second, rpm), ...]."""

    def __init__(self, sound, guide, search=0.1):
        t0, t1, hop = guide[0][0], guide[-1][0], 0.01
        t = np.arange(t0, t1 + 1e-9, hop)
        rough = np.interp(t, [a for a, _ in guide], [b for _, b in guide])
        off = np.exp(np.linspace(-search, search, 121))
        score = np.zeros((len(t), 121))
        for i, at in enumerate(t):
            n = int(min(0.6, max(0.12, 480 / rough[i])) * RATE)
            a = max(0, min(len(sound) - n, int(at * RATE) - n // 2))
            size = 1 << 16
            tones = np.abs(np.fft.rfft(sound[a:a + n] * np.hanning(n), size))
            tones /= np.sqrt((tones[: 1500 * size // RATE] ** 2).mean()) + 1e-12
            for order, weight in ORDERS:
                score[i] += weight * np.log1p(np.interp(off * rough[i] / 60 * order * size / RATE, np.arange(len(tones)), tones))
        # The smoothest way through the best matches
        k = np.arange(121)
        jump = 0.02 * (k[:, None] - k[None]) ** 2
        best, back = score[0].copy(), np.zeros(score.shape, int)
        for i in range(1, len(t)):
            ways = best[None] - jump
            back[i] = ways.argmax(1)
            best = ways.max(1) + score[i]
        way = [best.argmax()]
        for i in range(len(t) - 1, 0, -1):
            way.append(back[i][way[-1]])
        rpm = smooth(rough * off[np.array(way[::-1])], 4)

        # Then in step with the firing itself
        a, n = int(t0 * RATE), int((t1 - t0) * RATE)
        self.sound = sound[a - 2000:a + n + 2000]
        time = np.arange(n) / RATE + t0
        cycles = np.concatenate([[0], np.cumsum(np.interp(time, t, rpm) / 120 / RATE)])[:n]
        turning = sound[a:a + n] * np.exp(-2j * np.pi * 6 * cycles)
        wide = 5 * 120 / rpm.mean() * RATE / 2.5
        slow = smooth(turning.real, wide) + 1j * smooth(turning.imag, wide)
        error = np.unwrap(np.angle(slow)) / (2 * np.pi * 6)
        self.slip = np.ptp(error - np.linspace(error[0], error[-1], n))
        self.cycles = cycles + smooth(error - error[0], RATE * 0.02)
        self.long = self.cycles[-1]
        self.rpm_of = lambda c: np.interp(c, self.cycles[::480], smooth(np.gradient(self.cycles[::480], 480 / RATE), 6) * 120)

    def read(self, cycle):
        """The sound at these places, counted in cycles from its start."""
        at = np.interp(cycle, self.cycles, np.arange(len(self.cycles))) + 2000
        i = at.astype(int)
        f = at - i
        a, b, c, d = (self.sound[i + k] for k in (-1, 0, 1, 2))
        return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))

    def turn(self, first, count, soft=8):
        """One average cycle in 512 steps, to compare two stretches with."""
        steps = np.arange(512) / 512
        mean = sum(self.read(first + k + steps) for k in range(count)) / count
        tones = np.fft.rfft(mean)
        tones[0] = 0
        tones[soft * 6:] = 0
        return np.fft.irfft(tones)


BANDS = np.geomspace(40, 14000, 40)


def spectrum(sound):
    """How loud it is around each of the BANDS, in dB."""
    n = 8192
    power = np.mean([np.abs(np.fft.rfft(sound[a:a + n] * np.hanning(n))) ** 2 for a in range(0, len(sound) - n + 1, n // 2)], 0)
    hz = np.arange(len(power)) * RATE / n
    return np.array([10 * np.log10(power[(hz > b / 1.19) & (hz < b * 1.19)].mean() + 1e-12) for b in BANDS])


def shape(sound, change):
    """The sound with each of the BANDS louder by so many dB."""
    n = 4096
    gain = 10 ** (np.interp(np.log(np.maximum(1, np.arange(n // 2 + 1) * RATE / n)), np.log(BANDS), change) / 20)
    ring = np.roll(np.fft.irfft(gain), n // 2) * np.hanning(n)
    return fftconvolve(sound, ring, "same")


def low_end(stretch, seconds=9.0):
    """An engine speed that was never recorded: the tone of a recorded stretch, rung by slower firings."""
    rng = np.random.default_rng(911)
    n = int(seconds * RATE)
    share = np.linspace(0, 1, n)
    rpm = IDLE * 0.97 + 60 * np.minimum(1, share / 0.3) + (2560 - IDLE * 0.97 - 60) * np.maximum(0, (share - 0.3) / 0.7) ** 1.3
    cycles = np.cumsum(rpm / 120 / RATE)
    # Its tone without its pitch: the smooth shape of the spectrum, as a ring that begins at once
    size, body = 16384, stretch.sound[2000:-2000]
    power = np.mean([np.abs(np.fft.rfft(body[a:a + size] * np.hanning(size))) ** 2 for a in range(0, len(body) - size, size // 4)], 0)
    hz = np.arange(len(power)) * RATE / size
    even = np.array([power[(hz >= f * 0.8 - 45) & (hz <= f * 1.25 + 45)].mean() for f in hz[1:1200]])
    level = np.log(np.concatenate([[even[0]], even, smooth(power, 60)[1200:]])) / 2
    cepstrum = np.fft.irfft(level)
    cepstrum[1:size // 2] *= 2
    cepstrum[size // 2 + 1:] = 0
    ring = np.fft.irfft(np.exp(np.fft.rfft(cepstrum)))[:6000] * np.linspace(1, 0, 6000) ** 2
    # The six cylinders are never quite alike, and each firing is a little different
    alike = np.array([1, 0.82, 1.12, 0.9, 1.06, 0.84])
    fires = np.zeros(n)
    firing = np.floor(cycles * 6)
    for k, at in enumerate(np.flatnonzero(np.diff(firing) > 0)):
        fires[min(n - 1, max(0, at + int(rng.normal(0, 10))))] = alike[k % 6] * rng.normal(1, 0.07)
    after = (cycles * 6) % 1
    gas = rng.normal(0, 1, n) * np.exp(-after * 3) * 0.016
    sound = fftconvolve(fires + gas, ring)[:n]
    # A slow engine is duller
    dull = smooth(sound, RATE / 2 / np.pi / 650)
    blend = np.clip((rpm - 900) / 1500, 0, 1)
    sound = dull * (1 - blend) + sound * blend
    made = object.__new__(Stretch)
    made.sound = np.pad(sound, 2000)
    made.cycles, made.long, made.slip = cycles - cycles[0], cycles[-1] - cycles[0], 0
    made.rpm_of = lambda c: np.interp(c, made.cycles, rpm)
    return made


def loudness(rpm):
    """How loud a run should be, in dB: an idling engine is quiet, one at the limit is not."""
    return np.interp(rpm, [IDLE, 1800, 3500, 5500, 7300], [-29, -23.5, -19.5, -17, -15.5])


def heard(sound):
    """The sound as ears weigh it: low tones count less, though half as much less as in the dB(A) rule, which is for quiet sounds."""
    n = next_fast_len(len(sound), real=True)
    f = np.maximum(1, np.fft.rfftfreq(n, 1 / RATE)) ** 2
    weight = 12194 ** 2 * f ** 2 / ((f + 20.6 ** 2) * np.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12194 ** 2)) * 1.26
    return np.fft.irfft(np.fft.rfft(sound, n) * np.sqrt(np.sqrt(weight)), n)[:len(sound)]


def join(stretches, overlap=16, rises=True, change=None):
    """One run out of several stretches. Returns the sound, where its cycles begin, and their speeds."""
    # In which cycle of the run each stretch begins, and by how much it is turned to be in step with the last
    starts, turns, blends = [0.0], [0.0], []
    for a, b in zip(stretches, stretches[1:]):
        both = min(overlap, int(min(a.long, b.long) * 0.45))
        blends.append(both)
        end = a.long - turns[-1] - 1
        steps = min(6, both)
        old = np.fft.rfft(a.turn(a.long - steps - 1.5 - ((a.long - turns[-1] - 1.5) % 1), steps))
        new = np.fft.rfft(b.turn(0, steps))
        match = np.fft.irfft(old * np.conj(new))
        turns.append(((-match.argmax() / 512) % 1))
        starts.append(np.floor(starts[-1] + end - both))
    total = int(starts[-1] + stretches[-1].long - turns[-1] - 1)

    fine = np.arange(total * 64 + 1) / 64
    weights = np.zeros((len(stretches), len(fine)))
    speeds = np.zeros(len(fine))
    for i, s in enumerate(stretches):
        w = np.ones(len(fine))
        if i:
            w *= np.clip((fine - starts[i]) / blends[i - 1], 0, 1)
        else:
            w[fine < 0] = 0
        if i < len(stretches) - 1:
            w *= np.clip(1 - (fine - starts[i + 1]) / blends[i], 0, 1)
        weights[i] = w
        speeds += w * np.log(np.maximum(300, s.rpm_of(np.clip(fine - starts[i] + turns[i], 0, s.long))))
    speeds = np.exp(smooth(speeds, 40))
    # Speeds only go one way, so that the game can look them up
    order = np.maximum.accumulate(speeds) if rises else np.minimum.accumulate(speeds)
    speeds = order * (1 + (1 if rises else -1) * fine / total * 0.01)

    seconds = np.concatenate([[0], np.cumsum(120 / ((speeds[1:] + speeds[:-1]) / 2) / 64)])
    n = int(seconds[-1] * RATE)
    cycle = np.interp(np.arange(n) / RATE, seconds, fine)
    run = np.zeros(n)
    for i, s in enumerate(stretches):
        w = np.interp(cycle, fine, weights[i])
        used = w > 0
        run[used] += np.sin(w[used] * np.pi / 2) ** 1.3 * s.read(np.clip(cycle[used] - starts[i] + turns[i], 0, s.long - 1e-6)) * s.level
    if change is not None:
        most = np.clip((np.interp(cycle, fine, speeds) - 1200) / 1800, 0, 1)  # an idling engine has no gas anyway
        run = run * (1 - most) + shape(run, change) * most
    run -= smooth(run, RATE / 2 / np.pi / 22)  # nothing below what speakers can play

    # The same loudness for both cars at every speed
    power = smooth(heard(run) ** 2, RATE * 0.09)
    run *= 10 ** (loudness(np.interp(cycle, fine, speeds)) / 20) / np.sqrt(power + 1e-12)
    run = np.tanh(run / 0.9) * 0.9
    small = resample_poly(run, OUT // 16000, RATE // 16000)
    marks = np.interp(np.arange(total + 1), fine, seconds) * OUT
    return small, marks, np.interp(np.arange(total + 1), fine, speeds)


def level(stretches):
    for s in stretches:
        s.level = 0.1 / np.sqrt((heard(s.sound) ** 2).mean())
    return stretches


def match(stretch, other, most=9, share=0.7):
    """Makes one stretch sound a little more as if it came from the microphone of the other."""
    change = spectrum(other.sound) - spectrum(stretch.sound)
    change = smooth(change - change[8:32].mean(), 2)
    stretch.sound = shape(stretch.sound, np.clip(change * share, -most, most))


def main():
    raw, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    for old in glob.glob(os.path.join(out, "*.flac")):
        os.remove(old)
    porsche, m3, m4 = (load(raw, number) for number in (148780, 415276, 335345))
    runs = {}

    # ── Porsche ──────────────────────────────────────────────────────────────
    quiet = Stretch(porsche, [(9.8, 2540), (11.5, 2870), (12.6, 3250)])
    parts = level([low_end(quiet), quiet, Stretch(porsche, [(17.0, 3320), (18.15, 3750)]), Stretch(porsche, [(2.6, 4680), (4.05, 5770)]), Stretch(porsche, [(21.4, 5660), (23, 6430), (25.3, 7450)])])
    runs["porsche", "pull"] = join(parts)
    # It was recorded without gas only near the limit. What the gas changes there is taken from the whole run
    off, on = porsche[int(31.95 * RATE):int(33.3 * RATE)], porsche[int(23.9 * RATE):int(25.25 * RATE)]
    change = spectrum(off) - spectrum(on)
    change = np.clip(smooth(change - change[:8].mean(), 2), -16, 4)
    print("Porsche without gas:", *change[::3].round())
    runs["porsche", "coast"] = join(parts, change=change)

    # ── BMW ──────────────────────────────────────────────────────────────────
    def idle():
        s = Stretch(m4, [(148.7, 830), (153.7, 830)], 0.06)
        match(s, Stretch(m3, [(66.6, 1877), (67.6, 2263)]))
        s.rpm_of = lambda c: IDLE * 0.97 + 60 * c / s.long if rises else IDLE * 0.97 + 60 * (1 - c / s.long)
        return s

    rises = True
    runs["bmw", "pull"] = join(level([idle(), Stretch(m3, [(66.6, 1877), (67.8, 2361), (69.25, 2930)]), Stretch(m3, [(78.2, 3230), (79.4, 4132), (80.8, 5242), (82.2, 6225), (83.75, 7150)])]))
    rises = False
    runs["bmw", "coast"] = join(level([Stretch(m3, [(88.75, 6930), (90.3, 6257), (92.4, 4826)]), Stretch(m3, [(17.6, 4930), (19.4, 4007), (20.4, 3477), (22.4, 3083)]), Stretch(m3, [(23.3, 2975), (25.3, 2574), (27.2, 2130)]), idle()]), rises=False)

    marks = {}
    for (car, load_), (sound, at, rpm) in runs.items():
        whole = np.round(np.clip(sound, -1, 1) * 32767).astype(np.int16)
        name = f"{car}-{load_}-{hashlib.sha256(whole.tobytes()).hexdigest()[:8]}.flac"  # browsers keep it for a year
        sf.write(os.path.join(out, name), whole, OUT, subtype="PCM_16")
        marks.setdefault(car, {})[load_] = {"file": name, "marks": [int(round(v)) for v in at], "rpm": [int(round(v)) for v in rpm]}
        print(f"{name}: {len(sound) / OUT:.1f} s, {len(at)} cycles, {rpm[0]:.0f} to {rpm[-1]:.0f} rpm, {os.path.getsize(os.path.join(out, name)) // 1024} KB, peak {np.abs(sound).max():.2f}")
    with open(os.path.join(out, "marks.json"), "w") as file:
        json.dump({"rate": OUT, "cars": marks}, file, separators=(",", ":"))


if __name__ == "__main__":
    main()
