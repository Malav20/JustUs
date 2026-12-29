"""The pictures of what stands along the track: signs, concrete, sheet metal and wire netting.

    python -P prop-pictures.py <folder with the photos> <folder for raw data> <apps/web/public/drive/track>
"""
import sys

import numpy as np
from PIL import Image, ImageDraw

PHOTOS, RAW, TARGET = sys.argv[1:4]
Image.open(f"{RAW}/signs.png").save(f"{TARGET}/signs.webp", quality=88, method=6)
Image.open(f"{RAW}/signs.png").resize((1024, 1024), Image.LANCZOS).save(f"{TARGET}/signs-small.webp", quality=86, method=6)


def tone(name, folder, size, wanted, own):
    """wanted: how much light it throws back on average. own: how much of the photo's own colour stays."""
    photo = Image.open(f"{PHOTOS}/{folder}/diff.jpg").convert("RGB").resize((size, size), Image.LANCZOS)
    light = (np.array(photo) / 255.0) ** 2.2
    grey = light.mean(2, keepdims=True) / light.mean()
    light = (light / light.mean((0, 1)) * own + grey * (1 - own)) * np.array(wanted)
    Image.fromarray(np.clip(light ** (1 / 2.2) * 255, 0, 255).astype(np.uint8)).save(f"{TARGET}/{name}.webp", quality=82, method=6)
    slope = np.array(Image.open(f"{PHOTOS}/{folder}/nor_gl.jpg").convert("RGB").resize((size // 2, size // 2), Image.LANCZOS))
    rough = np.array(Image.open(f"{PHOTOS}/{folder}/rough.jpg").convert("L").resize((size // 2, size // 2), Image.LANCZOS))
    Image.fromarray(slope).save(f"{TARGET}/{name}-slope.webp", quality=84, method=6)
    return rough.mean() / 255


print("rough", tone("concrete", "concrete_wall_009", 1024, (0.36, 0.35, 0.325), 0.6), tone("sheet", "corrugated_iron_02", 512, (0.42, 0.44, 0.46), 0.3))

# Netting: one metre, wires every 5 centimetres, slanted both ways
size = 1024
net = Image.new("L", (size, size), 0)
pen = ImageDraw.Draw(net)
steps, wide = 16, 6
for i in range(-steps, steps * 2):
    for sign in (1, -1):
        x = i * size / steps
        pen.line([(x, 0), (x + sign * size, size)], 255, wide)
alpha = net.resize((256, 256), Image.BOX)
color = Image.new("RGB", (256, 256), (150, 154, 156))
color.putalpha(alpha)
color.save(f"{TARGET}/fence.webp", quality=90, exact=True, method=6)
