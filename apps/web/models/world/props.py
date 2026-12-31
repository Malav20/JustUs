"""Blender 5.3, run with -b --factory-startup -P models/world/props.py [-- shapes]. With "shapes" it writes
only these again, and keeps the picture.

Bench, barrel, crate, street lamp, mushroom and palm trunk. Every part is a sheet: a formula from
two numbers to a point. Evaluated finely, with its splits, chips and nails, it is the sculpture;
evaluated coarsely and without them it is what the game draws, in three levels that all lie on the
same place of the picture. Cycles bakes the one onto the other.

props.glb has the levels (bench0 is the finest). props.webp has a square for each prop: how the
surface leans (red, green), and in blue what is hollow (0), flat (0.5) or rubbed (1).

Points are written as in the game: x to the right, y up, z towards you.
"""
import re
import sys
from pathlib import Path
from random import Random
import bpy
import bmesh
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/models/world"
TILE = 1024
ACROSS, DOWN = 3, 2
GAP = 7  # pixels round each piece
STUFFS = re.findall(r'"(\w+)"', re.search(r"STUFFS = \[(.*?)\]", (ROOT / "src/game/world/textures/surfaces.ts").read_text("utf8"), re.S)[1])
TAU = 2 * np.pi


# ---------------------------------------------------------------- numbers

