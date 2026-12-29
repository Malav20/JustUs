"""Turns downloaded photo textures (Poly Haven, CC0) into the small files the car game loads.

    python -P pictures.py <folder with the downloads> <apps/web/public/drive> [sky]

Ground: <name>.webp is the colour. <name>-shape.jpg holds the slope of the surface (red, green) and
how rough it is (blue). Sky: the light of a photographed sky is far brighter than a picture can hold,
so it is kept as a logarithm, see src/drive/world/sky.ts. The sun itself is taken out, as the game
has a light for it.
"""
import json
import sys

import cv2
import numpy as np

SOURCE, TARGET = sys.argv[1], sys.argv[2]
# What it is called at Poly Haven, how much light it throws back on average (measured values for such
# ground, red green blue), and how much of the photo's own colours stays
GROUND = {
    "asphalt": ("asphalt_track", (0.088, 0.086, 0.083), 0.4),
    "grass": ("leafy_grass", (0.078, 0.112, 0.032), 0.35),
    "gravel": ("gravel_floor_02", (0.36, 0.32, 0.26), 1.0),
    "concrete": ("concrete_floor_worn_001", (0.3, 0.29, 0.27), 1.0),
}
BRIGHTEST, STEEP = 16.0, 32.0
BELOW = 6.0  # degrees below the horizon that are kept
SUN_UP = 24.0  # degrees above the horizon, in the game


def ground():
    for name, (source, wanted, own) in GROUND.items():
        light = (cv2.imread(f"{SOURCE}/{source}_Diffuse.jpg")[:, :, ::-1] / 255.0) ** 2.2
        grey = light.mean(2, keepdims=True) / light.mean()
        # Big blotches would show that the picture repeats
        grey /= cv2.GaussianBlur(np.tile(grey, (3, 3, 1)), (0, 0), 90)[1024:2048, 1024:2048, None] ** 0.8
        light = (light / light.mean((0, 1)) * own + grey * (1 - own)) * np.array(wanted)
        color = np.clip(light ** (1 / 2.2) * 255, 0, 255).astype(np.uint8)[:, :, ::-1]
        slope = cv2.imread(f"{SOURCE}/{source}_nor_gl.jpg")
        rough = cv2.imread(f"{SOURCE}/{source}_Rough.jpg", cv2.IMREAD_GRAYSCALE)
        cv2.imwrite(f"{TARGET}/ground/{name}.webp", color, [cv2.IMWRITE_WEBP_QUALITY, 84])
        shape = np.dstack([rough, slope[:, :, 1], slope[:, :, 2]])
        cv2.imwrite(f"{TARGET}/ground/{name}-shape.jpg", shape, [cv2.IMWRITE_JPEG_QUALITY, 82, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
        print(name, "mean light", np.round(light.mean((0, 1)), 3), "rough", round(rough.mean() / 255, 2))


def sky():
    light = cv2.imread(f"{SOURCE}/sky.hdr", cv2.IMREAD_UNCHANGED).astype(np.float32)
    high, wide = light.shape[:2]
    brightness = light.mean(2)
    y, x = np.unravel_index(cv2.GaussianBlur(brightness, (0, 0), wide / 340).argmax(), brightness.shape)
    # The sun, taken out: what is around it goes on over its place
    up = np.pi * (0.5 - (np.arange(high) + 0.5) / high)
    around = 2 * np.pi * (np.arange(wide) + 0.5) / wide
    sun_up, sun_around = up[y], around[x]
    cosine = np.sin(up)[:, None] * np.sin(sun_up) + np.cos(up)[:, None] * np.cos(sun_up) * np.cos(around - sun_around)[None]
    away = np.degrees(np.arccos(np.clip(cosine, -1, 1)))
    ring = np.median(light[(away > 2.6) & (away < 3.6)], axis=0)
    share = np.clip((3.0 - away) / 1.4, 0, 1)[..., None]
    light = np.minimum(light, BRIGHTEST) * (1 - share) + ring * share
    # The lower part of the sky, stretched upwards, so that the sun stands higher than on the photo
    rows = round(wide * (90 + BELOW) / 360)
    wanted = 90 - (np.arange(rows) + 0.5) / rows * (90 + BELOW)
    power = np.log(np.degrees(sun_up) / 90) / np.log(SUN_UP / 90)
    real = np.where(wanted > 0, 90 * (np.maximum(wanted, 0) / 90) ** power, wanted)
    line = np.clip((90 - real) / 180 * high - 0.5, 0, high - 1).astype(np.float32)
    kept = cv2.remap(light, np.tile(np.arange(wide, dtype=np.float32), (rows, 1)), np.tile(line[:, None], (1, wide)), cv2.INTER_LINEAR)
    code = np.log2(1 + STEEP * np.clip(kept, 0, BRIGHTEST)) / np.log2(1 + STEEP * BRIGHTEST)
    code = code * 255 + np.random.default_rng(1).uniform(-0.5, 0.5, code.shape[:2] + (1,))
    code = np.clip(np.round(code), 0, 255).astype(np.uint8)
    for name, share_, quality in (("day", 1, 86), ("day-middle", 2, 88), ("day-small", 4, 88)):
        cv2.imwrite(f"{TARGET}/sky/{name}.webp", cv2.resize(code, (wide // share_, rows // share_), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, quality])
    level = lambda a, b: np.round(kept[int((90 - b) / 96 * rows):int((90 - a) / 96 * rows)].mean((0, 1))[::-1], 3).tolist()
    print(json.dumps({"size": [wide, rows], "photo sun up": float(np.degrees(sun_up)), "sunAround": float(np.degrees(sun_around)), "horizon": level(0, 3), "low": level(3, 20), "high": level(20, 90), "ring": np.round(ring[::-1], 2).tolist()}))


if "sky" not in sys.argv[3:]:
    ground()
sky()
