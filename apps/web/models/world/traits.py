"""Packs what the photos of the ground and the walls know besides colour into one tall picture, traits.webp:
how rough they are (red), where they are hollow or stand out (green, flat is 0.5) and how high they are (blue).
The squares are in the order of skins.webp, and below them come paving and strand.

  python -I traits.py <folder of unpacked downloads> <folder of roughness as .npy, see exr.py> <folder with paving and sand> <out folder>

Paving and sand are concrete_pavers_02 and coast_sand_02 (Poly Haven, CC0), their _disp_2k.jpg and _rough_2k.jpg."""

import site
import sys

sys.path.append(site.getusersitepackages())
import numpy as np
from PIL import Image

SIZE = 1024
SKINS = ["rocky_gravel", "stony_dirt_path", "withered_grass", "cliff_side", "white_plaster_rough_01", "clay_roof_tiles_02"]
MORE = ["concrete_pavers_02", "coast_sand_02"]
Image.MAX_IMAGE_PIXELS = None


def grey(path):
    picture = Image.open(path)
    picture = picture if len(picture.getbands()) == 1 else picture.getchannel(0)
    top = 65535 if picture.mode.startswith("I") else 255
    return np.asarray(picture.convert("F").resize((SIZE, SIZE), Image.BOX), np.float64) / top


def stretched(a, lowest=1, highest=99):
    low, top = np.percentile(a, [lowest, highest])
    return np.clip((a - low) / max(1e-6, top - low), 0, 1)


def soft(a, radius):
    """Blurred, and still without a seam."""
    waves = np.fft.fftfreq(SIZE)
    fall = np.exp(-2 * (np.pi * radius) ** 2 * (waves[:, None] ** 2 + waves[None] ** 2))
    return np.fft.ifft2(np.fft.fft2(a) * fall).real


def standing_out(high):
    """What is higher than its surroundings, near and wide."""
    out = sum(share * (a / max(1e-6, np.percentile(np.abs(a), 97))) for share, a in ((.45, high - soft(high, 5)), (.55, high - soft(high, 22))))
    return np.clip(.5 + .5 * out, 0, 1)


def main(downloads, roughs, extra, out):
    sheets = []
    for name in SKINS + MORE:
        if name in MORE:
            rough, high = grey(f"{extra}/{name}_rough_2k.jpg"), grey(f"{extra}/{name}_disp_2k.jpg")
        else:
            at = f"{downloads}/{name}_4k/textures/{name}"
            rough = grey(f"{at}_rough_4k.jpg") if "plaster" in name else np.load(f"{roughs}/{name}.npy")[..., 0].astype(np.float64)
            high = grey(f"{at}_disp_4k.png")
        high = stretched(high)
        sheets.append(np.stack([rough, standing_out(high), high], -1))
        print(name, "rough", np.percentile(rough, [2, 50, 98]).round(2), "high", high.mean().round(2))
    im = Image.fromarray((np.concatenate(sheets) * 255 + .5).clip(0, 255).astype(np.uint8))
    im.save(f"{out}/traits.webp", quality=80, method=6)
    im.resize((SIZE // 2, SIZE // 2 * len(sheets)), Image.BOX).save(f"{out}/traits-small.webp", quality=52, method=6)
    im.resize((256, 256 * len(sheets)), Image.BOX).save(f"{roughs}/look.png")


main(*sys.argv[1:])