def srgb(hexed):
    return np.array([int(hexed[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def linear(c):
    c = np.asarray(c, float)
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def to_hls(r, g, b):
    top, low = max(r, g, b), min(r, g, b)
    l, d = (top + low) / 2, top - low
    if d == 0:
        return 0., l, 0.
    s = d / (top + low) if l <= .5 else d / (2 - top - low)
    h = (g - b) / d if top == r else 2 + (b - r) / d if top == g else 4 + (r - g) / d
    return h / 6 % 1, l, s


def from_hls(h, l, s):
    m = l * (1 + s) if l <= .5 else l + s - l * s
    k = lambda t: (2 * l - m) + (2 * m - 2 * l) * min(1, max(0, 6 * t if t < 1 / 6 else 1 if t < .5 else 4 - 6 * t if t < 2 / 3 else 0))
    return [k((h + 1 / 3) % 1), k(h % 1), k((h - 1 / 3) % 1)]


def weathered(hexed):
    """As in real/mode.ts."""
    h, l, s = to_hls(*srgb(hexed))
    if .03 < h < .135 and .16 < s < .68 and .13 < l < .7:
        h, s, l = h + .008, s * .6, l * .88
    elif s < .17 and .42 < l < .82:
        h, s, l = .095, max(s * .6, .07), l * .94
    else:
        s, l = min(.52, s * .64), .48 + (l - .5) * .84 if l > .5 else l * .92
    return linear(from_hls(h, l, s))


TABLE = np.array([Random(8).random() for _ in range(1)] + [r.random() for r in [Random(5)] for _ in range(4095)])


def noise(p, seed=0):
    """Smooth, from 0 to 1. p has three columns."""
    p = np.asarray(p, float)
    base = np.floor(p).astype(np.int64)
    f = p - base
    f = f * f * (3 - 2 * f)
    out = 0
    for i in range(8):
        c = np.array([i & 1, i >> 1 & 1, i >> 2])
        k = base + c
        w = np.prod(np.where(c, f, 1 - f), axis=1)
        out = out + w * TABLE[(k[:, 0] * 73856093 ^ k[:, 1] * 19349663 ^ k[:, 2] * 83492791 ^ seed * 2654435) & 4095]
    return out


def cloud(p, seed=0, octaves=4):
    total, share = 0, .5
    for i in range(octaves):
        total = total + share * noise(np.asarray(p) * 2 ** i, seed + i)
        share /= 2
    return total / (1 - .5 ** octaves)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


bump = lambda x, wide: np.exp(-(x / wide) ** 2)


# ---------------------------------------------------------------- sheets

class Sheet:
    """at(u, v, isFine) gives points, normals (or None), and how rubbed (above 0) or dirty (below 0) they are."""

    def __init__(self, key, at, size, lines, stuff, strong, color, dye, grain, density=1., flat=None):
        self.key, self.at, self.size, self.lines = key, at, size, lines
        self.kind = STUFFS.index(stuff) + .9 * strong + 100 * dye
        self.color, self.grain, self.density, self.flat = color, grain, density, flat


class Prop:
    def __init__(self, *nodes):
        self.nodes = {name: [] for name in nodes}
        self.sheets = self.nodes[nodes[0]]

    def into(self, node):
        self.sheets = self.nodes[node]

    def box(self, key, size, at=(0, 0, 0), turn=None, r=.01, stuff="wood", strong=1., color="#ffffff", dye=1, fibre=0, carve=None, levels=(0, 1, 2), density=1., skip=(), thick=1.):
        """A block with rounded edges. at is its middle; opposite sides share a place on the picture."""
        size, at = np.array(size, float), np.array(at, float)
        turn = np.eye(3) if turn is None else turn
        paint = np.asarray(color) if not isinstance(color, str) else linear(srgb(color))
        shift = Random(key).random() * 3
        for axis in range(3):
            for sign in (1, -1):
                if (axis, sign) in skip:
                    continue
                t, b = (axis + 1) % 3, (axis + 2) % 3
                if sign < 0:
                    t, b = b, t

                def point(u, v, fine, axis=axis, sign=sign, t=t, b=b):
                    q = np.zeros((len(u), 3))
                    q[:, axis] = sign * size[axis] / 2
                    q[:, t] = (u - .5) * size[t]
                    q[:, b] = (v - .5) * size[b]
                    inner = np.clip(q, -size / 2 + r, size / 2 - r)
                    away = q - inner
                    away /= np.linalg.norm(away, axis=1, keepdims=True)
                    p, rubbed = inner + r * away, np.zeros(len(u))
                    if fine and carve:
                        edge = np.clip((1 - np.abs(away).max(axis=1)) / .29, 0, 1)
                        out, rubbed = carve(p, edge, axis)
                        p = p + away * out[:, None]
                    return p @ turn.T + at, away @ turn.T, rubbed

                rt, rb = r / size[t], r / size[b]
                rounded = ([0, rt, 1 - rt, 1], [0, rb, 1 - rb, 1])
                lines = [None if k not in levels else rounded if k == 0 else ([0, 1], [0, 1]) for k in range(3)]
                normal = np.zeros(3)
                normal[axis] = sign

                def lay(u, v, t=t, b=b):
                    a = np.stack([(u - .5) * size[t], (v - .5) * size[b]], 1)
                    return (a[:, ::-1] if t == fibre else a) + shift
                sheet = Sheet(f"{key}{axis}", point, (size[t], size[b]), lines, stuff, strong, lambda u, v: np.tile(paint, (len(u), 1)), dye, lay, density)
                sheet.straight = turn @ normal
                self.sheets.append(sheet)

    def round(self, key, profile, sides, rows, repeat=1, stuff="metal", strong=.8, color="#ffffff", dye=0, carve=None, bend=None, density=1., around=1., isSmooth=False, flat=None, tint=None):
        """Turns a line of (radius, height) round the upright axis. sides and rows: for the three levels."""
        line = np.array(profile, float)
        steps = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
        t = steps / steps[-1]
        if isSmooth:
            dense = np.linspace(0, 1, 400)
            curve = np.stack([np.interp(dense, t, line[:, k]) for k in (0, 1)], 1)
            for _ in range(24):
                curve[1:-1] = (curve[:-2] + 2 * curve[1:-1] + curve[2:]) / 4
        else:
            dense, curve = t, line
        paint = np.asarray(color) if not isinstance(color, str) else linear(srgb(color))
        radius = line[:, 0].max()
        shift = Random(key).random() * 3
        for part in range(repeat):
            def point(u, v, fine, part=part):
                a = (part + u) / repeat * TAU
                r, y = np.interp(v, dense, curve[:, 0]), np.interp(v, dense, curve[:, 1])
                out, rubbed = carve(u, v, a, r, y) if fine and carve else (0, np.zeros(len(u)))
                slope = np.stack([np.interp(np.clip(v + s, 0, 1), dense, curve[:, k]) for s in (.004, -.004) for k in (0, 1)], 1)
                dr, dy = slope[:, 0] - slope[:, 2], slope[:, 1] - slope[:, 3]
                long = np.hypot(dr, dy) + 1e-9
                nr, ny = dy / long, -dr / long
                r, y = r + nr * out, y + ny * out
                p = np.stack([r * np.sin(a), y, r * np.cos(a)], 1)
                n = np.stack([nr * np.sin(a), ny, nr * np.cos(a)], 1)
                return (bend(p, n, a, v) if bend else p), (n if not bend else None), rubbed
            lines = [None if s is None else (np.linspace(0, 1, max(1, s // repeat) + 1), t[row] if isinstance(row, list) else np.linspace(0, 1, row + 1)) for s, row in zip(sides, rows)]
            lay = lambda u, v, part=part: np.stack([(u + part) / repeat * TAU * radius + shift, v * steps[-1] + shift], 1)
            colors = tint or (lambda u, v: np.tile(paint, (len(u), 1)))
            self.sheets.append(Sheet(key, point, (TAU * radius / repeat * around, steps[-1]), lines, stuff, strong, colors, dye, lay, density, flat))

    def rope(self, key, path, wide, sides, rows, offset=(0, 0, 0), stuff="metal", strong=.8, color="#3d4450", dye=0, carve=None, density=1.):
        """A bar along a curve in the plane x = 0; wide gives half its size along x and across it."""
        line = np.array([(0, y, z) for z, y in path], float)
        t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
        long = t[-1]
        dense = np.linspace(0, long, 300)
        curve = np.stack([np.interp(dense, t, line[:, k]) for k in range(3)], 1)
        for _ in range(500):
            curve[1:-1] = (curve[:-2] + 2 * curve[1:-1] + curve[2:]) / 4
        dense /= long
        paint, offset = weathered(color), np.array(offset, float)

        def point(u, v, fine):
            get = lambda v: np.stack([np.interp(np.clip(v, 0, 1), dense, curve[:, k]) for k in range(3)], 1)
            ahead = get(v + .01) - get(v - .01)
            ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
            side = np.array([1., 0, 0])
            up = np.cross(ahead, side)
            a = u * TAU
            c, s = np.cos(a), np.sin(a)
            # Between a round bar and a flat one
            c, s = np.sign(c) * np.abs(c) ** .7, np.sign(s) * np.abs(s) ** .7
            w = wide(v)
            n = c[:, None] * side / wide(v)[0][:, None] + s[:, None] * up / wide(v)[1][:, None]
            n /= np.linalg.norm(n, axis=1, keepdims=True)
            p = get(v) + (c * w[0])[:, None] * side + (s * w[1])[:, None] * up
            rubbed = np.zeros(len(u))
            if fine and carve:
                out, rubbed = carve(p, v)
                p = p + n * out[:, None]
            return p + offset, n, rubbed
        lines = [None if s is None else (np.linspace(0, 1, s + 1), np.linspace(0, 1, r + 1)) for s, r in zip(sides, rows)]
        lay = lambda u, v: np.stack([u * .14, v * long], 1)
        self.sheets.append(Sheet(key, point, (.13, long), lines, stuff, strong, lambda u, v: np.tile(paint, (len(u), 1)), dye, lay, density))


# ---------------------------------------------------------------- what time and tools do

def old_wood(seed, fibre, half, splits=4, nails=(), gaps=None, deep=1.):
    """For box(): fibres, splits from the ends, chipped edges, nails, and gaps between planks that lie beside each other."""
    rng = Random(seed)
    cracks = [(rng.uniform(-.8, .8), rng.choice((-1, 1)), rng.uniform(.1, .4), rng.uniform(.0012, .003)) for _ in range(splits)]

    def carve(p, edge, axis):
        across = [k for k in range(3) if k not in (fibre, axis)]
        a = p[:, across[0]] if across else p[:, (axis + 1) % 3]
        along = p[:, fibre]
        q = p * 1.
        q[:, fibre] *= .06
        out = (cloud(q * 60 + seed, seed) - .5) * .0045 * deep + (cloud(p * 5 + seed, seed + 3) - .5) * .008 * deep
        rubbed = .5 * edge * step(.35, .65, noise(p * 14, seed + 5))
        out -= edge * .011 * deep * step(.45, .85, cloud(p * [9 if k == fibre else 25 for k in range(3)] + seed, seed + 7))
        if axis != fibre:
            half_a = half[across[0]]
            for place, end, reach, wide in cracks:
                inner = step(half[fibre] - reach, half[fibre], along * end)
                line = a - place * half_a - .006 * np.sin(along * 23 + seed)
                out -= .008 * deep * bump(line, wide * (.4 + inner)) * inner
                rubbed -= .5 * bump(line, .004) * inner
            # A knot or two
            for k in range(2):
                spot = rng_at(seed + k, half_a, half[fibre])
                d = np.hypot(a - spot[0], (along - spot[1]) * .55)
                out += .0022 * deep * np.sin(d * 420) * bump(d, .026)
                rubbed -= .4 * bump(d, .012)
        if gaps:
            axis_g, wide = gaps
            if axis != axis_g:
                g = p[:, axis_g] / wide
                which = np.floor(g + 1e-6)
                near = np.abs(g - np.round(g)) * wide
                own = TABLE[(which.astype(int) * 37 + seed * 11) % 4096]
                out += (own - .5) * .011 + ((g - which) - .5) * (TABLE[(which.astype(int) * 91 + seed) % 4096] - .5) * .01
                inside = np.abs(p[:, axis_g]) < half[axis_g] - .02
                out -= .02 * bump(near, .0045) * inside
                rubbed += (own - .5) * .5 + .25 * bump(near - .008, .003) * inside - .5 * bump(near, .005) * inside
        for spot in nails:
            d = np.linalg.norm(p - np.array(spot), axis=1)
            head = step(.0105, .0075, d)
            out = out * (1 - head) + .0025 * head - .003 * bump(d - .0125, .003)
            rubbed = rubbed - .75 * head - .3 * bump(d - .013, .004)
        return out, rubbed
    return carve


def rng_at(seed, a, b):
    r = Random(seed * 71)
    return r.uniform(-.7, .7) * a, r.uniform(-.8, .8) * b


def cast_iron(seed):
    def carve(p, v):
        pits = cloud(p * 90, seed)
        return (pits - .5) * .0016 - .0016 * step(.68, .8, noise(p * 130, seed + 2)), .7 * (cloud(p * 14, seed + 4) - .45)
    return carve


def lathe_iron(seed, flutes=None):
    def carve(u, v, a, r, y):
        p = np.stack([r * np.sin(a), y, r * np.cos(a)], 1)
        out, rubbed = cast_iron(seed)(p, v)
        if flutes:
            count, low, high, deep = flutes
            inside = step(low, low + .03, y) * step(high, high - .03, y)
            wave = np.abs(np.cos(a * count / 2))
            out = out - deep * wave * inside
            rubbed = rubbed + inside * (.35 * step(.25, .02, wave) - .35 * wave)
        return out, rubbed
    return carve


# ---------------------------------------------------------------- the props

WOOD, DARK, IRON = "#b98a55", "#7a5233", "#3d4450"
_furniture = (ROOT / "src/game/world/furniture.ts").read_text("utf8")
for name in ("WOOD", "DARK_WOOD"):
    found = re.search(rf"\b{name} = \"(#\w+)\"", _furniture)
    if found:
        globals()["DARK" if name == "DARK_WOOD" else name] = found[1]


def crate():
    prop = Prop("crate")
    dark = weathered(DARK) / weathered(WOOD)  # the game dyes it in the colour of its wood
    # Five planks on each side
    prop.box("panel", (1, 1, 1), (0, .5, 0), r=.012, fibre=0, carve=old_wood(3, 0, (.5, .5, .5), 7, gaps=(1, .2)), skip=((1, 1), (1, -1)), density=.62)
    prop.box("lid", (1, 1, 1), (0, .5, 0), r=.012, fibre=0, carve=old_wood(4, 0, (.5, .5, .5), 7, gaps=(2, .2)), skip=((0, 1), (0, -1), (2, 1), (2, -1), (1, -1)), density=.62)
    nail = lambda x, y: [(x, y, k * .03) for k in (1, -1)] + [(x, k * .045, y) for k in (1, -1)]
    for s in (1, -1):  # the first of its kind is baked: one that can be seen
        for y in (.045, .955):
            along_x = old_wood(11, 0, (.53, .045, .03), 5, nails=[n for x in (-.4, -.2, 0, .2, .4) for n in nail(x, .012)])
            prop.box("rail", (1.06, .09, .06), (0, y, s * .5), r=.008, carve=along_x, color=dark, levels=(0, 1))
            quarter = np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]], float)
            prop.box("rail", (1.06, .09, .06), (s * .5, y, 0), quarter, r=.008, carve=along_x, color=dark, levels=(0, 1))
        for e in (1, -1):
            post = old_wood(17, 1, (.05, .5, .05), 5, nails=[(k * .05, y, .01) for k in (1, -1) for y in (-.4, -.2, 0, .2, .4)] + [(.01, y, k * .05) for k in (1, -1) for y in (-.4, -.2, 0, .2, .4)])
            prop.box("post", (.1, 1, .1), (s * .5, .5, e * .5), r=.01, fibre=1, carve=post, color=dark, levels=(0, 1))
    # A board across the front and the back
    lean = np.arctan2(.72, .8)
    c, s = np.cos(lean), np.sin(lean)
    board = old_wood(23, 0, (.52, .04, .014), 4, nails=[(x, y, k * .014) for x in (-.47, .47) for y in (-.018, .018) for k in (1, -1)])
    prop.box("brace", (1.05, .08, .03), (0, .5, .508), np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]), r=.006, carve=board, color=dark, levels=(0, 1))
    prop.box("brace", (1.05, .08, .03), (0, .5, -.508), np.array([[-c, s, 0], [s, c, 0], [0, 0, -1]]), r=.006, carve=board, color=dark, levels=(0, 1))
    return prop


def barrel():
    prop = Prop("barrel")
    wood, count = np.ones(3), 16

    def staves(u, v, a, r, y):
        g = a / TAU * count
        which = np.floor(g + 1e-9).astype(int) % (count // 2)
        near = np.abs(g - np.round(g)) / count * TAU * r
        own = TABLE[which * 53 + 9]
        p = np.stack([np.sin(2 * a) * r, y * .07, np.cos(2 * a) * r], 1)
        out = (cloud(p * 34, 41) - .5) * .004 + (own - .5) * .007 - .014 * bump(near, .0045)
        top = np.abs(y - .48) / .48
        crack = bump(near - .03 - .02 * own, .002) * step(.55 + .3 * own, 1, top)
        out -= .008 * crack + .008 * step(.94, 1, top) * noise(np.stack([g * 2, y * 0, y * 0], 1), 6)
        return out, (own - .5) * .55 - .55 * bump(near, .006) - .5 * crack + .3 * step(.93, 1, top) + .3 * bump(near - .011, .004)
    prop.round("staves", [(.355, 0), (.392, .16), (.418, .32), (.426, .48), (.418, .64), (.392, .8), (.36, .96)], (24, 14, 8), ([0, 1, 2, 3, 4, 5, 6], [0, 2, 4, 6], [0, 3, 6]), 2, "wood", 1, wood, 1, staves)

    def rim(u, v, a, r, y):
        p = np.stack([np.sin(2 * a), y * 4, np.cos(2 * a)], 1)
        return -.006 * step(.4, .8, noise(p * 7, 8)), .5 * noise(p * 5, 9)
    prop.round("rim", [(.36, .96), (.335, .957), (.325, .925)], (24, 14, 8), ([0, 1, 2], [0, 2], [0, 2]), 2, "wood", 1, wood, 1, rim)

    def head(u, v, a, r, y):
        x, z = r * np.sin(a), r * np.cos(a)
        carve = old_wood(29, 2, (.33, .1, .33), 6, gaps=(0, .11))
        out, rubbed = carve(np.stack([x, y * 0, z], 1), np.zeros(len(u)), 1)
        bung = np.hypot(x - .05, z - .16)
        plug = step(.034, .03, bung)
        return out * (1 - plug) + .012 * plug - .004 * bump(bung - .036, .004), rubbed * (1 - plug) - .3 * bump(bung - .037, .005) + .1 * plug
    prop.round("head", [(.327, .925), (.0005, .925)], (24, 14, 8), (1, 1, 1), 1, "wood", 1, wood, 1, head, flat=.327)
    prop.sheets[-1].grain = lambda u, v: .327 * (1 - v)[:, None] * np.stack([np.sin(u * TAU), np.cos(u * TAU)], 1)

    def hoop(u, v, a, r, y):
        p = np.stack([np.sin(2 * a), v * .1, np.cos(2 * a)], 1)
        dent = (cloud(p * 5, 12) - .5) * .006
        rivet = np.hypot((u - .5) * 1.3, (v - .5) * .055)
        return dent + .004 * step(.009, .006, rivet), .8 * (cloud(p * 9, 13) - .5) + .35 * step(.4, .5, np.abs(v - .5))
    for low, r0, r1 in ((.05, .378, .392), (.24, .419, .428), (.67, .428, .419), (.86, .392, .379)):
        prop.round("hoop", [(r0 - .01, low), (r0, low + .001), (r1, low + .049), (r1 - .01, low + .05)], (24, 14, None), ([0, 1, 2, 3], [1, 2], 1), 2, "metal", .8, weathered("#5d5f66"), 0, hoop)
    return prop


def bench():
    prop = Prop("bench")
    lean = .12
    c, s = np.cos(lean), np.sin(lean)
    back = np.array([[1, 0, 0], [0, c, s], [0, -s, c]])
    for i in range(3):
        bolts = [(x, .027, z) for x in (-.85, .85) for z in (-.04, .04)]
        prop.box(f"seat{i % 2}", (2.1, .054, .165), (0, .535, -.2 + i * .2), r=.009, carve=old_wood(31 + i, 0, (1.05, .027, .082), 6, nails=bolts, deep=.8))
    for i in range(2):
        bolts = [(x, y, .023) for x in (-.85, .85) for y in (-.04, .04)]
        prop.box("back", (2.1, .165, .046), (0, .865 + i * .24, -.345 - i * .032), back, r=.009, carve=old_wood(37, 0, (1.05, .082, .023), 6, nails=bolts, deep=.8))
    even = lambda a, b: (lambda v: (np.full(len(v), a), np.full(len(v), b)))
    foot = lambda a, b: (lambda v: (a + .014 * step(.86, 1, v), b + .012 * step(.9, 1, v)))
    for x in (-.85, .85):
        at = (x, 0, 0)
        prop.rope("front", [(.2, .5), (.245, .36), (.205, .2), (.215, .1), (.27, 0)], foot(.019, .024), (8, 5, 4), (10, 5, 2), at, carve=cast_iron(51))
        prop.rope("rear", [(-.418, 1.2), (-.37, .95), (-.325, .7), (-.27, .47), (-.235, .3), (-.27, .12), (-.37, 0)], foot(.019, .023), (8, 5, 4), (14, 7, 3), at, carve=cast_iron(52))
        prop.rope("bar", [(-.29, .488), (.26, .488)], even(.02, .019), (8, 4, 4), (1, 1, 1), at, carve=cast_iron(53))
        prop.rope("arm", [(-.33, .735), (-.15, .745), (.08, .735), (.235, .7), (.27, .625), (.225, .575), (.18, .61), (.2, .645)], even(.021, .013), (8, 5, None), (18, 8, 1), at, carve=cast_iron(54))
        prop.rope("stay", [(.185, .495), (.115, .57), (.165, .66), (.13, .735)], even(.012, .013), (6, 4, None), (8, 4, 1), at, carve=cast_iron(55))
        prop.rope("curl", [(-.26, .44), (-.08, .4), (.04, .28), (-.02, .2), (-.09, .25), (-.05, .31)], even(.01, .012), (6, None, None), (14, 1, 1), at, carve=cast_iron(56))
        prop.rope("curl", [(.21, .44), (.13, .36), (.14, .27), (.19, .25), (.2, .3), (.17, .31)], even(.01, .011), (6, None, None), (12, 1, 1), at, carve=cast_iron(57))
    return prop


def lamp():
    prop = Prop("post", "lantern")
    iron, bronze = weathered("#414541"), weathered("#806648")
    base = [(.15, 0), (.152, .05), (.132, .08), (.13, .11), (.112, .125), (.1, .2), (.082, .34), (.072, .455), (.08, .468), (.08, .505), (.064, .52)]
    prop.round("base", base, (20, 12, 6), (list(range(11)), [0, 1, 4, 7, 9, 10], [0, 4, 10]), 4, color=iron, carve=lathe_iron(61, (12, .13, .45, .009)))
    shaft = [(.062, .52), (.043, 2.69), (.056, 2.71), (.074, 2.722), (.074, 2.748), (.056, 2.76)]
    prop.round("shaft", shaft, (16, 8, 5), ([0, 1, 2, 3, 4, 5], [0, 1, 3, 5], [0, 5]), 4, color=iron, carve=lathe_iron(62, (12, .56, 2.66, .006)), density=.36)
    prop.into("lantern")
    prop.round("cup", [(.056, -.14), (.075, -.12), (.1, -.07), (.165, -.025), (.195, -.008), (.2, .012), (.195, .032), (.14, .036)], (24, 12, 6), (list(range(8)), [0, 3, 5, 7], [0, 5, 7]), 4, color=iron, carve=lathe_iron(63))
    for i in range(6):
        a = i * TAU / 6 + TAU / 12
        turn = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
        prop.box("stile", (.022, .37, .018), (np.sin(a) * .158, .21, np.cos(a) * .158), turn, r=.005, stuff="metal", strong=.8, color=iron, dye=0, fibre=1, carve=lambda p, e, k: (cast_iron(64)(p, 0)[0], .4 * e), levels=(0, 1, 2), skip=((1, 1), (1, -1)))
    prop.round("ring", [(.15, .272), (.169, .272), (.169, .296), (.15, .296)], (24, 12, None), ([0, 1, 2, 3], [1, 2], 1), 4, color=bronze, carve=lathe_iron(65))
    roof = [(.15, .388), (.225, .386), (.236, .398), (.23, .414), (.19, .432), (.15, .468), (.115, .505), (.066, .528), (.05, .54), (.022, .552), (.046, .582), (.05, .6), (.036, .63), (.0005, .652)]
    prop.round("roof", roof, (24, 12, 6), (list(range(14)), [0, 2, 3, 5, 7, 10, 13], [0, 2, 7, 13]), 4, color=weathered("#435348"), carve=lathe_iron(66))
    return prop


def mushroom():
    prop = Prop("cap", "stem")
    ripple = lambda a, seed: noise(np.stack([np.cos(a) * 1.7 + 30 + seed, np.sin(a) * 1.7 + 30, a * 0], 1), 3) - .5
    top = [(.93, -.03), (.985, 0), (1, .05), (.97, .125), (.89, .205), (.76, .285), (.58, .355), (.38, .4), (.18, .42), (.0005, .423)]
    # Bent the same way as the gills, so that both meet at the rim
    wave = lambda p, n, a, out: np.stack([p[:, 0] * (1 + .24 * ripple(a, 0) * out), p[:, 1] + .21 * ripple(a, 9) * out, p[:, 2] * (1 + .24 * ripple(a, 0) * out)], 1)
    rng = Random(77)
    warts = [(np.sqrt(rng.uniform(.004, .8)), rng.uniform(0, TAU), rng.uniform(.018, .052), rng.random()) for _ in range(64)]

    def skin(u, v, a, r, y):
        x, z = r * np.sin(a), r * np.cos(a)
        p = np.stack([x, y, z], 1)
        fibre = noise(np.stack([np.cos(a) * 26, np.sin(a) * 26, r * 2.5], 1), 21)
        out = (cloud(p * 6, 22) - .5) * .018 + (fibre - .5) * .006
        rim = step(.82, 1, r)
        out -= .008 * rim * (.5 + .5 * np.cos(a * 84)) * step(.3, .1, v)
        rubbed = -.25 * (fibre - .4) - .2 * step(.55, .7, cloud(p * 11, 23))
        for away, turn, wide, own in warts:
            dx, dz = x - away * np.sin(turn), z - away * np.cos(turn)
            around = np.arctan2(dz, dx)
            edge = wide * (1 + .09 * np.sin(3 * around + own * 9) + .07 * np.sin(5 * around + own * 23))
            d = np.hypot(dx, dz) / edge
            on = step(1.08, .8, d)
            out += wide * .34 * on * (1 - .35 * d * d) * (.8 + .4 * noise(p * 40, 24)) - .004 * bump(d - 1.14, .1)
            rubbed = rubbed * (1 - on) + on * (.72 + .28 * own) - .22 * bump(d - 1.16, .1)
        return out, rubbed

    def flush(u, v):
        a = u * TAU
        rim = 1 - step(0, .34, v)
        r = 1 - v
        blotch = noise(np.stack([4 * r * np.sin(a), v * 0, 4 * r * np.cos(a)], 1), 31)
        shade = .66 + .5 * blotch
        return np.clip(np.stack([shade + rim * .5, shade + rim * .95, shade + rim * 1.3], 1), 0, 2) / 2  # CAP_LIGHT in real/props.ts
    prop.round("cap", top, (40, 20, 10), ([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [0, 2, 4, 6, 9], [0, 2, 5, 9]), 1, "flesh", 1, dye=1, carve=skin, bend=lambda p, n, a, v: wave(p, n, a, np.clip(np.hypot(p[:, 0], p[:, 2]), 0, 1)), isSmooth=False, flat=1., tint=flush, density=1.35)

    def gills(u, v, a, r, y):
        long = np.cos(a * 96)
        short = np.cos(a * 192) * step(.55, .8, r)
        lamella = np.maximum(step(-.2, .75, long), step(.1, .85, -long) * step(.5, .62, r) * (.75 + .25 * short))
        out = -.05 * (1 - lamella) * step(.97, .88, r) * step(.2, .3, r)
        return out, .35 * lamella - .3
    prop.round("gills", [(.2, .035), (.55, .06), (.8, .03), (.93, -.03)], (40, 20, 10), ([0, 1, 2, 3], [0, 2, 3], [0, 3]), 1, "flesh", 1, linear(srgb("#c9b998")), 0, gills, bend=lambda p, n, a, v: wave(p, n, a, np.clip(np.hypot(p[:, 0], p[:, 2]), 0, 1)), flat=-1.)
    prop.into("stem")

    def stalk(u, v, a, r, y):
        fibre = noise(np.stack([np.cos(2 * a) * 9, np.sin(2 * a) * 9, y * 2.2], 1), 25)
        torn = noise(np.stack([np.cos(2 * a) * 4, np.sin(2 * a) * 4, y * 11], 1), 26)
        scales = step(.52, .6, torn) * step(.75, .3, y)
        return (fibre - .5) * .02 + .007 * scales, .3 * (fibre - .5) + .35 * scales - .4 * step(.12, 0, y)
    line = [(.36, 0), (.39, .1), (.324, .22), (.252, .38), (.221, .6), (.228, .8), (.288, .95), (.384, 1)]
    sway = lambda p, n, a, v: p + np.stack([.0288 * np.sin(p[:, 1] * 5 + 1) * (1 - p[:, 1]) * 4 * p[:, 1], 0 * a, 0 * a], 1)
    prop.round("stem", line, (24, 12, 8), (list(range(8)), [0, 2, 4, 7], [0, 3, 7]), 2, "plaster", 1, weathered("#cfc3aa"), 0, stalk, bend=sway)
    return prop


def palm():
    prop = Prop("trunk")
    low, high = linear(srgb("#62513d")), linear(srgb("#978066"))
    pieces, rings = 4, 13

    def bark(offset):
        def carve(u, v, a, r, y):
            g = v * rings
            tilt = .28 * np.sin(2 * a + 1)
            k = (g + tilt * np.sin(np.pi * np.clip(v, 0, 1)) ** .3) % 1
            p = np.stack([np.cos(2 * a) * 2.2, np.sin(2 * a) * 2.2, v * 0], 1)
            fibre = noise(np.stack([np.cos(2 * a) * 13, np.sin(2 * a) * 13, g * .5], 1), 81)
            torn = noise(np.stack([np.cos(2 * a) * 5, np.sin(2 * a) * 5, np.floor(g) * 7.3], 1), 82)
            # Each old frond left a lip that is widest at its upper edge
            lip = k ** 1.6 * step(1, .9 - .12 * torn, k)
            out = .017 * lip * (.6 + .8 * torn) + .007 * (fibre - .5) - .012 * step(.6, .8, fibre) * k
            return out + .004 * (cloud(p * 3, 83) - .5), .55 * step(.55, .85, k) * lip - .5 * step(.16, .02, k) - .35 * step(.62, .8, fibre)
        return carve
    for i in range(pieces):
        a0, a1 = i / pieces, (i + 1) / pieces
        radius = lambda t: (.17 - .04 * t) * (1 + .32 * np.exp(-t * 18))
        cuts = [a0 + (a1 - a0) * k / 5 for k in range(6)]

        def bend(p, n, a, v, a0=a0, a1=a1):
            t = p[:, 1] / 4.6
            r = np.hypot(p[:, 0], p[:, 2])
            x = np.sin(a) * r
            return np.stack([t * t * 1.3 + x, t * 4.6 - .2 - x * t * .53, np.cos(a) * r], 1)
        prop.round("foot" if i == 0 else "trunk", [(radius(t), t * 4.6) for t in cuts], (16, 9, 5), (5, 3, 1), 2, "bark", .94, dye=1, carve=bark(i), bend=bend, around=1.,
                   tint=lambda u, v, a0=a0, a1=a1: low + (high - low) * (a0 + (a1 - a0) * v)[:, None], density=1.)
    return prop


PROPS = [crate, barrel, bench, lamp, mushroom, palm]


# ---------------------------------------------------------------- meshes and baking

def grid(us, vs):
    u, v = np.meshgrid(us, vs)
    n = len(us)
    start = np.arange(n * len(vs)).reshape(len(vs), n)[:-1, :-1].ravel()
    return u.ravel(), v.ravel(), start[:, None] + np.array([0, 1, n + 1, n])


def blender(p):
    return np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)


def pack(sheets):
    """A place in the square for every piece of picture, as large as fits."""
    sizes = {}
    for s in sheets:
        w, h = (2 * abs(s.flat),) * 2 if s.flat else s.size
        sizes.setdefault(s.key, (w * s.density, h * s.density))
    # Long pieces lie down
    lying = {k: h > w for k, (w, h) in sizes.items()}
    sizes = {k: (max(s), min(s)) for k, s in sizes.items()}
    order = sorted(sizes, key=lambda k: -sizes[k][1])

    def lay(scale):
        places, shelves, y = {}, [], 0
        for k in order:
            w, h = (int(np.ceil(m * scale)) + 2 * GAP for m in sizes[k])
            if w > TILE:
                return None
            shelf = next((s for s in shelves if s[0] + w <= TILE and h <= s[2]), None)
            if not shelf:
                shelf = [0, y, h]
                shelves.append(shelf)
                y += h
                if y > TILE:
                    return None
            places[k] = (shelf[0] + GAP, shelf[1] + GAP, w - 2 * GAP, h - 2 * GAP)
            shelf[0] += w
        return places
    a, b = 1., 8000.
    for _ in range(40):
        m = (a + b) / 2
        a, b = (m, b) if lay(m) else (a, m)
    print(f"  {a:.0f} pixels to a metre", flush=True)
    return lay(a), lying


def on_picture(sheet, u, v, place, lying):
    if sheet.flat:
        u, v = .5 + .5 * (1 - v if sheet.flat > 0 else np.interp(v, [0, 1], [.2, 1])) * np.sin(u * TAU), .5 + .5 * (1 - v if sheet.flat > 0 else np.interp(v, [0, 1], [.2, 1])) * np.cos(u * TAU)
    if lying[sheet.key]:
        u, v = v, 1 - u
    x, y, w, h = place[sheet.key]
    return np.stack([x + u * w, y + v * h], 1)  # pixels from the top left


def mesh_of(name, parts):
    """parts: points, faces, normals, and a dict of things that every point has."""
    points = np.concatenate([p[0] for p in parts])
    start = np.r_[0, np.cumsum([len(p[0]) for p in parts])]
    faces = np.concatenate([p[1] + s for p, s in zip(parts, start)])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(blender(points).tolist(), [], faces.tolist())
    mesh.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
    return mesh, [np.concatenate([p[k] for p in parts]) for k in range(2, len(parts[0]))]


def fine(sheets):
    """The sculpture. Of pieces that share a place only the first has to be sharp."""
    seen, parts = set(), []
    for s in sheets:
        cell = .0042 if s.key not in seen else .014
        seen.add(s.key)
        nu, nv = (int(np.clip(m / cell, 4, 420)) for m in s.size)
        if s.key == "gills":
            nu, nv = 1536, 70
        if s.key == "cap":
            nu, nv = 900, 330
        u, v, faces = grid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1))
        p, _, rubbed = s.at(u, v, True)
        parts.append((p, faces, np.clip(.5 + .5 * rubbed, 0, 1)))
    mesh, (worn,) = mesh_of("sculpture", parts)
    mesh.attributes.new("worn", "FLOAT", "POINT").data.foreach_set("value", worn.astype(np.float32))
    work = bmesh.new()
    work.from_mesh(mesh)
    bmesh.ops.remove_doubles(work, verts=work.verts, dist=2e-5)
    work.to_mesh(mesh)
    work.free()
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), bool))
    return mesh


