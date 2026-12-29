"""Finds the single leaves in the photos (ambientCG, CC0), so that trees.py can pick them.

    python -P leaves.py <folder with the photos> <folder for raw data>
"""
import json
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

PHOTOS, RAW = sys.argv[1:3]
# Where the stalk is: at the bottom of the leaf or at its right end
SETS = {"beech": ("LeafSet005", "bottom"), "oak": ("LeafSet016", "bottom"), "maple": ("LeafSet010", "bottom"), "spruce": ("LeafSet019", "right"), "blade": ("Foliage001", "bottom"), "ear": ("Foliage002", "bottom")}
found = {}
for name, (folder, stalk) in SETS.items():
    base = f"{PHOTOS}/{folder}/{folder}_2K-JPG_"
    alpha = Image.open(base + "Opacity.jpg").convert("L")
    color = Image.open(base + "Color.jpg").convert("RGB")
    wide, high = alpha.size
    solid = np.array(alpha) > 110
    spots, count = ndimage.label(ndimage.binary_dilation(solid, iterations=3))
    boxes = []
    for k, (rows, cols) in enumerate(ndimage.find_objects(spots)):
        if (spots[rows, cols] == k + 1).sum() < 9000:
            continue
        boxes.append([cols.start / wide, 1 - rows.stop / high, cols.stop / wide, 1 - rows.start / high])
    # Beyond the edge of a leaf goes on its own colour, or a dark line would show around it
    pixels = np.array(color).astype(float)
    inside = ndimage.binary_erosion(solid, iterations=3)
    nearest = ndimage.distance_transform_edt(~inside, return_distances=False, return_indices=True)
    pixels = pixels[nearest[0], nearest[1]]
    out = Image.fromarray(pixels.astype(np.uint8))
    out.putalpha(alpha)
    out.save(f"{RAW}/leaf-{name}.png", compress_level=1)
    found[name] = {"stalk": stalk, "boxes": boxes, "aspect": wide / high}
    print(name, len(boxes), "mean", pixels[solid].mean(0).round())
json.dump(found, open(f"{RAW}/leaves.json", "w"))
