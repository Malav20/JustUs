"""Leafy branches, photographed from above: one picture with four of them (colour and shape).

    blender -b -P sprays.py -- <folder for raw data>
"""
import json
import math
import os
import random
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit

RAW = sys.argv[sys.argv.index("--") + 1]
LEAVES = json.load(open(f"{RAW}/leaves.json"))
SIZE = 1024


class Spray:
    """Lies flat: x to its right, y towards its tip, z up. One metre square; the stalk is at the bottom."""

    def __init__(self, kind, seed):
        self.kind, self.roll = kind, random.Random(seed)
        self.points, self.faces, self.uv, self.slots, self.tints = [], [], [], [], []

    def twig(self, a, b, thick, thin, tint=(0.16, 0.11, 0.07)):
        dx, dy = b[0] - a[0], b[1] - a[1]
        long = math.hypot(dx, dy) or 1
        nx, ny = -dy / long, dx / long
        n = len(self.points)
        for (x, y, z), r in ((a, thick), (b, thin)):
            self.points += [(x + nx * r, y + ny * r, z), (x, y, z + r), (x - nx * r, y - ny * r, z)]
        self.faces += [(n, n + 1, n + 4, n + 3), (n + 1, n + 2, n + 5, n + 4)]
        self.uv += [(0, 0)] * 8
        self.slots += [1, 1]
        self.tints += [tint] * 6

    def leaf(self, at, way, long, tilt=0.0, roll=0.0, fold=0.25, droop=0.25):
        """A leaf with its stalk at this place, pointing that way."""
        info = LEAVES[self.kind]
        x0, y0, x1, y1 = self.roll.choice(info["boxes"])
        w, h = x1 - x0, y1 - y0
        if info["stalk"] == "right":
            place = lambda s, t: (x1 - w * t, y0 + h * s)
            wide = long * h / w
        else:
            place = lambda s, t: (x0 + w * s, y0 + h * t)
            wide = long * w / h
        c, s = math.cos(way), math.sin(way)
        n, steps = len(self.points), 4
        shade = 0.78 + 0.44 * self.roll.random()
        warm = self.roll.random()
        tint = (shade * (0.95 + 0.22 * warm), shade * (1.0 + 0.04 * warm), shade * (0.95 - 0.2 * warm))
        for i in range(steps + 1):
            t = i / steps
            for j in (0, 1, 2):
                across = (j / 2 - 0.5) * wide
                up = abs(across) * fold - droop * long * t * t + across * roll + tilt * long * t
                along = long * t
                self.points.append((at[0] + c * along - s * across, at[1] + s * along + c * across, at[2] + up))
                self.tints.append(tint)
        for i in range(steps):
            for j in range(2):
                a = n + i * 3 + j
                self.faces.append((a, a + 1, a + 4, a + 3))
                self.uv += [place(jj / 2, ii / steps) for ii, jj in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))]
                self.slots.append(0)


def broad(kind, seed):
    """A branch with leaves left and right, in several layers."""
    s, r = Spray(kind, seed), random.Random(seed)
    long = 0.085 if kind == "beech" else 0.1
    def grow(at, way, length, thick, depth):
        steps = max(3, int(length / 0.045))
        x, y, z = at
        first = way
        side = fork = r.choice((-1, 1))
        for i in range(steps):
            t = (i + 1) / steps
            way += r.uniform(-0.07, 0.07) - (way - first) * 0.15
            nx, ny, nz = x + math.cos(way) * length / steps, y + math.sin(way) * length / steps, z + r.uniform(-0.012, 0.014)
            s.twig((x, y, z), (nx, ny, nz), thick * (1 - 0.7 * (i / steps)), thick * (1 - 0.7 * t))
            x, y, z = nx, ny, nz
            side = -side
            if depth < 2 and 0.12 < t < 0.93 and i % 2 == 0:
                fork = -fork
                grow((x, y, z), way + fork * r.uniform(0.6, 0.95), length * (0.56 - 0.26 * t) * r.uniform(0.8, 1.15), thick * 0.55, depth + 1)
            if depth > 0 or t > 0.55:
                for _ in range(2 if kind == "oak" else 1):
                    s.leaf((x, y, z + r.uniform(-0.03, 0.04)), way + side * r.uniform(0.5, 1.15), long * r.uniform(0.75, 1.2), r.uniform(-0.25, 0.3), r.uniform(-0.5, 0.5))
                    side = -side
        for k in range(3):
            s.leaf((x, y, z), way + (k - 1) * 0.6 + r.uniform(-0.2, 0.2), long * r.uniform(0.85, 1.2), r.uniform(-0.2, 0.25), r.uniform(-0.4, 0.4))
    grow((0, -0.48, 0), math.pi / 2, 0.88, 0.011, 0)
    return s


