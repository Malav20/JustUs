"""Grows the trees and bushes, measures how much light gets into their crowns, and photographs each from
eight sides for the distance.

    blender -b -P trees.py -- <folder for raw data> <spruce|beech|oak|bush ...>
"""
import json
import math
import os
import random
import sys

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit

RAW, *WANTED = sys.argv[sys.argv.index("--") + 1:]
SPRAYS = ["beech", "oak", "spruce", "spruce2"]  # their places in the picture: two by two
UP = Vector((0, 1, 0))
SIDES, CELL = 8, 256


class Tree:
    """Directions of the game: y up. Leaves are cards with a spray on them, bark is tubes."""

    def __init__(self, seed):
        self.roll = random.Random(seed)
        self.leaves = [[], [], []]  # points, faces, places in the picture
        self.bark = [[], [], []]

    def tube(self, line, radii, sides):
        """line: points from bottom to top."""
        points, faces, uv = self.bark
        n, along = len(points), 0.0
        for k, (p, r) in enumerate(zip(line, radii)):
            way = (line[min(k + 1, len(line) - 1)] - line[max(k - 1, 0)]).normalized()
            a = way.cross(Vector((0.31, 0.17, 0.93))).normalized()
            b = way.cross(a)
            if k:
                along += (p - line[k - 1]).length
            for j in range(sides + 1):
                t = j / sides * 2 * math.pi
                points.append(p + (a * math.cos(t) + b * math.sin(t)) * r)
                uv.append((j / sides, along / 1.6))
        for k in range(len(line) - 1):
            for j in range(sides):
                a = n + k * (sides + 1) + j
                faces.append((a, a + 1, a + sides + 2, a + sides + 1))

    def card(self, at, way, flat, wide, long, kind, bend=0.0, steps=1):
        """A spray that starts here, goes that way, and lies in the plane seen from "flat"."""
        points, faces, uv = self.leaves
        side = way.cross(flat).normalized()
        flat = side.cross(way).normalized()
        cell = SPRAYS.index(kind)
        x0, y0 = (cell % 2) * 0.5, (cell // 2) * 0.5
        mirror = self.roll.random() < 0.5
        n = len(points)
        for i in range(steps + 1):
            t = i / steps
            for s in (0, 1):
                points.append(at + way * (long * t) + side * (wide * (s - 0.5)) - UP * (bend * long * t * t))
                u = 1 - s if mirror else s
                uv.append((x0 + 0.5 * (0.004 + 0.992 * u), y0 + 0.5 * (0.004 + 0.992 * t)))
        for i in range(steps):
            a = n + i * 2
            faces.append((a, a + 1, a + 3, a + 2))


def spruce(seed, high, is_near):
    tree = Tree(seed)
    r = tree.roll
    lean = Vector((r.uniform(-0.012, 0.012), 0, r.uniform(-0.012, 0.012)))
    trunk = lambda y: Vector((lean.x * y, y, lean.z * y))
    steps = 9 if is_near else 4
    tree.tube([trunk(high * k / steps - (0.4 if k == 0 else 0)) for k in range(steps + 1)], [0.012 * high * (1 - k / steps) ** 0.8 + 0.012 for k in range(steps + 1)], 9 if is_near else 5)
    whorls = int(high * (2.6 if is_near else 1.25))
    turn = 0
    for k in range(whorls):
        t = (k + r.random() * 0.6) / whorls
        y = high * (0.07 + 0.90 * (1 - (1 - t) ** 1.35))
        reach = high * 0.205 * (1 - t) ** 0.95 * (0.7 + 0.3 * min(1, t * 6)) + 0.42
        count = 6 if is_near else 5
        turn += 0.9
        for j in range(count):
            if r.random() < 0.06:
                continue
            a = turn + (j + r.uniform(-0.22, 0.22)) / count * 2 * math.pi
            long = reach * r.uniform(0.72, 1.14)
            up = -0.34 + 0.95 * t + r.uniform(-0.1, 0.1)
            way = Vector((math.cos(a), up, math.sin(a))).normalized()
            at = trunk(y) + way * 0.03
            kind = "spruce" if r.random() < 0.6 else "spruce2"
            wide = long * (0.78 if kind == "spruce" else 0.66) * (1 if is_near else 1.35)
            if is_near:
                tilt = r.uniform(-0.45, 0.45)
                flat = (UP + way.cross(UP) * tilt).normalized()
                tree.card(at, way, flat, wide, long, kind, 0.16, 2)
                # Twigs hang down from the branch
                tree.card(at + way * long * 0.18, way, (way.cross(UP) + UP * r.uniform(-0.3, 0.3)).normalized(), wide * 0.55, long * 0.72, "spruce2", 0.2, 1)
            else:
                tree.card(at, way, (UP + way.cross(UP) * r.uniform(-0.9, 0.9)).normalized(), wide, long, kind, 0.16, 1)
    # The tip
    for a in (0.3, 1.9):
        tree.card(trunk(high * 0.9), UP, Vector((math.cos(a), 0, math.sin(a))), high * 0.07, high * 0.12, "spruce2")
    return tree


def broadleaf(kind, seed, high, is_near, wide=0.36, crown=0.24, stems=1, fine=1.0):
    """A trunk that splits into branches, and these into twigs that carry the sprays."""
    tree = Tree(seed)
    r = tree.roll
    middle = Vector((0, high * (crown + 1) / 2, 0))
    half = Vector((high * wide, high * (1 - crown) / 2, high * wide))
    lumps = [(Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))).normalized(), r.uniform(0.6, 1.24)) for _ in range(19)]

    def edge(way):
        """How far the crown goes that way from its middle. Uneven, as each big branch has its own cloud of leaves."""
        w = way.normalized()
        size = 1 / math.sqrt((w.x / half.x) ** 2 + (w.y / half.y) ** 2 + (w.z / half.z) ** 2)
        share = [(math.exp(9 * w.dot(l)), s) for l, s in lumps]
        return size * sum(a * s for a, s in share) / sum(a for a, _ in share)

    for stem in range(stems):
        bend = Vector((r.uniform(-1, 1), 0, r.uniform(-1, 1))) * high * (0.035 if stems == 1 else 0.12)
        line = lambda t: Vector((bend.x * t * t + 0.02 * high * math.sin(t * 5 + seed), high * 0.86 * t, bend.z * t * t + 0.02 * high * math.sin(t * 4 + 2)))
        steps = 9 if is_near else 4
        base = 0.021 * high / stems ** 0.6
        tree.tube([line(k / steps) - (Vector((0, 0.4, 0)) if k == 0 else Vector()) for k in range(steps + 1)],
                  [base * ((1 - k / steps) ** 0.9 + (0.35 if k == 0 else 0)) + 0.015 for k in range(steps + 1)], 10 if is_near else 5)
        count = int((38 if is_near else 17) / stems ** 0.7)
        for k in range(count):
            t = (k + 0.5) / count
            y = max(0.05, (crown + 0.02 + (0.8 - crown) * t ** 0.9) / 0.86)
            start = line(y)
            a = k * 2.39996 + r.uniform(-0.4, 0.4)
            rise = 0.25 + 1.25 * t + r.uniform(-0.2, 0.25)
            way = Vector((math.cos(a), rise, math.sin(a))).normalized()
            # As far as the edge of the crown
            long = high * 0.1
            for _ in range(12):
                out = start + way * long - middle
                if out.length > edge(out) * 0.9:
                    break
                long += high * 0.035
            bits = 5 if is_near else 2
            curve = lambda s: start + way * (long * s) + UP * (long * 0.13 * s * s) + Vector((math.sin(s * 5 + k), 0, math.cos(s * 4 + k))) * long * 0.05 * s
            thick = base * 0.46 * (1 - 0.55 * t)
            tree.tube([curve(s / bits) for s in range(bits + 1)], [thick * (1 - 0.8 * s / bits) + 0.008 for s in range(bits + 1)], 5 if is_near else 3)
            twigs = round((12 if is_near else 5) / fine)
            for j in range(twigs):
                s = 0.30 + 0.70 * (j + r.random() * 0.8) / twigs
                at = curve(min(1, s))
                b = j * 2.39996 + r.uniform(-0.5, 0.5)
                around = way.cross(UP).normalized()
                off = (around * math.cos(b) + around.cross(way) * math.sin(b)) * (1.0 if s < 0.9 else 0.4)
                go = (way * r.uniform(0.35, 0.9) + off + UP * 0.2).normalized()
                size = high * (0.175 if is_near else 0.27) * fine * r.uniform(0.75, 1.15) * (0.75 + 0.25 * s)
                for n in range(2 if is_near else 1):
                    flat = (UP * r.uniform(0.4, 1) + Vector((r.uniform(-1, 1), 0, r.uniform(-1, 1))) * 0.9).normalized()
                    if n:
                        go = (go + Vector((r.uniform(-1, 1), r.uniform(-0.6, 0.6), r.uniform(-1, 1))) * 0.8).normalized()
                    tree.card(at - go * size * 0.12, go, flat, size, size, kind, 0.1, 1)
    return tree