def coarse(name, sheets, level, places, lying, corner):
    parts, seen = [], set()
    for s in sheets:
        isFirst = s.key not in seen
        seen.add(s.key)
        if s.lines[level] is None:
            continue
        us, vs = s.lines[level]
        u, v, faces = grid(np.asarray(us, float), np.asarray(vs, float))
        p, n, _ = s.at(u, v, False)
        if level and hasattr(s, "straight"):
            n = np.tile(s.straight, (len(u), 1))
        if n is None:
            e = 1e-3
            ahead = lambda du, dv: s.at(np.clip(u + du, 0, 1), np.clip(v + dv, 0, 1), False)[0] - s.at(np.clip(u - du, 0, 1), np.clip(v - dv, 0, 1), False)[0]
            n = np.cross(ahead(e, 0), ahead(0, e))
            long = np.linalg.norm(n, axis=1, keepdims=True)
            n = np.where(long > 1e-12, n / np.maximum(long, 1e-12), [0, 1, 0])
        if s.flat and s.flat > 0:
            n[v > .999] = [0, 1, 0]
        at = on_picture(s, u, v, places, lying)
        inside = at / TILE + (0 if isFirst else 3)
        whole = (at + corner) / (TILE * ACROSS, TILE * DOWN)
        parts.append((p, faces, n, inside, whole, s.grain(u, v), s.color(u, v), np.full(len(u), s.kind)))
    mesh, (normal, inside, whole, grain, color, kind) = mesh_of(name, parts)
    loops = np.empty(len(mesh.loops), np.int32)
    mesh.loops.foreach_get("vertex_index", loops)
    for layer, uv in (("picture", whole), ("grain", grain), ("bake", inside)):
        at = uv[loops] * [1, -1] + [0, 1]  # glTF counts from the top
        mesh.uv_layers.new(name=layer).data.foreach_set("uv", at.astype(np.float32).ravel())
    paint = mesh.color_attributes.new("paint", "FLOAT_COLOR", "POINT")
    paint.data.foreach_set("color", np.c_[color, np.ones(len(color))].astype(np.float32).ravel())
    mesh.attributes.new("_STUFF", "FLOAT", "POINT").data.foreach_set("value", kind.astype(np.float32))
    mesh.normals_split_custom_set_from_vertices(blender(normal).tolist())
    return mesh


