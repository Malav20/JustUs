"""Models what stands in the north: rocks and cliffs, guard rails and signs, the bridge, and the houses, boats and
parasols at the beach.

    blender -b -P models.py -- <folder for raw data> <names of models ...>

Pieces of rail are 4 metres long, along z, and turn their front (+x) to the road. Houses and signs turn theirs to +z."""
import json
import math
import os
import random
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "world"), os.path.join(HERE, "..", "city")]
import facade
import kit
from build import Look, Model, measure
from facade import CASEMENT, CONCRETE, DARK, DOOR, IRON, PLASTER, STONE, Hole, balcony, front, pane, spread, windows

RAW, *WANTED = sys.argv[sys.argv.index("--") + 1:]
ROCK = Look("#ffffff", 0.9, 0, "rock")
ZINC, DULL, STEEL = Look("#a9adaf", 0.42, 0.85), Look("#8b8f90", 0.55, 0.8), Look("#5d6266", 0.45, 0.7)
WHITE, RED, BLUE, BLACK = Look("#eceae4", 0.5), Look("#a81d1c", 0.5), Look("#0b3f8c", 0.45), Look("#141517", 0.6)
WOOD, GREY_WOOD, TILE = Look("#6b4a2f", 0.75), Look("#8a7d6c", 0.85), Look("#a5553a", 0.85)
MIRROR = Look("#f4a21a", 0.2)


# ── rock ──────────────────────────────────────────────────────────────────────

def ball(level):
    """Points on a ball, evenly, and the triangles between them."""
    t = (1 + 5 ** 0.5) / 2
    p = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    p = [np.array(v) / np.linalg.norm(v) for v in p]
    for _ in range(level):
        seen, more = {}, []
        def mid(a, b):
            key = (min(a, b), max(a, b))
            if key not in seen:
                v = p[a] + p[b]
                seen[key] = len(p)
                p.append(v / np.linalg.norm(v))
            return seen[key]
        for a, b, c in f:
            ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
            more += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        f = more
    return np.array(p), np.array(f)


def lumps(p, seed, long):
    """Smooth noise in space, about -1 to 1. long: size of its lumps."""
    q = p / long
    base = np.floor(q).astype(np.int64)
    f = q - base
    t = f * f * f * (f * (f * 6 - 15) + 10)
    total = np.zeros(len(p))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                n = (base[:, 0] + dx) * 374761393 + (base[:, 1] + dy) * 668265263 + (base[:, 2] + dz) * 2147483647 + seed * 1274126177
                n = (n ^ (n >> 13)) * 1103515245
                n = (n ^ (n >> 16)) & 0xFFFFFF
                a, b = (n & 0xFFF) / 4096 * 2 * math.pi, (n >> 12) / 2048 - 1
                c = np.sqrt(np.maximum(0, 1 - b * b))
                way = (f[:, 0] - dx) * np.cos(a) * c + (f[:, 1] - dy) * b + (f[:, 2] - dz) * np.sin(a) * c
                total += way * (t[:, 0] if dx else 1 - t[:, 0]) * (t[:, 1] if dy else 1 - t[:, 1]) * (t[:, 2] if dz else 1 - t[:, 2])
    return total * 1.6


def broken(p, dice, count, low, high, rise=1.0):
    """Cuts flat pieces off a ball."""
    for _ in range(count):
        way = dice.normal(size=3)
        way[1] *= rise
        way /= np.linalg.norm(way)
        over = p @ way - np.quantile(p @ way, dice.uniform(low, high))
        p = p - np.maximum(over, 0)[:, None] * way * 0.96
    return p


def rock(seed, size, cuts, layers=0.0, up=0.0):
    """A ball that is cut flat on many sides, as rock breaks. layers: how far beds of rock stand out."""
    def make(near):
        dice = np.random.default_rng(seed)
        p, f = ball((7 if layers else 5) if near else (6 if layers else 4))
        p = broken(p, dice, cuts, 0.8, 0.96, 0.3 if layers else 1) * size
        long = min(size)
        middle = np.linalg.norm(p, axis=1, keepdims=True)
        push = 0.16 * long * lumps(p, seed, long * 1.1) + 0.07 * long * lumps(p, seed + 1, long * 0.45)
        # Cracks: where the noise changes its sign
        push -= 0.045 * long * np.clip(1 - np.abs(lumps(p, seed + 2, long * 0.7)) * 9, 0, 1)
        push -= 0.022 * long * np.clip(1 - np.abs(lumps(p, seed + 3, long * 0.3)) * 6, 0, 1)
        if layers:
            bed = p[:, 1] / 2.4 + 0.22 * p[:, 0] / 2.4 + 0.5 * lumps(p, seed + 4, 7)
            step, number = bed - np.floor(bed), np.floor(bed)
            soft = lambda t: t * t * (3 - 2 * t)
            shelf = soft(np.clip(step * 4, 0, 1)) - soft(np.clip((step - 0.7) / 0.3, 0, 1))
            # Upright blocks in every bed, each a little further out or in
            block = lumps(np.stack([p[:, 0], number * 9.7, p[:, 2]], 1), seed + 5, 2.6)
            push += layers * (shelf * (0.6 + 0.4 * np.sin(number * 2.4)) + np.clip(block * 5, -1, 1) * 0.55)
        p = p + p / np.maximum(middle, 0.01) * push[:, None]
        p[:, 1] += up
        ways = np.zeros_like(p)
        a, b, c = p[f[:, 0]], p[f[:, 1]], p[f[:, 2]]
        n = np.cross(b - a, c - a)
        for k in range(3):
            np.add.at(ways, f[:, k], n)
        ways /= np.linalg.norm(ways, axis=1, keepdims=True) + 1e-9
        m = Model()
        m.corners(p[f], ways[f], ROCK)
        return m
    return make


