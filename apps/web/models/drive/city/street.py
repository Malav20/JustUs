"""Models what stands on the pavements, the monument, the fountain, and the portal of the tunnel.

    blender -b -P street.py -- <folder for raw data> <names of models ...>

Things on a pavement turn their front (+z) to the street."""
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "world")]
import kit
from build import Look, Model, measure
from facade import ALU, BRONZE, CONCRETE, DARK, IRON, PALE, SHOP, STONE, TRIM, pane

RAW, *WANTED = sys.argv[sys.argv.index("--") + 1:]
POLE = Look("#2b3134", 0.45, 0.4)
LAMP = Look("#f3efe2", 0.25)
WOOD = Look("#7a5334", 0.7)
GREEN = Look("#1f3b2f", 0.5, 0.2)
RED = Look("#a3201c", 0.45)
WATER = Look("#0f2a30", 0.04)
EARTH = Look("#2c2219", 1)
LEAF = Look("#33511f", 0.8)
CHAIR = Look("#8f2f26", 0.5)


def lamp(near):
    m, n = Model(), 10 if near else 5
    m.tube([(0, 0, 0), (0, 0.9, 0)], [0.12, 0.1], POLE, n)
    m.tube([(0, 0.9, 0), (0, 7.4, 0), (0, 8.1, 0.25), (0, 8.35, 0.9), (0, 8.4, 1.5)], [0.075, 0.055, 0.05, 0.045, 0.04], POLE, n, step=4)
    m.box((0.3, 0.09, 0.85), POLE, 0, 8.36, 1.85, 0.03 if near else 0, step=9)
    m.quad((-0.12, 8.355, 1.5), (0.12, 8.355, 1.5), (0.12, 8.355, 2.22), (-0.12, 8.355, 2.22), LAMP, step=9)
    if near:
        m.box((0.32, 0.03, 0.32), POLE, 0, 0, 0, 0.01)
    return m


def park_lamp(near):
    m, n = Model(), 10 if near else 5
    m.tube([(0, 0, 0), (0, 0.5, 0), (0, 0.55, 0), (0, 3.4, 0)], [0.13, 0.1, 0.06, 0.045], IRON, n)
    m.spin([(0.1, 3.4), (0.2, 3.95), (0.02, 3.98)], LAMP, n)
    m.spin([(0.26, 3.95), (0.2, 4.08), (0.05, 4.18), (0.0, 4.3)], IRON, n)
    return m


def mast(near):
    m, n = Model(), 10 if near else 6
    m.spin([(0.45, -0.1), (0.45, 0.9), (0.4, 0.95), (0.0, 0.95)], CONCRETE, 14 if near else 8)
    m.tube([(0, 0.9, 0), (0, 13, 0)], [0.16, 0.09], ALU, n, step=6)
    for yaw in (0, 90, 180, 270):
        with m.at(0, 13, 0, yaw):
            m.box((0.08, 0.08, 1.2), ALU, 0, 0, 0.6, step=9)
            with m.at(0, 0, 1.3, 0, 20):
                m.box((0.7, 0.12, 0.5), POLE, 0, 0, 0, step=9)
                m.quad((-0.3, -0.01, -0.2), (0.3, -0.01, -0.2), (0.3, -0.01, 0.2), (-0.3, -0.01, 0.2), LAMP, step=9)
    return m


def light(m, near):
    """Three lights in a box. Its front is at z = 0."""
    m.box((0.34, 1.02, 0.24), DARK, 0, 0, -0.12, 0.03 if near else 0, step=9)
    m.box((0.62, 1.3, 0.02), Look("#111213", 0.6), 0, -0.14, -0.16, step=9)
    for i in range(3):
        y = 0.83 - i * 0.32
        m.quad((-0.13, y - 0.13, 0.012), (0.13, y - 0.13, 0.012), (0.13, y + 0.13, 0.012), (-0.13, y + 0.13, 0.012), Look("#ffffff", 0.3, 0, "lights"), [(i, 0), (i + 0.999, 0), (i + 0.999, 0.999), (i, 0.999)], 9)
        if near:
            ring = [(math.cos(a) * 0.15, y + math.sin(a) * 0.15) for a in np.linspace(-0.35, math.pi + 0.35, 9)]
            for (a, b), (c, d) in zip(ring, ring[1:]):
                m.quad((a, b, 0), (a, b, 0.2), (c, d, 0.2), (c, d, 0), DARK, step=9)
                m.quad((a * 0.97, b, 0.2), (a * 0.97, b, 0), (c * 0.97, d, 0), (c * 0.97, d, 0.2), DARK, step=9)