def bake(prop, places, lying):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = .016
    scene.render.bake.max_ray_distance = .07
    scene.render.bake.margin = GAP - 1
    fields = []
    for sheets in prop.nodes.values():
        high = bpy.data.objects.new("High", fine(sheets))
        low = bpy.data.objects.new("Low", coarse("low", sheets, 0, places, lying, (0, 0)))
        low.data.uv_layers.active = low.data.uv_layers["bake"]
        target = bpy.data.materials.new("Target")
        target.use_nodes = True
        picture = target.node_tree.nodes.new("ShaderNodeTexImage")
        target.node_tree.nodes.active = picture
        low.data.materials.append(target)
        source = bpy.data.materials.new("Worn")
        source.use_nodes = True
        nodes, links = source.node_tree.nodes, source.node_tree.links
        worn, light = nodes.new("ShaderNodeAttribute"), nodes.new("ShaderNodeEmission")
        worn.attribute_name = "worn"
        links.new(worn.outputs["Fac"], light.inputs["Color"])
        links.new(light.outputs[0], nodes.get("Material Output").inputs[0])
        high.data.materials.append(source)
        for thing in (high, low):
            bpy.context.collection.objects.link(thing)
            thing.select_set(True)
        bpy.context.view_layer.objects.active = low
        found = []
        for kind, samples in (("NORMAL", 8), ("AO", 48), ("EMIT", 8)):
            scene.cycles.samples = samples
            image = bpy.data.images.new(kind, TILE, TILE, alpha=True, float_buffer=True, is_data=True)
            image.generated_color = (0, 0, 0, 0)
            picture.image = image
            bpy.ops.object.bake(type=kind)
            field = np.empty((TILE, TILE, 4), np.float32)
            image.pixels.foreach_get(field.ravel())
            found.append(field[::-1])
            bpy.data.images.remove(image)
        fields.append(found)
        print(f"  {len(high.data.polygons)} faces onto {len(low.data.polygons)}", flush=True)
        for thing in (high, low):
            bpy.data.objects.remove(thing)
    out = np.tile(np.array([.5, .5, .5], np.float32), (TILE, TILE, 1))
    for normal, ao, worn in fields:
        on = worn[:, :, 3] > .5
        n = normal[:, :, :3] * 2 - 1
        n[:, :, :2] *= (1 / np.maximum(n[:, :, 2:3], .35))  # as slopes, up to about 45 degrees
        light = np.clip(ao[:, :, 0] / .92, 0, 1) ** 1.15
        rubbed = worn[:, :, 0] - .5
        blue = .5 * light + np.where(rubbed > 0, rubbed * light, rubbed * .6)
        out[on] = np.stack([n[:, :, 0] * .5 + .5, n[:, :, 1] * .5 + .5, blue], -1)[on]
    return np.clip(out, 0, 1)


