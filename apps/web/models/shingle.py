"""blender -b --factory-startup -P models/shingle.py"""
from pathlib import Path
from random import Random
import bpy
from mathutils import noise

bpy.ops.wm.read_factory_settings(use_empty=True)
rng = Random(423)
for i in range(5):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1)
    obj = bpy.context.object
    obj.name = 'Stone' + str(i)
    for vertex in obj.data.vertices:
        p = vertex.co
        p *= 1 + .24 * noise.noise(p * 1.3) + rng.uniform(-.035,.035)
        p.x += p.z * .28
        p.y *= .54 + .08*i
        p.z = max(-.46, min(.45, p.z)) * (.56 + .08*i)
    bpy.ops.object.shade_smooth()
bpy.ops.export_scene.gltf(filepath=str(Path(__file__).resolve().parents[1] / 'public/models/shingle.glb'), export_materials='NONE')
