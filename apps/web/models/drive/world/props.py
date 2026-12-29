"""Models everything that stands along the circuit.

    blender -b -P props.py -- <folder for raw data> <names of models ...>

Pieces of barrier are 4 metres long, along z, and turn their front (+x) to the track. Buildings turn their
front to +z."""
import json
import math
import os
import random
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from build import Look, Model, measure

RAW, *WANTED = sys.argv[sys.argv.index("--") + 1:]
SIGNS = json.load(open(f"{RAW}/signs.json"))

ZINC = Look("#a9adaf", 0.42, 0.85)
DULL = Look("#8b8f90", 0.55, 0.8)
STEEL = Look("#5d6266", 0.45, 0.7)
DARK = Look("#1c1e21", 0.5, 0.1)
WHITE = Look("#e4e4e0", 0.45)
RUBBER = Look("#17181a", 0.9)
RED = Look("#b01822", 0.5)
BLUE = Look("#1d2f6f", 0.5)
ORANGE = Look("#e2560f", 0.55)
GLASS = Look("#0b1013", 0.04, 0.0, "glass")
CONCRETE = Look("#ffffff", 0.9, 0, "concrete", 3.0)
SHEET = Look("#ffffff", 0.6, 0, "sheet", 2.4)
FENCE = Look("#ffffff", 0.5, 0.6, "fence", 1.0)
LIGHT = Look("#ffffff", 0.3)
sign = Look("#ffffff", 0.45, 0, "signs")


def board(m, name, a, b, c, d, step=9):
    x0, y0, x1, y1 = SIGNS[name]
    m.quad(a, b, c, d, sign, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], step)


# ── barriers ──────────────────────────────────────────────────────────────────

RAIL = [(-0.045, -0.155), (0.02, -0.15), (0.045, -0.12), (0.045, -0.085), (-0.03, -0.03), (-0.03, 0.03), (0.045, 0.085), (0.045, 0.12), (0.02, 0.15), (-0.045, 0.155)]


def rail(near):
    m = Model()
    for y in (0.25, 0.575, 0.9):
        with m.at(0.06, y, 0):
            m.sweep(RAIL, 4.02, ZINC, step=2 if near else 4)
            m.sweep([(x - 0.004, y) for x, y in reversed(RAIL)], 4.02, DULL, step=4)
            if near:
                for z in (-1.9, 1.9):
                    for dy in (-0.1, 0.1):
                        with m.at(0.045, dy, z):
                            m.box((0.018, 0.026, 0.026), DULL, 0, -0.013, 0)
    for z in (-1, 1):
        # Posts of H-shaped steel
        for x, w, d in ((-0.07, 0.008, 0.1), (-0.17, 0.008, 0.1), (-0.12, 0.1, 0.008)):
            m.box((w, 1.32, d), DULL, x, -0.2, z, step=0.8)
        if near:
            for y in (0.25, 0.575, 0.9):
                m.box((0.075, 0.16, 0.07), DULL, -0.03, y - 0.08, z)
    return m


def mesh_panel(m, x, low, high, top=0.0, length=4.0):
    """Wire netting. It leans towards the track at the top."""
    for a, b, xa, xb in ((low, high, x, x), (high, high + top, x, x + top * 0.9)) if top else ((low, high, x, x),):
        run = math.hypot(b - a, xb - xa)
        for flip in (False, True):
            p = [(xa, a, length / 2), (xa, a, -length / 2), (xb, b, -length / 2), (xb, b, length / 2)]
            uv = [(0, a), (length, a), (length, a + run), (0, a + run)]
            if flip:
                p, uv = p[::-1], uv[::-1]
            m.quad(*p, FENCE, uv, step=9)


def fence(near):
    m = Model()
    m.tube([(0, -0.2, -2), (0, 3.3, -2), (0.1, 3.5, -2), (0.75, 4.05, -2)], 0.045, ZINC, 8 if near else 4)
    mesh_panel(m, 0.05, 0.05, 3.4, 0.8)
    for y, x in ((0.9, 0.06), (1.9, 0.06), (2.9, 0.06), (3.4, 0.07), (4.03, 0.74)):
        m.tube([(x, y, -2.0), (x, y, 2.0)], 0.011, DULL, 5 if near else 3)
    if near:
        m.box((0.4, 0.12, 0.4), CONCRETE, 0, -0.06, -2, 0.02)
    return m


def wall(near):
    """Concrete with a fence on top, as along the straight."""
    m = Model()
    m.sweep([(0.34, 0), (0.30, 0.18), (0.14, 0.42), (0.10, 1.03), (0.08, 1.05)], 4.0, CONCRETE, step=1.0 if near else 4)
    m.sweep([(0.08, 1.05), (-0.08, 1.05), (-0.10, 1.03), (-0.30, 0)], 4.0, CONCRETE, step=2 if near else 4, is_flat=True)
    if near:
        # The joint between two blocks
        m.box((0.24, 1.0, 0.02), DARK, 0, 0.02, -1.995)
    m.tube([(0, 1.0, -2), (0, 3.6, -2), (0.1, 3.8, -2), (0.6, 4.2, -2)], 0.045, ZINC, 8 if near else 4)
    mesh_panel(m, 0.05, 1.05, 3.7, 0.6)
    for y, x in ((1.9, 0.06), (2.8, 0.06), (3.7, 0.07), (4.18, 0.58)):
        m.tube([(x, y, -2.0), (x, y, 2.0)], 0.011, DULL, 5 if near else 3)
    return m


def low_wall(near):
    """Between the track and the pits: people lean on it."""
    m = Model()
    m.sweep([(0.34, 0), (0.30, 0.18), (0.14, 0.42), (0.11, 1.03), (0.09, 1.05)], 4.0, CONCRETE, step=1.0 if near else 4)
    m.sweep([(0.09, 1.05), (-0.09, 1.05), (-0.11, 1.03), (-0.14, 0.42), (-0.30, 0.18), (-0.34, 0)], 4.0, CONCRETE, step=1.0 if near else 4)
    if near:
        m.box((0.24, 1.0, 0.02), DARK, 0, 0.02, -1.995)
        for z in (-1, 1):
            m.tube([(0, 1.0, z), (0, 1.62, z)], 0.022, ZINC, 6)
    for y in (1.35, 1.62):
        m.tube([(0, y, -2), (0, y, 2)], 0.022, ZINC, 6 if near else 3)
    return m


