"""Photographs the steering wheel of a car, as the driver sees it. On iPad and phone you steer with it.

    blender -b -P steering.py -- <folder with the raw cars> <apps/web/public/drive/cars> <car> <picture to write>
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "world"))
import kit

RAW, PICTURES, CAR, TARGET = sys.argv[sys.argv.index("--") + 1:]
PICTURES = os.path.abspath(PICTURES)
info = json.load(open(f"{RAW}/{CAR}.json"))
scene = kit.start((768, 768), 256)
scene.cycles.max_bounces = 4
scene.cycles.use_denoising = True
file = np.fromfile(f"{RAW}/{CAR}.bin", np.float32)
to = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)


def look(kind):
    material = bpy.data.materials.new(kind)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    surface = nodes["Principled BSDF"]
    color, more = nodes.new("ShaderNodeAttribute"), nodes.new("ShaderNodeAttribute")
    color.attribute_name, more.attribute_name = "tint", "more"
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(more.outputs["Color"], split.inputs[0])
    links.new(split.outputs[0], surface.inputs["Roughness"])
    links.new(split.outputs[1], surface.inputs["Metallic"])
    shown = color.outputs["Color"]
    files = info["pictures"].get(kind, {})
    picture = f"{PICTURES}/{CAR}/{kind}.webp"
    # The carbon of the 911 only has a picture of how rough it is
    if files.get("color") and not (CAR == "porsche" and kind == "carbon"):
        image = nodes.new("ShaderNodeTexImage")
        image.image = bpy.data.images.load(picture)
        mix = nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1
        links.new(image.outputs["Color"], mix.inputs["A"])
        links.new(shown, mix.inputs["B"])
        shown = mix.outputs["Result"]
    links.new(shown, surface.inputs["Base Color"])
    return material


for part in info["parts"]:
    if part["place"] != "steering":
        continue
    rows = file[part["start"] // 4:part["start"] // 4 + part["corners"] * 14].reshape(-1, 14)
    count = len(rows)
    data = bpy.data.meshes.new(part["kind"])
    data.vertices.add(count)
    data.loops.add(count)
    data.polygons.add(count // 3)
    data.vertices.foreach_set("co", to(rows[:, :3]).ravel())
    data.loops.foreach_set("vertex_index", np.arange(count, dtype=np.int32))
    data.polygons.foreach_set("loop_start", np.arange(0, count, 3, dtype=np.int32))
    data.uv_layers.new(name="uv").data.foreach_set("uv", np.stack([rows[:, 6], 1 - rows[:, 7]], 1).astype(np.float32).ravel())
    for name, values in (("tint", rows[:, 8:11] * rows[:, 11:12] ** 0.5), ("more", np.stack([rows[:, 12], rows[:, 13], rows[:, 13]], 1))):
        rgba = np.ones((count, 4), np.float32)
        rgba[:, :3] = values
        data.color_attributes.new(name, "FLOAT_COLOR", "POINT").data.foreach_set("color", rgba.ravel())
    data.update()
    data.normals_split_custom_set_from_vertices(to(rows[:, 3:6]).tolist())
    data.materials.append(look(part["kind"]))
    scene.collection.objects.link(bpy.data.objects.new(part["kind"], data))

# The wheel lies around its own middle
x, y, z = info["steering"]["axis"]
at, axis = Vector((0, 0, 0)), Vector((x, -z, y))
up = (Vector((0, 0, 1)) - axis * axis.z).normalized()
side = up.cross(axis)
frame = Matrix((side, up, axis)).transposed().to_4x4()


def lamp(where, size, power):
    light = bpy.data.lights.new("lamp", "AREA")
    light.energy, light.size = power, size
    thing = bpy.data.objects.new("lamp", light)
    thing.location = at + frame.to_3x3() @ Vector(where)
    thing.rotation_euler = (thing.location - at).to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(thing)


lamp((-0.5, 1.1, 0.9), 0.8, 26)
lamp((0.9, 0.3, 0.8), 0.5, 7)
scene.world = bpy.data.worlds.new("w")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.85, 1, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.8
data = bpy.data.cameras.new("eye")
data.type, data.ortho_scale = "ORTHO", 0.46
eye = bpy.data.objects.new("eye", data)
eye.matrix_world = Matrix.Translation(at + axis) @ frame
scene.collection.objects.link(eye)
scene.camera = eye
scene.view_settings.view_transform = "AgX"
scene.view_settings.exposure = 0.6
kit.shoot(scene, TARGET)