def signal(near):
    m, n = Model(), 10 if near else 5
    m.tube([(0, 0, 0), (0, 1.0, 0)], [0.12, 0.1], POLE, n)
    m.tube([(0, 1.0, 0), (0, 5.55, 0)], 0.075, POLE, n, step=9)
    m.tube([(0, 5.4, 0), (-4.6, 5.55, 0)], [0.06, 0.04], POLE, n, step=9)
    for x, y in ((0, 2.5), (-4.4, 4.35)):
        with m.at(x, y, 0.2 if x == 0 else 0.1):
            light(m, near)
    m.box((0.03, 0.3, 0.03), POLE, -4.4, 5.3, 0, step=9)
    if near:
        m.box((0.13, 0.2, 0.09), Look("#d8a916", 0.5), 0, 1.05, 0.11, 0.02)
    return m


def bench(near):
    m, b = Model(), 0.008 if near else 0
    for x in (-0.75, 0.75):
        m.tube([(x, 0, 0.24), (x, 0.42, 0.2), (x, 0.42, -0.2), (x, 0, -0.26)], 0.025, IRON, 6 if near else 4)
        m.tube([(x, 0.42, -0.2), (x, 0.82, -0.3)], 0.025, IRON, 6 if near else 4)
    for i in range(4 if near else 1):
        m.box((1.8, 0.035, 0.09 if near else 0.4), WOOD, 0, 0.43, 0.16 - i * 0.11 if near else 0, b, step=2)
    for i in range(3 if near else 1):
        with m.at(0, 0.55 + i * 0.1, -0.215 - i * 0.028, 0, -14):
            m.box((1.8, 0.075 if near else 0.28, 0.03), WOOD, 0, 0, 0, b, step=2)
    return m


def bin_(near):
    m, n = Model(), 14 if near else 7
    m.spin([(0.2, 0.0), (0.24, 0.06), (0.24, 0.74), (0.26, 0.76)], GREEN, n)
    m.spin([(0.26, 0.86), (0.25, 0.92), (0.1, 0.96), (0.0, 0.96)], GREEN, n)
    m.spin([(0.18, 0.76), (0.18, 0.86)], DARK, n)
    if near:
        m.spin([(0.245, 0.5), (0.25, 0.51), (0.25, 0.55), (0.245, 0.56)], Look("#c9b36a", 0.4, 0.7), n)
    return m


def bollard(near):
    m, n = Model(), 10 if near else 5
    m.spin([(0.085, 0), (0.085, 0.08), (0.06, 0.12), (0.055, 0.78), (0.075, 0.8), (0.075, 0.85), (0.06, 0.92), (0.0, 0.96)], IRON, n)
    m.spin([(0.059, 0.62), (0.062, 0.63), (0.062, 0.7), (0.059, 0.71)], PALE, n)
    return m


def planter(near):
    m = Model()
    m.box((1.3, 0.55, 1.3), CONCRETE, 0, 0, 0, 0.03 if near else 0, step=2, skip="-y")
    m.quad((-0.58, 0.56, 0.58), (0.58, 0.56, 0.58), (0.58, 0.56, -0.58), (-0.58, 0.56, -0.58), EARTH, step=9)
    rng = np.random.default_rng(3)
    for i in range(46 if near else 12):  # a low bush of leaves
        a, r, h = rng.uniform(0, 6.28), rng.uniform(0, 0.5), rng.uniform(0.6, 0.95)
        with m.at(math.cos(a) * r, h, math.sin(a) * r, rng.uniform(0, 360), rng.uniform(-50, 50)):
            s = 0.13 if near else 0.26
            tone = Look(LEAF.color * rng.uniform(0.7, 1.5), 0.8) if i % 7 else Look("#b8433f", 0.7)
            m.quad((-s, 0, s), (s, 0, s), (s, 0, -s), (-s, 0, -s), tone, step=9)
            m.quad((-s, -0.005, -s), (s, -0.005, -s), (s, -0.005, s), (-s, -0.005, s), tone, step=9)
    return m


def table(near):
    m, n = Model(), 14 if near else 7
    m.spin([(0.22, 0), (0.22, 0.02), (0.03, 0.04), (0.03, 0.7)], IRON, n)
    m.spin([(0.34, 0.7), (0.35, 0.72), (0.34, 0.735), (0.0, 0.735)], PALE, n)
    for yaw in (70, 250):
        with m.at(0, 0, 0, yaw):
            with m.at(0, 0, 0.58):
                m.box((0.4, 0.03, 0.4), CHAIR, 0, 0.44, 0, step=9)
                m.box((0.4, 0.28, 0.025), CHAIR, 0, 0.58, 0.2, step=9)
                for x in (-0.17, 0.17):
                    for z in (-0.17, 0.19):
                        m.tube([(x, 0, z), (x, 0.44 if z < 0 else 0.84, z)], 0.012, IRON, 5 if near else 3)
    return m


