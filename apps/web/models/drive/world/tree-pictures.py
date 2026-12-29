"""The pictures of the trees: leaves, bark, and the trees as seen from afar.

    python -P tree-pictures.py <folder with the photos> <folder for raw data> <apps/web/public/drive/trees>
"""
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

PHOTOS, RAW, TARGET = sys.argv[1:4]
NAMES = ["spruce-a", "spruce-b", "beech-a", "beech-b", "oak-a", "bush-a"]


def save(picture, name, size, quality):
    # Clear parts keep their colour, or edges would turn dark
    picture.resize(size, Image.LANCZOS).save(f"{TARGET}/{name}.webp", quality=quality, exact=True, method=6)


def spread(one):
    solid = one[:, :, 3] > 128
    spot = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    one[:, :, :3] = one[:, :, :3][spot[0], spot[1]]
    return one


color = Image.open(f"{RAW}/sprays-color.png")
save(color, "leaves", (2048, 2048), 82)
save(color, "leaves-small", (1024, 1024), 80)
save(Image.open(f"{RAW}/sprays-way.png").convert("RGB"), "leaves-way", (1024, 1024), 80)
for what in ("color", "way"):
    sheet = np.concatenate([spread(np.array(Image.open(f"{RAW}/far-{name}-{what}.png").convert("RGBA"))) for name in NAMES])
    picture = Image.fromarray(sheet)
    if what == "color":
        save(picture, "far", picture.size, 86)
    else:
        save(picture.convert("RGB"), "far-way", (picture.width // 2, picture.height // 2), 84)
for name, folder in (("bark-spruce", "pine_bark"), ("bark-broad", "jolcham_oak_bark_01")):
    photo = Image.open(f"{PHOTOS}/{folder}/diff.jpg").convert("RGB")
    save(photo, name, (512, 512), 80)
    slope = np.array(Image.open(f"{PHOTOS}/{folder}/nor_gl.jpg").convert("RGB").resize((512, 512), Image.LANCZOS))
    Image.fromarray(slope).save(f"{TARGET}/{name}-slope.webp", quality=80)
