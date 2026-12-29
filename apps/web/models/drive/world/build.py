"""Puts models together from simple parts, and measures the light in their corners.

Directions of the game: x to the left, y up, z to the front, metres. A corner of a triangle is written as
14 numbers, see ../pack.mjs."""
import math

import bpy
import numpy as np


def hexa(text):
    """#rrggbb as light."""
    parts = np.array([int(text[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(parts > 0.04045, ((parts + 0.055) / 1.055) ** 2.4, parts / 12.92)


class Look:
    """What something is made of. kind: "trim" is a plain colour, everything else has a picture."""

    def __init__(self, color, rough=0.7, metal=0.0, kind="trim", size=1.0):
        self.color = hexa(color) if isinstance(color, str) else np.array(color, float)
        self.rough, self.metal, self.kind, self.size = rough, metal, kind, size


class Model:
    def __init__(self):
        self.parts = {}  # kind: rows of corners
        self.place = np.eye(4)
        self.stack = []

    # ── where the next parts go ───────────────────────────────────────────────
    def at(self, x=0, y=0, z=0, yaw=0, pitch=0, roll=0):
        """with model.at(…): everything inside is moved and turned (degrees)."""
        a, b, c = (math.radians(v) for v in (yaw, pitch, roll))
        ry = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
        rx = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
        rz = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
        m = np.eye(4)
        m[:3, :3] = ry @ rx @ rz
        m[:3, 3] = (x, y, z)
        self.next = m
        return self

    def __enter__(self):
        self.stack.append(self.place)
        self.place = self.place @ self.next

    def __exit__(self, *_):
        self.place = self.stack.pop()

    # ── parts ─────────────────────────────────────────────────────────────────
    def corners(self, points, normals, look, uv=None):
        """points: triangles, three corners each."""
        p, n = np.asarray(points, float).reshape(-1, 3), np.asarray(normals, float).reshape(-1, 3)
        rows = np.zeros((len(p), 14), np.float32)
        rows[:, :3] = p @ self.place[:3, :3].T + self.place[:3, 3]
        rows[:, 3:6] = n @ self.place[:3, :3].T
        if uv is not None:
            rows[:, 6:8] = uv
        rows[:, 8:11], rows[:, 11], rows[:, 12], rows[:, 13] = look.color, 1, look.rough, look.metal
        self.parts.setdefault(look.kind, []).append(rows)

    def quad(self, a, b, c, d, look, uv=None, step=1.6, normals=None):
        """Seen from the front, a, b, c, d go round against the clock. Large ones are cut into pieces no larger
        than step, so that there are corners enough to hold the light."""
        a, b, c, d = (np.asarray(p, float) for p in (a, b, c, d))
        nu = max(1, math.ceil(max(np.linalg.norm(b - a), np.linalg.norm(c - d)) / step - 0.01))
        nv = max(1, math.ceil(max(np.linalg.norm(d - a), np.linalg.norm(c - b)) / step - 0.01))
        s, t = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1))
        mix = lambda w, x, y, z: (1 - t)[..., None] * ((1 - s)[..., None] * w + s[..., None] * x) + t[..., None] * ((1 - s)[..., None] * z + s[..., None] * y)
        spots = mix(a, b, c, d)
        if normals is None:
            n = np.cross(c - a, d - b)
            n = n / (np.linalg.norm(n) or 1)
            ways = np.broadcast_to(n, spots.shape)
        else:
            ways = mix(*(np.asarray(n, float) for n in normals))
        if uv is None and look.kind != "trim":
            # Metres, along the wall and up
            wide, high = np.linalg.norm(b - a), np.linalg.norm(d - a)
            uv = [(0, 0), (wide / look.size, 0), (wide / look.size, high / look.size), (0, high / look.size)]
        spread = mix(*(np.asarray(p, float) for p in uv)) if uv is not None else np.zeros((*spots.shape[:2], 2))
        take = lambda g: np.stack([g[:-1, :-1], g[:-1, 1:], g[1:, 1:], g[:-1, :-1], g[1:, 1:], g[1:, :-1]], 2).reshape(-1, g.shape[-1])
        self.corners(take(spots), take(ways), look, take(spread))

    def box(self, size, look, x=0, y=0, z=0, bevel=0.0, step=1.6, skip="", faces=None):
        """Stands on y, in the middle of x and z. skip: sides to leave out, of "+x -x +y -y +z -z". faces: other
        looks for some sides."""
        w, h, d = size[0] / 2, size[1], size[2] / 2
        b = min(bevel, w * 0.45, h * 0.45, d * 0.45)
        mid = np.array((x, y + h / 2, z))
        half = np.array((w, h / 2, d))
        skip = skip.split()
        faces = faces or {}
        axes = {"x": (0, 2, 1), "y": (1, 0, 2), "z": (2, 0, 1)}
        for name, (n, u, v) in axes.items():
            for sign in (1, -1):
                side = ("+" if sign > 0 else "-") + name
                if side in skip:
                    continue
                def p(a, c):
                    q = np.zeros(3)
                    q[n], q[u], q[v] = sign * half[n], a * (half[u] - b), c * (half[v] - b)
                    return mid + q
                order = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)]
                way = np.zeros(3)
                way[n] = sign
                if np.dot(np.cross(order[1] - order[0], order[3] - order[0]), way) < 0:
                    order = [order[1], order[0], order[3], order[2]]
                self.quad(*order, faces.get(side, look), step=step)
        if not b:
            return
        # Rounded edges: they catch the light
        for n, (u, v) in ((0, (1, 2)), (1, (0, 2)), (2, (0, 1))):
            for su in (1, -1):
                for sv in (1, -1):
                    if "-y" in skip and ((u == 1 and su < 0) or (v == 1 and sv < 0)):
                        continue
                    def e(a, on_u):
                        q = np.zeros(3)
                        q[n] = a * (half[n] - b)
                        q[u], q[v] = (su * half[u], sv * (half[v] - b)) if on_u else (su * (half[u] - b), sv * half[v])
                        return mid + q
                    nu, nv = np.zeros(3), np.zeros(3)
                    nu[u], nv[v] = su, sv
                    order, ways = [e(-1, True), e(1, True), e(1, False), e(-1, False)], [nu, nu, nv, nv]
                    if np.dot(np.cross(order[1] - order[0], order[3] - order[0]), nu + nv) < 0:
                        order, ways = [order[1], order[0], order[3], order[2]], [nu, nu, nv, nv]
                    self.quad(*order, look, step=max(step, 4), normals=ways)

    def tube(self, points, radius, look, sides=8, step=3.0, ends=False):
        """A round bar along these points."""
        points = [np.asarray(p, float) for p in points]
        radii = radius if isinstance(radius, (list, tuple)) else [radius] * len(points)
        rings = []
        for i, p in enumerate(points):
            way = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
            way /= np.linalg.norm(way)
            a = np.cross(way, (0, 1, 0) if abs(way[1]) < 0.9 else (1, 0, 0))
            a /= np.linalg.norm(a)
            b = np.cross(way, a)
            rings.append([(math.cos(t) * a + math.sin(t) * b) for t in np.arange(sides + 1) / sides * 2 * math.pi])
        for i in range(len(points) - 1):
            for j in range(sides):
                n = [rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]]
                spots = [points[i] + n[0] * radii[i], points[i + 1] + n[1] * radii[i + 1], points[i + 1] + n[2] * radii[i + 1], points[i] + n[3] * radii[i]]
                if np.dot(np.cross(spots[1] - spots[0], spots[3] - spots[0]), n[0] + n[3]) < 0:
                    spots, n = spots[::-1], n[::-1]
                self.quad(*spots, look, step=step, normals=n)
        if ends:
            for i, sign in ((0, -1), (-1, 1)):
                way = (points[-1] - points[-2] if i else points[1] - points[0]) * sign
                way /= np.linalg.norm(way)
                for j in range(1, sides - 1):
                    tri = [points[i] + rings[i][k] * radii[i] for k in (0, j, j + 1)]
                    if np.dot(np.cross(tri[1] - tri[0], tri[2] - tri[0]), way) < 0:
                        tri = tri[::-1]
                    self.corners(tri, [way] * 3, look)

    def spin(self, profile, look, sides=16, axis="y"):
        """Turns a line (distance from the middle, height) round an upright axis. The outside is to the right of
        the line's direction seen with the middle on the left."""
        profile = np.asarray(profile, float)
        way = np.gradient(profile, axis=0)
        normal = np.stack([way[:, 1], -way[:, 0]], 1)
        normal /= np.linalg.norm(normal, axis=1, keepdims=True) + 1e-9
        turn = np.arange(sides + 1) / sides * 2 * math.pi
        c, s = np.cos(turn), np.sin(turn)
        def ring(r, y, j):
            p = np.array((r * c[j], y, r * s[j]))
            return p if axis == "y" else np.array((p[1], p[0], p[2])) if axis == "x" else np.array((p[0], p[2], p[1]))
        for i in range(len(profile) - 1):
            for j in range(sides):
                spots = [ring(*profile[i], j), ring(*profile[i], j + 1), ring(*profile[i + 1], j + 1), ring(*profile[i + 1], j)]
                ways = [ring(*normal[i], j), ring(*normal[i], j + 1), ring(*normal[i + 1], j + 1), ring(*normal[i + 1], j)]
                if np.dot(np.cross(spots[2] - spots[0], spots[3] - spots[1]), sum(ways)) < 0:
                    spots, ways = spots[::-1], ways[::-1]
                self.quad(*spots, look, step=9, normals=ways)

    def sweep(self, profile, length, look, step=4.0, is_flat=False):
        """A shape (points (x, y), its outside to the right of their direction) drawn out along z."""
        p = np.asarray(profile, float)
        way = np.diff(p, axis=0)
        each = np.stack([way[:, 1], -way[:, 0]], 1)
        each /= np.linalg.norm(each, axis=1, keepdims=True) + 1e-9
        soft = np.vstack([each[:1], (each[:-1] + each[1:]), each[-1:]])
        soft /= np.linalg.norm(soft, axis=1, keepdims=True) + 1e-9
        for i in range(len(p) - 1):
            na, nb = (each[i], each[i]) if is_flat else (soft[i], soft[i + 1])
            a, b = p[i], p[i + 1]
            spots = [(*a, -length / 2), (*a, length / 2), (*b, length / 2), (*b, -length / 2)]
            ways = [(*na, 0), (*na, 0), (*nb, 0), (*nb, 0)]
            if np.dot(np.cross(np.subtract(spots[1], spots[0]), np.subtract(spots[3], spots[0])), ways[0]) < 0:
                spots, ways = spots[::-1], ways[::-1]
            self.quad(*spots, look, step=step, normals=ways)

    def grid(self, points, look, is_closed=False):
        """A smooth skin over rows of points. Its outside is where both directions turn against the clock."""
        p = np.asarray(points, float)
        du = np.gradient(p, axis=1) if not is_closed else np.roll(p, -1, 1) - np.roll(p, 1, 1)
        way = np.cross(du, np.gradient(p, axis=0))
        way /= np.linalg.norm(way, axis=2, keepdims=True) + 1e-9
        for i in range(len(p) - 1):
            for j in range(p.shape[1] - 1):
                spots = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
                self.quad(*(p[s] for s in spots), look, step=9, normals=[way[s] for s in spots])

    def rows(self):
        return {kind: np.concatenate(list_) for kind, list_ in self.parts.items()}


