"""The mountains on the horizon, all round, photographed from the middle of the circuit.

    blender -b -P mountains.py -- <folder for raw data>

The land is worked out with numbers: folded ridges that water has cut into, with woods, meadows, rock and snow.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit

RAW = sys.argv[sys.argv.index("--") + 1]
SUN = (math.radians(24), math.radians(229.5))  # as in src/drive/world/sky.ts
WIDE, LOW, HIGH = 8192, -1.0, 13.0  # degrees up
AROUND, OUT = 5200, 620
rng = np.random.default_rng(11)
table = rng.random((512, 512)).astype(np.float32)


def noise(x, y):
    """Soft noise and its slopes."""
    i, j = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = (x - i).astype(np.float32), (y - j).astype(np.float32)
    ux, uy = fx ** 3 * (fx * (fx * 6 - 15) + 10), fy ** 3 * (fy * (fy * 6 - 15) + 10)
    dx, dy = 30 * fx * fx * (fx - 1) ** 2, 30 * fy * fy * (fy - 1) ** 2
    pick = lambda a, b: table[(j + b) & 511, (i + a) & 511]
    a, b, c, d = pick(0, 0), pick(1, 0), pick(0, 1), pick(1, 1)
    k1, k2, k3 = b - a, c - a, a - b - c + d
    return a + k1 * ux + k2 * uy + k3 * ux * uy, dx * (k1 + k3 * uy), dy * (k2 + k3 * ux)


def folded(x, y, steps):
    """Ridges upon ridges: the finer ones grow on the higher ones, and the valleys stay smooth."""
    # The ranges wind a little
    bend, turn = noise(x * 0.7 + 3, y * 0.7 + 8)[0] - 0.5, noise(x * 0.7 + 31, y * 0.7 + 5)[0] - 0.5
    x, y = x + 0.75 * bend, y + 0.75 * turn
    total, size, weight = np.zeros_like(x), 1.0, 1.0
    for _ in range(steps):
        ridge = (1.02 - np.sqrt((2 * noise(x, y)[0] - 1) ** 2 + 0.0004)) ** 2 * weight
        total += size * ridge
        weight = np.clip(ridge * 1.9, 0, 1)
        x, y = 1.62 * x - 1.21 * y + 17.3, 1.21 * x + 1.62 * y + 5.1
        size *= 0.47
    return total


angle = np.linspace(0, 2 * math.pi, AROUND, endpoint=False)
way = 2300 * (10500 / 2300) ** np.linspace(0, 1, OUT)
a, r = np.meshgrid(angle, way)
x, z = r * np.cos(a), r * np.sin(a)
rise = np.clip((r - 2300) / 3300, 0, 1)
rise = rise * rise * (3 - 2 * rise)
# Higher in some directions than in others, lowest towards the sun
mood = 0.66 + 0.25 * np.sin(a * 2 + 0.9) + 0.2 * np.sin(a * 3 + 2.1) + 0.1 * np.sin(a * 7 + 0.4)
mood *= 1 - 0.45 * np.exp(-((np.angle(np.exp(1j * (a - SUN[1])))) / 0.6) ** 2)
steps = 10
high = folded(x / 3300 + 40, z / 3300 + 90, steps)
high = 60 + rise * (np.clip(mood, 0.22, 1.2) * high * 640 * (0.75 + 0.35 * r / 10500))
wood = noise(x / 14, z / 14)[0] * 0.6 + noise(x / 5.5, z / 5.5)[0] * 0.4

# ── what grows where ─────────────────────────────────────────────────────────
dr = np.gradient(high, axis=0) / np.gradient(r, axis=0)
da = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) / (2 * r * 2 * math.pi / AROUND)
steep = np.hypot(dr, da)
soft = noise(x / 240, z / 240)[0] * 0.6 + noise(x / 70, z / 70)[0] * 0.4
smooth = lambda low, top, v: np.clip((v - low) / (top - low), 0, 1) ** 2 * (3 - 2 * np.clip((v - low) / (top - low), 0, 1))
tone = lambda *c: np.array(c, np.float32)[None, None]
part = lambda v: v[..., None].astype(np.float32)
meadow = tone(0.09, 0.11, 0.035) * (0.75 + 0.5 * part(soft))
woods = tone(0.018, 0.032, 0.013) * (0.5 + 1.0 * part(wood))
rock = tone(0.2, 0.19, 0.178) * (0.35 + 1.3 * part(noise(a * 260 + soft * 3, high / 90)[0] * 0.4 + noise(x / 38, high / 13)[0] * 0.3 + soft * 0.3))
snow = tone(0.82, 0.84, 0.88)
line = 520 + 170 * (soft - 0.5)
has_woods = smooth(0.38, 0.5, soft + 0.25 * noise(x / 500, z / 500)[0]) * (1 - smooth(line - 60, line + 40, high)) * (1 - smooth(0.9, 1.25, steep))
color = meadow + (woods - meadow) * part(has_woods)
color = color + (rock - color) * part(np.maximum(smooth(0.75, 1.05, steep + 0.25 * (soft - 0.5)), smooth(600, 780, high + 160 * (soft - 0.5)) * 0.8))
color = color + (snow - color) * part(smooth(700, 880, high + 260 * (soft - 0.5)) * (1 - smooth(0.85, 1.2, steep)))
high = high + has_woods * wood * 13

points = np.stack([x, -z, high], -1).astype(np.float32).reshape(-1, 3)
i, j = np.meshgrid(np.arange(OUT - 1), np.arange(AROUND), indexing="ij")
k = (j + 1) % AROUND
quads = np.stack([i * AROUND + j, i * AROUND + k, (i + 1) * AROUND + k, (i + 1) * AROUND + j], -1).reshape(-1, 4).astype(np.int32)
scene = kit.start((WIDE, round(WIDE * (HIGH - LOW) / 360)), 40)
scene.cycles.max_bounces = 2
mesh = bpy.data.meshes.new("mountains")
mesh.vertices.add(len(points))
mesh.loops.add(quads.size)
mesh.polygons.add(len(quads))
mesh.vertices.foreach_set("co", points.ravel())
mesh.loops.foreach_set("vertex_index", quads.ravel())
mesh.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
mesh.update()
layer = mesh.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
layer.data.foreach_set("color", np.concatenate([color, np.ones_like(color[..., :1])], -1).astype(np.float32).ravel())
material = bpy.data.materials.new("land")
material.use_nodes = True
nodes, links = material.node_tree.nodes, material.node_tree.links
tint = nodes.new("ShaderNodeVertexColor")
tint.layer_name = "tone"
links.new(tint.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
mesh.materials.append(material)
scene.collection.objects.link(bpy.data.objects.new("mountains", mesh))
lamp = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
lamp.data.energy, lamp.data.angle, lamp.data.color = 5.4, math.radians(0.6), (1, 0.72, 0.43)
towards = Vector((math.cos(SUN[0]) * math.cos(SUN[1]), -math.cos(SUN[0]) * math.sin(SUN[1]), math.sin(SUN[0])))
lamp.rotation_euler = towards.to_track_quat("Z", "Y").to_euler()
scene.collection.objects.link(lamp)
scene.world = bpy.data.worlds.new("sky")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.36, 0.44, 0.58, 1)
data = bpy.data.cameras.new("eye")
data.type, data.panorama_type = "PANO", "EQUIRECTANGULAR"
data.latitude_min, data.latitude_max = math.radians(LOW), math.radians(HIGH)
data.longitude_min, data.longitude_max = -math.pi, math.pi
data.clip_end = 30000
eye = bpy.data.objects.new("eye", data)
eye.location, eye.rotation_euler = (0, 0, 30), (math.pi / 2, 0, 0)
scene.collection.objects.link(eye)
scene.camera = eye
scene.render.image_settings.file_format = "OPEN_EXR"
scene.render.image_settings.color_depth = "32"
scene.view_settings.view_transform = "Raw"


def shoot(name):
    scene.render.filepath = f"{RAW}/{name}.exr"
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(scene.render.filepath)
    pixels = np.empty(image.size[0] * image.size[1] * 4, np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(image.size[1], image.size[0], 4)[::-1]


lit = shoot("mountains")
# How far away each spot is
nodes.clear()
where, out, glow = nodes.new("ShaderNodeCameraData"), nodes.new("ShaderNodeOutputMaterial"), nodes.new("ShaderNodeEmission")
links.new(where.outputs["View Distance"], glow.inputs["Strength"])
links.new(glow.outputs[0], out.inputs["Surface"])
scene.cycles.samples, scene.cycles.max_bounces = 8, 0
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0
far = shoot("mountains-far")
np.savez_compressed(f"{RAW}/mountains.npz", lit=lit.astype(np.float16), far=(far[..., 0] / np.maximum(far[..., 3], 1e-3)).astype(np.float32))
print("MOUNTAINS", lit.shape, lit[..., 3].mean(), high.max())
