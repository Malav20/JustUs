"""Packs the smoke that smoke.py rendered: python -P smoke-picture.py <folder for raw data> <apps/web/public/drive/track>"""
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

sheet = np.load(f"{sys.argv[1]}/smoke.npy")
sheet = gaussian_filter(sheet, (0.7, 0.7, 0))
light, dense = sheet[..., :3], sheet[..., 3:]
light = np.clip(light / np.percentile(light[dense[..., 0] > 0.3], 97), 0, 1) ** (1 / 1.6)
# Where there is no smoke, the mean light, so that no dark edges show
light = np.where(dense > 0.02, light, light[dense[..., 0] > 0.3].mean(0))
Image.fromarray(np.round(np.concatenate([light, np.clip(dense * 1.05, 0, 1)], 2) * 255).astype(np.uint8), "RGBA").save(f"{sys.argv[2]}/smoke.webp", quality=88, exact=True)