def measure(parts, reach=2.5, has_ground=True, clear=("fence", "glass", "cloth", "screen"), samples=48, neighbours=()):
    """Fills in how much light from around reaches each corner, with Cycles. neighbours: other places of the same
    model that also cover it."""
    for thing in list(bpy.data.objects):
        bpy.data.objects.remove(thing)
    keys = [key for key in parts if key not in clear]
    own = np.concatenate([parts[key] for key in keys])
    rows = np.concatenate([own] + [own + np.array([*shift] + [0] * 11, np.float32) for shift in neighbours])
    count = len(rows)
    mesh = bpy.data.meshes.new("all")
    mesh.vertices.add(count)
    mesh.loops.add(count)
    mesh.polygons.add(count // 3)
    to = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
    # A hair above its own surface, or parts that touch would shade each other's faces
    mesh.vertices.foreach_set("co", (to(rows[:, :3]) + to(rows[:, 3:6]) * 0.002).astype(np.float32).ravel())
    mesh.loops.foreach_set("vertex_index", np.arange(count, dtype=np.int32))
    mesh.polygons.foreach_set("loop_start", np.arange(0, count, 3, dtype=np.int32))
    mesh.update()
    layer = mesh.color_attributes.new("shade", "FLOAT_COLOR", "POINT")
    mesh.color_attributes.active_color = layer
    mesh.materials.append(bpy.data.materials.new("plain"))
    thing = bpy.data.objects.new("all", mesh)
    scene = bpy.context.scene
    scene.collection.objects.link(thing)
    if has_ground:
        bpy.ops.mesh.primitive_plane_add(size=200)
    bpy.ops.object.select_all(action="DESELECT")
    thing.select_set(True)
    bpy.context.view_layer.objects.active = thing
    scene.cycles.samples = samples
    scene.world = scene.world or bpy.data.worlds.new("w")
    scene.world.light_settings.distance = reach
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    result = np.empty(count * 4, np.float32)
    layer.data.foreach_get("color", result)
    result = result.reshape(-1, 4)[:len(own), 0]
    _, spot = np.unique(np.concatenate([own[:, :3].round(3), own[:, 3:6].round(1)], 1), axis=0, return_inverse=True)
    spot = spot.reshape(-1)
    total = np.bincount(spot, result) / np.bincount(spot)
    start = 0
    for key in keys:
        n = len(parts[key])
        parts[key][:, 11] = total[spot[start:start + n]]
        start += n
