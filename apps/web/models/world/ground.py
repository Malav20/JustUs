"""Packs the photos of the ground and the walls (Poly Haven, CC0) into two tall pictures, one square
below the other: skins.webp has their colours, bumps.webp how they lean (red, green) and how high they are (blue).

  python -I ground.py <folder of unpacked downloads> <folder of normals as .npy, see exr.py> <out folder>"""

import site
import sys

sys.path.append(site.getusersitepackages())
import numpy as np
from PIL import Image

SIZE = 1024
LUM = np.array([.2126, .7152, .0722])
# name, share of its own colour, wanted average colour (light, 0 to 1), contrast, how much of the average colour it takes on
SKINS = [
    ("rocky_gravel", .5, (.235, .19, .14), .95, .5),
    ("stony_dirt_path", .55, (.20, .165, .125), .85, .4),
    ("withered_grass", .8, (.30, .275, .15), 1.15, .35),
    ("cliff_side", .62, (.33, .27, .205), .95, .35),
    ("white_plaster_rough_01", .35, (.74, .67, .56), .55, .9),
    ("clay_roof_tiles_02", .85, (.40, .155, .085), .9, .1),
]


def linear(a):
    return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)


def screen(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


def main(downloads, normals, out):
    skins, bumps = [], []
    for name, own, wanted, contrast, pull in SKINS:
        at = f"{downloads}/{name}_4k/textures/{name}"
        a = linear(np.asarray(Image.open(f"{at}_diff_4k.jpg").convert("RGB").resize((SIZE, SIZE), Image.LANCZOS), np.float64) / 255)
        grey = (a @ LUM)[..., None]
        a = grey + (a - grey) * own
        wanted = np.array(wanted)
        mean = a.mean((0, 1))
        a = a / mean * (mean * (1 - pull) * (wanted @ LUM) / (mean @ LUM) + wanted * pull)
        light = np.maximum(a @ LUM, 1e-4)[..., None]
        a = a * (light / (wanted @ LUM)) ** (contrast - 1)
        a *= (wanted @ LUM) / (a @ LUM).mean()
        skins.append(screen(a))
        n = np.load(f"{normals}/{name}.npy")
        picture = Image.open(f"{at}_disp_4k.png")
        high = np.asarray((picture if len(picture.getbands()) == 1 else picture.getchannel(0)).resize((SIZE, SIZE), Image.BOX), np.float64)
        low, top = np.percentile(high, [1, 99])
        bumps.append(np.stack([n[..., 0], n[..., 1], np.clip((high - low) / (top - low), 0, 1)], -1))
    for size, end in ((SIZE, ""), (512, "-small")):
        for name, sheets, quality in (("skins", skins, 84), ("bumps", bumps, 82)):
            im = Image.fromarray((np.concatenate(sheets) * 255 + .5).clip(0, 255).astype(np.uint8))
            im.resize((size, size * len(sheets)), Image.BOX).save(f"{out}/{name}{end}.webp", quality=quality, method=6)


main(*sys.argv[1:])