# ── along the roads ───────────────────────────────────────────────────────────

W = [(-0.04, -0.155), (0.02, -0.15), (0.045, -0.12), (0.045, -0.085), (-0.03, -0.03), (-0.03, 0.03), (0.045, 0.085), (0.045, 0.12), (0.02, 0.15), (-0.04, 0.155)]


def guard(near):
    m = Model()
    with m.at(0.06, 0.6, 0):
        m.sweep(W, 4.02, ZINC, step=2 if near else 4)
        m.sweep([(x - 0.004, y) for x, y in reversed(W)], 4.02, DULL, step=4)
    for z in (-1, 1):
        m.box((0.12, 1.2, 0.06), DULL, -0.09, -0.45, z, step=0.8)
        if near:
            m.box((0.07, 0.2, 0.1), DULL, 0.0, 0.5, z, step=9)
            m.box((0.012, 0.07, 0.09), MIRROR, 0.115, 0.565, z, step=9)
    return m


def median(near):
    side = [(0.31, -0.2), (0.31, 0.06), (0.25, 0.1), (0.13, 0.36), (0.09, 0.93), (0.07, 0.95)]
    m = Model()
    m.sweep(side + [(-x, y) for x, y in side[::-1]], 4.0, CONCRETE, step=1.3 if near else 4, is_flat=True)
    if near:
        m.box((0.05, 0.1, 0.1), MIRROR, 0, 0.95, 0, step=9)
    return m


def parapet(near):
    """The edge of the bridge: a kerb of concrete and three bars."""
    m = Model()
    m.box((0.5, 0.75, 4.0), CONCRETE, -0.05, -0.45, 0, 0.02 if near else 0, step=1.4 if near else 4)
    for y, r in ((0.62, 0.035), (0.92, 0.035), (1.24, 0.05)):
        m.tube([(-0.05, y, -2), (-0.05, y, 2)], r, WHITE, 8 if near else 4)
    for z in (-1, 1):
        m.box((0.05, 1.0, 0.11), WHITE, -0.13, 0.28, z, step=2)
    return m


def stonewall(near):
    """Along a mountain road: large blocks of stone with gaps, and a coping."""
    m, dice = Model(), random.Random(3)
    m.box((0.46, 0.95, 4.0), STONE, 0, -0.4, 0, step=1.2 if near else 4, skip="-y -z +z")
    z = -2.0
    while z < 1.95:
        long = min(dice.uniform(0.6, 0.95), 2.0 - z)
        m.box((0.56 + dice.uniform(-0.02, 0.02), 0.16 + dice.uniform(0, 0.03), long - 0.02), STONE, 0, 0.54, z + long / 2, 0.025 if near else 0, step=4)
        z += long
    return m


def marker(near):
    """The white posts beside a road. Their reflectors face along it."""
    m = Model()
    m.box((0.12, 0.72, 0.05), WHITE, 0, 0, 0, 0.012 if near else 0)
    m.box((0.122, 0.2, 0.052), BLACK, 0, 0.72, 0)
    m.box((0.12, 0.09, 0.05), WHITE, 0, 0.92, 0, 0.012 if near else 0)
    for s in (-1, 1):
        m.box((0.05, 0.14, 0.004), MIRROR if s < 0 else WHITE, 0, 0.75, s * 0.028, step=9)
    return m


def arrow(sign):
    def make(near):
        m = Model()
        for x in (-0.28, 0.28):
            m.tube([(x, -0.3, -0.05), (x, 1.5, -0.05)], 0.03, DULL, 7 if near else 4)
        m.box((0.92, 0.92, 0.03), WHITE, 0, 0.72, 0, 0.01 if near else 0)
        # A bent bar, pointing where the road goes
        for s in (1, -1):
            y, x = 1.18, -sign * 0.2
            a, b = (x, y), (x + sign * 0.36, y + 0.0)
            tip = [(x, y + s * 0.4), (x + sign * 0.22, y + s * 0.4), (x + sign * 0.52, y), (x + sign * 0.3, y)]
            spots = [(px, py, 0.02) for px, py in tip]
            if np.cross(np.subtract(spots[1], spots[0]), np.subtract(spots[2], spots[1]))[2] < 0:
                spots = spots[::-1]
            m.quad(*spots, RED, step=9)
        return m
    return make


