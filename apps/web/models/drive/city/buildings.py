"""Models the houses of the city, to the sizes in src/drive/rules/buildings.ts.

    blender -b -P buildings.py -- <folder for raw data> <names of models ...>

The middle of a front stands at 0, 0, 0 and looks to +z. Corner houses have a second front to +x."""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "world")]
import kit
from build import Look, Model, measure
from facade import *
import facade

RAW, *WANTED = sys.argv[sys.argv.index("--") + 1:]
SIZES = json.load(open(f"{RAW}/sizes.json"))


def floors(first, high, n):
    return [first + high * i for i in range(n)]


def fronts(m, name, make):
    """make(width) builds one front. A corner has two."""
    size = SIZES[name]
    make(size["wide"], 0)
    if size["kind"] == "corner":
        with m.at(size["wide"] / 2, 0, -size["deep"] / 2, 90):
            make(size["deep"], 1)


def closed(m, name, top, wall, near, rows):
    """The rest of a house in a row or at a corner."""
    size = SIZES[name]
    w, d = size["wide"], size["deep"]
    s = wall.size
    quad = lambda a, b, y=top: m.quad((a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], y, b[1]), (a[0], y, a[1]), wall, [(0, 0), (np.hypot(b[0] - a[0], b[1] - a[1]) / s, 0), (np.hypot(b[0] - a[0], b[1] - a[1]) / s, y / s), (0, y / s)], 6)
    quad((-w / 2, -d), (-w / 2, 0))
    if size["kind"] != "corner":
        quad((w / 2, 0), (w / 2, -d))
    with m.at(0, 0, -d, 180):
        front(m, -w / 2, w / 2, 0, top, windows(w, max(2, round(w / 3.6)), 1.15, rows, 1.5, 0.95, kind=CASEMENT, deep=0), wall, False, 6)


def row_plaster(name):
    def make(near):
        m, size = Model(), SIZES[name]
        g, h, n, top = 4.3, 3.15, 4, 16.9
        def one(w, k):
            rows, count = floors(g, h, n), max(4, round(w / 2.8))
            holes = windows(w, count, 1.1, rows, 1.95, 0.75, sill=TRIM, frame=PALE)
            for i in range(count):  # the best floor has tall windows
                holes[i].y0 -= 0.55
            door = -w / 2 + 1.7
            holes += [entrance(m, door, near), shopfront(m, door + 1.5, w / 2 - 0.6, 3.75, near, Look("#26352f", 0.4), awning=True)]
            front(m, -w / 2, w / 2, 0, top, holes, PLASTER, near)
            ledge(m, -w / 2, w / 2, 3.95, BELT, TRIM)
            ledge(m, -w / 2, w / 2, top - 0.55, CORNICE, TRIM)
            for x in spread(w, count, 1.1):
                balcony(m, x, g + 0.2, 1.7, 0.5, near)
        fronts(m, name, one)
        closed(m, name, top, PLASTER, near, floors(g, h, n))
        mansard(m, size["wide"], size["deep"], top, size["high"] - top, near, n=4, both=size["kind"] == "corner")
        return m
    return make


def row_stone(name):
    def make(near):
        m, size = Model(), SIZES[name]
        n = 4
        g, h, top = 4.9, 3.35, 4.9 + 3.35 * 4 + 0.4
        def one(w, k):
            rows, count = floors(g, h, n), max(4, round(w / 3.2))
            holes = windows(w, count, 1.25, rows, 2.2, 0.6, sill=PALE, frame=PALE)
            ways = spread(w, count, 1.25)
            for i, x in enumerate(ways):
                if i == count // 2 and k == 0:
                    holes.append(entrance(m, x, near, 1.7, 3.5, PALE, Look("#3a1f18", 0.35)))
                else:
                    holes.append(shopfront(m, x - w / count / 2 + 0.45, x + w / count / 2 - 0.45, 4.1, near, BRONZE, door=i % 2 == 0))
            front(m, -w / 2, w / 2, 0, top, holes, STONE, near)
            ledge(m, -w / 2, w / 2, g - 0.45, BELT, PALE)
            ledge(m, -w / 2, w / 2, rows[-1] - 0.12, BELT, PALE)
            ledge(m, -w / 2, w / 2, top - 0.6, CORNICE, PALE)
            for i, x in enumerate(ways):
                if i % 2 == 1:
                    balcony(m, x, rows[1] + 0.55, 2.0, 0.6, near, PALE)
                if near:  # little gables over the windows of the best floor
                    m.box((1.75, 0.14, 0.2), PALE, x, rows[0] + 3.05, 0.1, 0.02, step=9, skip="-z")
            if near:
                for i in range(int(w / 0.75)):  # blocks under the cornice
                    m.box((0.2, 0.22, 0.3), PALE, -w / 2 + 0.4 + i * 0.75, top - 0.78, 0.15, step=9, skip="-z")
        fronts(m, name, one)
        closed(m, name, top, STONE, near, floors(g, h, n))
        mansard(m, size["wide"], size["deep"], top, size["high"] - top, near, COPPER if size["kind"] == "corner" else SLATE, n=5, both=size["kind"] == "corner")
        return m
    return make