def main():
    isPainted = "shapes" not in sys.argv
    bpy.ops.wm.read_factory_settings(use_empty=True)
    atlas = np.full((TILE * DOWN, TILE * ACROSS, 4), .5, np.float32)
    atlas[:, :, 3] = 1
    built = []
    for i, make in enumerate(PROPS):
        print(make.__name__, flush=True)
        prop = make()
        places, lying = pack([s for sheets in prop.nodes.values() for s in sheets])
        corner = (i % ACROSS * TILE, i // ACROSS * TILE)
        if isPainted:
            atlas[corner[1]:corner[1] + TILE, corner[0]:corner[0] + TILE, :3] = bake(prop, places, lying)
        for name, sheets in prop.nodes.items():
            for level in range(3):
                mesh = coarse(f"{name}{level}", sheets, level, places, lying, corner)
                mesh.uv_layers.remove(mesh.uv_layers["bake"])
                mesh.color_attributes.active_color = mesh.color_attributes["paint"]
                built.append(bpy.data.objects.new(f"{name}{level}", mesh))
                print(f"  {name}{level}: {2 * len(mesh.polygons)} triangles", flush=True)
    for thing in built:
        bpy.context.collection.objects.link(thing)
    if isPainted:
        image = bpy.data.images.new("props", TILE * ACROSS, TILE * DOWN, is_data=True)
        image.pixels.foreach_set(atlas[::-1].ravel())
        image.file_format = "WEBP"
        image.filepath_raw = str(OUT / "props.webp")
        image.save(quality=88)
    bpy.ops.export_scene.gltf(filepath=str(OUT / "props.glb"), export_format="GLB", export_materials="NONE", export_attributes=True, export_vertex_color="ACTIVE", export_active_vertex_color_when_no_material=True, export_animations=False)
    for name in ("props.webp", "props.glb"):
        print(name, (OUT / name).stat().st_size, flush=True)


main()
