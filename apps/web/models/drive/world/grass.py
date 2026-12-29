"""Tufts of grass seen from the side, four of them beside each other, made of photographed blades.

    blender -b -P grass.py -- <folder for raw data>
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
CELL = 0.5  # metres that one tuft is wide and high
scene = kit.start((2048, 512), 48)
r = random.Random(3)
points, faces, uv, slots, tints = [], [], [], [], []


def blade(cell, kind, long, wide, tint):
    x0, y0, x1, y1 = r.choice(LEAVES[kind]["boxes"])
    x = max(-0.17, min(0.17, r.gauss(0, 0.1)))
    lean, bend = x * 1.2 + r.gauss(0, 0.16), r.gauss(0, 0.4) + x * 1.6
    side, steps, n = r.choice((-1, 1)), 7, len(points)
    y, z, near = 0.0, 0.0, r.uniform(-0.1, 0.1)
    x += (cell - 1.5) * CELL
    for i in range(steps + 1):
        t = i / steps
        way = lean + bend * t * t
        for s in (-0.5, 0.5):
            points.append((x + s * wide * math.cos(way), near, z - s * wide * math.sin(way)))
            root = 0.35 + 0.65 * min(1, z / 0.16)
            tints.append([c * root for c in tint])
        x, z = x + math.sin(way) * long / steps, z + math.cos(way) * long / steps
    for i in range(steps):
        a = n + i * 2
        faces.append((a, a + 1, a + 3, a + 2))
        u = [(x0, x1), (x1, x0)][side > 0]
        for j, k in ((0, 0), (1, 0), (1, 1), (0, 1)):
            uv.append((u[j], y0 + (y1 - y0) * (i + k) / steps))
        slots.append(0 if kind == "blade" else 1)


for cell in range(4):
    for i in range(130 if cell < 3 else 105):
        dry = r.random() < (0.5 if cell == 3 else 0.1)
        light = r.uniform(0.75, 1.25)
        tint = (light * 1.9, light * 1.5, light * 0.8) if dry else (light, light * r.uniform(0.95, 1.08), light)
        blade(cell, "blade", min(0.47, max(0.1, r.gauss(0.3, 0.085))), r.uniform(0.005, 0.011), tint)
    for i in range((0, 0, 3, 7)[cell]):
        blade(cell, "ear", r.uniform(0.38, 0.47), 0.05, (1, 1, 1))
kit.mesh(scene, "grass", points, faces, uv, tints, [kit.flat("blade", f"{RAW}/leaf-blade.png", attribute="tint"), kit.flat("ear", f"{RAW}/leaf-ear.png", attribute="tint")], slots)
kit.camera(scene, (0, -5, CELL / 2), (0, 0, CELL / 2), CELL * 4)
kit.shoot(scene, f"{RAW}/grass.png")