def row_brick(name):
    def make(near):
        m, size = Model(), SIZES[name]
        n = 3
        g, top = 4.3, size["high"]
        h = (top - g - 1.3) / n
        def one(w, k):
            rows, count = floors(g, h, n), max(4, round(w / 3))
            holes = windows(w, count, 1.2, rows, 1.95, 0.8, sill=TRIM, lintel=TRIM)
            door = w / 2 - 1.8
            holes += [entrance(m, door, near, look=Look("#23314a", 0.35)), shopfront(m, -w / 2 + 0.6, -0.4, 3.75, near, Look("#3a2320", 0.4)), shopfront(m, 0.2, door - 1.4, 3.75, near, Look("#1f2b3a", 0.4), awning=True)]
            front(m, -w / 2, w / 2, 0, top, holes, BRICK, near)
            ledge(m, -w / 2, w / 2, 3.95, BELT, TRIM)
            ledge(m, -w / 2, w / 2, top - 1.05, CORNICE, TRIM)
            if near:
                for i in range(int(w / 0.6)):
                    m.box((0.16, 0.26, 0.22), TRIM, -w / 2 + 0.35 + i * 0.6, top - 1.28, 0.11, step=9, skip="-z")
                # A pipe for the rain
                m.tube([(-w / 2 + 0.18, top - 1.2, 0.1), (-w / 2 + 0.18, 0.1, 0.1)], 0.06, IRON, 7, step=12)
        fronts(m, name, one)
        closed(m, name, top, BRICK, near, floors(g, h, n))
        flat_roof(m, size["wide"], size["deep"], top, BRICK, near, 0.9)
        return m
    return make


def row_loft(near):
    m, size = Model(), SIZES["row-loft"]
    w, top, g, h, n, count = size["wide"], size["high"], 4.6, 4.2, 3, 5
    rows = floors(g, h, n)
    holes = windows(w, count, 3.15, rows, 2.95, 0.75, kind=LOFT, deep=0.3, sill=CONCRETE)
    ways = spread(w, count, 3.15)
    for i, x in enumerate(ways):
        holes.append(shopfront(m, x - 1.6, x + 1.6, 3.9, near, IRON, door=i in (1, 3)))
    front(m, -w / 2, w / 2, 0, top, holes, BRICK, near)
    for i in range(count + 1):  # piers
        x = -w / 2 + w / count * i
        m.box((0.62 if 0 < i < count else 0.5, top - 0.6, 0.24), BRICK, max(-w / 2 + 0.25, min(w / 2 - 0.25, x)), 0, 0.12, step=5, skip="-z -y")
    for y in (4.15, *(r + 0.28 for r in rows[1:])):
        ledge(m, -w / 2, w / 2, y, [(0, 0), (0.12, 0), (0.12, 0.28), (0, 0.3)], CONCRETE)
    ledge(m, -w / 2, w / 2, top - 0.7, CORNICE, TRIM)
    closed(m, "row-loft", top, BRICK, near, rows)
    flat_roof(m, w, size["deep"], top, BRICK, near, 0.9, seed=4)
    tank(m, w / 4, top - 0.9, -8, near)
    return m


def tank(m, x, y, z, near):
    wood, sides = Look("#5d4632", 0.9), 14 if near else 8
    with m.at(x, y, z):
        for a in (-1, 1):
            for b in (-1, 1):
                m.tube([(a, 0, b), (a * 0.8, 2.2, b * 0.8)], 0.08, IRON, 5)
        m.box((2.4, 0.15, 2.4), IRON, 0, 2.15, 0, step=9)
        m.spin([(1.4, 2.3), (1.4, 4.9)], wood, sides)
        m.spin([(1.55, 4.88), (0.02, 5.8)], IRON, sides)


