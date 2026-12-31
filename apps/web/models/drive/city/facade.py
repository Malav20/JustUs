"""Fronts of houses: walls with holes for windows, and what sits on them.

A front stands at z = 0 and looks to +z, x goes to its right. Windows carry numbers for their shader
(src/drive/world/city-look.ts): where on the wall they are, counted in panes, their size and a number of their own."""
import math
import random

import numpy as np

from build import Look

# Kinds of windows, as in city-look.ts
SASH, CASEMENT, SHOP, CURTAIN, RIBBON, LOFT, DOOR = range(7)
BLOCK = 512  # each kind has this many panes to itself

PLASTER = Look("#ffffff", 0.9, 0, "plaster", 2.0)
BRICK = Look("#ffffff", 0.9, 0, "brick", 3.0)
STONE = Look("#ffffff", 0.8, 0, "stone", 2.7)
CONCRETE = Look("#ffffff", 0.9, 0, "concrete", 3.0)
TRIM = Look("#d9d3c6", 0.75)
PALE = Look("#e9e6dd", 0.7)
IRON = Look("#1d1f22", 0.5, 0.3)
BRONZE = Look("#3b2f26", 0.4, 0.6)
ALU = Look("#a3a8ab", 0.35, 0.85)
SLATE = Look("#3b4147", 0.6)
COPPER = Look("#5f8f7e", 0.65)
ROOF = Look("#57564f", 0.95)
DARK = Look("#17181a", 0.6)
BARS = Look("#ffffff", 0.5, 0, "bars")

roll = random.Random(5)


def pane(m, a, b, c, d, kind, size, count=(1, 1), step=40):
    """A window, or a wall of them. size: one pane in metres."""
    look = Look((roll.random(), min(1, size[0] / 8), min(1, size[1] / 8)), 0.1, 0, "window")
    u, v = BLOCK * kind, roll.randrange(8) * 32
    m.quad(a, b, c, d, look, [(u, v), (u + count[0], v), (u + count[0], v + count[1]), (u, v + count[1])], step)


def ledge(m, x0, x1, y, profile, look, ends=True):
    """A shape (out, up) drawn out along the front. Both ends are closed."""
    for (oa, ua), (ob, ub) in zip(profile, profile[1:]):
        # Its line goes from the lower to the upper edge
        m.quad((x0, y + ua, oa), (x1, y + ua, oa), (x1, y + ub, ob), (x0, y + ub, ob), look, step=6)
    if ends:
        for x, s in ((x0, -1), (x1, 1)):
            for i in range(1, len(profile) - 1):
                tri = [(x, y + profile[k][1], profile[k][0]) for k in ((0, i, i + 1) if s < 0 else (0, i + 1, i))]
                if np.dot(np.cross(np.subtract(tri[1], tri[0]), np.subtract(tri[2], tri[0])), (s, 0, 0)) < 0:
                    tri = tri[::-1]
                m.corners(tri, [(s, 0, 0)] * 3, look)


CORNICE = [(0, 0), (0.12, 0), (0.12, 0.12), (0.2, 0.18), (0.24, 0.3), (0.42, 0.36), (0.42, 0.5), (0.5, 0.58), (0, 0.62)]
BELT = [(0, 0), (0.1, 0), (0.1, 0.16), (0.16, 0.2), (0.16, 0.26), (0, 0.3)]
SILL = [(0, 0), (0.09, 0), (0.09, 0.08), (0, 0.1)]


class Hole:
    """An opening from x0 to x1 and y0 to y1 in the wall."""

    def __init__(self, x0, x1, y0, y1, kind=SASH, deep=0.2, count=(1, 1), sill=None, frame=None, lintel=None, filled=True):
        self.x0, self.x1, self.y0, self.y1, self.kind, self.deep, self.count = x0, x1, y0, y1, kind, deep, count
        self.sill, self.frame, self.lintel, self.filled = sill, frame, lintel, filled


