"""Run blender -b --factory-startup -P models/yarn.py to rebuild the rally ball."""
from math import cos, sin, tau, sqrt
from pathlib import Path
import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, radius=.419)
core = bpy.context.object

def wool(name, color):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.roughness = .95
    return m

core.data.materials.append(wool("Shadow", (.32, .035, .052)))
colors = [wool("Rose", (.8, .109, .16)), wool("Coral", (.95, .196, .204)),
          wool("Berry", (.62, .056, .104)), wool("Blush", (1, .32, .285))]
# Wind narrow bundles around differently oriented axes. Later wraps sit higher.
for i in range(10):
    a = i * 2.4
    axis = Vector((cos(a), sin(a), (i % 4 - 1.5) * .63)).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    curve = bpy.data.curves.new("Wrap", "CURVE")
    curve.dimensions = '3D'
    curve.bevel_depth = .013
    curve.bevel_resolution = 1
    for j in range(-3, 4):
        strand = curve.splines.new('POLY')
        strand.points.add(55)
        strand.use_cyclic_u = True
        for k, point in enumerate(strand.points):
            t = tau * k / 56
            h = .025 * j + .009 * sin(3*t + i)
            r = sqrt((.422 + .0027*i)**2 - h*h)
            point.co = (*(axis*h + r*(u*cos(t) + v*sin(t))), 1)
    obj = bpy.data.objects.new("Wrap", curve)
    bpy.context.collection.objects.link(obj)
    curve.materials.append(colors[[0,1,2,0,1,0,2,1,3,0][i]])
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.convert(target='MESH')
bpy.ops.object.join()
bpy.ops.object.shade_smooth()
core.name = "Yarn"
bpy.ops.export_scene.gltf(filepath=str(Path(__file__).resolve().parents[1] / 'public/models/yarn.glb'))