def tyres(near):
    """Four rows of old tyres, held by a belt."""
    m, r = Model(), random.Random(4)
    if near:
        for row in range(2):
            for i in range(7):
                for k in range(4):
                    if row and k < 3:
                        continue
                    with m.at(-0.02 - row * 0.58 + r.uniform(-0.02, 0.02), k * 0.215, -1.72 + i * 0.573 + (0.28 if row else 0), r.uniform(0, 360)):
                        m.spin([(0.2, 0.0), (0.27, 0.0), (0.305, 0.05), (0.305, 0.165), (0.27, 0.215), (0.2, 0.215)], RUBBER, 9)
    else:
        m.box((1.15, 0.86, 4.0), RUBBER, -0.3, 0, 0)
    for i in range(4):
        look = RED if i % 2 else WHITE
        m.quad((0.315, 0.1, -1 + i), (0.315, 0.1, -2 + i), (0.315, 0.72, -2 + i), (0.315, 0.72, -1 + i), Look(look.color, 0.75), step=0.7 if near else 4)
    if near:
        m.box((0.02, 0.62, 4.0), RUBBER, 0.302, 0.1, 0)
    return m


def hoarding(number):
    def make(near):
        m = Model()
        board(m, f"ad{number}", (0.03, 0.12, 1.98), (0.03, 0.12, -1.98), (0.03, 1.02, -1.98), (0.03, 1.02, 1.98), 1.0 if near else 9)
        m.box((0.05, 0.94, 3.98), WHITE, 0, 0.1, 0, skip="+x")
        for z in (-1.5, 0, 1.5):
            m.tube([(-0.05, -0.1, z), (-0.05, 1.0, z)], 0.025, DULL, 6 if near else 3)
            if near:
                m.tube([(-0.05, 0.8, z), (-0.55, 0, z)], 0.02, DULL, 5)
        return m
    return make


def marker(text):
    """How many metres to the bend."""
    def make(near):
        m = Model()
        for z in (-0.3, 0.3):
            m.tube([(0, -0.1, z), (0, 1.75, z)], 0.028, DULL, 6 if near else 3)
        m.box((0.04, 0.9, 0.9), WHITE, 0.03, 0.85, 0, skip="+x")
        board(m, f"m{text}", (0.052, 0.85, 0.45), (0.052, 0.85, -0.45), (0.052, 1.75, -0.45), (0.052, 1.75, 0.45))
        return m
    return make


# ── the straight ──────────────────────────────────────────────────────────────

def stand(near):
    """Twelve metres of a grandstand, thirteen rows, with a roof."""
    m = Model()
    rows, deep, high, start = 13, 0.82, 0.42, 1.7
    CLOTH = [RED, WHITE, BLUE]
    # A wall in front, with a rail for the first row
    m.box((12, start, 0.2), CONCRETE, 0, 0, 0.1, skip="-y", step=2)
    for y in (start + 0.5, start + 1.0):
        m.tube([(-6, y, 0.1), (6, y, 0.1)], 0.025, ZINC, 6 if near else 3, step=6)
    for x in range(-6, 6, 2):
        m.tube([(x, start, 0.1), (x, start + 1.0, 0.1)], 0.025, ZINC, 6 if near else 3)
    r = random.Random(7)
    for i in range(rows):
        y, z = start + i * high, -i * deep - 0.2
        m.quad((-6, y, z), (6, y, z), (6, y, z - deep), (-6, y, z - deep), CONCRETE, step=1.5)
        m.quad((-6, y, z - deep), (6, y, z - deep), (6, y + high, z - deep), (-6, y + high, z - deep), CONCRETE, step=1.5)
        for j in range(21):
            x = -5.25 + j * 0.5
            # A broad stripe runs across the seats
            wave = (j + i * 1.6) % 33
            look = CLOTH[1] if 10 < wave < 14 else CLOTH[2] if wave >= 14 and wave < 17 else CLOTH[0]
            tone = Look(look.color * r.uniform(0.82, 1.08), 0.42)
            if near:
                with m.at(x, y + 0.40, z - 0.36):
                    seat = [(0.22, 0.0), (0.2, 0.03), (0.0, 0.0), (-0.2, 0.03), (-0.27, 0.14), (-0.31, 0.40)]
                    for a, b in zip(seat, seat[1:]):
                        m.quad((-0.21, a[1], a[0]), (0.21, a[1], a[0]), (0.21, b[1], b[0]), (-0.21, b[1], b[0]), tone, step=9)
                    m.quad((0.21, 0.14, -0.28), (-0.21, 0.14, -0.28), (-0.21, 0.40, -0.32), (0.21, 0.40, -0.32), tone, step=9)
                    m.quad((-0.21, -0.03, 0.215), (0.21, -0.03, 0.215), (0.21, 0.0, 0.22), (-0.21, 0.0, 0.22), tone, step=9)
            else:
                m.quad((x - 0.21, y + 0.40, z - 0.14), (x + 0.21, y + 0.40, z - 0.14), (x + 0.21, y + 0.42, z - 0.58), (x - 0.21, y + 0.42, z - 0.58), tone, step=9)
                m.quad((x - 0.21, y + 0.42, z - 0.58), (x + 0.21, y + 0.42, z - 0.58), (x + 0.21, y + 0.80, z - 0.66), (x - 0.21, y + 0.80, z - 0.66), tone, step=9)
        if near:
            m.box((11, 0.035, 0.05), DULL, 0, y + 0.33, z - 0.42)
    back, top = -rows * deep - 0.2, start + rows * high
    m.box((12, 1.1, 0.12), SHEET, 0, top, back - 0.06, step=3)
    m.quad((6, 0, back - 0.12), (-6, 0, back - 0.12), (-6, top, back - 0.12), (6, top, back - 0.12), SHEET, step=2)
    # Steel that carries the roof
    for x in (-6, 0):
        m.box((0.3, top + 5.0, 0.3), STEEL, x + 0.15, 0, back - 0.4, 0.02, step=2)
        m.tube([(x + 0.15, top + 4.9, back - 0.4), (x + 0.15, top + 5.7, 1.4)], 0.13, STEEL, 8 if near else 4)
        m.tube([(x + 0.15, top + 3.4, back - 0.4), (x + 0.15, top + 5.05, -4.6)], 0.09, STEEL, 8 if near else 4)
        m.tube([(x + 0.15, top + 3.4, back - 0.4), (x + 0.15, top + 4.95, back - 3.4)], 0.07, STEEL, 6 if near else 3)
    for i in range(6):
        t = i / 5
        z, y = back - 0.6 + (2.0 - back + 0.4) * t, top + 5.03 + 0.8 * t
        m.box((12, 0.16, 0.1), STEEL, 0, y, z)
    a, b = (back - 1.0, top + 5.2), (2.0, top + 6.06)
    m.quad((-6, a[1], a[0]), (-6, b[1], b[0]), (6, b[1], b[0]), (6, a[1], a[0]), SHEET, [(0, 0), (0, 5.5), (5, 5.5), (5, 0)], step=2)
    m.quad((6, a[1] - 0.05, a[0]), (6, b[1] - 0.05, b[0]), (-6, b[1] - 0.05, b[0]), (-6, a[1] - 0.05, a[0]), SHEET, [(0, 0), (0, 5.5), (5, 5.5), (5, 0)], step=2)
    m.box((12, 0.5, 0.12), WHITE, 0, b[1] - 0.4, b[0], 0.01, step=2)
    return m