def board(near):
    m = Model()
    for x in (-1.0, 1.0):
        m.tube([(x, -0.4, -0.05), (x, 2.4, -0.05)], 0.05, WOOD, 8 if near else 4, ends=True)
    m.box((2.86, 1.3, 0.09), Look("#4a2d18", 0.55), 0, 1.2, 0.01, 0.02 if near else 0, step=9)
    return m


def gantry_wide(near):
    """Over the whole highway."""
    m, n = Model(), 8 if near else 5
    for x in (-14.6, 14.6):
        m.box((1.0, 1.3, 1.0), CONCRETE, x, -0.5, 0, 0.05 if near else 0)
        for z in (-0.35, 0.35):
            m.tube([(x, 0.7, z), (x, 7.8, z)], 0.14, ZINC, n)
        for y in np.arange(1.2, 7.4, 1.2):
            m.tube([(x, y, -0.35), (x, y + 1.0, 0.35)], 0.04, ZINC, 5 if near else 3)
    for y in (7.0, 8.2):
        for z in (-0.35, 0.35):
            m.tube([(-14.6, y, z), (14.6, y, z)], 0.09, ZINC, n, step=8)
    for i, x in enumerate(np.arange(-14.0, 14.0, 1.4)):
        for z in (-0.35, 0.35):
            m.tube([(x, 7.0 if i % 2 else 8.2, z), (x + 1.4, 8.2 if i % 2 else 7.0, z)], 0.035, ZINC, 5 if near else 3)
    m.box((8.8, 2.7, 0.08), STEEL, -6.4, 5.75, 0.3, step=9)
    return m


# ── the bridge ────────────────────────────────────────────────────────────────

