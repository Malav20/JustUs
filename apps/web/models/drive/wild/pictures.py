"""The pictures for the wild north: rock and sand from photos (Poly Haven, CC0), and the skin of the sea.

    python -P pictures.py <folder with the photos> <apps/web/public/drive>

water.jpg holds the slope of small waves (red, green), worked out from the spectrum that wind makes on open water, and
lace of foam (blue). It repeats without a seam. One tile is WATER metres wide, as in src/drive/world/sea.ts."""
import os
import sys

import cv2
import numpy as np
from scipy.spatial import cKDTree

PHOTOS, TARGET = sys.argv[1:3]
WATER, STEEPEST = 28.0, 0.9
os.makedirs(f"{TARGET}/wild", exist_ok=True)
# Its photo, how much light it throws back on average, how much of the photo's own colours stays, contrast
GROUND = {"rock": ("marble_cliff_02", (0.2, 0.172, 0.14), 0.42, 0.8), "sand": ("coast_sand_02", (0.42, 0.335, 0.22), 0.55, 0.62)}
for name, (source, wanted, own, contrast) in GROUND.items():
    light = (cv2.imread(f"{PHOTOS}/{source}/diff.jpg")[:, :, ::-1] / 255.0) ** 2.2
    light = cv2.resize(light, (1024, 1024), interpolation=cv2.INTER_AREA)
    grey = light.mean(2, keepdims=True) / light.mean()
    # Big blotches would show that the picture repeats
    even = cv2.GaussianBlur(np.tile(grey, (3, 3, 1)), (0, 0), 90)[1024:2048, 1024:2048, None] ** 0.8
    light = np.maximum((light / light.mean((0, 1)) * own + grey * (1 - own)) / even, 0.02) ** contrast
    light *= np.array(wanted) / light.mean((0, 1))
    cv2.imwrite(f"{TARGET}/ground/{name}.webp", np.clip(light ** (1 / 2.2) * 255, 0, 255).astype(np.uint8)[:, :, ::-1], [cv2.IMWRITE_WEBP_QUALITY, 80])
    small = lambda picture: cv2.resize(picture, (1024, 1024), interpolation=cv2.INTER_AREA)
    slope, rough = small(cv2.imread(f"{PHOTOS}/{source}/nor_gl.jpg")), small(cv2.imread(f"{PHOTOS}/{source}/rough.jpg", cv2.IMREAD_GRAYSCALE))
    cv2.imwrite(f"{TARGET}/ground/{name}-shape.jpg", np.dstack([rough, slope[:, :, 1], slope[:, :, 2]]), [cv2.IMWRITE_JPEG_QUALITY, 80, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])

# ── waves ─────────────────────────────────────────────────────────────────────
N = 1024
rng = np.random.default_rng(7)
k = np.fft.fftfreq(N, WATER / N) * 2 * np.pi
kx, ky = np.meshgrid(k, k)
size = np.hypot(kx, ky)
size[0, 0] = 1
wind = np.array((0.8, 0.6))
along = (kx * wind[0] + ky * wind[1]) / size
# Phillips' spectrum: long waves with the wind, short ones in all directions. The longest are drawn as real waves
power = np.exp(-1 / (size * 5.5) ** 2) / size ** 4 * (0.25 + 0.75 * along ** 2) * np.exp(-(size * 0.022) ** 2) * (1 - np.exp(-(size / 0.7) ** 4))
power[0, 0] = 0
wave = np.sqrt(power) * (rng.normal(size=(N, N)) + 1j * rng.normal(size=(N, N)))
get = lambda f: np.fft.ifft2(f).real
high, sx, sy = get(wave), get(1j * kx * wave), get(1j * ky * wave)
scale = 0.17 / np.sqrt((sx ** 2 + sy ** 2).mean())
high, sx, sy = high * scale, sx * scale, sy * scale
# Crests get narrow and troughs wide: every place moves towards the crests
dx, dy = get(-1j * kx / size * wave) * scale, get(-1j * ky / size * wave) * scale
gx, gy = np.meshgrid(np.arange(N, dtype=np.float32), np.arange(N, dtype=np.float32))
choppy = lambda v: cv2.remap(np.pad(v, 64, mode="wrap").astype(np.float32), (gx + 64 + dx * N / WATER * 0.8).astype(np.float32), (gy + 64 + dy * N / WATER * 0.8).astype(np.float32), cv2.INTER_LINEAR)
sx, sy = choppy(sx), choppy(sy)
print("slope", np.abs(sx).mean(), np.abs(sx).max())

# ── foam: thin walls between bubbles of water, torn apart ──────────────────────
def cells(count, seed):
    points = np.random.default_rng(seed).uniform(0, N, (count, 2))
    every = np.concatenate([points + (a * N, b * N) for a in (-1, 0, 1) for b in (-1, 0, 1)])
    away, _ = cKDTree(every).query(np.stack([bend_x.ravel(), bend_y.ravel()], 1), k=2)
    return ((away[:, 1] - away[:, 0]) / np.sqrt(N * N / count)).reshape(N, N)


def cloud(long, seed):
    q = np.random.default_rng(seed).normal(size=(N, N))
    f = np.fft.fftfreq(N)
    q = np.fft.ifft2(np.fft.fft2(q) * np.exp(-2 * (np.pi * long) ** 2 * (f[:, None] ** 2 + f[None] ** 2))).real
    return q / q.std()


bend_x, bend_y = np.meshgrid(np.arange(N) + 0.0, np.arange(N) + 0.0)
bend_x, bend_y = bend_x + 14 * cloud(22, 1) + 4 * cloud(6, 3), bend_y + 14 * cloud(22, 2) + 4 * cloud(6, 4)
lace = np.maximum(np.clip(1 - cells(330, 1) / (0.13 + 0.07 * cloud(40, 5)).clip(0.04), 0, 1), 0.75 * np.clip(1 - cells(2600, 2) / 0.24, 0, 1))
lace = np.clip(lace * (0.75 + 0.3 * cloud(26, 6)) + 0.12 * cloud(2, 7) * lace, 0, 1)
code = lambda s: np.clip(s / STEEPEST * 0.5 + 0.5, 0, 1) * 255
cv2.imwrite(f"{TARGET}/wild/water.jpg", np.dstack([lace * 255, code(sy), code(sx)]).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 86, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