def needles(seed, slim):
    s, r = Spray("spruce", seed), random.Random(seed)
    y, way = -0.49, math.pi / 2
    x = 0
    steps = 17
    for i in range(steps):
        t = i / steps
        ny = y + 0.86 / steps
        nx = x + r.uniform(-0.004, 0.004)
        s.twig((x, y, 0), (nx, ny, 0), 0.010 * (1 - 0.8 * t), 0.010 * (1 - 0.8 * (t + 1 / steps)), (0.13, 0.085, 0.05))
        x, y = nx, ny
        long = (0.36 if not slim else 0.24) * min(1, (1 - t) ** 0.75 * (0.6 + 2.6 * t)) + 0.09
        for side in (-1, 1):
            if r.random() < 0.95:
                turn = side * (1.0 - 0.45 * t + r.uniform(-0.14, 0.14))
                s.leaf((x, y, r.uniform(-0.02, 0.02)), way + turn, long * r.uniform(0.75, 1.1), r.uniform(-0.12, 0.1), r.uniform(-0.3, 0.3), 0.1, 0.18)
    for turn in (-0.35, 0, 0.3):
        s.leaf((x, y - 0.02, 0.01), way + turn, 0.12, 0, 0, 0.1, 0.1)
    return s


def fit(spray):
    """As large as fits into the picture, its stalk at the bottom in the middle."""
    p = np.array(spray.points)
    p[:, 1] -= p[0, 1]
    size = min(0.485 / np.abs(p[:, 0]).max(), 0.975 / p[:, 1].max())
    spray.points = p * size + np.array((0, -0.49, 0))
    return spray


scene = kit.start((SIZE, SIZE), 24)
kit.camera(scene, (0, 0, 5), (0, 0, 0), 1.0)
for name, spray in {"beech": broad("beech", 3), "oak": broad("oak", 11), "spruce": needles(5, False), "spruce2": needles(8, True)}.items():
    fit(spray)
    picture = f"{RAW}/leaf-{spray.kind}.png"
    thing = kit.mesh(scene, name, spray.points, spray.faces, spray.uv, spray.tints)
    thing.data.polygons.foreach_set("use_smooth", [True] * len(spray.faces))
    thing.data.update()
    normals = np.zeros(len(spray.points) * 3, np.float32)
    thing.data.vertices.foreach_get("normal", normals)
    normals = normals.reshape(-1, 3)
    normals[normals[:, 2] < 0] *= -1
    rgba = np.ones((len(spray.points), 4), np.float32)
    # The file writes light as a screen shows it, so this is turned round beforehand
    code = normals * 0.5 + 0.5
    rgba[:, :3] = np.where(code > 0.04045, ((code + 0.055) / 1.055) ** 2.4, code / 12.92)
    thing.data.color_attributes.new("way", "FLOAT_COLOR", "POINT").data.foreach_set("color", rgba.ravel())
    for what, leaf, twig in (
        ("color", kit.flat("leaf", picture, attribute="tint"), kit.flat("twig", attribute="tint")),
        ("way", None, kit.flat("ways", attribute="way")),
    ):
        thing.data.materials.clear()
        if leaf is None:  # cut out by the picture, but shows its direction
            leaf = kit.flat("leaf way", picture, attribute="way", is_data=True)
        thing.data.materials.append(leaf)
        thing.data.materials.append(twig)
        thing.data.polygons.foreach_set("material_index", spray.slots)
        kit.shoot(scene, f"{RAW}/spray-{name}-{what}.png")
    thing.hide_render = True
    print(name, len(spray.faces), "faces")
