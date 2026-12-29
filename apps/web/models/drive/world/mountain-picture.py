"""Packs the mountains that mountains.py photographed, with the haze between them and you.

    python -P mountain-picture.py <folder for raw data> <apps/web/public/drive/sky>
"""
import sys

import numpy as np
from PIL import Image

data = np.load(f"{sys.argv[1]}/mountains.npz")
lit, far = data["lit"].astype(np.float32), data["far"]
alpha = np.clip(lit[..., 3:], 0, 1)
color = lit[..., :3] / np.maximum(alpha, 1e-3)
haze = (0.16 + 0.84 * (1 - np.exp(-np.maximum(far - 1800, 0) * 0.00011)))[..., None]
color = color * (1 - haze) + np.array([0.46, 0.53, 0.57]) * haze
color = np.where(alpha > 0.01, color, [0.46, 0.53, 0.57])
# Nothing to see through right at the horizon
row = round(picture_rows * 12.7 / 14) if (picture_rows := color.shape[0]) else 0
color[row:], alpha[row:] = [0.46, 0.53, 0.57], 1
code = np.sqrt(np.clip(color / 2, 0, 1))
picture = np.concatenate([code, alpha], 2)
# From Blender's way of counting directions to that of sky.ts
picture = np.roll(picture, -round(picture.shape[1] * 0.75), axis=1)
picture = Image.fromarray(np.round(picture * 255).astype(np.uint8), "RGBA")
picture.save(f"{sys.argv[2]}/mountains.webp", quality=86, method=6)
picture.resize((4096, picture.height // 2), Image.BOX).save(f"{sys.argv[2]}/mountains-small.webp", quality=84, method=6)
