"""Draws the gaits as skeletons from the side, eight moments of each. Usage: gaitsheet.py <work> <dog|cat> <out.png>"""
import sys
import numpy as np
from PIL import Image, ImageDraw
from body import INDEX, Body
from gait import GAITS, gait

work, kind, out = sys.argv[1:4]
at = np.load(f"{work}/fit/{kind}-s.npz")["at"]; body = Body(at); w, h = 230, 190; size = 175 if kind == "dog" else 205
names = list(GAITS[kind]); sheet = Image.new("RGB", (w * 8, h * len(names)), "white"); d = ImageDraw.Draw(sheet)
for r, name in enumerate(names):
    (W, H), stride = gait(kind, name, at); P = np.array([body.places(a, b) for a, b in zip(W, H)]); F = len(W)
    for c in range(8):
        f = round(c * F / 8) % F; p = P[f]; at2 = lambda v: (c * w + w * .47 + v[2] * size, r * h + h - 25 - v[1] * size)
        d.line([(c * w, r * h + h - 25), (c * w + w, r * h + h - 25)], fill="#bbb")
        def chain(bones, color, wide, end=None):
            pts = [at2(p[INDEX[b]]) for b in bones] + ([at2(end)] if end is not None else []); d.line(pts, fill=color, width=wide, joint="curve")
        for side, color in (("R", "#e0a080"), ("L", "#a03010")):
            for leg, parts in (("hind", ("Upper", "Lower", "Paw", "Toe")), ("front", ("Shoulder", "Upper", "Lower", "Paw", "Toe"))):
                toe = INDEX[f"{leg}{side}Toe"]; tip = p[toe] + W[f, toe] @ np.array([0, -.022, .055])
                chain([f"{leg}{side}{x}" for x in parts], color if leg == "hind" else ("#80a0e0" if side == "R" else "#1040a0"), 4, tip)
        chain(["hips", "spine1", "spine2", "chest", "neck", "head", "jaw"], "black", 5); chain(["hips", "hindLUpper"], "black", 3)
        d.text((c * w + 5, r * h + 5), f"{name} {f}/{F}", fill="black")
sheet.save(out)
