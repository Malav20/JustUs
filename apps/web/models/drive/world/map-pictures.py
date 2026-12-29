"""The pictures of the land seen from above, from what map.py and map.mjs worked out, and the grass from grass.py.

    python -P map-pictures.py <folder with the photos> <folder for raw data> <apps/web/public/drive/ground>
"""
import json
import sys

import numpy as np
from PIL import Image, ImageFilter

PHOTOS, RAW, TARGET = sys.argv[1:4]
NAMES = ("land", "city", "coast", "bay")  # as in src/drive/world/load.ts
gray = lambda a: Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
half = lambda a: gray(a).filter(ImageFilter.GaussianBlur(0.8)).resize((1024, 1024), Image.BOX)
for number, name in enumerate(NAMES):
    data = np.load(f"{RAW}/map{number}.npz")
    # Leaves let some light through, and houses don't
    sun = gray(1 - (1 - data["sun"]) * (0.97 if name == "city" else 0.92)).filter(ImageFilter.GaussianBlur(0.6))
    sun.save(f"{TARGET}/{name}-sun.webp", quality=70, method=6)
    worn = Image.frombytes("L", (1024, 1024), open(f"{RAW}/map{number}-worn.bin", "rb").read())
    Image.merge("RGB", (half(data["sky"]), half(data["floor"]), worn)).save(f"{TARGET}/{name}-more.webp", quality=88, method=6)
for number, name in enumerate(NAMES):
    if name != "city":
        Image.frombytes("L", tuple(json.load(open(f"{RAW}/map{number}.json"))["grass"]), open(f"{RAW}/map{number}-grass.bin", "rb").read()).save(f"{TARGET}/{name}-grass.webp", quality=60, method=6)

# The colour of the floor of the woods
floor = Image.open(f"{PHOTOS}/forrest_ground_03/diff.jpg").convert("RGB").resize((1024, 1024), Image.LANCZOS)
floor.save(f"{TARGET}/woods.webp", quality=80, method=6)

# Tufts: the colour spreads into the clear parts, or their edges would be dark
tuft = Image.open(f"{RAW}/grass.png").convert("RGBA")
a = np.array(tuft).astype(np.float32) / 255
color, alpha = a[..., :3], a[..., 3:]
spread, share = color * alpha, alpha.copy()
for by in (4, 16, 64, 256):
    # Smaller and large again: the mean of the surroundings
    blur = lambda v: np.stack([np.array(Image.fromarray(v[..., k]).resize((2048 // by, 512 // by), Image.BOX).resize((2048, 512), Image.BILINEAR)) for k in range(v.shape[-1])], -1)
    more, how = blur(color * alpha), blur(alpha)
    spread, share = np.where(share > 0.5, spread, more), np.where(share > 0.5, share, how)
spread = spread / np.maximum(share, 1e-4)
lit = color[alpha[..., 0] > 0.5]
print("tuft", (lit ** 2.2).mean(0))
out = Image.fromarray((np.clip(np.concatenate([spread, alpha], -1), 0, 1) * 255).astype(np.uint8))
out.save(f"{TARGET}/tufts.webp", quality=84, exact=True, method=6)
grass = np.array(Image.open(f"{TARGET}/grass.webp").convert("RGB")).astype(np.float32) / 255
print("grass", (grass ** 2.2).mean((0, 1)), "woods", ((np.array(floor) / 255.0) ** 2.2).mean((0, 1)))