KINDS = {
    "spruce-a": lambda near: spruce(3, 19, near), "spruce-b": lambda near: spruce(17, 14, near),
    "beech-a": lambda near: broadleaf("beech", 5, 17, near, 0.31, 0.09), "beech-b": lambda near: broadleaf("beech", 23, 13, near, 0.4, 0.07),
    "oak-a": lambda near: broadleaf("oak", 9, 14, near, 0.47, 0.1, 1, 0.6),
    "bush-a": lambda near: broadleaf("beech", 37, 2.6, near, 0.6, 0.0, 4),
}


def light(tree):
    """For each corner of a card: the share of the sky it sees, and the direction where most of it is."""
    points, faces, _ = tree.leaves
    bvh = BVHTree.FromPolygons(points, [list(f) for f in faces])
    ways = [Vector(w) for w in kit.sky_ways(40)]
    see, look = [], []
    for p in points:
        total, open_, bent = 0.0, 0.0, Vector()
        for w in ways:
            weight = 0.35 + 0.65 * max(0, w.y + 0.35)
            left, at = 1.0, p + w * 0.05
            for _ in range(5):  # a card lets half of the light through
                hit, _, _, far = bvh.ray_cast(at, w, 30)
                if hit is None:
                    break
                left *= 0.55
                at = hit + w * 0.02
            total += weight
            open_ += weight * left
            bent += w * (weight * left)
        see.append(open_ / total)
        look.append(tuple(bent.normalized() if bent.length > 1e-6 else UP))
    return np.array(see), np.array(look)