def garage(first):
    """Two pit garages beside each other, with a glass front and a terrace above."""
    def make(near):
        m = Model()
        wide, high, deep = 6.0, 3.9, 13.0
        for k, x in enumerate((-3.0, 3.0)):
            inside = Look("#d9dadb", 0.6)
            floor = Look("#70757a", 0.22)
            # Seen from the front, the numbers run from left to right
            hue = [RED, BLUE, Look("#0f6b54", 0.5), Look("#e0a100", 0.5), Look("#4a4e55", 0.5), Look("#1377b8", 0.5)][(first + k) % 6]
            m.box((0.5, high + 0.7, 0.8), CONCRETE, x - 2.99, 0, -0.4, 0.03, step=1.2)
            m.box((wide, 0.7, 0.7), WHITE, x, high, -0.35, 0.02, step=1.5)
            m.quad((x - 2.6, high + 0.14, 0.012), (x + 1.2, high + 0.14, 0.012), (x + 1.2, high + 0.56, 0.012), (x - 2.6, high + 0.56, 0.012), hue, step=2)
            board(m, f"box{first + k + 1}", (x + 1.4, high + 0.08, 0.012), (x + 2.5, high + 0.08, 0.012), (x + 2.5, high + 0.62, 0.012), (x + 1.4, high + 0.62, 0.012))
            z1 = -deep + 1
            m.quad((x - 3, 0.02, 0), (x + 3, 0.02, 0), (x + 3, 0.02, z1), (x - 3, 0.02, z1), floor, step=1.2)
            m.quad((x - 3, 0, z1), (x + 3, 0, z1), (x + 3, high, z1), (x - 3, high, z1), inside, step=1.2)
            m.quad((x - 2.74, 0, 0), (x - 2.74, 0, z1), (x - 2.74, high, z1), (x - 2.74, high, 0), inside, step=1.2)
            m.quad((x + 2.76, 0, z1), (x + 2.76, 0, 0), (x + 2.76, high, 0), (x + 2.76, high, z1), inside, step=1.2)
            m.quad((x - 3, high, z1), (x + 3, high, z1), (x + 3, high, 0), (x - 3, high, 0), inside, step=1.2)
            m.quad((x - 2.7, 1.5, z1 + 0.02), (x + 2.7, 1.5, z1 + 0.02), (x + 2.7, 2.3, z1 + 0.02), (x - 2.7, 2.3, z1 + 0.02), hue, step=2)
            if near:
                for z in (-2.5, -5.5, -8.5):
                    m.box((3.6, 0.06, 0.16), Look((9, 9, 8.6), 0.4), x, high - 0.1, z)
                r = random.Random(first * 7 + k)
                # Tool cupboards, piles of tyres, a screen
                for i in range(4):
                    m.box((0.95, 1.0, 0.6), hue if i % 2 else DARK, x - 2 + i * 1.02, 0.08, z1 + 0.4, 0.015)
                    for d in range(3):
                        m.box((0.8, 0.02, 0.03), ZINC, x - 2 + i * 1.02, 0.3 + d * 0.26, z1 + 0.71)
                    m.box((1.0, 0.04, 0.64), DULL, x - 2 + i * 1.02, 1.08, z1 + 0.4)
                for i in range(r.randint(1, 3)):
                    for j in range(4):
                        with m.at(x + 2.3, 0.02 + j * 0.3, -2.0 - i * 0.8):
                            m.spin([(0.22, 0.29), (0.2, 0.02), (0.3, 0.0), (0.34, 0.05), (0.34, 0.25), (0.3, 0.3), (0.22, 0.29)], RUBBER, 14)
                m.box((1.3, 0.78, 0.06), DARK, x, 2.55, z1 + 0.1)
                # A shutter, rolled up
                m.box((5.4, 0.3, 0.12), ZINC, x, high - 0.3, -0.55, 0.02)
        y = high + 0.7
        # Terrace, glass, roof
        m.box((12, 0.35, deep + 1.6), CONCRETE, 0, y, -deep / 2 + 0.8, 0.02, step=2)
        for x in range(-6, 6, 2):
            m.box((0.05, 1.1, 0.05), ZINC, x + 0.02, y + 0.35, 1.5)
            m.quad((x + 0.06, y + 0.45, 1.5), (x + 1.98, y + 0.45, 1.5), (x + 1.98, y + 1.32, 1.5), (x + 0.06, y + 1.32, 1.5), GLASS, step=9)
        m.tube([(-6, y + 1.46, 1.5), (6, y + 1.46, 1.5)], 0.03, ZINC, 6 if near else 3, step=6)
        up, front = y + 0.35, -1.6
        for i in range(6):
            x = -6 + i * 2
            m.quad((x + 0.04, up + 0.1, front), (x + 1.96, up + 0.1, front), (x + 1.96, up + 3.0, front), (x + 0.04, up + 3.0, front), GLASS, step=9)
            m.box((0.08, 3.1, 0.14), DARK, x, up, front, step=3)
        m.box((12, 0.1, 0.14), DARK, 0, up, front, step=3)
        m.box((12, 0.1, 0.14), DARK, 0, up + 1.0, front, step=3)
        m.box((12, 0.4, deep + 2.6), WHITE, 0, up + 3.1, -deep / 2 + 0.6, 0.05, step=2)
        m.box((12, 0.12, deep + 2.0), Look("#60646a", 0.9), 0, up + 3.5, -deep / 2 + 0.6, step=3, skip="-y")
        m.quad((6, 0, -deep), (-6, 0, -deep), (-6, up + 3.1, -deep), (6, up + 3.1, -deep), SHEET, step=2)
        for x in (-3.0, 3.0):
            m.box((1.1, 2.2, 0.08), Look("#7b8288", 0.5, 0.2), x, 0, -deep - 0.04)
            m.box((2.2, 1.0, 0.06), GLASS, x, up + 1.0, -deep - 0.03)
        if near or first % 4 == 0:
            m.box((2.0, 1.1, 1.3), ZINC, 2.5, up + 3.6, -6, 0.03)
            m.box((1.4, 0.8, 1.4), DULL, -2.6, up + 3.6, -8, 0.03)
        return m
    return make


