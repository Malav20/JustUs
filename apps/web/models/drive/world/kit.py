"""What the Blender scripts of the world share. Directions are those of the game: metres, y up. A place
(x, y, z) of the game is (x, -z, y) in Blender."""
import math

import bpy
import numpy as np
from mathutils import Vector


def start(size, samples=16):
    """An empty scene that draws pure colours, without light, on nothing."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for device in prefs.devices:
            device.use = device.type == "OPTIX"
        scene.cycles.device = "GPU"
    except Exception as problem:
        print("no graphics card:", problem)
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.transparent_max_bounces = 64
    scene.cycles.max_bounces = 0
    scene.cycles.pixel_filter_type = "BOX"
    scene.cycles.filter_width = 1.0
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "Standard"
    return scene


def camera(scene, at, to, wide, up="Y"):
    """Looks from one place to another without perspective. wide: metres across the longer side."""
    data = bpy.data.cameras.new("camera")
    data.type = "ORTHO"
    data.ortho_scale = wide
    data.clip_end = 500
    thing = bpy.data.objects.new("camera", data)
    thing.location = at
    thing.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", up).to_euler()
    scene.collection.objects.link(thing)
    scene.camera = thing
    return thing


def flat(name, picture=None, value=None, attribute=None, is_data=False, cut=0.5):
    """A material that shows a picture, an attribute or a colour as it is. The picture's fourth channel cuts it out."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    out, glow = nodes.new("ShaderNodeOutputMaterial"), nodes.new("ShaderNodeEmission")
    shown = None
    if picture:
        image = nodes.new("ShaderNodeTexImage")
        image.image = bpy.data.images.load(picture, check_existing=True)
        image.image.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        image.image.alpha_mode = "CHANNEL_PACKED"
        shown = image.outputs["Color"]
    if attribute:
        node = nodes.new("ShaderNodeAttribute")
        node.attribute_name = attribute
        if shown and not is_data:
            mix = nodes.new("ShaderNodeMix")
            mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
            mix.inputs["Factor"].default_value = 1
            links.new(shown, mix.inputs["A"])
            links.new(node.outputs["Color"], mix.inputs["B"])
            shown = mix.outputs["Result"]
        else:
            shown = node.outputs["Color"]
    if value:
        glow.inputs["Color"].default_value = (*value, 1)
    if shown:
        links.new(shown, glow.inputs["Color"])
    if picture and cut is not None:
        clear, mix, test = nodes.new("ShaderNodeBsdfTransparent"), nodes.new("ShaderNodeMixShader"), nodes.new("ShaderNodeMath")
        test.operation = "GREATER_THAN"
        test.inputs[1].default_value = cut
        links.new(image.outputs["Alpha"], test.inputs[0])
        links.new(test.outputs[0], mix.inputs[0])
        links.new(clear.outputs[0], mix.inputs[1])
        links.new(glow.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], out.inputs["Surface"])
    else:
        links.new(glow.outputs[0], out.inputs["Surface"])
    return material


def mesh(scene, name, points, faces, uv=None, colors=None, materials=(), slots=None):
    """points in Blender's directions. uv per corner of a face, colors per point."""
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(p) for p in points], [], [tuple(f) for f in faces])
    if uv is not None:
        data.uv_layers.new(name="uv").data.foreach_set("uv", np.asarray(uv, np.float32).ravel())
    if colors is not None:
        rgba = np.ones((len(points), 4), np.float32)
        rgba[:, :3] = colors
        data.color_attributes.new("tint", "FLOAT_COLOR", "POINT").data.foreach_set("color", rgba.ravel())
    for material in materials:
        data.materials.append(material)
    if slots is not None:
        data.polygons.foreach_set("material_index", np.asarray(slots, np.int32))
    thing = bpy.data.objects.new(name, data)
    scene.collection.objects.link(thing)
    return thing


def shoot(scene, file):
    scene.render.filepath = file
    bpy.ops.render.render(write_still=True)


def sky_ways(count):
    """Directions evenly over the whole sphere."""
    i = np.arange(count) + 0.5
    y = 1 - 2 * i / count
    turn = math.pi * (1 + 5 ** 0.5) * i
    r = np.sqrt(1 - y * y)
    return np.stack([np.cos(turn) * r, y, np.sin(turn) * r], 1)
