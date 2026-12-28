"""Draws the icon of the car game for the Home Screen: a steering wheel. python icon.py <public/drive>"""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw

BIG = 2048
picture = Image.new("RGB", (BIG, BIG))
draw = ImageDraw.Draw(picture)
for y in range(BIG):
    t = y / BIG
    draw.line([(0, y), (BIG, y)], fill=(int(40 - 26 * t), int(46 - 30 * t), int(60 - 38 * t)))

m = BIG / 2


def ring(radius, width, color):
    draw.ellipse([m - radius, m - radius, m + radius, m + radius], outline=color, width=width)


ring(640, 150, (236, 238, 242))
for angle in (0, 180, 90):  # right, left and lower spoke
    x, y = m + math.cos(math.radians(angle)) * 560, m + math.sin(math.radians(angle)) * 560
    draw.line([(m, m), (x, y)], fill=(236, 238, 242), width=170)
draw.ellipse([m - 215, m - 215, m + 215, m + 215], fill=(236, 238, 242))
draw.ellipse([m - 135, m - 135, m + 135, m + 135], fill=(26, 30, 40))
# The mark at the top that shows straight ahead
draw.pieslice([m - 640, m - 640, m + 640, m + 640], 262, 278, fill=(255, 90, 54))
draw.pieslice([m - 490, m - 490, m + 490, m + 490], 258, 282, fill=(33, 38, 50))

out = Path(sys.argv[1])
for size in (180, 192, 512):
    picture.resize((size, size), Image.LANCZOS).save(out / f"icon-{size}.png", optimize=True)