def tower(near):
    """Where the race is watched from: four floors at the end of the pits."""
    m = Model()
    m.box((9, 15, 9), WHITE, 0, 0, -6, 0.06, step=2)
    for f in range(4):
        y = 1.0 + f * 3.7
        for i in range(4):
            x = -3.3 + i * 2.2
            m.quad((x - 1.05, y, -1.49), (x + 1.05, y, -1.49), (x + 1.05, y + 2.4, -1.49), (x - 1.05, y + 2.4, -1.49), GLASS, step=9)
            z = -6 + 3.3 - i * 2.2
            m.quad((4.51, y, z + 1.05), (4.51, y, z - 1.05), (4.51, y + 2.4, z - 1.05), (4.51, y + 2.4, z + 1.05), GLASS, step=9)
            m.quad((-4.51, y, z - 1.05), (-4.51, y, z + 1.05), (-4.51, y + 2.4, z + 1.05), (-4.51, y + 2.4, z - 1.05), GLASS, step=9)
        m.box((9.3, 0.25, 9.3), Look("#3b4148", 0.6), 0, y + 2.75, -6, 0.03, step=3)
    # The top floor is wider, with glass all round
    m.box((11.5, 0.4, 11.5), WHITE, 0, 15, -6, 0.05, step=2)
    m.box((10.6, 2.9, 10.6), GLASS, 0, 15.4, -6, step=12, skip="+y -y")
    for a in range(4):
        with m.at(0, 0, -6, a * 90):
            for i in range(6):
                m.box((0.1, 2.9, 0.12), DARK, -5.3 + i * 2.12, 15.4, 5.32)
    m.box((12, 0.5, 12), WHITE, 0, 18.3, -6, 0.06, step=2)
    for x, h in ((-3, 5), (2.5, 7)):
        m.tube([(x, 18.8, -8), (x, 18.8 + h, -8)], [0.06, 0.02], DULL, 6)
    return m


def truss(m, a, b, size, near, look=ZINC):
    """A square lattice beam from a to b, along x."""
    x0, x1, y, z = a[0], b[0], a[1], a[2]
    n = max(2, round((x1 - x0) / size))
    s = size / 2
    r = size * 0.05
    for dy in (-s, s):
        for dz in (-s, s):
            m.tube([(x0, y + dy, z + dz), (x1, y + dy, z + dz)], r, look, 8 if near else 4, step=2)
    for i in range(n):
        xa, xb = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        if i % 2:
            xa, xb = xb, xa
        for dz in (-s, s):
            m.tube([(xa, y - s, z + dz), (xb, y + s, z + dz)], r * 0.6, look, 6 if near else 3)
        for dy in (-s, s):
            m.tube([(xa, y + dy, z - s), (xb, y + dy, z + s)], r * 0.6, look, 6 if near else 3)


def gantry(near):
    """Over the start: x runs across the track."""
    m = Model()
    for x in (-10.6, 10.6):
        m.box((1.6, 0.5, 1.6), CONCRETE, x, -0.2, 0, 0.04, step=0.6)
        with m.at(x, 0.3, 0, 0, 0, 90):
            truss(m, (0, 0, 0), (6.9, 0, 0), 0.8, near)
    truss(m, (-11, 7.2, 0), (11, 7.2, 0), 0.9, near)
    for side in (1, -1):
        with m.at(0, 0, 0, 0 if side > 0 else 180):
            m.box((14, 1.75, 0.08), DARK, 0, 6.35, 0.62, 0.02, step=2, skip="+z")
            board(m, "start", (-7, 6.35, 0.661), (7, 6.35, 0.661), (7, 8.1, 0.661), (-7, 8.1, 0.661), 2)
    # Five pairs of lamps, facing the cars that wait
    m.box((5.4, 1.15, 0.3), DARK, 0, 5.1, -0.5, 0.03)
    for i in range(5):
        for j in range(2):
            with m.at(-2.0 + i, 5.4 + j * 0.5, -0.65):
                m.spin([(0.0, -0.01), (0.1, -0.012), (0.16, 0.0)], Look("#4a0a0c", 0.15), 14, "z")
                if near:
                    m.spin([(0.17, 0.0), (0.185, -0.12), (0.19, 0.0)], DARK, 14, "z")
    return m


