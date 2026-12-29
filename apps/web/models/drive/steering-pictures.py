"""Cuts the steering wheels from steering.py to their rim, so that they turn around their middle.

    python -P steering-pictures.py <photo> <picture to write>
"""
import sys

from PIL import Image

photo = Image.open(sys.argv[1]).convert("RGBA")
x0, y0, x1, y1 = photo.getchannel("A").point(lambda a: 255 * (a > 40)).getbbox()
half = max(x1 - x0, y1 - y0) / 2 + 3
x, y = (x0 + x1) / 2, (y0 + y1) / 2
photo.crop((round(x - half), round(y - half), round(x + half), round(y + half))).resize((512, 512), Image.LANCZOS).save(sys.argv[2], quality=88, method=6)
print((x0, y0, x1, y1))
