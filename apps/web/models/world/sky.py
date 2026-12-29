"""The evening sky of the island, from a photo of Poly Haven (CC0): belfast_sunset_puresky.

  python sky.py <belfast.npy> <out folder> [preview.jpg]

The photo is read with Blender (see exr.py) as a 4096 x 2048 array of linear light. Writes sky.webp:
the sun in the middle, from 5 degrees below the horizon at the bottom to straight up at the top.
Each value x is stored as sqrt(x / (1 + x)). Also prints the colours that real/light.ts needs."""

import sys
import numpy as np
import cv2
from PIL import Image

W, H, BELOW = 4096, 1024, 5.0
LUM = np.array([.2126, .7152, .0722], np.float32)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def turned(photo, sun_col):
    """Cuts out the sky with the sun in the middle. Low clouds are stretched up a little: hills hide the horizon."""
    h, w = photo.shape[:2]
    el = 90 - (np.arange(H) + .5) / H * (90 + BELOW)
    seen = np.where(el > 0, 90 * (np.clip(el, 0, 90) / 90) ** 1.18, 0) + .35
    rows = (90 - np.clip(seen, 0, 90)) / 180 * h - .5
    cols = (np.arange(W) + .5) / W * w - w / 2 + sun_col - .5
    mx, my = np.meshgrid((cols % w).astype(np.float32), rows.astype(np.float32))
    wide = np.concatenate([photo, photo[:, :4]], 1)
    return cv2.remap(wide, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(0)


def blurred(a, s):
    pad = int(s * 3)
    return cv2.GaussianBlur(np.concatenate([a[:, -pad:], a, a[:, :pad]], 1), (0, 0), s, borderType=cv2.BORDER_REPLICATE)[:, pad:-pad]


def main(belfast, out, preview=None):
    a = np.load(belfast).astype(np.float32)
    base = turned(a, 615.5 / 1024 * a.shape[1])
    L = np.log(np.maximum(base @ LUM, 1e-3))
    az = ((np.arange(W) + .5) / W - .5) * 2 * np.pi
    deg = 90 - (np.arange(H) + .5) / H * (90 + BELOW)
    el = np.radians(deg)[:, None]
    sun = np.radians(6.0)
    angle = np.degrees(np.arccos(np.clip(np.sin(el) * np.sin(sun) + np.cos(el) * np.cos(sun) * np.cos(az)[None], -1, 1)))
    near = np.exp(-angle / 24.0)[..., None]
    low = np.exp(-np.clip(deg, 0, None) / 10.0)[:, None, None]

    # Where a cloud is light and where it is dark, compared with what lies round it: large and small together
    big, mid, fine = blurred(L, 130), blurred(L, 26), blurred(L, 5)
    rel = 1.25 * (mid - big) + 1.9 * (fine - mid) + 2.1 * (L - fine)
    rel = np.clip(rel / .62, -1.6, 1.8)[..., None]
    t = 1 / (1 + np.exp(-2.6 * (rel - .12)))

    # Dark parts are violet, light ones rose, and all of it burns towards the sun
    far_dark, far_light = np.array([.155, .125, .235]), np.array([.50, .33, .47])
    sun_dark, sun_light = np.array([.62, .27, .17]), np.array([2.5, 1.18, .42])
    warm = np.clip(1.35 * near + .33 * low * smooth(140, 25, angle)[..., None], 0, 1)
    dark = far_dark + (sun_dark - far_dark) * warm ** 1.3
    light = far_light + (sun_light - far_light) * warm ** .9
    # High up the evening is blue where the clouds are thin
    clear = smooth(20, 60, deg)[:, None, None] * smooth(40, 120, angle)[..., None]
    light = light + (np.array([.30, .31, .52]) - light) * clear * .7
    sky = dark + (light - dark) * t
    # A line of light under the clouds at the horizon
    sky += np.array([1.0, .42, .2]) * (np.exp(-((deg - 4) / 3.2) ** 2)[:, None] * smooth(100, 10, angle) * .34)[..., None]
    # The light round the sun. Its disc is drawn in the game
    sky += np.array([2.6, 1.42, .5]) * (np.exp(-(angle / 4.6) ** 1.25) * 1.9 + np.exp(-angle / 11) * .42)[..., None]

    # Below the horizon it stays as it is right at it
    row = int(H * 90 / (90 + BELOW)) - 10
    edge = blurred(sky[row - 6:row].mean(0, keepdims=True).astype(np.float32), 60)
    fade = smooth(row - 60, row, np.arange(H))[:, None, None]
    sky = (sky * (1 - fade) + edge * fade).astype(np.float32)
    coded = np.sqrt(sky / (1 + sky)).clip(0, .985)
    im = Image.fromarray((coded * 255 + np.random.default_rng(1).uniform(0, 1, coded.shape)).clip(0, 255).astype(np.uint8))
    im.save(f"{out}/sky.webp", quality=92, method=6)
    im.resize((2048, 512), Image.LANCZOS).save(f"{out}/sky-small.webp", quality=88, method=6)
    # For the light from all sides: 12 directions round, 4 heights from the top down
    table = cv2.resize(sky[:row], (12, 4), interpolation=cv2.INTER_AREA)
    print(",".join(f"{v:.2f}" for v in table.reshape(-1)))
    if preview:
        x = sky[-620:, W // 2 - 1100:W // 2 + 1100] * .8
        x = np.clip((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0, 1) ** (1 / 2.2)
        Image.fromarray((x * 255).astype(np.uint8)).resize((1430, 403)).save(preview, quality=92)


if __name__ == "__main__":
    main(*sys.argv[1:])
