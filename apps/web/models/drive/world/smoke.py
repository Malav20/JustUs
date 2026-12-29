"""Tyre smoke: four billows, each lit from the right, from above and from the left, so that the game can light
them from wherever the sun is.

    blender -b -P smoke.py -- <folder for raw data> <apps/web/public/drive/track>

smoke.webp has two rows of two billows. Red, green and blue: how bright they are with light from the right, from
above and from the left. The fourth channel: how dense they are.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit

RAW, TARGET = sys.argv[sys.argv.index("--") + 1:]
SIZE = 256
scene = kit.start((SIZE, SIZE), 96)
scene.cycles.max_bounces = scene.cycles.volume_bounces = 6
scene.cycles.volume_step_rate = 0.6
scene.render.image_settings.file_format = "OPEN_EXR"
scene.render.image_settings.color_depth = "32"
scene.view_settings.view_transform = "Raw"
scene.world = bpy.data.worlds.new("dark")
scene.world.color = (0, 0, 0)
kit.camera(scene, (0, -10, 0), (0, 0, 0), 2.5)

bpy.ops.mesh.primitive_cube_add(size=2.5)
cloud = bpy.context.object
material = bpy.data.materials.new("smoke")
material.use_nodes = True
nodes, links = material.node_tree.nodes, material.node_tree.links
nodes.clear()
place = nodes.new("ShaderNodeTexCoord")


def math_node(what, a, b=None):
    node = nodes.new("ShaderNodeMath")
    node.operation = what
    for i, value in enumerate((a, b)):
        if value is None:
            continue
        if isinstance(value, (int, float)):
            node.inputs[i].default_value = value
        else:
            links.new(value, node.inputs[i])
    return node.outputs[0]


def noise(scale, detail):
    node = nodes.new("ShaderNodeTexNoise")
    node.noise_dimensions = "4D"
    node.inputs["Scale"].default_value, node.inputs["Detail"].default_value, node.inputs["Roughness"].default_value = scale, detail, 0.62
    links.new(place.outputs["Object"], node.inputs["Vector"])
    return node


big, small = noise(1.7, 2), noise(4.2, 6)
length = nodes.new("ShaderNodeVectorMath")
length.operation = "LENGTH"
links.new(place.outputs["Object"], length.inputs[0])
# A ball whose surface is pushed in and out by the noise
edge = math_node("SUBTRACT", 0.62, length.outputs["Value"])
edge = math_node("ADD", edge, math_node("MULTIPLY", math_node("SUBTRACT", big.outputs[0], 0.5), 1.15))
edge = math_node("ADD", edge, math_node("MULTIPLY", math_node("SUBTRACT", small.outputs[0], 0.5), 1.0))
inside = math_node("MULTIPLY", math_node("SUBTRACT", 1.2, length.outputs["Value"]), 8)
density = math_node("MULTIPLY", math_node("MINIMUM", math_node("MAXIMUM", math_node("MULTIPLY", edge, 2.6), 0), 1), math_node("MINIMUM", math_node("MAXIMUM", inside, 0), 1))
volume = nodes.new("ShaderNodeVolumeScatter")
volume.inputs["Anisotropy"].default_value = 0.25
links.new(math_node("MULTIPLY", density, 5.5), volume.inputs["Density"])
links.new(volume.outputs[0], nodes.new("ShaderNodeOutputMaterial").inputs["Volume"])
cloud.data.materials.append(material)

lamp = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
lamp.data.energy, lamp.data.angle = math.pi, math.radians(8)
scene.collection.objects.link(lamp)
sheet = np.zeros((SIZE * 2, SIZE * 2, 4), np.float32)
for shape in range(4):
    for node in (big, small):
        node.inputs["W"].default_value = 3.7 * shape + 1
    x, y = shape % 2 * SIZE, shape // 2 * SIZE
    for channel, way in enumerate(((1, -0.35, 0.15), (0, -0.35, 1), (-1, -0.35, 0.15))):
        lamp.rotation_euler = Vector(way).to_track_quat("Z", "Y").to_euler()
        scene.render.filepath = f"{RAW}/smoke.exr"
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(scene.render.filepath, check_existing=False)
        pixels = np.empty(SIZE * SIZE * 4, np.float32)
        image.pixels.foreach_get(pixels)
        bpy.data.images.remove(image)
        pixels = pixels.reshape(SIZE, SIZE, 4)[::-1]
        alpha = pixels[:, :, 3]
        sheet[y:y + SIZE, x:x + SIZE, channel] = np.where(alpha > 0.004, pixels[:, :, :3].mean(2) / np.maximum(alpha, 0.004), 0)
        sheet[y:y + SIZE, x:x + SIZE, 3] = alpha
print("SMOKE", sheet.reshape(-1, 4).max(0), np.percentile(sheet[..., 0][sheet[..., 3] > 0.3], [5, 50, 95]))
np.save(f"{RAW}/smoke.npy", sheet)