def pylon(near):
    """Two legs that lean together above the road. The road is at 0, the bottom of the bay far below."""
    m = Model()
    def leg(points, sizes, look=CONCRETE):
        for (a, sa), (b, sb) in zip(zip(points, sizes), zip(points[1:], sizes[1:])):
            corners = lambda p, s: [np.array((p[0] + dx * s[0] / 2, p[1], p[2] + dz * s[1] / 2)) for dx, dz in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
            low, high = corners(a, sa), corners(b, sb)
            for i in range(4):
                j = (i + 1) % 4
                m.quad(low[i], low[j], high[j], high[i], look, step=3 if near else 12)
        top = corners(points[-1], sizes[-1])
        m.quad(top[0], top[1], top[2], top[3], look, step=9)
    for s in (-1, 1):
        leg([(s * 11, -48, 0), (s * 16.6, -4, 0), (s * 16.4, 2, 0), (s * 2.3, 46, 0), (s * 1.9, 52, 0)], [(4.2, 6), (3.2, 5), (3.0, 4.8), (2.2, 4.0), (2.2, 3.6)])
    m.box((36, 3.2, 4.6), CONCRETE, 0, -5.6, 0, 0.1 if near else 0, step=4)
    m.box((3.6, 11.5, 3.2), CONCRETE, 0, 40.5, 0, 0.1 if near else 0, step=4)
    m.box((22, 7, 14), CONCRETE, 0, -36, 0, 0.3 if near else 0, step=6)
    m.tube([(0, 52, 0), (0, 55, 0)], 0.08, STEEL, 6)
    m.box((0.5, 0.5, 0.5), RED, 0, 55, 0, step=9)
    return m


def pier(near):
    m = Model()
    m.box((27.5, 1.6, 2.6), CONCRETE, 0, -3.5, 0, 0.1 if near else 0, step=4)
    for x in (-8, 8):
        m.tube([(x, -46, 0), (x, -3.4, 0)], 1.25, CONCRETE, 16 if near else 8, step=6)
    return m


def cable(near):
    m = Model()
    m.tube([(0, 0, -2), (0, 0, 2)], 0.085, WHITE, 7 if near else 4, step=9)
    return m


# ── at the sea ────────────────────────────────────────────────────────────────

def roof(m, w, d, y, high, near, over=0.45, step=0.32):
    """A roof of clay tiles. Its ridge goes along x."""
    lean = d / 2 + over
    for s in (1, -1):
        z0, z1 = s * lean - d / 2, -d / 2
        low = y - over * high / (d / 2)
        rows = max(4, round(math.hypot(lean, high) / step)) if near else 1
        for i in range(rows):
            a, b = i / rows, (i + 1) / rows
            p = lambda t, up: (low + (y + high - low) * t + up, z0 + (z1 - z0) * t)
            (ya, za), (yb, zb) = p(a, 0.05 if near else 0.03), p(b, 0.0 if near else 0.03)
            spots = [(-w / 2 - over, ya, za), (w / 2 + over, ya, za), (w / 2 + over, yb, zb), (-w / 2 - over, yb, zb)]
            m.quad(*(spots if s > 0 else [spots[1], spots[0], spots[3], spots[2]]), TILE, step=5)
            if near:
                edge = [(-w / 2 - over, ya - 0.05, za), (w / 2 + over, ya - 0.05, za), (w / 2 + over, ya, za), (-w / 2 - over, ya, za)]
                m.quad(*(edge if s > 0 else [edge[1], edge[0], edge[3], edge[2]]), TILE, step=9)
        if near:  # round tiles, in lines up the slope
            for x in np.arange(-w / 2 - over + 0.12, w / 2 + over, 0.27):
                m.tube([(x, low + 0.05, z0), (x, y + high + 0.02, z1)], 0.052, TILE, 5, step=9)
        under = [(-w / 2 - over, low - 0.03, z0), (w / 2 + over, low - 0.03, z0), (w / 2 + over, y + high - 0.03, z1), (-w / 2 - over, y + high - 0.03, z1)]
        m.quad(*(under[::-1] if s > 0 else under), WOOD, step=9)
    m.tube([(-w / 2 - over, y + high + 0.03, -d / 2), (w / 2 + over, y + high + 0.03, -d / 2)], 0.13, TILE, 8 if near else 4, step=9)


def gable(m, x, s, y, high, z0, z1):
    """The wall under a roof, in strips, so that the shade under the roof stays there."""
    k, mid, half = 5, (z0 + z1) / 2, abs(z1 - z0) / 2
    y -= 0.08  # or its edge would be inside the roof
    for i in range(k):
        a, b = i / k, (i + 1) / k
        spots = [(x, y + high * a, mid + s * half * (1 - a)), (x, y + high * a, mid - s * half * (1 - a)), (x, y + high * b, mid - s * half * (1 - b)), (x, y + high * b, mid + s * half * (1 - b))]
        uv = [(q[2] / 2, q[1] / 2) for q in spots]
        m.quad(*spots, PLASTER, uv, step=9, normals=[(s, 0, 0)] * 4)


def shutters(m, hole, near, look):
    if not near:
        return
    wide = (hole.x1 - hole.x0) / 2
    for x in (hole.x0 - wide / 2 - 0.03, hole.x1 + wide / 2 + 0.03):
        m.box((wide, hole.y1 - hole.y0, 0.05), look, x, hole.y0, 0.035, 0.01, step=9, skip="-z")
        for k in range(int((hole.y1 - hole.y0) / 0.11) - 1):
            m.box((wide - 0.12, 0.05, 0.02), look, x, hole.y0 + 0.09 + k * 0.11, 0.065, step=9, skip="-z")


def cottage(kind):
    w, d, floors_, shade = [(10.5, 8, 2, "#2f6f8f"), (9, 8.5, 2, "#4d6b45"), (12, 7.5, 1, "#8c3b2a")][kind]
    def make(near):
        m, look, top = Model(), Look(shade, 0.6), 0.5 + 2.95 * floors_
        rows, n = [0.5 + 2.95 * i for i in range(floors_)], 4 if kind != 1 else 3
        holes = windows(w, n, 0.95, rows, 1.35, 0.95, kind=CASEMENT, deep=0.22, sill=facade.TRIM)
        # The door, and tall ones to the balcony
        door = holes[1]
        door.x0, door.x1, door.y0, door.y1, door.sill, door.kind = door.x0 - 0.05, door.x1 + 0.05, 0.5, 2.75, None, DOOR
        if floors_ > 1:
            for hole in holes[n + 1:n + 3]:
                hole.y0 = rows[1] + 0.08
                hole.sill = None
        front(m, -w / 2, w / 2, -3, top, holes, PLASTER, near, step=2.4)
        for hole in holes:
            if hole is not door:
                shutters(m, hole, near, look)
        if floors_ > 1:
            middle = (holes[n + 1].x0 + holes[n + 2].x1) / 2
            balcony(m, middle, rows[1] + 0.04, holes[n + 2].x1 - holes[n + 1].x0 + 1.2, 1.25, near)
        else:  # a porch
            for x in np.linspace(-w / 2 + 0.3, w / 2 - 0.3, 4):
                m.box((0.16, 2.6, 0.16), WOOD, x, 0.3, 2.3, 0.02 if near else 0, step=9)
            a, b, c, e = (-w / 2 - 0.2, 2.9, 2.6), (w / 2 + 0.2, 2.9, 2.6), (w / 2 + 0.2, 3.35, 0), (-w / 2 - 0.2, 3.35, 0)
            m.quad(a, b, c, e, TILE, step=3)
            m.quad(*[(x, y - 0.06, z) for x, y, z in (e, c, b, a)], WOOD, step=5)
        for yaw, wide, deep, count in ((90, d, w, 2), (180, w, d, 3), (270, d, w, 2)):
            with m.at(*((w / 2, 0, -d / 2) if yaw == 90 else (0, 0, -d) if yaw == 180 else (-w / 2, 0, -d / 2)), yaw):
                side = windows(wide, count, 0.95, rows, 1.35, 0.95, kind=CASEMENT, deep=0.22 if near else 0, sill=facade.TRIM)
                front(m, -wide / 2, wide / 2, -3, top, side, PLASTER, near, step=2.4)
                for hole in side:
                    shutters(m, hole, near, look)
        high = d * 0.21
        gable(m, -w / 2, -1, top, high, 0, -d)
        gable(m, w / 2, 1, top, high, 0, -d)
        roof(m, w, d, top, high, near)
        m.box((0.8, 1.7, 0.6), PLASTER, w * 0.27, top + 0.3, -d * 0.62, step=9, skip="-y")
        m.box((0.95, 0.12, 0.75), TILE, w * 0.27, top + 2.0, -d * 0.62, step=9)
        # A terrace of stone, with steps down and pots
        m.box((w + 1.6, 3.4, 3.2), STONE, 0, -3, 1.6, step=2.4, skip="-y")
        for i in range(3):
            m.box((2.2, 0.14, 0.34), STONE, door.x0 + 0.5, 0.26 - 0.14 * (i + 1), 3.2 + 0.17 + 0.34 * i, step=9)
        if near:
            dice = random.Random(kind)
            for x in (-w / 2 + 0.6, w / 2 - 0.6, door.x1 + 0.7):

                with m.at(x, 0, 0.6):
                    m.spin([(0.18, 0.4), (0.27, 0.85), (0.24, 0.87), (0.2, 0.8), (0.0, 0.8)], TILE, 10)
                    for _ in range(26):
                        a, r, h = dice.uniform(0, 6.28), dice.uniform(0.05, 0.38), dice.uniform(0.9, 1.45)
                        p = np.array((math.cos(a) * r, h, math.sin(a) * r))
                        t = np.array((math.cos(a + 1.3), dice.uniform(-0.3, 0.3), math.sin(a + 1.3))) * 0.11
                        o = np.array((math.cos(a), 0.9, math.sin(a))) * 0.1
                        m.quad(p - t - o, p + t - o, p + t + o, p - t + o, Look("#b5306a" if dice.random() < 0.45 else "#3d6326", 0.8), step=9)
        return m
    return make


def lighthouse(near):
    m, n = Model(), 32 if near else 14
    m.spin([(5.2, -3), (5.2, 0.5), (4.9, 0.6), (0, 0.6)], STONE, n)
    # White and red bands, slimmer towards the top
    r = lambda y: 2.9 - 1.15 * (y / 19) ** 0.8
    marks = [0.6, 4.6, 8.4, 12.0, 15.6, 19.0]
    for i, (a, b) in enumerate(zip(marks, marks[1:])):
        m.spin([(r(y), y) for y in np.linspace(a, b, 5 if near else 3)], RED if i % 2 else WHITE, n)
    m.spin([(1.75, 18.6), (2.6, 19.1), (2.7, 19.3), (0.0, 19.3)], WHITE, n)
    for i in range(16 if near else 8):
        a = i / (16 if near else 8) * 2 * math.pi
        m.tube([(2.55 * math.cos(a), 19.3, 2.55 * math.sin(a)), (2.55 * math.cos(a), 20.35, 2.55 * math.sin(a))], 0.025, BLACK, 5 if near else 3)
    for y in (19.8, 20.35):
        m.tube([(2.55 * math.cos(a), y, 2.55 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, n + 1)], 0.03, BLACK, 5 if near else 3)
    m.spin([(1.35, 19.3), (1.35, 20.1)], WHITE, n)
    m.spin([(1.3, 20.1), (1.3, 22.3)], Look("#0c1a20", 0.05), n)
    m.spin([(0.45, 20.3), (0.5, 21.2), (0.45, 22.1)], Look("#fff2c8", 0.2), 12)
    for i in range(8):
        a = i / 8 * 2 * math.pi
        m.tube([(1.33 * math.cos(a), 20.1, 1.33 * math.sin(a)), (1.33 * math.cos(a), 22.3, 1.33 * math.sin(a))], 0.045, WHITE, 5 if near else 3)
    m.spin([(1.65, 22.25), (1.5, 22.6), (0.75, 23.5), (0.12, 23.9), (0.1, 24.6), (0, 24.7)], RED, n)
    for y, a in ((6.4, 0), (10.1, 0.6), (13.6, -0.4)):
        with m.at(math.sin(a) * (r(y) - 0.05), y, math.cos(a) * (r(y) - 0.05), math.degrees(a)):
            m.box((0.75, 1.1, 0.24), WHITE, 0, 0, 0, 0.02 if near else 0, step=9)
            m.box((0.5, 0.85, 0.03), Look("#0c1418", 0.06), 0, 0.12, 0.12, step=9)
    with m.at(0, 0.6, r(0.6)):
        m.box((1.5, 2.5, 0.5), WHITE, 0, 0, 0, 0.03 if near else 0, step=9)
        m.box((1.0, 2.1, 0.05), Look("#234a63", 0.5), 0, 0, 0.26, step=9)
    # The keeper's house
    with m.at(9, 0.4, 1.5, 0):
        holes = windows(8, 3, 0.9, [0], 1.3, 0.95, kind=CASEMENT, deep=0.2, sill=facade.TRIM)
        front(m, -4, 4, -3, 3.1, holes, PLASTER, near, step=2.4)
        for yaw, wide, x, z in ((90, 5, 4, -2.5), (180, 8, 0, -5), (270, 5, -4, -2.5)):
            with m.at(x, 0, z, yaw):
                front(m, -wide / 2, wide / 2, -3, 3.1, [], PLASTER, near, step=2.4)
        gable(m, -4, -1, 3.1, 1.3, 0, -5)
        gable(m, 4, 1, 3.1, 1.3, 0, -5)
        roof(m, 8, 5, 3.1, 1.3, near, 0.3)
    return m


def jetty(near):
    m, dice = Model(), random.Random(2)
    count = 14 if near else 1
    for i in range(count):
        wide = 4.0 / count
        tone = 1 if not near else dice.uniform(0.8, 1.1)
        m.box((3.0, 0.06, wide - (0.025 if near else 0)), Look(GREY_WOOD.color * tone, 0.85), dice.uniform(-0.02, 0.02), 0, -2 + wide * (i + 0.5), step=9)
    for x in (-1.15, 1.15):
        m.box((0.16, 0.24, 4), WOOD, x, -0.24, 0, step=4)
    for x in (-1.45, 1.45):
        m.tube([(x, -7, -1.6), (x, 0.95, -1.6)], 0.13, WOOD, 9 if near else 5, ends=True)
        if near:
            m.tube([(x, 0.8, -1.6), (x, 0.62, 0), (x, 0.8, 2.4)], 0.022, Look("#c9b98f", 0.9), 5)
    m.box((3.2, 0.2, 0.18), WOOD, 0, -0.44, -1.6, step=9)
    return m


def hull(m, long, wide, deep, high, look, near, bottom=RED):
    """A boat's body, from the bow (+z) to the stern."""
    n, rings = 14 if near else 6, []
    for i in range(n + 1):
        t = i / n
        half = wide / 2 * (1 - max(0, (0.42 - t) / 0.42) ** 2.2) * (1 - 0.18 * max(0, t - 0.6) / 0.4)
        sheer = high + 0.35 * high * (1 - t) ** 2
        keel = -deep * (1 - max(0, (0.3 - t) / 0.3) ** 2)
        z = long / 2 - long * t
        rings.append([(-half, sheer, z), (-half * 0.93, 0.08, z - 0.15 * (1 - t)), (-half * 0.55, keel * 0.75, z - 0.35 * (1 - t)), (0, keel, z - 0.4 * (1 - t)), (half * 0.55, keel * 0.75, z - 0.35 * (1 - t)), (half * 0.93, 0.08, z - 0.15 * (1 - t)), (half, sheer, z)])
    for a, b in zip(rings, rings[1:]):
        for j in range(6):
            spots = [a[j], b[j], b[j + 1], a[j + 1]]
            n0 = np.cross(np.subtract(spots[2], spots[0]), np.subtract(spots[3], spots[1]))
            mid = np.mean(spots, axis=0)
            if np.dot(n0, (mid[0], mid[1] - high, 0)) < 0:
                spots = spots[::-1]
            m.quad(*spots, look if j in (0, 5) else bottom, step=9)
    back = rings[-1]
    for j in range(1, 6):
        m.corners([back[0], back[j + 1], back[j]], [(0, 0, -1)] * 3, look)
    for a, b in zip(rings, rings[1:]):  # the deck, a hand below the edge
        m.quad(*[(p[0] * 0.95, p[1] - 0.22, p[2]) for p in (a[0], b[0], b[6], a[6])], GREY_WOOD, step=9)
        if near:
            for j in (0, 6):
                m.tube([a[j], b[j]], 0.05, WHITE, 5, step=9)
    return rings


def boat0(near):
    """A small fishing boat."""
    m = Model()
    hull(m, 7.6, 2.7, 0.6, 1.0, BLUE, near)
    m.box((1.5, 1.5, 1.7), WHITE, 0, 0.8, 0.5, 0.04 if near else 0, step=9)
    m.box((1.75, 0.08, 2.0), BLUE, 0, 2.3, 0.5, step=9)
    for s in (-1, 1):
        m.box((0.02, 0.5, 1.2), Look("#0c1418", 0.06), s * 0.755, 1.6, 0.5, step=9)
    m.box((1.2, 0.5, 0.02), Look("#0c1418", 0.06), 0, 1.6, 1.355, step=9)
    m.tube([(0, 2.3, 0), (0, 4.6, -0.3)], 0.035, WHITE, 6)
    m.tube([(0, 4.5, -0.3), (0, 1.4, -3.5)], 0.012, BLACK, 4)
    for z in (-1.6, -2.5):
        m.box((0.6, 0.4, 0.5), Look("#d8742c", 0.7), 0.5, 0.75, z, step=9)
    return m


def boat1(near):
    """A sailing boat."""
    m = Model()
    hull(m, 9.5, 2.9, 0.7, 0.95, WHITE, near, Look("#16304f", 0.4))
    m.box((1.5, 0.55, 3.0), WHITE, 0, 0.75, 0.6, 0.12 if near else 0, step=9)
    m.box((1.52, 0.18, 2.4), Look("#0c1418", 0.06), 0, 0.95, 0.6, step=9)
    m.tube([(0, 0.7, 1.0), (0, 12.2, 0.9)], 0.06, DULL, 7 if near else 4, step=9)
    m.tube([(0, 1.9, 0.9), (0.5, 1.9, -3.4)], 0.05, DULL, 6 if near else 4)
    sail = Look("#efece2", 0.8)
    # Filled by the wind: both sides of it
    for spots in ([(0, 2.05, 0.85), (0.5, 2.05, -3.3), (0.0, 12.0, 0.85)], [(0, 1.5, 4.5), (0.55, 1.7, 1.3), (0.0, 10.8, 1.0)]):
        a, b, c = (np.array(p, float) for p in spots)
        k = 7 if near else 3
        grid = [[a * (1 - v) * (1 - u) + b * (1 - v) * u + c * v + np.array((0.65 * math.sin(math.pi * min(1, u * 1.1)) * (1 - v) * math.sin(math.pi * (0.25 + v * 0.7)), 0, 0)) for u in np.linspace(0, 1, k)] for v in np.linspace(0, 0.985, k)]
        for i in range(k - 1):
            for j in range(k - 1):
                p = [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]]
                m.quad(*p, sail, step=9)
                m.quad(*[q - np.array((0.01, 0, 0)) for q in p[::-1]], sail, step=9)
    return m


