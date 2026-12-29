"""Puts the plants of the meadow together: sixteen cut-out pictures in one square, meadow.webp.

  python -I meadow.py <folder of unpacked downloads> <out folder> [preview.jpg]

They are mixed from the far-away pictures of two Megascans plants, wild grass and field poppy (Epic,
from Fab), and never contain one of them by itself. The rows from the top: thick grass, taller and
drier grass with ears, poppies, and purple spikes and low leaves. Prints how wide and high each is."""

import glob
import json
import site
import sys

sys.path.append(site.getusersitepackages())
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

CELL = 512


def linear(a):
    return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)


def screen(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


def cut(folder):
    """Every variant of a plant: its picture, and its size in metres."""
    gltf = glob.glob(f"{folder}/standard/*nonUE.gltf")[0]
    g = json.load(open(gltf, encoding="utf8"))
    data = open(glob.glob(f"{folder}/*_tier_1.bin")[0], "rb").read()
    atlas = Image.open(glob.glob(f"{folder}/Textures/*Billboard_B-O.png")[0]).convert("RGBA").reduce(2)
    found = {}
    for mesh in g["meshes"]:
        if not mesh["name"].endswith("LOD3"):
            continue
        at = mesh["primitives"][0]["attributes"]
        values = []
        for key, wide in (("TEXCOORD_0", 2), ("POSITION", 3)):
            a = g["accessors"][at[key]]
            view = g["bufferViews"][a["bufferView"]]
            step = view.get("byteStride", wide * 4)
            start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
            values.append(np.array([np.frombuffer(data, np.float32, wide, start + i * step) for i in range(a["count"])]))
        uv, p = values
        w, h = atlas.size
        box = (uv[:, 0].min() * w, uv[:, 1].min() * h, uv[:, 0].max() * w, uv[:, 1].max() * h)
        box = [int(round(v)) for v in box]
        a = np.asarray(atlas.crop(box)).copy()
        # Its neighbours reach into the crop: only what lies inside its own outline counts
        index = g["accessors"][mesh["primitives"][0]["indices"]]
        view = g["bufferViews"][index["bufferView"]]
        kind = np.uint32 if index["componentType"] == 5125 else np.uint16
        corners = np.frombuffer(data, kind, index["count"], view.get("byteOffset", 0) + index.get("byteOffset", 0)).reshape(-1, 3)
        mask = Image.new("L", (a.shape[1], a.shape[0]))
        for face in corners:
            ImageDraw.Draw(mask).polygon([(uv[i, 0] * w - box[0], uv[i, 1] * h - box[1]) for i in face], fill=255)
        a[..., 3] = np.minimum(a[..., 3], np.asarray(mask))
        metres = np.ptp(p, 0) / 100
        found[mesh["name"].split("Var")[1][0]] = (a, metres[0], metres[2])
    return found


class Card:
    """A picture that plants are put into, back to front. Its bottom is the ground."""

    def __init__(self, wide, high):
        self.wide, self.high = wide, high
        self.color = np.zeros((CELL, CELL, 3))
        self.cover = np.zeros((CELL, CELL))

    def put(self, plant, x, size=1.0, flip=False, tint=(1, 1, 1), lean=0.0, sink=0.0):
        a, w, h = plant
        im = Image.fromarray(a).transpose(Image.FLIP_LEFT_RIGHT) if flip else Image.fromarray(a)
        px, py = max(2, int(w * size / self.wide * CELL)), max(2, int(h * size / self.high * CELL))
        # Colours are averaged by how much they cover, or edges turn dark
        b = np.asarray(im, np.float64) / 255
        both = np.concatenate([linear(b[..., :3]) * b[..., 3:], b[..., 3:]], -1)
        small = np.stack([np.asarray(Image.fromarray(both[..., k].astype(np.float32)).resize((px, py), Image.BOX)) for k in range(4)], -1)
        if lean:
            small = ndimage.affine_transform(small, np.array([[1, 0, 0], [lean, 1, 0], [0, 0, 1]]), offset=(0, -lean * py, 0), order=1)
        left, top = int((x / self.wide + .5) * CELL - px / 2), CELL - py + int(sink * CELL)
        x0, x1, y0, y1 = max(0, left), min(CELL, left + px), max(0, top), min(CELL, top + py)
        if x1 <= x0 or y1 <= y0:
            return self
        s = small[y0 - top:y1 - top, x0 - left:x1 - left]
        cover = np.clip(s[..., 3] * 1.12, 0, 1)
        color = s[..., :3] / np.maximum(s[..., 3:], 1e-4) * np.array(tint)
        old, own = self.cover[y0:y1, x0:x1], self.color[y0:y1, x0:x1]
        now = cover + old * (1 - cover)
        self.color[y0:y1, x0:x1] = np.where(now[..., None] > 1e-4, (color * cover[..., None] + own * (old * (1 - cover))[..., None]) / np.maximum(now, 1e-4)[..., None], own)
        self.cover[y0:y1, x0:x1] = now
        return self

    def dim(self, low):
        """Darker towards the roots, where the plants behind stand in the shade."""
        up = 1 - (np.arange(CELL) + .5) / CELL
        self.color *= (low + (1 - low) * np.clip(up / .55, 0, 1) ** .8)[:, None, None]
        return self

    def done(self):
        # Soft sides, so that no card ends in a straight line
        x = (np.arange(CELL) + .5) / CELL
        cover = self.cover * np.clip(np.minimum(x, 1 - x) / .03, 0, 1)[None]
        # Colours spread out below the cut-out, so that small copies have no dark edge
        gone = cover < .25
        near = ndimage.distance_transform_edt(gone, return_distances=False, return_indices=True)
        color = self.color[near[0], near[1]]
        return np.concatenate([screen(color), cover[..., None]], -1)


def reddened(plants):
    """All poppies become red, also the pink ones."""
    for a, _, _ in plants.values():
        c = a[..., :3].astype(np.float64)
        petal = np.clip((c[..., 0] - np.maximum(c[..., 1], c[..., 2] * .8) - 18) / 40, 0, 1)[..., None]
        light = c.max(-1, keepdims=True)
        red = light * np.array([.93, .13, .055]) + np.clip(c[..., 1:2] - 110, 0, 145) * np.array([.05, .16, .08])
        a[..., :3] = np.clip(c * (1 - petal) + red * petal, 0, 255)
    return plants


def spike(card, r, x, high, long, colour):
    """A stem with whorls of small purple flowers, thinner towards the tip: meadow sage."""
    n = 4
    size = CELL * n
    im = Image.new("RGBA", (size, size))
    draw = ImageDraw.Draw(im)
    sx, sy = size / card.wide, size / card.high
    bend = r.uniform(-.05, .05)
    at = lambda y: (size / 2 + (x + bend * (y / high) ** 2) * sx, size - y * sy)
    draw.line([at(y) for y in np.linspace(0, high, 12)], fill=(104, 118, 58, 255), width=int(.0036 * sx))
    for y in np.arange(high - long, high, .0085):
        t = max(0, (y - high + long) / long)
        wide = .0135 * (1 - .8 * t ** 1.6) * min(1, .55 + t * 3)
        for _ in range(5):
            px, py = at(y + r.uniform(-.003, .003))
            px += r.uniform(-1, 1) * wide * sx
            c = np.array(colour) * r.uniform(.55, 1.25) * 255
            rx, ry = r.uniform(.0028, .0052) * sx, r.uniform(.003, .006) * sy
            draw.ellipse([px - rx, py - ry, px + rx, py + ry], fill=tuple(int(min(255, v)) for v in c) + (255,))
    card.put((np.asarray(im), card.wide, card.high), 0)


def main(downloads, out, preview=None):
    grass = cut(f"{downloads}/wild_grass_vlkhcbxia_ue_high")
    poppy = reddened(cut(f"{downloads}/field_poppy_vmcobd0ja_ue_high"))
    print({k: (v[0].shape, round(float(v[1]), 2), round(float(v[2]), 2)) for k, v in {**{f"g{k}": v for k, v in grass.items()}, **{f"p{k}": v for k, v in poppy.items()}}.items()})
    r = np.random.default_rng(5)
    fresh, gold, straw, olive = (1.5, 1.3, .62), (1.9, 1.32, .55), (1.25, 1.08, .8), (1.15, 1.12, .6)
    cells, sizes = [], []

    def grow(wide, high, kinds, count, scale, low=.4):
        card = Card(wide, high)
        for i in range(count):
            back = 1 - i / count
            kind = kinds[r.integers(len(kinds))]
            tint = np.array([fresh, gold, straw, olive][r.integers(4)]) * r.uniform(.8, 1.12)
            a, w, h = grass[kind]
            size = min(scale * r.uniform(.75, 1.15) * (.8 + .35 * back), high * .985 / h)
            room = max(0, wide / 2 - w * size * .36)
            card.put(grass[kind], r.uniform(-room, room), size, r.random() < .5, tint, r.uniform(-.12, .12))
        cells.append(card.dim(low).done())
        sizes.append((wide, high))

    grow(.95, .52, "ABCFA", 13, 1.35)
    grow(.95, .52, "BCDGB", 14, 1.55)
    grow(.95, .46, "BCEHF", 15, 1.6)
    grow(.95, .60, "AADFB", 12, 1.5)
    grow(.80, .78, "AAD", 8, 2.05)
    grow(.80, .72, "ADEA", 9, 1.9)
    grow(.70, .82, "AA", 5, 2.2, .5)
    grow(.90, .40, "DEDF", 11, 1.35, .45)

    red = (1.25, .95, .8)
    for kinds, wide, high, scale in ((("C", "A"), .86, .80, 1.05), (("F", "E"), .80, .86, 1.12), (("B", "A", "E"), .80, .84, 1.08), (("E", "D"), .70, .88, 1.15)):
        card = Card(wide, high)
        for kind in "BC":
            card.put(grass[kind], r.uniform(-.1, .1), 1.5, r.random() < .5, olive)
        for i, kind in enumerate(kinds):
            card.put(poppy[kind], (i - (len(kinds) - 1) / 2) * wide * .27, min(scale * r.uniform(.92, 1.08), high * .985 / poppy[kind][2]), r.random() < .5, red)
        cells.append(card.dim(.5).done())
        sizes.append((wide, high))

    for k, colour in enumerate(((.52, .42, .80), (.62, .46, .78))):
        card = Card(.6, .80)
        card.put(grass["C"], 0, 1.6, False, olive).put(grass["F"], .05, 1.6, True, fresh)
        for _ in range(12 + 3 * k):
            spike(card, r, r.uniform(-.23, .23), r.uniform(.46, .77), r.uniform(.14, .22), colour)
        cells.append(card.dim(.5).done())
        sizes.append((.6, .80))
    card = Card(.7, .34)
    for i in range(5):
        kind = "BCDFG"[i]
        a, w, h = poppy[kind]
        low = a[int(a.shape[0] * .55):]
        card.put((low, w, h * .45), r.uniform(-.17, .17), .95, i % 2 == 0, (1.0, .95, .75))
    cells.append(card.dim(.45).done()); sizes.append((.7, .34))
    card = Card(.8, .36)
    for i in range(9):
        card.put(grass["BCGH"[i % 4]], r.uniform(-.26, .26), 1.45 * r.uniform(.8, 1.1), i % 2 == 0, [fresh, olive][i % 2])
    cells.append(card.dim(.4).done()); sizes.append((.8, .36))

    whole = np.concatenate([np.concatenate(cells[i:i + 4], 1) for i in range(0, 16, 4)], 0)
    im = Image.fromarray((whole * 255 + .5).clip(0, 255).astype(np.uint8), "RGBA")
    im.save(f"{out}/meadow.webp", quality=88, method=6, exact=True, alpha_quality=92)
    im.resize((1024, 1024), Image.BOX).save(f"{out}/meadow-small.webp", quality=86, method=6, exact=True, alpha_quality=92)
    print("SIZES", ", ".join(f"[{w:.2f}, {h:.2f}]" for w, h in sizes))
    if preview:
        back = Image.new("RGB", im.size, (128, 142, 160))
        back.paste(im, (0, 0), im)
        back.resize((1500, 1500), Image.LANCZOS).save(preview, quality=90)


main(*sys.argv[1:])
