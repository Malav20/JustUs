"""blender -b --disable-autoexec -P dump.py -- <in.gltf|in.blend> <out.npz> [part of the name, or -] [triangles to keep per mesh] [only this material]
Writes the points, normals, picture coordinates and triangles of each mesh, in metres, with y up."""
import sys

import bpy
import numpy as np

a = sys.argv[sys.argv.index("--") + 1:]
src, out, wanted, most, only = a[0], a[1], (a[2] if len(a) > 2 else "-"), (int(a[3]) if len(a) > 3 else 0), (a[4] if len(a) > 4 else "")
bpy.ops.wm.read_factory_settings(use_empty=True)
if src.lower().endswith((".gltf", ".glb")):
    bpy.ops.import_scene.gltf(filepath=src)
else:
    with bpy.data.libraries.load(src, link=False) as (have, take):
        take.objects = [n for n in have.objects if wanted == "-" or wanted in n]
    for o in take.objects:
        if o:
            bpy.context.scene.collection.objects.link(o)
bpy.context.view_layer.update()
data = {}
for o in [o for o in bpy.context.scene.objects if o.type == "MESH" and (wanted == "-" or wanted in o.name)]:
    material = o.data.materials[0].name if o.data.materials and o.data.materials[0] else ""
    if only and only not in material:
        continue
    count = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if most and count > most:
        m = o.modifiers.new("less", "DECIMATE")
        m.ratio = most / count
    mesh = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    mesh.calc_loop_triangles()
    n = len(mesh.loop_triangles)
    loops = np.empty(n * 3, np.int32); mesh.loop_triangles.foreach_get("loops", loops)
    verts = np.empty(n * 3, np.int32); mesh.loop_triangles.foreach_get("vertices", verts)
    co = np.empty(len(mesh.vertices) * 3, np.float32); mesh.vertices.foreach_get("co", co)
    no = np.empty(len(mesh.loops) * 3, np.float32); mesh.corner_normals.foreach_get("vector", no)
    uv = np.zeros(len(mesh.loops) * 2, np.float32)
    if mesh.uv_layers.active:
        mesh.uv_layers.active.data.foreach_get("uv", uv)
    M = np.array(o.matrix_world, np.float32)
    p = co.reshape(-1, 3)[verts] @ M[:3, :3].T + M[:3, 3]
    q = no.reshape(-1, 3)[loops] @ np.linalg.inv(M[:3, :3])
    q /= np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
    turn = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
    name = o.name + "|" + material
    data[name + "|p"], data[name + "|n"], data[name + "|t"] = turn(p), turn(q), uv.reshape(-1, 2)[loops]
    t = data[name + "|t"]
    print("OBJ", name, "was", count, "now", n, "low", p.min(0).round(2), "high", p.max(0).round(2), "uv", t.min(0).round(2), t.max(0).round(2))
np.savez_compressed(out, **data)
