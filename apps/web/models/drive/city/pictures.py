"""The pictures for the city: walls, boards of shops (all made up), and posters.

    python -P pictures.py <folder with the photos> <apps/web/public/drive/city>
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

PHOTOS, TARGET = sys.argv[1:3]
FONTS = "C:/Windows/Fonts/"
os.makedirs(TARGET, exist_ok=True)


def tone(name, folder, size, wanted, own, contrast=1.0, quality=80):
    """wanted: how much light it throws back on average. own: how much of the photo's own colour stays."""
    light = (np.array(Image.open(f"{PHOTOS}/{folder}/diff.jpg").convert("RGB").resize((size, size), Image.LANCZOS)) / 255.0) ** 2.2
    grey = light.mean(2, keepdims=True) / light.mean()
    light = np.clip(light / light.mean((0, 1)) * own + grey * (1 - own), 0.02, None) ** contrast
    light = light / light.mean((0, 1)) * np.array(wanted)
    Image.fromarray(np.clip(light ** (1 / 2.2) * 255, 0, 255).astype(np.uint8)).save(f"{TARGET}/{name}.webp", quality=quality, method=6)
    Image.open(f"{PHOTOS}/{folder}/nor_gl.jpg").convert("RGB").resize((size // 2, size // 2), Image.LANCZOS).save(f"{TARGET}/{name}-slope.webp", quality=82, method=6)


tone("brick", "brick_wall_001", 1024, (0.2, 0.115, 0.085), 0.9, 0.85)
tone("plaster", "painted_plaster_wall", 1024, (0.72, 0.72, 0.72), 0.0, 1.3, 76)
tone("stone", "concrete_pavement", 1024, (0.5, 0.47, 0.42), 0.25, 0.8)
GROUND = f"{TARGET}/../ground"
tone("../ground/paving", "concrete_pavement", 1024, (0.235, 0.228, 0.215), 0.45, 1.15)
os.remove(f"{GROUND}/paving-slope.webp")
# As the other pictures of the ground: which way it leans, and how rough it is, in one
lean = np.array(Image.open(f"{PHOTOS}/concrete_pavement/nor_gl.jpg").convert("RGB"))
rough = np.array(Image.open(f"{PHOTOS}/concrete_pavement/rough.jpg").convert("L").resize(lean.shape[1::-1]))
Image.fromarray(np.dstack([lean[..., 0], lean[..., 1], rough])).save(f"{GROUND}/paving-shape.jpg", quality=80)

# ── shops: two columns of 16 boards ───────────────────────────────────────────
SHOPS = [
    ("PAW & CO.", "georgiab.ttf", "#f3e3bd", "#1d3b32"), ("Café Minou", "georgiaz.ttf", "#fff3dc", "#5a1f1b"), ("BOOKS & TEA", "georgiab.ttf", "#f2ead8", "#22304a"), ("GOLDEN BAKERY", "ariblk.ttf", "#3b2412", "#f0c35a"),
    ("NORTHSIDE RECORDS", "ariblk.ttf", "#ffffff", "#16171a"), ("Florentine", "georgiaz.ttf", "#274b36", "#e9e2d0"), ("BIKE WORKS", "ariblk.ttf", "#ffffff", "#c04a22"), ("TWO SPOONS", "seguibl.ttf", "#ffffff", "#2a6f78"),
    ("PHARMACY", "arialbd.ttf", "#ffffff", "#1c7a45"), ("Lumière", "georgiai.ttf", "#e9d9a8", "#17181b"), ("CORNER MARKET", "ariblk.ttf", "#ffffff", "#a3211d"), ("HOTEL AURORA", "georgiab.ttf", "#e6c67a", "#1b2238"),
    ("MOONMILE OIL", "seguibl.ttf", "#f5b700", "#12151c"), ("NOODLE BAR 28", "ariblk.ttf", "#ffe9d0", "#8f1d1d"), ("The Reading Room", "georgiai.ttf", "#f0e6cf", "#3a2c20"), ("OPTIC HOUSE", "seguisb.ttf", "#16171a", "#dfe4e6"),
    ("PIT STOP COFFEE", "seguibl.ttf", "#2a1a0a", "#f5b700"), ("GRIPPO TYRES", "ariblk.ttf", "#ffffff", "#c8102e"), ("Atelier Nord", "georgiai.ttf", "#1a1b1e", "#e4e0d6"), ("CINEMA ROYAL", "ariblk.ttf", "#ffd86b", "#5b1030"),
    ("GREENGROCER", "georgiab.ttf", "#f5f0d8", "#33602f"), ("BREEZE", "ariblk.ttf", "#ffffff", "#1746a2"), ("Taverna Olivia", "georgiaz.ttf", "#f7efe0", "#20456b"), ("BARBER & SONS", "georgiab.ttf", "#ffffff", "#2b2d31"),
    ("CITY BANK OF PAWS", "georgiab.ttf", "#e8d6a4", "#143528"), ("SUSHI KUMO", "seguibl.ttf", "#ffffff", "#1a1a1a"), ("TOY CABINET", "seguibl.ttf", "#fff3c9", "#b5472f"), ("Vinyl & Vine", "georgiaz.ttf", "#f6e3e3", "#4a1f38"),
    ("HARDWARE", "ariblk.ttf", "#1b1b1b", "#d9a62b"), ("GALLERY 11", "seguisb.ttf", "#111214", "#f0efec"), ("ICE CREAM", "seguibl.ttf", "#ffffff", "#d2688b"), ("JUST US", "ariblk.ttf", "#ffffff", "#1b1f3a"),
]
W, H = 2048, 256
sheet = Image.new("RGB", (W, H * 16))
for i, (text, font, color, back) in enumerate(SHOPS):
    cell = Image.new("RGB", (W // 2, H), back)
    pen, size = ImageDraw.Draw(cell), 168
    face = ImageFont.truetype(FONTS + font, size)
    while pen.textlength(text, face) > W / 2 * 0.86:
        size -= 4
        face = ImageFont.truetype(FONTS + font, size)
    pen.text((W / 4, H * 0.48), text, color, face, anchor="mm")
    pen.rectangle([14, 14, W // 2 - 15, H - 15], outline=color, width=5)
    sheet.paste(cell, ((i % 2) * W // 2, (15 - i // 2) * H))
sheet.resize((2048, 2048), Image.LANCZOS).save(f"{TARGET}/shops.webp", quality=84, method=6)
sheet.resize((1024, 1024), Image.LANCZOS).save(f"{TARGET}/shops-small.webp", quality=84, method=6)

# ── posters: four beside each other ───────────────────────────────────────────
wide, high = 512, 1024
sheet = Image.new("RGB", (wide * 4, high))


def poster(i, back, draw):
    cell = Image.new("RGB", (wide, high), back)
    draw(ImageDraw.Draw(cell))
    ImageDraw.Draw(cell).rectangle([0, 0, wide - 1, high - 1], outline="#ece9e0", width=16)
    sheet.paste(cell, (i * wide, 0))


def words(pen, lines):
    for text, font, size, color, y in lines:
        pen.text((wide / 2, y), text, color, ImageFont.truetype(FONTS + font, size), anchor="mm", align="center")


def race(pen):
    for k in range(9):
        pen.polygon([(0, 640 - k * 62), (wide, 380 - k * 62), (wide, 410 - k * 62), (0, 676 - k * 62)], "#e23b2e" if k % 2 else "#f5b700")
    words(pen, [("JUST US", "ariblk.ttf", 92, "#ffffff", 760), ("GRAND PRIX", "ariblk.ttf", 62, "#ffffff", 850), ("SUNDAY · 14:00", "seguisb.ttf", 40, "#f5b700", 930)])


def island(pen):
    pen.ellipse([130, 120, 382, 372], "#ffd98a")
    pen.polygon([(0, 640), (120, 470), (250, 560), (380, 420), (512, 620), (512, 700), (0, 700)], "#0f5c4a")
    pen.rectangle([0, 680, wide, high], "#2c8c96")
    words(pen, [("PAW", "ariblk.ttf", 130, "#f6e3b4", 780), ("ISLAND", "ariblk.ttf", 92, "#f6e3b4", 890)])


def jazz(pen):
    for k in range(6):
        pen.arc([60 + k * 26, 90 + k * 26, 452 - k * 26, 482 - k * 26], 20 * k, 230 + 20 * k, "#f0e6cf", 14)
    words(pen, [("JAZZ", "georgiab.ttf", 150, "#f0e6cf", 640), ("IN THE PARK", "georgiab.ttf", 56, "#e08a4f", 760), ("every friday night", "georgiai.ttf", 44, "#f0e6cf", 860)])


def coffee(pen):
    pen.ellipse([96, 180, 416, 500], "#ffffff")
    pen.ellipse([136, 220, 376, 460], "#4a2a16")
    pen.ellipse([176, 260, 336, 420], "#a8703f")
    words(pen, [("one more", "georgiaz.ttf", 76, "#2a1a0a", 640), ("lap?", "georgiaz.ttf", 110, "#2a1a0a", 750), ("PIT STOP COFFEE", "seguibl.ttf", 44, "#2a1a0a", 900)])


for i, (back, draw) in enumerate((("#1b1f3a", race), ("#f0a46a", island), ("#23233f", jazz), ("#f5b700", coffee))):
    poster(i, back, draw)
sheet.resize((1024, 512), Image.LANCZOS).save(f"{TARGET}/posters.webp", quality=84, method=6)
print({f: os.path.getsize(f"{TARGET}/{f}") // 1024 for f in os.listdir(TARGET)})