def parasol(kind):
    stripes = [("#c8402f", "#efe9da"), ("#1f6f93", "#efe9da"), ("#e3a92f", "#f1ead6")][kind]
    def make(near):
        m, n = Model(), 16 if near else 8
        with m.at(0, 0, 0, 0, 7, 5):
            m.tube([(0, -0.3, 0), (0, 2.35, 0)], 0.022, WHITE, 6 if near else 4)
            for i in range(n):
                a, b = i / n * 2 * math.pi, (i + 1) / n * 2 * math.pi
                look = Look(stripes[(i // (n // 8)) % 2], 0.85)
                p = lambda t, r, y: (math.cos(t) * r, y, math.sin(t) * r)
                for (r0, y0), (r1, y1) in (((0, 2.4), (0.75, 2.22)), ((0.75, 2.22), (1.3, 1.88)), ((1.3, 1.88), (1.31, 1.74))):
                    spots = [p(a, r1, y1), p(a, r0, y0), p(b, r0, y0), p(b, r1, y1)]
                    if r0 == 0:
                        low = [(q[0], q[1] - 0.03, q[2]) for q in spots]
                        for tri in ([spots[0], spots[1], spots[3]], [low[3], low[1], low[0]]):
                            nn = np.cross(np.subtract(tri[1], tri[0]), np.subtract(tri[2], tri[0]))
                            m.corners(tri, [nn / np.linalg.norm(nn)] * 3, look)
                    else:
                        m.quad(*spots, look, step=9)
                        m.quad(*[(q[0] * 0.99, q[1] - 0.03, q[2] * 0.99) for q in spots[::-1]], look, step=9)
        # A lounger and a towel in its shade
        for x in (-0.75, 0.75):
            with m.at(x, 0, 0.3):
                m.box((0.62, 0.05, 1.3), WHITE, 0, 0.3, 0.25, step=9)
                with m.at(0, 0.32, -0.4, 0, 32):
                    m.box((0.62, 0.05, 0.75), WHITE, 0, 0, -0.35, step=9)
                m.box((0.5, 0.03, 1.25), Look(stripes[0], 0.95), 0, 0.35, 0.25, step=9)
                for lx in (-0.26, 0.26):
                    for lz in (-0.3, 0.8):
                        m.box((0.04, 0.3, 0.04), WHITE, lx, 0, lz, step=9)
        return m
    return make


def lookout(near):
    """The lifeguard's tower."""
    m = Model()
    for x in (-1, 1):
        for z in (-1, 1):
            m.tube([(x * 1.35, -0.6, z * 1.35), (x * 1.0, 2.5, z * 1.0)], 0.08, WOOD, 7 if near else 4)
    m.box((3.0, 0.12, 3.2), GREY_WOOD, 0, 2.5, 0.2, step=9)
    wall = Look("#e8e2d2", 0.7)
    m.box((2.2, 1.0, 2.0), wall, 0, 2.62, -0.3, step=3)
    for x in (-1.05, 1.05):
        for z in (-1.25, 0.65):
            m.box((0.1, 1.2, 0.1), wall, x, 3.6, z, step=9)
    m.box((1.9, 1.05, 1.7), Look("#10181b", 0.08), 0, 3.62, -0.3, step=9)
    m.box((2.9, 0.12, 3.0), RED, 0, 4.75, 0, 0.03 if near else 0, step=9)
    m.box((1.2, 0.3, 0.05), RED, 0, 2.95, 0.72, step=9)
    for i in range(8 if near else 4):
        t = i / (8 if near else 4)
        m.box((0.9, 0.05, 0.22), GREY_WOOD, 0, 0.1 + 2.4 * t, 3.4 - 1.6 * t, step=9)
    for x in (-0.48, 0.48):
        m.tube([(x, -0.1, 3.5), (x, 2.55, 1.75)], 0.045, WOOD, 6 if near else 4)
    m.tube([(1.3, 4.8, -1.2), (1.3, 6.6, -1.2)], 0.025, WHITE, 5)
    m.box((0.02, 0.5, 0.75), Look("#d9a51f", 0.8), 1.3, 6.05, -0.82, step=9)
    return m


along = [(0, 0, 4), (0, 0, -4)]
MODELS = {
    "boulder0": (rock(1, (1.7, 1.2, 1.4), 16, up=0.7), 2, []), "boulder1": (rock(2, (1.4, 1.5, 1.3), 20, up=0.8), 2, []), "boulder2": (rock(3, (2.1, 1.0, 1.5), 15, up=0.5), 2, []), "boulder3": (rock(4, (1.2, 1.1, 1.5), 22, up=0.6), 2, []),
    "crag0": (rock(11, (8, 11, 5.5), 18, 0.55, 7), 7, []), "crag1": (rock(12, (6.5, 13, 5), 20, 0.5, 8), 7, []), "crag2": (rock(13, (10, 8, 6), 17, 0.6, 5), 7, []),
    "guard": (guard, 0.6, along), "median": (median, 0.7, along), "parapet": (parapet, 0.7, along), "stonewall": (stonewall, 0.7, along), "marker": (marker, 0.4, []),
    "arrow-left": (arrow(-1), 0.6, []), "arrow-right": (arrow(1), 0.6, []), "board": (board, 0.7, []), "gantry-wide": (gantry_wide, 1.5, []),
    "pylon": (pylon, 8, []), "pier": (pier, 6, []), "cable": (cable, 0.5, []),
    **{f"cottage{i}": (cottage(i), 4, []) for i in range(3)}, "lighthouse": (lighthouse, 4, []), "jetty": (jetty, 1.2, along), "boat0": (boat0, 1, []), "boat1": (boat1, 1.5, []),
    **{f"parasol{i}": (parasol(i), 1.4, []) for i in range(3)}, "lookout": (lookout, 1.4, []),
}
FLOATING = ("pylon", "pier", "cable", "jetty", "boat0", "boat1", "parapet", "median", "stonewall", "cottage0", "cottage1", "cottage2", "lighthouse")  # their foot is above the ground, or deep in it

if __name__ == "__main__":
    os.makedirs(RAW, exist_ok=True)
    kit.start((64, 64))
    for name in WANTED or MODELS:
        make, reach, neighbours = MODELS[name]
        for level in ("near", "far"):
            facade.roll.seed(sum(map(ord, name)))
            parts = make(level == "near").rows()
            measure(parts, reach, name not in FLOATING, clear=("bars", "panes"), samples=32, neighbours=neighbours)
            listing, start = [], 0
            with open(f"{RAW}/{name}-{level}.bin", "wb") as file:
                for kind, rows in sorted(parts.items()):
                    file.write(rows.astype(np.float32).tobytes())
                    listing.append({"kind": kind, "start": start, "corners": len(rows)})
                    start += rows.size * 4
            json.dump(listing, open(f"{RAW}/{name}-{level}.json", "w"))
            print("WILD", name, level, sum(len(rows) for rows in parts.values()) // 3)