def hydrant(near):
    m, n = Model(), 12 if near else 6
    m.spin([(0.15, 0), (0.15, 0.05), (0.1, 0.07), (0.1, 0.5), (0.13, 0.52), (0.13, 0.57), (0.1, 0.66), (0.04, 0.72), (0.03, 0.78), (0, 0.78)], RED, n)
    for a, b in (((-0.17, 0.42, 0), (0.17, 0.42, 0)), ((0, 0.36, 0), (0, 0.36, 0.17))):
        m.tube([a, b], 0.05, RED, n, ends=True)
    return m


def bikes(near):
    m = Model()
    for x in (-0.9, 0, 0.9):
        m.tube([(x, 0, -0.4), (x, 0.7, -0.4), (x, 0.8, -0.3), (x, 0.8, 0.3), (x, 0.7, 0.4), (x, 0, 0.4)], 0.025, ALU, 7 if near else 4)
    for x, color in ((-0.78, "#1d4e6b"), (1.02, "#7b2a23")) if near else ():
        paint = Look(color, 0.4, 0.2)
        for z in (-0.52, 0.52):
            ring = [(x, 0.34 + math.sin(a) * 0.32, z + math.cos(a) * 0.32) for a in np.linspace(0, 2 * math.pi, 15)]
            m.tube(ring, 0.018, DARK, 5)
        a, b, c, d, e = (x, 0.34, -0.52), (x, 0.3, -0.05), (x, 0.82, -0.18), (x, 0.8, 0.36), (x, 0.34, 0.52)
        for p, q in ((a, b), (a, c), (b, c), (c, d), (b, d), (d, e)):
            m.tube([p, q], 0.017, paint, 5)
        m.box((0.13, 0.05, 0.26), DARK, x, 0.88, -0.2)
        m.tube([(x - 0.25, 0.98, 0.3), (x, 0.96, 0.36), (x + 0.25, 0.98, 0.3)], 0.013, ALU, 5)
        m.tube([d, (x, 0.96, 0.36)], 0.015, ALU, 5)
    return m


def poster(m, i, a, b, c, d):
    m.quad(a, b, c, d, Look("#ffffff", 0.4, 0, "posters"), [(i / 4 + 0.002, 0.004), ((i + 1) / 4 - 0.002, 0.004), ((i + 1) / 4 - 0.002, 0.996), (i / 4 + 0.002, 0.996)], 9)


def shelter(near):
    m = Model()
    clear = Look("#ffffff", 0.1, 0, "panes")
    for x in (-1.95, -0.65, 0.65, 1.95):
        m.box((0.07, 2.4, 0.07), POLE, x, 0, -0.6, step=9)
    for x in (-1.95, 1.95):
        m.box((0.07, 2.4, 0.07), POLE, x, 0, 0.5, step=9)
    for a, b in ((-1.9, -0.69), (-0.61, 0.61), (0.69, 1.9)):
        m.quad((a, 0.2, -0.6), (b, 0.2, -0.6), (b, 2.25, -0.6), (a, 2.25, -0.6), clear, [(0, 0), (b - a, 0), (b - a, 1), (0, 1)], 9)
    m.quad((-1.95, 0.2, -0.55), (-1.95, 0.2, 0.45), (-1.95, 2.25, 0.45), (-1.95, 2.25, -0.55), clear, [(0, 0), (1, 0), (1, 1), (0, 1)], 9)
    m.box((4.3, 0.12, 1.6), POLE, 0, 2.4, -0.05, 0.03 if near else 0, step=2)
    m.box((0.12, 1.95, 1.15), POLE, 1.95, 0.35, -0.05, step=9)
    poster(m, 0, (2.015, 0.45, 0.45), (2.015, 0.45, -0.55), (2.015, 2.2, -0.55), (2.015, 2.2, 0.45))
    poster(m, 1, (1.885, 0.45, -0.55), (1.885, 0.45, 0.45), (1.885, 2.2, 0.45), (1.885, 2.2, -0.55))
    m.box((2.6, 0.05, 0.34), WOOD, -0.4, 0.45, -0.35, step=2)
    for x in (-1.5, 0.7):
        m.box((0.05, 0.45, 0.28), POLE, x, 0, -0.35, step=9)
    return m


