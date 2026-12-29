"""Everything along the track that has letters on it, in one picture. The brands are made up.

    python -P signs.py <folder for raw data>
"""
import json
import sys

from PIL import Image, ImageDraw, ImageFont

RAW = sys.argv[1]
SIZE = 2048
FONTS = "C:/Windows/Fonts/"
sheet = Image.new("RGB", (SIZE, SIZE), "#808080")
draw = ImageDraw.Draw(sheet)
places = {}


def put(name, x, y, w, h, back, parts):
    """parts: (text, font, height as a share, colour, x and y of its middle as shares)."""
    cell = Image.new("RGB", (w * 2, h * 2), back)
    pen = ImageDraw.Draw(cell)
    for part in parts:
        if callable(part):
            part(pen, w * 2, h * 2)
            continue
        text, font, share, color, px, py = part
        size = int(h * 2 * share)
        face = ImageFont.truetype(FONTS + font, size)
        while pen.textlength(text, face) > w * 2 * 0.92:
            size -= 2
            face = ImageFont.truetype(FONTS + font, size)
        pen.text((w * 2 * px, h * 2 * py), text, color, face, anchor="mm")
    sheet.paste(cell.resize((w, h), Image.LANCZOS), (x, y))
    places[name] = [(x + 1.5) / SIZE, 1 - (y + h - 1.5) / SIZE, (x + w - 1.5) / SIZE, 1 - (y + 1.5) / SIZE]


def slash(color, at, wide=0.12):
    return lambda pen, w, h: pen.polygon([(w * at, h), (w * (at + wide), h), (w * (at + wide) + h * 0.5, 0), (w * at + h * 0.5, 0)], color)


def heart(color, x, y, size):
    def paint(pen, w, h):
        r, cx, cy = h * size / 2, w * x, h * y
        pen.ellipse([cx - r, cy - r * 0.8, cx, cy + r * 0.2], color)
        pen.ellipse([cx, cy - r * 0.8, cx + r, cy + r * 0.2], color)
        pen.polygon([(cx - r * 0.95, cy - r * 0.08), (cx + r * 0.95, cy - r * 0.08), (cx, cy + r)], color)
    return paint


def paw(color, x, y, size):
    def paint(pen, w, h):
        r, cx, cy = h * size / 2, w * x, h * y
        pen.ellipse([cx - r * 0.55, cy - r * 0.1, cx + r * 0.55, cy + r * 0.8], color)
        for dx, dy in ((-0.72, -0.25), (-0.27, -0.62), (0.27, -0.62), (0.72, -0.25)):
            pen.ellipse([cx + r * (dx - 0.2), cy + r * (dy - 0.27), cx + r * (dx + 0.2), cy + r * (dy + 0.27)], color)
    return paint


BOLD, HEAVY, WIDE, THIN = "arialbd.ttf", "ariblk.ttf", "seguibl.ttf", "seguisb.ttf"
# Boards along the track, 4 by 0.9 metres
put("ad0", 0, 0, 1024, 230, "#f2f1ec", [slash("#c8102e", 0.02, 0.05), slash("#1b1f3a", 0.09, 0.03), ("JUST US", HEAVY, 0.62, "#1b1f3a", 0.52, 0.5), heart("#c8102e", 0.86, 0.5, 0.42)])
put("ad1", 1024, 0, 1024, 230, "#0f5c4a", [paw("#f6e3b4", 0.13, 0.5, 0.7), ("PAW ISLAND", HEAVY, 0.52, "#f6e3b4", 0.57, 0.5)])
put("ad2", 0, 230, 1024, 230, "#12151c", [slash("#f5b700", 0.03, 0.06), ("MOONMILE OIL", WIDE, 0.52, "#ffffff", 0.56, 0.5)])
put("ad3", 1024, 230, 1024, 230, "#c8102e", [("GRIPPO", HEAVY, 0.62, "#ffffff", 0.4, 0.5), ("TYRES", THIN, 0.42, "#ffd9d9", 0.8, 0.54)])
put("ad4", 0, 460, 1024, 230, "#1746a2", [("BREEZE", HEAVY, 0.6, "#ffffff", 0.36, 0.5), ("ENERGY", THIN, 0.46, "#9fd0ff", 0.78, 0.53)])
put("ad5", 1024, 460, 1024, 230, "#f5b700", [("PIT STOP COFFEE", WIDE, 0.46, "#2a1a0a", 0.5, 0.5)])
# Over the start, 12 by 1.5 metres
put("start", 0, 690, 2048, 256, "#11141d", [slash("#c8102e", 0.0, 0.05), slash("#c8102e", 0.88, 0.05), ("JUST US CIRCUIT", HEAVY, 0.6, "#ffffff", 0.5, 0.5)])
put("bridge", 0, 946, 2048, 200, "#0f5c4a", [paw("#f6e3b4", 0.08, 0.5, 0.7), ("PAW ISLAND GRAND PRIX", HEAVY, 0.56, "#f6e3b4", 0.5, 0.5), paw("#f6e3b4", 0.92, 0.5, 0.7)])
for i, text in enumerate(("150", "100", "50")):
    put(f"m{text}", i * 200, 1146, 200, 200, "#f4f4f0", [(text, HEAVY, 0.5, "#101010", 0.5, 0.48)])