def row_cafe(near):
    m, size = Model(), SIZES["row-cafe"]
    w, top, g, h, n, count = size["wide"], 12.2, 4.1, 2.65, 3, 4
    rows = floors(g, h, n)
    holes = windows(w, count, 1.0, rows, 1.6, 0.7, kind=CASEMENT, sill=TRIM)
    holes += [shopfront(m, -w / 2 + 0.5, 1.9, 3.6, near, Look("#5b1f1c", 0.4), awning=True), entrance(m, w / 2 - 1.8, near, 1.3, 2.7, look=Look("#5b1f1c", 0.35))]
    front(m, -w / 2, w / 2, 0, top, holes, PLASTER, near)
    shutter = Look("#3f5a54", 0.6)
    for y in rows:
        for x in spread(w, count, 1.0):
            for s in (-1, 1):
                cx = x + s * 0.82
                if near:
                    m.box((0.52, 1.6, 0.05), shutter, cx, y + 0.7, 0.03, 0.01, step=9, skip="-z")
                    for i in range(9):
                        m.box((0.42, 0.05, 0.02), shutter, cx, y + 0.82 + i * 0.16, 0.06, step=9, skip="-z -x +x")
                else:
                    m.quad((cx - 0.26, y + 0.7, 0.02), (cx + 0.26, y + 0.7, 0.02), (cx + 0.26, y + 2.3, 0.02), (cx - 0.26, y + 2.3, 0.02), shutter, step=9)
    ledge(m, -w / 2, w / 2, top - 0.3, [(0, 0), (0.14, 0), (0.3, 0.2), (0.4, 0.22), (0.4, 0.34), (0, 0.36)], TRIM)
    closed(m, "row-cafe", top, PLASTER, near, rows)
    # A roof of tiles: up to the ridge in the middle, and down to the back
    d, tile, ridge = size["deep"], Look("#8a4a33", 0.85), size["high"]
    m.quad((-w / 2, top, 0.35), (w / 2, top, 0.35), (w / 2, ridge, -d / 2), (-w / 2, ridge, -d / 2), tile, step=2)
    m.quad((w / 2, top, -d - 0.3), (-w / 2, top, -d - 0.3), (-w / 2, ridge, -d / 2), (w / 2, ridge, -d / 2), tile, step=6)
    for x, s in ((-w / 2, -1), (w / 2, 1)):
        tri = [(x, top, -d), (x, top, 0), (x, ridge, -d / 2)]
        m.corners(tri if s < 0 else [tri[1], tri[0], tri[2]], [(s, 0, 0)] * 3, TRIM)
    if near:
        for i in range(int(w / 0.3)):  # rows of round tiles
            x = -w / 2 + 0.15 + i * 0.3
            m.tube([(x, top + 0.02, 0.36), (x, ridge + 0.02, -d / 2)], 0.075, tile, 4, step=20)
    m.box((0.9, 1.9, 0.9), Look("#c9b79b", 0.9), -w / 2 + 1.4, ridge - 1.4, -d * 0.62, step=9)
    return m


def row_modern(name):
    def make(near):
        m, size = Model(), SIZES[name]
        g, top = 4.4, size["high"]
        n = round((top - g - 0.9) / 3.05)
        h = (top - g - 0.9) / n
        grey = Look("#4a4d50", 0.5, 0.2)
        def one(w, k):
            rows, count = floors(g, h, n), max(4, round(w / 4.4))
            holes, ways, room = [], spread(w, count, 3), w / count
            for f, y in enumerate(rows):
                for i, x in enumerate(ways):
                    if (i + f) % 2:
                        holes.append(Hole(x - room * 0.36, x + room * 0.36, y + 0.12, y + 2.5, CASEMENT, 0.25, (2, 1)))
                        balcony(m, x, y + 0.1, room * 0.92, 1.35, near, PALE, True)
                    else:
                        holes.append(Hole(x - room * 0.3, x + room * 0.3, y + 0.9, y + 2.5, CASEMENT, 0.25, (2, 1), sill=ALU))
            for i, x in enumerate(ways):
                holes.append(shopfront(m, x - room / 2 + 0.3, x + room / 2 - 0.3, 3.8, near, grey, door=i % 2 == 1) if i else entrance(m, x, near, 2.2, 3.1, grey, Look("#1b1d20", 0.2)))
            front(m, -w / 2, w / 2, 0, top, holes, PLASTER, near)
            ledge(m, -w / 2, w / 2, 4.02, [(0, 0), (0.22, 0), (0.22, 0.2), (0, 0.22)], grey)
        fronts(m, name, one)
        closed(m, name, top, PLASTER, near, floors(g, h, n))
        flat_roof(m, size["wide"], size["deep"], top, PLASTER, near, 0.7, ALU, seed=7)
        return m
    return make