def bridge(near):
    """For people, across the track. Stairs on both sides."""
    m = Model()
    y = 6.2
    half = 14.6
    m.box((half * 2, 0.18, 2.6), CONCRETE, 0, y - 0.18, 0, 0.02, step=2)
    for z in (-1.35, 1.35):
        for yy in (y - 0.3, y + 1.5):
            m.box((half * 2, 0.2, 0.16), STEEL, 0, yy, z, 0.015, step=3)
        n = 13
        for i in range(n + 1):
            x = -half + 2 * half * i / n
            m.box((0.12, 1.7, 0.12), STEEL, x * 0.995, y - 0.15, z)
            if i < n:
                xb = x + 2 * half / n
                m.tube([(x, y - 0.2, z), (xb, y + 1.55, z)] if i % 2 else [(x, y + 1.55, z), (xb, y - 0.2, z)], 0.05, STEEL, 6 if near else 3)
    for side in (1, -1):
        with m.at(0, 0, 0, 0 if side > 0 else 180):
            m.box((17, 1.62, 0.06), DARK, 0, y - 0.12, 1.5, skip="+z", step=3)
            board(m, "bridge", (-8.5, y - 0.12, 1.532), (8.5, y - 0.12, 1.532), (8.5, y + 1.5, 1.532), (-8.5, y + 1.5, 1.532), 2)
    for side in (1, -1):
        x = side * (half - 0.6)
        for z in (-1.1, 1.1):
            m.box((0.35, y, 0.35), STEEL, x, -0.6, z, 0.02, step=1.5)
            m.box((1.2, 0.5, 1.2), CONCRETE, x, -0.25, z, 0.03)
        # Stairs, along the track
        steps = 34
        for i in range(steps):
            t = i / steps
            m.box((1.5, 0.05, 0.3), ZINC, x + side * 1.5, y * (1 - t) - 0.05, -1.0 - 0.29 * i + 1.3, step=3)
        for dx in (0.75, -0.75):
            for up in (0, 1.0):
                m.tube([(x + side * 1.5 + dx, y + up, 0.4), (x + side * 1.5 + dx, up, 0.4 - 0.29 * steps)], 0.045 if up else 0.09, STEEL, 6 if near else 3, step=3)
    return m


def post(near):
    """A marshal's post: a small platform behind the rail, with flags and a fire extinguisher."""
    m = Model()
    m.box((1.8, 0.12, 2.4), CONCRETE, -1.0, 0.3, 0, 0.02)
    m.box((1.6, 0.4, 2.2), CONCRETE, -1.0, -0.1, 0)
    for x in (-1.8, -0.2):
        for z in (-1.1, 1.1):
            m.box((0.07, 2.3, 0.07), WHITE, x, 0.4, z)
    m.box((2.1, 0.08, 2.7), ORANGE, -1.0, 2.7, 0, 0.02)
    for a, b, c, d in (((-0.2, 0.42, 1.1), (-0.2, 0.42, -1.1), (-0.2, 1.4, -1.1), (-0.2, 1.4, 1.1)), ((-1.8, 0.42, -1.1), (-1.8, 0.42, 1.1), (-1.8, 2.5, 1.1), (-1.8, 2.5, -1.1)), ((-0.2, 0.42, -1.1), (-1.8, 0.42, -1.1), (-1.8, 1.4, -1.1), (-0.2, 1.4, -1.1)), ((-1.8, 0.42, 1.1), (-0.2, 0.42, 1.1), (-0.2, 1.4, 1.1), (-1.8, 1.4, 1.1))):
        m.quad(a, b, c, d, ORANGE)
        m.quad(b, a, d, c, WHITE)
    m.box((0.12, 0.7, 0.9), DARK, -0.12, 1.75, 0, 0.02)
    m.box((0.02, 0.6, 0.8), Look("#0b2a12", 0.2), -0.05, 1.8, 0)
    with m.at(-0.75, 0.42, -0.35, 90):
        person(m, random.Random(5), near, False, 0, "#e2560f")
    if near:
        with m.at(-0.4, 0.42, 0.9):
            m.spin([(0, 0), (0.08, 0), (0.08, 0.42), (0.05, 0.5), (0.02, 0.52), (0.02, 0.58)], RED, 12)
    return m


def mast(near):
    """Lights for the paddock."""
    m = Model()
    m.box((0.9, 0.4, 0.9), CONCRETE, 0, -0.1, 0, 0.03)
    m.tube([(0, 0.2, 0), (0, 16, 0)], [0.17, 0.09], ZINC, 10 if near else 5, step=4)
    m.box((2.6, 0.12, 0.12), ZINC, 0, 15.6, 0)
    for x in (-1.1, -0.4, 0.4, 1.1):
        for side in (1, -1):
            with m.at(x, 15.7, side * 0.25, 0 if side > 0 else 180, 35):
                m.box((0.55, 0.42, 0.14), DARK, 0, 0, 0, 0.02, faces={"+z": Look("#c9ccd0", 0.15)})
    return m


def wheel(m, x, y, z, r, wide, near):
    with m.at(x, y, z):
        m.spin([(r * 0.55, -wide / 2), (r * 0.92, -wide / 2), (r, -wide * 0.36), (r, wide * 0.36), (r * 0.92, wide / 2), (r * 0.55, wide / 2)], RUBBER, 18 if near else 8, "x")
        for side in (1, -1):
            m.spin([(0.0, side * wide * 0.32), (r * 0.3, side * wide * 0.34), (r * 0.36, side * wide * 0.2), (r * 0.56, side * wide * 0.46)][::side], ZINC, 16 if near else 8, "x")