def front(m, x0, x1, y0, y1, holes, wall, near, step=3.2):
    """A wall with holes. Every piece ends where its neighbours end, so that no light shines through the seams."""
    size = wall.size
    xs = sorted({round(x, 4) for x in [x0, x1, *(h.x0 for h in holes), *(h.x1 for h in holes)]})
    ys = sorted({round(y, 4) for y in [y0, y1, *(h.y0 for h in holes), *(h.y1 for h in holes)]})
    for a, b in zip(xs, xs[1:]):
        for c, d in zip(ys, ys[1:]):
            mx, my = (a + b) / 2, (c + d) / 2
            if any(h.x0 < mx < h.x1 and h.y0 < my < h.y1 for h in holes):
                continue
            m.quad((a, c, 0), (b, c, 0), (b, d, 0), (a, d, 0), wall, [(a / size, c / size), (b / size, c / size), (b / size, d / size), (a / size, d / size)] if wall.kind != "trim" else None, step)
    for h in holes:
        z = -h.deep if near else 0
        if h.filled:
            w, t = (h.x1 - h.x0) / h.count[0], (h.y1 - h.y0) / h.count[1]
            pane(m, (h.x0, h.y0, z), (h.x1, h.y0, z), (h.x1, h.y1, z), (h.x0, h.y1, z), h.kind, (w, t), h.count)
        if near and h.deep:
            m.quad((h.x0, h.y0, 0), (h.x0, h.y0, z), (h.x0, h.y1, z), (h.x0, h.y1, 0), wall, step=4)
            m.quad((h.x1, h.y0, z), (h.x1, h.y0, 0), (h.x1, h.y1, 0), (h.x1, h.y1, z), wall, step=4)
            m.quad((h.x0, h.y1, z), (h.x1, h.y1, z), (h.x1, h.y1, 0), (h.x0, h.y1, 0), wall, step=4)
            m.quad((h.x0, h.y0, 0), (h.x1, h.y0, 0), (h.x1, h.y0, z), (h.x0, h.y0, z), h.sill or wall, step=4)
        if h.sill and near:
            ledge(m, h.x0 - 0.08, h.x1 + 0.08, h.y0 - 0.1, SILL, h.sill)
        if h.frame:
            # A band round it, a little proud of the wall
            t, o = 0.17, 0.05 if near else 0.012
            for a, b, c, d in ((h.x0 - t, h.x0, h.y0, h.y1), (h.x1, h.x1 + t, h.y0, h.y1), (h.x0 - t, h.x1 + t, h.y1, h.y1 + t * 1.3)):
                if near:
                    m.box((b - a, d - c, o), h.frame, (a + b) / 2, c, o / 2, skip="-z", step=9)
                else:
                    m.quad((a, c, o), (b, c, o), (b, d, o), (a, d, o), h.frame, step=9)
        if h.lintel:
            t, o = 0.3, 0.03 if near else 0.012
            a, b, c, d = h.x0 - 0.16, h.x1 + 0.16, h.y1, h.y1 + t
            if near:
                m.box((b - a, d - c, o), h.lintel, (a + b) / 2, c, o / 2, skip="-z", step=9)
            else:
                m.quad((a, c, o), (b, c, o), (b, d, o), (a, d, o), h.lintel, step=9)


def spread(w, n, wide, edge=0.0):
    """Middles of n windows, evenly across a front of width w."""
    room = (w - 2 * edge) / n
    return [-w / 2 + edge + room * (i + 0.5) for i in range(n)]


def windows(w, n, wide, floors, high, up, edge=0.0, **more):
    """Rows of the same window. floors: heights of the floors. up: from the floor to the sill."""
    return [Hole(x - wide / 2, x + wide / 2, y + up, y + up + high, **more) for y in floors for x in spread(w, n, wide, edge)]


def balcony(m, x, y, wide, deep, near, slab=TRIM, is_glass=False):
    if near:
        m.box((wide, 0.16, deep), slab, x, y - 0.16, deep / 2, 0.02, skip="-z", step=4)
    else:
        m.box((wide, 0.16, deep), slab, x, y - 0.16, deep / 2, skip="-z", step=4)
    a, b, z, h = x - wide / 2 + 0.04, x + wide / 2 - 0.04, deep - 0.05, 1.0
    fence = Look("#ffffff", 0.2, 0, "panes") if is_glass else BARS
    for p, q in (((a, z), (b, z)), ((a, 0), (a, z)), ((b, z), (b, 0))):
        long = math.hypot(q[0] - p[0], q[1] - p[1])
        m.quad((p[0], y, p[1]), (q[0], y, q[1]), (q[0], y + h, q[1]), (p[0], y + h, p[1]), fence, [(0, 0), (long, 0), (long, 1), (0, 1)], 9)
        if near:
            mid, yaw = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), 0 if p[1] == q[1] else 90
            with m.at(mid[0], y + h, mid[1], yaw):
                m.box((long + 0.04, 0.05, 0.05), ALU if is_glass else IRON, 0, -0.02, 0, step=9)


