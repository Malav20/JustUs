"""Joins the four sprays into the picture that the trees use.

    python -P sheet.py <folder for raw data>
"""
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

RAW = sys.argv[1]
# The oak leaves were photographed in spring, and lit from behind
TINT = {"oak": (0.56, 0.74, 0.62), "beech": (0.92, 1.0, 0.72)}
for what in ("color", "way"):
    sheet = Image.new("RGBA", (2048, 2048))
    for i, name in enumerate(("beech", "oak", "spruce", "spruce2")):
        one = np.array(Image.open(f"{RAW}/spray-{name}-{what}.png").convert("RGBA"))
        # Colour goes on beyond the leaves, so that no dark edge shows from afar
        solid = one[:, :, 3] > 150
        spot = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
        one[:, :, :3] = one[:, :, :3][spot[0], spot[1]]
        if what == "color" and name in TINT:
            one[:, :, :3] = one[:, :, :3] * np.array(TINT[name])
        # The place (0, 0) of the picture is at the bottom left
        sheet.paste(Image.fromarray(one), ((i % 2) * 1024, (1 - i // 2) * 1024))
    sheet.save(f"{RAW}/sprays-{what}.png", compress_level=1)