def truck(number):
    def make(near):
        m = Model()
        body = Look("#e8e8e6", 0.25) if number == 0 else Look("#0f1217", 0.22)
        # Trailer
        m.box((2.55, 2.95, 13.6), body, 0, 1.05, -2.4, 0.06, step=1.6)
        for side in (1, -1):
            x = side * 1.281
            p = [(x, 1.6, -2.4 + side * 5.6), (x, 1.6, -2.4 - side * 5.6), (x, 3.7, -2.4 - side * 5.6), (x, 3.7, -2.4 + side * 5.6)]
            board(m, f"truck{number}", *p, 2)
            m.box((0.05, 0.5, 6.0), body, side * 1.2, 0.55, -1.0, 0.01)
        m.box((2.3, 0.25, 13), DARK, 0, 0.8, -2.4)
        for z in (-8.0, -6.7, -5.4):
            for x in (-1.0, 1.0):
                wheel(m, x, 0.5, z, 0.5, 0.36, near)
        # The lorry in front
        m.box((2.5, 2.2, 2.2), body, 0, 1.55, 6.3, 0.18, step=1.1)
        m.box((2.46, 1.0, 2.3), body, 0, 0.55, 6.3, 0.1)
        m.quad((-1.1, 2.35, 7.41), (1.1, 2.35, 7.41), (1.08, 3.35, 7.41), (-1.08, 3.35, 7.41), GLASS, step=9)
        for side in (1, -1):
            x = side * 1.256
            m.quad((x, 2.3, 6.4 + side * 0.6), (x, 2.3, 6.4 - side * 0.6), (x, 3.2, 6.4 - side * 0.6), (x, 3.2, 6.4 + side * 0.6), GLASS, step=9)
            m.box((0.12, 0.7, 0.25), DARK, side * 1.42, 2.4, 7.3, 0.03)
            m.box((0.5, 0.2, 0.05), Look("#d8dde2", 0.1), side * 0.85, 0.85, 7.46, 0.02)
        m.box((1.5, 0.75, 0.06), DARK, 0, 1.2, 7.43, 0.02)
        m.box((1.6, 0.45, 3.6), DARK, 0, 0.6, 4.2)
        for z in (6.5, 3.4):
            for x in (-1.02, 1.02):
                wheel(m, x, 0.5, z, 0.5, 0.34, near)
        return m
    return make


def tent(near):
    """Five by five metres, open in front."""
    m = Model()
    CLOTH = Look("#e6e6e2", 0.75)
    for x in (-2.45, 2.45):
        for z in (-2.45, 2.45):
            m.tube([(x, 0, z), (x, 2.5, z)], 0.04, ZINC, 8 if near else 4)
    peak = (0, 4.3, 0)
    ring = [(-2.6, 2.55, 2.6), (2.6, 2.55, 2.6), (2.6, 2.55, -2.6), (-2.6, 2.55, -2.6)]
    for i in range(4):
        a, b = np.array(ring[i]), np.array(ring[(i + 1) % 4])
        # The cloth hangs through a little
        levels = [0, 0.3, 0.62, 1.0]
        dip = lambda t: np.array((0, -0.34 * math.sin(t * math.pi) ** 1.0, 0))
        for t0, t1 in zip(levels, levels[1:]):
            p = [a + (peak - a) * t0 + dip(t0), b + (peak - b) * t0 + dip(t0), b + (peak - b) * t1 + dip(t1), a + (peak - a) * t1 + dip(t1)]
            if t1 == 1.0:
                p[3] = p[2] + (a - b) * 0.01
            m.quad(*p, CLOTH, step=1.4)
            m.quad(p[1], p[0], p[3], p[2], CLOTH, step=1.4)
        m.quad(a - (0, 0.35, 0), b - (0, 0.35, 0), b, a, CLOTH, step=1.4)
        m.quad(b - (0, 0.35, 0), a - (0, 0.35, 0), a, b, CLOTH, step=1.4)
    for a, b in (((-2.45, 0, -2.45), (2.45, 0, -2.45)), ((-2.45, 0, 2.45), (-2.45, 0, -2.45)), ((2.45, 0, -2.45), (2.45, 0, 2.45))):
        up = np.array((0, 2.5, 0))
        m.quad(a, b, b + up, a + up, CLOTH, step=1.2)
        m.quad(b, a, a + up, b + up, CLOTH, step=1.2)
    m.box((3.4, 0.05, 0.8), Look("#8a6f52", 0.6), 0, 0.74, -1.2, 0.01)
    for x in (-1.6, 1.6):
        m.box((0.05, 0.74, 0.7), DULL, x, 0, -1.2)
    return m


def pit_board(near):
    """The speed limit where the pit lane starts."""
    m = Model()
    m.tube([(0, -0.1, 0), (0, 2.9, 0)], 0.04, ZINC, 8 if near else 4)
    m.box((0.03, 0.8, 0.8), WHITE, 0.05, 2.1, 0, skip="+x")
    board(m, "sixty", (0.068, 2.1, 0.4), (0.068, 2.1, -0.4), (0.068, 2.9, -0.4), (0.068, 2.9, 0.4))
    m.box((0.03, 0.5, 0.8), BLUE, 0.05, 1.5, 0, skip="+x")
    board(m, "pit", (0.068, 1.5, 0.4), (0.068, 1.5, -0.4), (0.068, 2.0, -0.4), (0.068, 2.0, 0.4))
    return m


# ── people, flags and what they look at ───────────────────────────────────────

SKIN = ["#e3b594", "#c98f6a", "#9a6242", "#5f3b28", "#f0c8a8", "#b87a55"]
HAIR = ["#1a1411", "#3a2618", "#6b4a2c", "#a77f49", "#17181c", "#7d7a76"]
SHIRTS = ["#b01822", "#b01822", "#1d2f6f", "#e4e4e0", "#e4e4e0", "#1b1d22", "#5d6470", "#e0a100", "#4f86b8", "#0f6b54", "#c96f8c", "#8a8d90", "#d8c9a8", "#e2560f"]
TROUSERS = ["#24304a", "#24304a", "#17191e", "#6a6f76", "#8d8068", "#3a4658"]