def column(near):
    m, n = Model(), 24 if near else 12
    m.spin([(0.66, 0), (0.66, 0.35), (0.58, 0.42), (0.58, 0.45)], GREEN, n)
    for j in range(n):  # posters all round
        a, b = j / n * 2 * math.pi, (j + 1) / n * 2 * math.pi
        u0, u1 = j / n, (j + 1) / n
        m.quad((math.sin(a) * 0.56, 0.45, math.cos(a) * 0.56), (math.sin(b) * 0.56, 0.45, math.cos(b) * 0.56), (math.sin(b) * 0.56, 2.65, math.cos(b) * 0.56), (math.sin(a) * 0.56, 2.65, math.cos(a) * 0.56),
               Look("#ffffff", 0.7, 0, "posters"), [(u0, 0), (u1, 0), (u1, 1), (u0, 1)], 9, [(math.sin(t), 0, math.cos(t)) for t in (a, b, b, a)])
    m.spin([(0.58, 2.65), (0.7, 2.7), (0.7, 2.85), (0.55, 2.95), (0.3, 3.25), (0.06, 3.35), (0.05, 3.55), (0.0, 3.6)], GREEN, n)
    return m


def kiosk(near):
    m, b = Model(), 0.03 if near else 0
    m.box((3.4, 0.95, 2.6), GREEN, 0, 0, 0, b, step=2)
    m.box((3.3, 1.5, 2.4), DARK, 0, 0.95, -0.05, step=9, skip="+z")
    pane(m, (-1.6, 0.97, 1.2), (1.6, 0.97, 1.2), (1.6, 2.4, 1.2), (-1.6, 2.4, 1.2), SHOP, (1.6, 1.43), (2, 1))
    m.box((3.5, 0.5, 2.8), GREEN, 0, 2.45, 0, b, step=2)
    m.box((3.7, 0.08, 3.0), IRON, 0, 2.95, 0, step=9)
    m.quad((-1.6, 2.5, 1.415), (1.6, 2.5, 1.415), (1.6, 2.9, 1.415), (-1.6, 2.9, 1.415), Look("#ffffff", 0.5, 0, "shops"), [(0.0015, 0.0015), (0.4985, 0.0015), (0.4985, 0.061), (0.0015, 0.061)], 9)
    cloth = Look("#ffffff", 0.9, 0, "awning")
    m.quad((-1.7, 2.1, 2.3), (1.7, 2.1, 2.3), (1.7, 2.5, 1.4), (-1.7, 2.5, 1.4), cloth, [(0, 0), (3.4, 0), (3.4, 1), (0, 1)], 3)
    if near:
        for i in range(8):  # magazines on the counter
            poster(m, i % 4, (-1.5 + i * 0.38, 0.55, 1.33), (-1.2 + i * 0.38, 0.55, 1.33), (-1.2 + i * 0.38, 0.93, 1.32), (-1.5 + i * 0.38, 0.93, 1.32))
    return m


