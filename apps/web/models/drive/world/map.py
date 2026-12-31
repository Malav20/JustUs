"""Works out how much sun and how much sky every square metre of the land gets, with all trees and buildings.

    blender -b -P map.py -- <folder for raw data> <number of the piece of land>
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit

RAW, NUMBER = sys.argv[sys.argv.index("--") + 1:]
SIZE = 2048
SUN = (math.radians(24), math.radians(229.5))  # as in src/drive/world/sky.ts
about = json.load(open(f"{RAW}/map{NUMBER}.json"))
reach, mid_x, mid_z = about["reach"], about["x"], about["z"]
scene = kit.start((64, 64))
turned = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)


def solid(name, points, material, uv=None, index=None):
    count = len(points)
    index = np.arange(count, dtype=np.int32) if index is None else index.astype(np.int32)
    data = bpy.data.meshes.new(name)
    data.vertices.add(count)
    data.loops.add(len(index))
    data.polygons.add(len(index) // 3)
    data.vertices.foreach_set("co", turned(points).astype(np.float32).ravel())
    data.loops.foreach_set("vertex_index", index)
    data.polygons.foreach_set("loop_start", np.arange(0, len(index), 3, dtype=np.int32))
    data.update()
    if uv is not None:
        data.uv_layers.new(name="uv").data.foreach_set("uv", uv[index].astype(np.float32).ravel())
    data.materials.append(material)
    return data


def plain(name, cut=None):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    if cut:
        image = nodes.new("ShaderNodeTexImage")
        image.image = bpy.data.images.load(cut)
        image.image.alpha_mode = "CHANNEL_PACKED"
        links.new(image.outputs["Alpha"], nodes["Principled BSDF"].inputs["Alpha"])
    return material


wood, leaves, earth = plain("wood"), plain("leaves", f"{RAW}/sprays-color.png"), plain("earth")
around = bpy.data.collections.new("around")
scene.collection.children.link(around)


def stand(data, matrix):
    thing = bpy.data.objects.new(data.name, data)
    thing.matrix_world = matrix
    around.objects.link(thing)


models = []
for name in about["trees"]:
    load = lambda part: np.fromfile(f"{RAW}/tree-{name}-mid-{part}.bin", np.float32).reshape(-1, 9)
    models.append([solid(name, load("leaves")[:, :3], leaves, load("leaves")[:, 6:8]), solid(name, load("bark")[:, :3], wood)])
trees = np.fromfile(f"{RAW}/map{NUMBER}-trees.bin", np.float32).reshape(-1, 6)
for x, y, z, kind, size, turn in trees.tolist():
    matrix = Matrix.Translation((x, -z, y)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Scale(size, 4)
    for data in models[int(kind)]:
        stand(data, matrix)

props = {}
for thing in about["things"]:
    name = thing["model"]
    if name not in props:
        file = next((f"{RAW}/{folder}/{name}-far" for folder in ("city", "wild") if os.path.exists(f"{RAW}/{folder}/{name}-far.bin")), f"{RAW}/prop-{name}-far")
        rows = np.fromfile(f"{file}.bin", np.float32).reshape(-1, 14)
        keep = [rows[p["start"] // 56:p["start"] // 56 + p["corners"], :3] for p in json.load(open(f"{file}.json")) if p["kind"] not in ("fence", "bars", "panes")]
        props[name] = solid(name, np.concatenate(keep), wood)
    long = Matrix.Diagonal((thing.get("wide", 1), thing.get("long", 1), 1, 1))
    # Along the model's length (z in the game) is -y here
    stand(props[name], Matrix.Translation((thing["x"], -thing["z"], thing["y"])) @ Matrix.Rotation(thing["heading"], 4, "Z") @ Matrix.Rotation(-thing.get("climb", 0), 4, "X") @ long)

points = np.fromfile(f"{RAW}/map{NUMBER}-points.bin", np.float32).reshape(-1, 3)
flat = np.stack([(points[:, 0] - mid_x) / (2 * reach) + 0.5, 0.5 - (points[:, 2] - mid_z) / (2 * reach)], 1)
land = bpy.data.objects.new("land", solid("land", points, earth, flat, np.fromfile(f"{RAW}/map{NUMBER}-index.bin", np.uint32)))
scene.collection.objects.link(land)
picture = bpy.data.images.new("bake", SIZE, SIZE, float_buffer=True, is_data=True)
nodes = earth.node_tree.nodes
target = nodes.new("ShaderNodeTexImage")
target.image = picture
nodes.active = target
lamp = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
lamp.data.energy, lamp.data.angle = math.pi, math.radians(0.6)
way = Vector((math.cos(SUN[0]) * math.cos(SUN[1]), -math.cos(SUN[0]) * math.sin(SUN[1]), math.sin(SUN[0])))
lamp.rotation_euler = way.to_track_quat("Z", "Y").to_euler()
scene.collection.objects.link(lamp)
scene.world = bpy.data.worlds.new("sky")
scene.world.light_settings.distance = 40
scene.render.bake.margin = 0
bpy.context.view_layer.objects.active = land
land.select_set(True)


def bake(samples, **how):
    scene.cycles.samples = samples
    bpy.ops.object.bake(**how)
    result = np.empty(SIZE * SIZE * 4, np.float32)
    picture.pixels.foreach_get(result)
    return result.reshape(SIZE, SIZE, 4)[::-1, :, 0].copy()


sky = bake(40, type="AO")
sun = bake(24, type="DIFFUSE", pass_filter={"DIRECT"})
around.hide_render = True
land.visible_shadow = False
full = bake(1, type="DIFFUSE", pass_filter={"DIRECT"})
sun = np.where(full > 0.01, np.clip(sun / np.maximum(full, 0.01), 0, 1), 0)

# Where trees stand, the ground is covered with old leaves and needles
high = trees[trees[:, 3] < 5]
cell = 2 * reach / SIZE
floor = np.histogram2d((high[:, 2] - mid_z + reach) / cell, (high[:, 0] - mid_x + reach) / cell, SIZE, ((0, SIZE), (0, SIZE)))[0]
f = np.fft.fftfreq(SIZE, cell)
soft = np.exp(-2 * (math.pi * 4.5) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
floor = np.clip(np.fft.ifft2(np.fft.fft2(floor) * soft).real / cell ** 2 * 85 * 0.9, 0, 1)
np.savez_compressed(f"{RAW}/map{NUMBER}.npz", sky=sky, sun=sun, floor=floor.astype(np.float32))
print("MAP", sky.mean(), sun.mean(), floor.mean())