def person(m, r, near, sits, cheer=0.0, shirt=None):
    """Stands or sits at the origin and looks to +z. Sitting, the origin is the seat."""
    cloth, skin, legs = Look(shirt or r.choice(SHIRTS), 0.85), Look(r.choice(SKIN), 0.6), Look(r.choice(TROUSERS), 0.9)
    size, hip = r.uniform(0.92, 1.06), 0.0 if sits else 0.86
    s, n = lambda *p: tuple(v * size for v in p), 6 if near else 4
    lean = r.uniform(-0.03, 0.12) if sits else r.uniform(-0.03, 0.04)
    top = (r.uniform(-0.03, 0.03), hip + 0.52, lean)
    if near:
        m.tube([s(0, hip - 0.06, 0), s(0, hip + 0.12, 0.01), s(top[0] * 0.7, hip + 0.38, lean * 0.8), s(*top)], [0.15 * size, 0.155 * size, 0.18 * size, 0.07 * size], cloth, n)
    else:
        m.box((0.36 * size, 0.55 * size, 0.2 * size), cloth, 0, hip * size, lean * 0.6, step=9, skip="-y -z")
    head = (top[0], hip + 0.69, lean + 0.03)
    if near:
        for low, high, look in ((-0.13, 0.03, skin), (0.02, 0.125, Look(r.choice(HAIR + SHIRTS[:5]), 0.8))):
            ring = [(max(0.004, 0.105 * math.sqrt(max(0, 1 - (h / 0.13) ** 2))), h) for h in np.linspace(low, high, 3)]
            with m.at(*s(*head)):
                m.spin([(a * size, b * size) for a, b in ring], look, 6)
    else:
        m.box((0.19 * size, 0.13 * size, 0.2 * size), skin, head[0], (head[1] - 0.12) * size, head[2], step=9, skip="-y -z")
        m.box((0.2 * size, 0.1 * size, 0.21 * size), Look(r.choice(HAIR), 0.8), head[0], (head[1] + 0.01) * size, head[2] - 0.01, step=9, skip="-y -z")
    for side in (1, -1):
        shoulder = (side * 0.2, hip + 0.45, lean)
        up = r.random() < cheer
        if up:
            elbow, hand = (side * 0.3, hip + 0.68, lean + 0.06), (side * r.uniform(0.12, 0.34), hip + r.uniform(0.9, 1.02), lean + 0.1)
        elif sits:
            elbow, hand = (side * 0.27, hip + 0.2, lean + 0.05), (side * 0.12, hip + 0.12, 0.32)
        else:
            elbow, hand = (side * 0.27, hip + 0.2, lean - 0.03), (side * 0.24, hip - 0.05, lean + 0.1)
        if near or up:
            m.tube([s(*shoulder), s(*elbow)], 0.05 * size, cloth, 4 if near else 3)
            m.tube([s(*elbow), s(*hand)], 0.036 * size, skin, 4 if near else 3)
        knee = (side * 0.11, hip + 0.02, 0.4) if sits else (side * 0.1, 0.45, 0.03)
        foot = (side * 0.12, -0.42, 0.42) if sits else (side * 0.12, 0.03, 0)
        if near:
            m.tube([s(side * 0.09, hip, 0.02), s(*knee), s(*foot)], [0.085 * size, 0.065 * size, 0.045 * size], legs, 4)
            m.box((0.09, 0.07, 0.25), DARK, foot[0] * size, (foot[1] - 0.03) * size, foot[2] + 0.06, step=9)
        else:
            m.quad(*[s(*p) for p in ((knee[0] - 0.07, foot[1], foot[2]), (knee[0] + 0.07, foot[1], foot[2]), (knee[0] + 0.07, knee[1], knee[2]), (knee[0] - 0.07, knee[1], knee[2]))], legs, step=9)


def crowd(number):
    """The people on one piece of the stand."""
    def make(near):
        m, r = Model(), random.Random(100 + number)
        for i in range(13):
            for j in range(21):
                full = 0.86 - 0.03 * abs(i - 5) if number != 2 else 0.6
                if r.random() > full:
                    r.random()
                    continue
                person_r = random.Random(number * 10000 + i * 100 + j)
                stands = person_r.random() < 0.14
                with m.at(-5.25 + j * 0.5, 1.7 + i * 0.42 + (0 if stands else 0.47), -i * 0.82 - 0.2 - (0.12 if stands else 0.4), person_r.uniform(-14, 14)):
                    person(m, person_r, near, not stands, 0.5 if stands else 0.07)
        return m
    return make


def fans(number):
    """A few people at the fence, with folding chairs."""
    def make(near):
        m, r = Model(), random.Random(40 + number)
        for k in range(9):
            with m.at(-4.4 + k * 1.1 + r.uniform(-0.35, 0.35), 0, r.uniform(-1.3, 1.0), r.uniform(-28, 28)):
                if k % 4 == 2:
                    m.box((0.5, 0.04, 0.45), BLUE, 0, 0.42, 0, step=9)
                    m.box((0.5, 0.5, 0.03), BLUE, 0, 0.45, -0.24, step=9)
                    for x in (-0.23, 0.23):
                        m.tube([(x, 0, 0.2), (x, 0.9, -0.25)], 0.012, ZINC, 4)
                        m.tube([(x, 0, -0.22), (x, 0.43, 0.2)], 0.012, ZINC, 4)
                    with m.at(0, 0.48, 0):
                        person(m, r, near, True, 0.1)
                else:
                    person(m, r, near, False, 0.22)
        return m
    return make


def flag(number):
    """The cloth starts at the pole and hangs to +x; the game lets it wave."""
    def make(near):
        m = Model()
        m.box((0.5, 0.25, 0.5), CONCRETE, 0, -0.1, 0, 0.02)
        m.tube([(0, 0, 0), (0, 9.4, 0)], [0.06, 0.035], WHITE, 8 if near else 4, step=5)
        m.spin([(0.0, 9.52), (0.06, 9.46), (0.0, 9.4)], ZINC, 8)
        cloth = Look("#ffffff", 0.8, 0, "cloth")
        x0, y0, x1, y1 = SIGNS[f"flag{number}"]
        m.quad((0.05, 7.5, 0), (2.85, 7.5, 0), (2.85, 9.35, 0), (0.05, 9.35, 0), cloth, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], 0.24 if near else 0.7)
        return m
    return make