def shopfront(m, x0, x1, high, near, frame=IRON, sign=True, awning=False, door=True):
    """A shop between two piers, from the pavement up to its board. Returns the hole that the wall leaves for it."""
    deep, board = 0.35, 0.72
    z, top = -deep if near else 0.0, high - board
    way = 1.15 if door else 0
    middle = x1 - way - 0.12 if door else x1
    panes = max(1, round((middle - x0) / 1.9))
    base = 0.45
    m.quad((x0, 0, z), (middle, 0, z), (middle, base, z), (x0, base, z), frame, step=9)
    pane(m, (x0, base, z), (middle, base, z), (middle, top, z), (x0, top, z), SHOP, ((middle - x0) / panes, top - base), (panes, 1))
    if door:
        m.quad((middle, 0, z), (x1, 0, z), (x1, top, z), (middle, top, z), frame, step=9)
        pane(m, (middle + 0.12, 0.02, z + 0.01), (x1 - 0.1, 0.02, z + 0.01), (x1 - 0.1, 2.3, z + 0.01), (middle + 0.12, 2.3, z + 0.01), DOOR, (way - 0.1, 2.28))
        pane(m, (middle + 0.12, 2.42, z + 0.01), (x1 - 0.1, 2.42, z + 0.01), (x1 - 0.1, top - 0.08, z + 0.01), (middle + 0.12, top - 0.08, z + 0.01), SHOP, (way - 0.1, top - 2.5))
    # The board, with a name from the picture of signs: each house shifts it to another one
    m.quad((x0, top, 0.02), (x1, top, 0.02), (x1, high, 0.02), (x0, high, 0.02), frame, step=9)
    if sign:
        wide = min(x1 - x0 - 0.3, 5.2)
        mx, h = (x0 + x1) / 2, wide / 8
        h = min(h, board - 0.1)
        wide = h * 8
        cell = roll.randrange(32)
        u, v = (cell % 2) / 2, (cell // 2) / 16
        e = 0.0015
        m.quad((mx - wide / 2, top + (board - h) / 2, 0.05), (mx + wide / 2, top + (board - h) / 2, 0.05), (mx + wide / 2, top + (board + h) / 2, 0.05), (mx - wide / 2, top + (board + h) / 2, 0.05),
               Look("#ffffff", 0.5, 0, "shops"), [(u + e, v + e), (u + 0.5 - e, v + e), (u + 0.5 - e, v + 1 / 16 - e), (u + e, v + 1 / 16 - e)], 9)
    if near:
        m.quad((x0, 0, 0), (x0, 0, z), (x0, top, z), (x0, top, 0), frame, step=4)
        m.quad((x1, 0, z), (x1, 0, 0), (x1, top, 0), (x1, top, z), frame, step=4)
        m.quad((x0, top, z), (x1, top, z), (x1, top, 0.02), (x0, top, 0.02), frame, step=4)
        ledge(m, x0, x1, high, [(0, 0), (0.14, 0), (0.16, 0.1), (0, 0.14)], frame)
    if awning:
        # Cloth over the pavement, striped along its slope
        cloth, out, low = Look("#ffffff", 0.9, 0, "awning"), 1.35, 0.95
        a, b = top + 0.02, top + 0.02 - low * 0.6
        wide = x1 - x0
        m.quad((x0, b, out), (x1, b, out), (x1, a, 0.03), (x0, a, 0.03), cloth, [(0, 0), (wide, 0), (wide, 1), (0, 1)], 2.4)
        m.quad((x0, b - 0.24, out), (x1, b - 0.24, out), (x1, b, out), (x0, b, out), cloth, [(0, 0), (wide, 0), (wide, 0.2), (0, 0.2)], 9)
    return Hole(x0, x1, 0, high, filled=False, deep=0)


def entrance(m, x, near, wide=1.5, high=2.9, frame=TRIM, look=Look("#2c3a35", 0.35)):
    """The door of a house, with a light above it."""
    z = -0.3 if near else 0.0
    a, b = x - wide / 2, x + wide / 2
    m.quad((a, 0, z), (b, 0, z), (b, 2.25, z), (a, 2.25, z), look, step=9)
    pane(m, (a, 2.25, z), (b, 2.25, z), (b, high, z), (a, high, z), CASEMENT, (wide, high - 2.25))
    if near:
        for s in (-1, 1):
            for y, h in ((0.2, 0.75), (1.1, 0.95)):
                m.box((wide * 0.36, h, 0.03), look, x + s * wide * 0.23, y, z + 0.015, 0.01, skip="-z", step=9)
            m.box((0.03, 0.3, 0.05), BRONZE, x + s * 0.08, 1.0, z + 0.05, step=9)
        for p, q in (((a, 0), (a, z)), ((b, z), (b, 0))):
            m.quad((p[0], 0, p[1]), (q[0], 0, q[1]), (q[0], high, q[1]), (p[0], high, p[1]), frame, step=4)
        m.quad((a, high, z), (b, high, z), (b, high, 0), (a, high, 0), frame, step=4)
    for c, d, e, f in ((a - 0.25, a, 0, high), (b, b + 0.25, 0, high), (a - 0.32, b + 0.32, high, high + 0.36)):
        m.box((d - c, f - e, 0.1), frame, (c + d) / 2, e, 0.05, skip="-z -y" if e == 0 else "-z", step=9)
    return Hole(a, b, 0, high, filled=False, deep=0)


def flat_roof(m, w, d, top, wall, near, high=0.9, cap=TRIM, junk=True, seed=1):
    """A flat roof behind a low wall. top: height of the low wall's upper edge."""
    y, t, own = top - high, 0.3, random.Random(seed)
    m.quad((-w / 2 + t, y, -t), (w / 2 - t, y, -t), (w / 2 - t, y, -d + t), (-w / 2 + t, y, -d + t), ROOF, step=4)
    for a, b in (((-w / 2 + t, -t), (-w / 2 + t, -d + t)), ((-w / 2 + t, -d + t), (w / 2 - t, -d + t)), ((w / 2 - t, -d + t), (w / 2 - t, -t)), ((w / 2 - t, -t), (-w / 2 + t, -t))):
        m.quad((b[0], y, b[1]), (a[0], y, a[1]), (a[0], top, a[1]), (b[0], top, b[1]), wall, step=9)
    for x, z, sx, sz in ((0, -t / 2, w + 0.06, t + 0.06), (0, -d + t / 2, w + 0.06, t + 0.06), (-w / 2 + t / 2, -d / 2, t + 0.06, d - 2 * t), (w / 2 - t / 2, -d / 2, t + 0.06, d - 2 * t)):
        m.box((sx, 0.08, sz), cap, x, top, z, step=9, skip="-y")
    if junk:
        m.box((2.6, 2.4, 3.2), wall, own.uniform(-w / 4, w / 4), y, -d + 3.4, step=9, skip="-y")
        for _ in range(max(1, int(w * d / 160))):
            x, z = own.uniform(-w / 2 + 2, w / 2 - 2), own.uniform(-d * 0.6, -2.4)
            m.box((1.7, 1.15, 1.2), ALU, x, y + 0.15, z, 0.03 if near else 0, step=9, skip="-y")


def mansard(m, w, d, y, high, near, look=SLATE, n=4, both=False):
    """A steep roof with windows in it, on the front (and on the left, at a corner)."""
    lean, t = high * 0.42, y + high
    zb = -d
    m.quad((-w / 2, y, 0), (w / 2, y, 0), (w / 2 - (lean if both else 0), t, -lean), (-w / 2, t, -lean), look, step=3)
    m.quad((w / 2, y, zb), (-w / 2, y, zb), (-w / 2, t, zb + lean), (w / 2 - (lean if both else 0), t, zb + lean), look, step=9)
    if both:
        m.quad((w / 2, y, 0), (w / 2, y, zb), (w / 2 - lean, t, zb + lean), (w / 2 - lean, t, -lean), look, step=3)
    sides = [(-w / 2, -1)] + ([] if both else [(w / 2, 1)])
    for x, s in sides:
        spots = [(x, y, zb), (x, y, 0), (x, t, -lean), (x, t, zb + lean)]
        m.quad(*(spots if s < 0 else [spots[1], spots[0], spots[3], spots[2]]), TRIM, step=9)
    m.quad((-w / 2, t, -lean), (w / 2 - (lean if both else 0), t, -lean), (w / 2 - (lean if both else 0), t, zb + lean), (-w / 2, t, zb + lean), ROOF, step=6)

    def dormers(width):
        for x in spread(width, n, 1.2, 0.6):
            a, b, h, z = x - 0.62, x + 0.62, high * 0.78, -0.22
            pane(m, (a + 0.12, y + 0.35, z), (b - 0.12, y + 0.35, z), (b - 0.12, y + h - 0.12, z), (a + 0.12, y + h - 0.12, z), SASH, (1.0, h - 0.47))
            for p, q, r, s in ((a, a + 0.12, 0, h), (b - 0.12, b, 0, h), (a + 0.12, b - 0.12, 0, 0.35), (a + 0.12, b - 0.12, h - 0.12, h)):
                m.quad((p, y + r, z), (q, y + r, z), (q, y + s, z), (p, y + s, z), PALE, step=9)
            back = -lean - 0.1
            m.quad((a, y, back), (a, y, z), (a, y + h, z), (a, y + h, back), look, step=9)
            m.quad((b, y, z), (b, y, back), (b, y + h, back), (b, y + h, z), look, step=9)
            m.box((1.44, 0.1, 0.14 - back - 0.2), look, x, y + h, (back + z + 0.1) / 2, step=9)
    dormers(w)
    if both:
        with m.at(w / 2, 0, -d / 2, 90):
            dormers(d)
    for x in (-w / 2 + 0.55, *(() if both else (w / 2 - 0.55,))):
        m.box((0.75, 1.5, 1.8), Look("#8c5a44", 0.9), x, t - 0.3, -d * 0.45, step=9, skip="-y")
        if near:
            for k in (-0.5, 0, 0.5):
                m.tube([(x, t + 1.2, -d * 0.45 + k), (x, t + 1.55, -d * 0.45 + k)], [0.13, 0.1], Look("#9a4f33", 0.9), 7)