def bark_ways(points, faces):
    ways = [Vector() for _ in points]
    for f in faces:
        n = (points[f[1]] - points[f[0]]).cross(points[f[3]] - points[f[0]])
        for i in f:
            ways[i] += n
    return np.array([tuple(w.normalized() if w.length else UP) for w in ways])


def corners(points, faces, uv, ways, shade):
    """Rows of nine numbers: place, direction, place in the picture, light. Two triangles for each face."""
    rows = np.concatenate([np.array([tuple(p) for p in points]), ways, np.array(uv), shade[:, None]], 1).astype(np.float32)
    f = np.array(faces)
    return rows[np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]], 1).ravel()]


to_blender = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)
unlight = lambda code: np.where(code > 0.04045, ((code + 0.055) / 1.055) ** 2.4, code / 12.92)

scene = kit.start((CELL * SIDES, CELL), 16)
for name, grow in KINDS.items():
    if WANTED and name not in WANTED:
        continue
    about = {}
    for level in ("near", "mid"):
        tree = grow(level == "near")
        points, faces, uv = tree.leaves
        see, look = light(tree)
        at = np.array([tuple(p) for p in points])
        middle = np.array((0, at[:, 1].mean(), 0))
        out = (at - middle) / np.array((at[:, 0].std(), at[:, 1].std() * 1.2, at[:, 2].std()))
        out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-9
        ways = look * 0.6 + out * 0.6
        ways /= np.linalg.norm(ways, axis=1, keepdims=True)
        low, high = np.quantile(see, 0.04), np.quantile(see, 0.97)
        shade = 0.16 + 0.84 * np.clip((see - low) / (high - low), 0, 1) ** 1.1
        leaves = corners(points, faces, uv, ways, shade)
        b_points, b_faces, b_uv = tree.bark
        b_ways = bark_ways(b_points, b_faces)
        b_at = np.array([tuple(p) for p in b_points])
        inside = np.clip((b_at[:, 1] / at[:, 1].max() - 0.12) * 4, 0, 1)
        bark = corners(b_points, b_faces, b_uv, b_ways, 0.85 - 0.55 * inside)
        leaves.tofile(f"{RAW}/tree-{name}-{level}-leaves.bin")
        bark.tofile(f"{RAW}/tree-{name}-{level}-bark.bin")
        about[level] = [len(leaves) // 3, len(bark) // 3]
        if level == "near":
            high_, wide_ = float(at[:, 1].max()), float(np.abs(at[:, [0, 2]]).max())
            frame = max(high_ * 1.02, wide_ * 2.04)
            about |= {"high": high_, "wide": wide_, "frame": frame}
            # Eight photos beside each other: colour with the light in it, and directions
            for what in ("color", "way"):
                made = []
                for side in range(SIDES):
                    a = side / SIDES * 2 * math.pi
                    turned = lambda p: np.stack([p[:, 0] * math.cos(a) - p[:, 2] * math.sin(a), p[:, 1], p[:, 0] * math.sin(a) + p[:, 2] * math.cos(a)], 1)
                    shift = np.array((frame * (side - (SIDES - 1) / 2), -frame / 2, 0))
                    for kind, pts, fcs, tuv, w, s in (("leaves", at, faces, uv, ways, shade), ("bark", b_at, b_faces, b_uv, b_ways, 0.85 - 0.55 * inside)):
                        tint = np.repeat(s[:, None], 3, 1) if what == "color" else unlight(w * 0.5 + 0.5)
                        if kind == "bark" and what == "color":
                            tint = tint * np.array((0.10, 0.075, 0.055))
                        picture = f"{RAW}/sprays-color.png" if kind == "leaves" else None
                        material = kit.flat(f"{kind}-{what}", picture, attribute="tint", is_data=what == "way", cut=0.4)
                        flat_uv = [tuv[i] for f in fcs for i in f]
                        made.append(kit.mesh(scene, "part", to_blender(turned(pts) + shift), fcs, flat_uv, tint, [material]))
                if scene.camera is None:
                    kit.camera(scene, (0, -100, 0), (0, 0, 0), frame * SIDES, "Y")
                scene.camera.data.ortho_scale = frame * SIDES
                kit.shoot(scene, f"{RAW}/far-{name}-{what}.png")
                for thing in made:
                    kit.bpy.data.objects.remove(thing)
    json.dump(about, open(f"{RAW}/tree-{name}.json", "w"))
    print("TREE", name, about)