def screen(near):
    """A large screen beside the track, that people on the stand look at."""
    m = Model()
    for x in (-4.6, 4.6):
        m.box((0.4, 5.0, 0.5), STEEL, x, -0.2, -0.5, 0.02, step=2)
        m.tube([(x, 4.4, -0.6), (x, 0, -2.6)], 0.1, STEEL, 8 if near else 4)
        m.box((1.2, 0.5, 3.4), CONCRETE, x, -0.2, -1.4, 0.03)
    m.box((12.4, 4.1, 0.5), DARK, 0, 4.4, -0.3, 0.04, step=2, skip="+z")
    bright = Look("#ffffff", 0.3, 0, "screen")
    x0, y0, x1, y1 = SIGNS["screen"]
    m.quad((-6.1, 4.55, -0.04), (6.1, 4.55, -0.04), (6.1, 8.35, -0.04), (-6.1, 8.35, -0.04), bright, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], 9)
    for a, b in ((4.4, 0.15), (8.35, 0.15)):
        m.box((12.4, b, 0.5), DARK, 0, a, -0.25)
    for x in (-6.15, 6.15):
        m.box((0.1, 4.1, 0.5), DARK, x, 4.4, -0.25)
    return m


def arch(near):
    """Half a giant tyre over the track. x runs across it."""
    m = Model()
    inner, outer, low, deep, n = 13.4, 15.9, -5.2, 1.6, 40 if near else 20
    turn = lambda k: math.radians(20 + 140 * k / n)
    ring = lambda r, k, z: (r * math.cos(turn(k)), low + r * math.sin(turn(k)), z)
    round_, yellow = Look("#191a1d", 0.75), Look("#e8b400", 0.5)
    for k in range(n):
        out = [np.array((math.cos(turn(k + i)), math.sin(turn(k + i)), 0)) for i in (0, 1)]
        m.quad(ring(outer, k, deep), ring(outer, k, -deep), ring(outer, k + 1, -deep), ring(outer, k + 1, deep), round_, step=2, normals=[out[0], out[0], out[1], out[1]])
        m.quad(ring(inner, k, -deep), ring(inner, k, deep), ring(inner, k + 1, deep), ring(inner, k + 1, -deep), round_, step=2, normals=[-out[0], -out[0], -out[1], -out[1]])
        for a, b, look in ((inner, inner + 0.3, round_), (inner + 0.3, inner + 0.5, yellow), (inner + 0.5, outer - 0.5, round_), (outer - 0.5, outer - 0.3, yellow), (outer - 0.3, outer, round_)):
            m.quad(ring(a, k, deep), ring(b, k, deep), ring(b, k + 1, deep), ring(a, k + 1, deep), look, step=2)
            m.quad(ring(b, k, -deep), ring(a, k, -deep), ring(a, k + 1, -deep), ring(b, k + 1, -deep), look, step=2)
        if near and k % 1 == 0:
            with m.at(0, low, 0, 0, 0, 0):
                for z in (-1.1, 0, 1.1):
                    a = turn(k + 0.5)
                    m.box((0.12, 0.12, 0.7), DARK, (outer + 0.02) * math.cos(a), (outer + 0.02) * math.sin(a) - 0.06, z, step=9)
    # The letters follow the bend, on both sides
    for side in (1, -1):
        for name, middle in (("ad3", 90), ("ad3", 52), ("ad3", 128)):
            x0, y0, x1, y1 = SIGNS[name]
            pieces, r0, r1, span = 10, inner + 0.55, outer - 0.55, 29
            for i in range(pieces):
                a = [math.radians(middle + side * span * (0.5 - (i + e) / pieces)) for e in (0, 1)]
                p = [(r * math.cos(t), low + r * math.sin(t), side * (deep + 0.02)) for r, t in ((r0, a[0]), (r0, a[1]), (r1, a[1]), (r1, a[0]))]
                u = [x0 + (x1 - x0) * (i + e) / pieces for e in (0, 1)]
                m.quad(*p, sign, [(u[0], y0), (u[1], y0), (u[1], y1), (u[0], y1)], 9)
    for x in (-1, 1):
        m.box((3.6, 0.9, 4.2), CONCRETE, x * 14.2, -0.5, 0, 0.05, step=1.5)
    return m


along = [(0, 0, 4), (0, 0, -4)]
beside = [(12, 0, 0), (-12, 0, 0)]
MODELS = {
    "rail": (rail, 0.6, along), "fence": (fence, 0.6, []), "wall": (wall, 1.0, along), "low-wall": (low_wall, 1.0, along), "tyres": (tyres, 0.5, along),
    **{f"ad{i}": (hoarding(i), 0.8, []) for i in range(6)}, **{f"m{t}": (marker(t), 0.8, []) for t in ("150", "100", "50")},
    "stand": (stand, 5.0, beside), **{f"pits{i}": (garage(i * 2), 5.0, beside) for i in range(9)}, "tower": (tower, 5.0, []), "gantry": (gantry, 1.5, []), "bridge": (bridge, 2.0, []),
    "post": (post, 1.2, []), "mast": (mast, 1.2, []), "truck0": (truck(0), 1.6, []), "truck1": (truck(1), 1.6, []), "tent": (tent, 2.5, []), "pit-board": (pit_board, 0.8, []),
    **{f"crowd{i}": (crowd(i), 0.6, []) for i in range(3)}, **{f"fans{i}": (fans(i), 0.6, []) for i in range(2)}, **{f"flag{i}": (flag(i), 0.8, []) for i in range(3)},
    "screen": (screen, 1.5, []), "arch": (arch, 2.0, []),
}

if __name__ == "__main__":
    kit.start((64, 64))
    for name in WANTED or MODELS:
        make, reach, neighbours = MODELS[name]
        for level in ("near", "far"):
            parts = make(level == "near").rows()
            measure(parts, reach, neighbours=neighbours, samples=40)
            listing, start = [], 0
            with open(f"{RAW}/prop-{name}-{level}.bin", "wb") as file:
                for kind, rows in sorted(parts.items()):
                    file.write(rows.astype(np.float32).tobytes())
                    listing.append({"kind": kind, "start": start, "corners": len(rows)})
                    start += rows.size * 4
            json.dump(listing, open(f"{RAW}/prop-{name}-{level}.json", "w"))
            if level == "near" or name in ("stand",):
                print("PROP", name, level, sum(len(rows) for rows in parts.values()) // 3)