put("pit", 600, 1146, 300, 200, "#16449b", [("PIT", HEAVY, 0.62, "#ffffff", 0.5, 0.5)])
put("sixty", 900, 1146, 200, 200, "#f4f4f0", [lambda pen, w, h: pen.ellipse([w * 0.04, h * 0.04, w * 0.96, h * 0.96], "#ffffff", "#c8102e", int(w * 0.1)), ("60", HEAVY, 0.44, "#101010", 0.5, 0.49)])
for i in range(18):
    put(f"box{i + 1}", (i % 10) * 200, 1346 + (i // 10) * 100, 200, 100, "#e9eaec", [(str(i + 1), HEAVY, 0.8, "#1b1f3a", 0.5, 0.47)])
put("truck0", 0, 1546, 1100, 260, "#e8e8e6", [slash("#c8102e", 0.0, 0.1), slash("#1b1f3a", 0.13, 0.04), ("JUST US RACING", HEAVY, 0.33, "#1b1f3a", 0.61, 0.5)])
put("truck1", 0, 1806, 1100, 242, "#12151c", [slash("#0f8a6c", 0.0, 0.1), slash("#f6e3b4", 0.13, 0.04), ("PAW ISLAND MOTORSPORT", HEAVY, 0.25, "#f6e3b4", 0.6, 0.5)])
put("tower", 1100, 1546, 700, 200, "#1b1f3a", [("RACE CONTROL", WIDE, 0.5, "#ffffff", 0.5, 0.5)])
put("flag0", 1100, 1146, 300, 200, "#f2f1ec", [heart("#c8102e", 0.5, 0.5, 0.7)])
put("flag1", 1400, 1146, 300, 200, "#0f5c4a", [paw("#f6e3b4", 0.5, 0.48, 0.8)])
put("flag2", 1700, 1146, 300, 200, "#f4f4f0", [lambda pen, w, h: [pen.rectangle([w * i / 6, h * j / 4, w * (i + 1) / 6, h * (j + 1) / 4], "#101010") for i in range(6) for j in range(4) if (i + j) % 2]])
put("screen", 1100, 1756, 940, 288, "#070b16", [slash("#c8102e", 0.0, 0.03), ("LIVE", HEAVY, 0.16, "#ff3b4e", 0.11, 0.16), ("JUST US GRAND PRIX", HEAVY, 0.2, "#ffffff", 0.57, 0.17),
    ("1  PORSCHE 911", WIDE, 0.19, "#ffd24a", 0.33, 0.47), ("LEADER", WIDE, 0.16, "#ffffff", 0.84, 0.47), ("2  BMW M4", WIDE, 0.19, "#ffffff", 0.265, 0.75), ("+0.214", WIDE, 0.18, "#8fd4ff", 0.84, 0.75)])
sheet.save(f"{RAW}/signs.png")
json.dump(places, open(f"{RAW}/signs.json", "w"))
print(len(places), "signs")