def fountain(near):
    m, n = Model(), 40 if near else 16
    m.spin([(3.5, 0), (3.5, 0.45), (3.55, 0.5), (3.55, 0.6), (3.1, 0.6), (3.1, 0.25)], STONE, n)
    m.spin([(3.12, 0.44), (0.0, 0.44)], WATER, n)
    m.spin([(0.55, 0.2), (0.4, 0.5), (0.25, 1.2), (0.3, 1.5), (1.3, 1.85), (1.4, 1.95), (1.3, 1.98)], STONE, n)
    m.spin([(1.32, 1.93), (0.0, 1.93)], WATER, n)
    m.spin([(0.2, 1.9), (0.14, 2.6), (0.55, 2.8), (0.6, 2.88), (0.0, 2.9)], STONE, n // 2)
    return m


def monument(near):
    m, n = Model(), 48 if near else 20
    for r, y0, y1 in ((3.0, -0.1, 0.35), (2.5, 0.35, 0.7), (2.0, 0.7, 1.05)):
        m.box((r * 2, y1 - y0, r * 2), STONE, 0, y0, 0, 0.03 if near else 0, step=1.5, skip="-y")
    m.box((2.4, 2.2, 2.4), STONE, 0, 1.05, 0, 0.04 if near else 0, step=1.5, skip="-y")
    m.box((2.8, 0.25, 2.8), STONE, 0, 3.25, 0, 0.05 if near else 0, step=1.5)
    gold = Look("#a5793c", 0.28, 0.9)
    # Two rings through each other
    for s in (-1, 1):
        with m.at(s * 0.85, 5.35, 0, s * 38):
            ring = [(math.cos(a) * 1.75, math.sin(a) * 1.75, 0) for a in np.linspace(0, 2 * math.pi, n + 1)]
            m.tube(ring, 0.19, gold, 12 if near else 6, step=9)
    m.spin([(0.7, 3.5), (0.5, 3.75), (0.0, 3.8)], gold, 20 if near else 10)
    return m


def portal(near):
    """The mouth of the tunnel. half, wall and high are those of TUBE in src/drive/rules/tunnel.ts."""
    m, half, wall, high = Model(), 6.6, 4.1, 6.7
    arch = lambda x, r=0.0: wall + (high + r - wall) * math.sqrt(max(0, 1 - (x / (half + r)) ** 2)) if abs(x) < half + r else 0
    top = lambda x: 10.6 - max(0, abs(x) - 9.5) * 0.62
    n = 28 if near else 14
    inside = [half * math.sin(t) for t in np.linspace(-math.pi / 2, math.pi / 2, n + 1)]
    xs = [-18, -14, -9.5, *inside, 9.5, 14, 18]
    s = STONE.size
    for a, b in zip(xs, xs[1:]):
        free = a >= -half - 1e-6 and b <= half + 1e-6
        ya, yb = (arch(a) if abs(a) < half - 1e-6 else wall, arch(b) if abs(b) < half - 1e-6 else wall) if free else (-3, -3)
        m.quad((a, ya, 0), (b, yb, 0), (b, top(b), 0), (a, top(a), 0), STONE, [(a / s, ya / s), (b / s, yb / s), (b / s, top(b) / s), (a / s, top(a) / s)], 1.5)
        m.quad((a, top(a), 0.25), (b, top(b), 0.25), (b, top(b), -1.6), (a, top(a), -1.6), PALE, step=3)
        m.quad((a, top(a) - 0.4, 0.25), (b, top(b) - 0.4, 0.25), (b, top(b), 0.25), (a, top(a), 0.25), PALE, step=3)
        m.quad((a, top(a) - 0.4, 0), (b, top(b) - 0.4, 0), (b, top(b) - 0.4, 0.25), (a, top(a) - 0.4, 0.25), PALE, step=3)
        if free:  # its stones, a little proud of the wall
            oa, ob = arch(a * 1.09, 0.6), arch(b * 1.09, 0.6)
            m.quad((a, ya, 0.14), (b, yb, 0.14), (b * 1.09, ob, 0.14), (a * 1.09, oa, 0.14), PALE, step=9)
            m.quad((a * 1.09, oa, 0.14), (b * 1.09, ob, 0.14), (b * 1.09, ob, 0), (a * 1.09, oa, 0), PALE, step=9)
            m.quad((b, yb, 0.14), (a, ya, 0.14), (a, ya, -0.5), (b, yb, -0.5), PALE, step=9)
    for x in (-half, half):
        m.box((0.6, wall + 0.5, 0.14), PALE, x + math.copysign(0.3, x), 0, 0.07, step=2, skip="-z")
    for x in (-8.6, 8.6):  # pillars
        m.box((1.5, 12, 0.7), STONE, x, -1, 0.35, 0.05 if near else 0, step=2, skip="-z -y")
        m.box((1.9, 0.5, 1.4), PALE, x, 11, 0.2, 0.05 if near else 0, step=2)
    dark = Look("#1d4431", 0.5)
    m.box((5.2, 1.0, 0.1), dark, 0, 7.9, 0.1, step=9, skip="-z")
    return m


MODELS = {
    "lamp": lamp, "park-lamp": park_lamp, "lot-mast": mast, "signal": signal, "bench": bench, "bin": bin_, "bollard": bollard, "planter": planter, "table": table, "hydrant": hydrant, "bikes": bikes,
    "shelter": shelter, "column": column, "kiosk": kiosk, "fountain": fountain, "monument": monument, "portal": portal,
}

if __name__ == "__main__":
    import json
    kit.start((64, 64))
    for name in WANTED or MODELS:
        for level in ("near", "far"):
            parts = MODELS[name](level == "near").rows()
            measure(parts, 2.0 if name in ("portal", "monument", "kiosk", "shelter", "fountain") else 0.8, clear=("panes", "posters", "shops", "lights"), samples=48)
            listing, start = [], 0
            with open(f"{RAW}/{name}-{level}.bin", "wb") as file:
                for kind, rows in sorted(parts.items()):
                    file.write(rows.astype(np.float32).tobytes())
                    listing.append({"kind": kind, "start": start, "corners": len(rows)})
                    start += rows.size * 4
            json.dump(listing, open(f"{RAW}/{name}-{level}.json", "w"))
            print("CITY", name, level, sum(len(rows) for rows in parts.values()) // 3)