def around(m, w, d, make):
    """The four sides of something that stands free: its front is at z = 0."""
    for x, z, yaw, wide in ((0, 0, 0, w), (w / 2, -d / 2, 90, d), (0, -d, 180, w), (-w / 2, -d / 2, 270, d)):
        with m.at(x, 0, z, yaw):
            make(wide)


def lobby(m, w, g, near, frame=IRON, deep=1.6):
    """A ground floor of glass behind pillars."""
    n = max(3, round(w / 5))
    z = -deep
    pane(m, (-w / 2 + deep, 0, z), (w / 2 - deep, 0, z), (w / 2 - deep, g, z), (-w / 2 + deep, g, z), SHOP, ((w - 2 * deep) / (n * 2), g), (n * 2, 1), 9)
    m.quad((-w / 2 + deep, g, z), (w / 2 - deep, g, z), (w / 2, g, 0), (-w / 2, g, 0), PALE, step=4)
    for i in range(n + 1):
        x = -w / 2 + 0.45 + (w - 0.9) / n * i
        m.box((0.8, g, 0.8), STONE, x, 0, -0.45, 0.03 if near else 0, step=4, skip="-y +y")
    if near:
        m.box((4.6, 0.22, 2.6), frame, 0, 3.0, 0.4, 0.03, step=3)


def office_bands(near):
    m, size = Model(), SIZES["office-bands"]
    w, d, top, g, n = size["wide"], size["deep"], size["high"], 5.0, 8
    h = (top - g - 1.0) / n
    def side(wide):
        lobby(m, wide, g, near)
        holes = [Hole(-wide / 2 + 0.5, wide / 2 - 0.5, y + 1.05, y + h - 0.35, RIBBON, 0.25, (round(wide / 1.5), 1)) for y in floors(g, h, n)]
        front(m, -wide / 2, wide / 2, g, top, holes, STONE, near, 5)
        for y in floors(g, h, n):
            ledge(m, -wide / 2, wide / 2, y + h - 0.35, [(0, 0), (0.45, 0), (0.45, 0.07), (0, 0.07)], ALU)
        if near:
            count = round(wide / 3)
            for i in range(1, count):
                m.box((0.09, top - g - 1.2, 0.3), ALU, -wide / 2 + wide / count * i, g + 0.4, 0.1, step=9, skip="-y")
    around(m, w, d, side)
    flat_roof(m, w, d, top, STONE, near, 0.9, ALU, seed=3)
    m.box((w * 0.45, 3.0, d * 0.4), ALU, 0, top - 0.9, -d / 2, step=5, skip="-y")
    return m


def office_grid(near):
    m, size = Model(), SIZES["office-grid"]
    w, d, top, g, n = size["wide"], size["deep"], size["high"], 5.6, 10
    h = (top - g - 1.0) / n
    def side(wide):
        lobby(m, wide, g, near, BRONZE)
        count = round(wide / 3.2)
        room = wide / count
        holes = [Hole(x - room / 2 + 0.42, x + room / 2 - 0.42, y + 0.45, y + h - 0.2, RIBBON, 0.55, (2, 1)) for y in floors(g, h, n) for x in spread(wide, count, 1)]
        front(m, -wide / 2, wide / 2, g, top, holes, STONE, near, 5)
        for i in range(count + 1):
            x = max(-wide / 2 + 0.22, min(wide / 2 - 0.22, -wide / 2 + room * i))
            m.box((0.44, top - g + 0.5, 0.3), STONE, x, g, 0.15, step=9, skip="-z")
        ledge(m, -wide / 2, wide / 2, g, [(0, 0), (0.4, 0), (0.4, 0.4), (0, 0.42)], STONE)
    around(m, w, d, side)
    flat_roof(m, w, d, top, STONE, near, 0.9, BRONZE, seed=6)
    m.box((w * 0.5, 3.4, d * 0.45), BRONZE, 0, top - 0.9, -d / 2, step=5, skip="-y")
    return m


def curtain(m, wide, y0, y1, near, high=3.9, pane_wide=1.5, fins=0, look=ALU, inset=0.0):
    """A wall of glass."""
    count, rows = max(1, round((wide - 2 * inset) / pane_wide)), max(1, round((y1 - y0) / high))
    a = wide / 2 - inset
    pane(m, (-a, y0, 0), (a, y0, 0), (a, y1, 0), (-a, y1, 0), CURTAIN, (2 * a / count, (y1 - y0) / rows), (count, rows), 10)
    if fins:
        for i in range(0, count + 1, fins):
            m.box((0.12, y1 - y0, 0.34), look, -a + 2 * a * i / count, y0, 0.1, step=30, skip="-y -z")
    if near:
        for r in range(1, rows):
            m.box((2 * a, 0.1, 0.09), look, 0, y0 + (y1 - y0) * r / rows - 0.05, 0.02, step=30, skip="-z")


def tower_glass(near):
    m, size = Model(), SIZES["tower-glass"]
    w, d, top, g, cut = size["wide"], size["deep"], size["high"], 7.0, 4.0
    body = top - 6
    def side(wide):
        lobby(m, wide, g, near)
        a = wide / 2 - cut
        curtain(m, wide, g + 0.6, body, near, inset=cut, fins=4)
        # The corners are cut
        with m.at(wide / 2 - cut / 2, 0, -cut / 2, 45):
            c = cut * math.sqrt(2) / 2
            pane(m, (-c, g + 0.6, 0), (c, g + 0.6, 0), (c, body, 0), (-c, body, 0), CURTAIN, (2 * c / 4, (body - g - 0.6) / round((body - g) / 3.9)), (4, round((body - g) / 3.9)), 10)
            m.quad((-c, body, 0), (c, body, 0), (c, body + 1, 0), (-c, body + 1, 0), ALU, step=9)
            m.quad((-c, g, 0), (c, g, 0), (c, g + 0.6, 0), (-c, g + 0.6, 0), ALU, step=9)
        for y0, y1 in ((g, g + 0.6), (body, body + 1)):
            m.quad((-a, y0, 0), (a, y0, 0), (a, y1, 0), (-a, y1, 0), ALU, step=9)
        # The crown stands back
        with m.at(0, 0, -3.5):
            m.quad((-wide / 2 + 3.5, body, 0), (wide / 2 - 3.5, body, 0), (wide / 2 - 3.5, top, 0), (-wide / 2 + 3.5, top, 0), Look("#70777c", 0.4, 0.8), step=6)
    around(m, w, d, side)
    for y, i in ((g, cut), (body + 0.6, cut)):
        flip = y == g
        spots = [(-w / 2 + i, 0), (w / 2 - i, 0), (w / 2, -i), (w / 2, -d + i), (w / 2 - i, -d), (-w / 2 + i, -d), (-w / 2, -d + i), (-w / 2, -i)]
        for k in range(1, 7):
            tri = [(spots[j][0], y, spots[j][1]) for j in ((0, k + 1, k) if flip else (0, k, k + 1))]
            m.corners(tri, [(0, -1 if flip else 1, 0)] * 3, PALE if flip else ROOF)
    m.quad((-w / 2 + 3.5, top - 0.5, -3.5), (w / 2 - 3.5, top - 0.5, -3.5), (w / 2 - 3.5, top - 0.5, -d + 3.5), (-w / 2 + 3.5, top - 0.5, -d + 3.5), ROOF, step=9)
    m.tube([(0, top - 0.5, -d / 2), (0, top + 16, -d / 2)], [0.35, 0.08], ALU, 6, step=30)
    return m


def tower_stone(near):
    m, size = Model(), SIZES["tower-stone"]
    w, d, top, g = size["wide"], size["deep"], size["high"], 7.0
    steps = ((0, top - 22), (2.6, top - 9), (5.4, top))  # it gets narrower towards its top
    y = g
    for i, (back, y1) in enumerate(steps):
        def side(wide, y=y, y1=y1, i=i):
            if i == 0:
                lobby(m, wide, g, near, BRONZE)
            count = max(3, round(wide / 3.4))
            room, n = wide / count, max(1, round((y1 - y - 1.2) / 3.6))
            holes = [Hole(x - room * 0.3, x + room * 0.3, y + 0.6, y1 - 1.2, CURTAIN, 0.5, (2, n)) for x in spread(wide, count, 1)]
            front(m, -wide / 2, wide / 2, y, y1, holes, STONE, near, 9)
            for k in range(count + 1):
                x = max(-wide / 2 + 0.35, min(wide / 2 - 0.35, -wide / 2 + room * k))
                m.box((0.7, y1 - y + 0.8, 0.45), STONE, x, y, 0.2, step=12, skip="-y -z")
            ledge(m, -wide / 2, wide / 2, y1 - 0.5, [(0, 0), (0.3, 0), (0.3, 0.5), (0, 0.5)], PALE)
        with m.at(0, 0, -back):
            around(m, w - 2 * back, d - 2 * back, side)
        a, b = w / 2 - back, d - back
        m.quad((-a, y1, -back), (a, y1, -back), (a, y1, -b), (-a, y1, -b), ROOF, step=9)
        y = y1
    m.box((8, 4, 7), BRONZE, 0, top, -d / 2, step=9, skip="-y")
    m.tube([(0, top + 4, -d / 2), (0, top + 14, -d / 2)], [0.25, 0.05], ALU, 6, step=30)
    return m


def tower_steps(near):
    m, size = Model(), SIZES["tower-steps"]
    w, d, top, g = size["wide"], size["deep"], size["high"], 7.5
    white = Look("#dfe1df", 0.45, 0.1)
    # Three slabs beside each other, each with a height of its own
    def slab(x, wide, z, deep, high, fins):
        def side(own):
            curtain(m, own, g, high - 2.2, near, 3.9, 1.6, fins, white)
            m.quad((-own / 2, high - 2.2, 0), (own / 2, high - 2.2, 0), (own / 2, high, 0), (-own / 2, high, 0), white, step=9)
        with m.at(x, 0, z):
            around(m, wide, deep, side)
            m.quad((-wide / 2, high - 0.6, 0), (wide / 2, high - 0.6, 0), (wide / 2, high - 0.6, -deep), (-wide / 2, high - 0.6, -deep), ROOF, step=9)
    slab(0, w * 0.36, 0, d, top, 1)
    slab(-w * 0.34, w * 0.32, -2.5, d - 5, top * 0.8, 2)
    slab(w * 0.34, w * 0.32, -2.5, d - 5, top * 0.62, 2)
    around(m, w, d, lambda wide: lobby(m, wide, g, near))
    m.quad((-w / 2, g, 0), (w / 2, g, 0), (w / 2, g, -d), (-w / 2, g, -d), ROOF, step=6)
    around(m, w, d, lambda wide: ledge(m, -wide / 2, wide / 2, g - 0.5, [(0, 0), (0.12, 0), (0.12, 0.5), (0, 0.52)], white))
    return m


MODELS = {
    "row-plaster": row_plaster("row-plaster"), "row-brick": row_brick("row-brick"), "row-stone": row_stone("row-stone"), "row-loft": row_loft, "row-cafe": row_cafe, "row-modern": row_modern("row-modern"),
    "corner-stone": row_stone("corner-stone"), "corner-brick": row_brick("corner-brick"), "corner-modern": row_modern("corner-modern"),
    "office-bands": office_bands, "office-grid": office_grid, "tower-glass": tower_glass, "tower-stone": tower_stone, "tower-steps": tower_steps,
}


def save(folder, name, level, parts):
    listing, start = [], 0
    with open(f"{folder}/{name}-{level}.bin", "wb") as file:
        for kind, rows in sorted(parts.items()):
            file.write(rows.astype(np.float32).tobytes())
            listing.append({"kind": kind, "start": start, "corners": len(rows)})
            start += rows.size * 4
    json.dump(listing, open(f"{folder}/{name}-{level}.json", "w"))
    print("CITY", name, level, sum(len(rows) for rows in parts.values()) // 3, " ".join(f"{k}:{len(r) // 3}" for k, r in parts.items()))


if __name__ == "__main__":
    kit.start((64, 64))
    for name in WANTED or MODELS:
        w = SIZES[name]["wide"]
        for level in ("near", "far"):
            facade.roll.seed(sum(map(ord, name)))  # both levels have the same windows
            parts = MODELS[name](level == "near").rows()
            is_row = SIZES[name]["kind"] == "row"
            measure(parts, 6.0, neighbours=[(w, 0, 0), (-w, 0, 0)] if is_row else (), clear=("bars", "panes", "shops"), samples=48)
            save(RAW, name, level, parts)
