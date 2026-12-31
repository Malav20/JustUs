"""Blender 5.3, run with -b --factory-startup -P models/world/finish.py -- <sky.exr>.

Use the local Poly Haven Kloofendal 48d partly cloudy EXR. Project a displaced
surface to a single quad in Cycles. Pack the oak and bronze tiles into two
layers of a normal array and an albedo/roughness/metalness/occlusion array.
"""
from pathlib import Path
import sys
import bpy
import numpy as np

OUT = Path(__file__).resolve().parents[2] / "public/models/world"
SIZE = 512


def sky(path):
    photo = bpy.data.images.load(path)
    photo.scale(512, 256)
    pixels = np.empty((256, 512, 4), np.float32)
    photo.pixels.foreach_get(pixels.ravel())
    light = pixels[:, :, :3]
    # Keep the directional sun separate from the cloudy hemispherical probe.
    light *= .65 / max(.001, np.mean(light[150:235]))
    centre = np.argmax(light.sum(2)) % 512
    light[:] = np.minimum(12, np.roll(light, 256-centre, axis=1))
    light[:128] = light[128:][::-1] * [.185, .16, .125]
    photo.pixels.foreach_set(pixels.ravel())
    photo.file_format = 'HDR'
    photo.filepath_raw = str(OUT/"coastal.hdr")
    photo.save()


def tile(wood):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.view_settings.view_transform = 'AgX'
    scene.cycles.samples = 8
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = .04
    scene.render.bake.max_ray_distance = .08
    scene.render.bake.margin = 2
    bpy.ops.mesh.primitive_plane_add(size=1)
    low = bpy.context.object
    mat = bpy.data.materials.new("Bake target")
    mat.use_nodes = True
    low.data.materials.append(mat)
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    mat.node_tree.nodes.active = tex
    n = 256
    y, x = np.mgrid[:n+1, :n+1]/n
    rng = np.random.default_rng(123 if wood else 456)
    # Periodic height field. Long split fibres on oak, shallow pits and tool
    # marks on cast metal. The thin scratches become normals on the low mesh.
    height = np.zeros_like(x)
    for k in range(42):
        a = rng.integers(3, 92)
        b = rng.integers(1, 6 if wood else 83)
        warp = .0025*np.sin(4*np.pi*y) + .003*np.cos(2*np.pi*(x+y))
        height += .00055*np.sin(2*np.pi*((x+warp)*a+y*b+rng.random())) / np.sqrt(a+b)
    for i in range(65):
        u, v = rng.random(2)
        along = (y-v+.5)%1-.5
        across = (x-u+.5)%1-.5
        groove = across+along*rng.normal(0, .02 if wood else .47)
        height -= .0014*np.exp(-(groove/.0028)**2-(along/(.16 if wood else .039))**2)
    pts = np.stack([x-.5, y-.5, height], axis=-1).reshape(-1, 3)
    start = np.arange((n+1)**2).reshape(n+1, n+1)[:-1, :-1].ravel()
    faces = start[:, None]+np.array([0, 1, n+2, n+1])
    mesh = bpy.data.meshes.new("Carved relief")
    mesh.from_pydata(pts.tolist(), [], faces.tolist())
    mesh.update()
    mesh.polygons.foreach_set("use_smooth", np.ones(len(faces), dtype=bool))
    high = bpy.data.objects.new("High", mesh)
    bpy.context.collection.objects.link(high)
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    source = bpy.data.materials.new("Storm wear")
    source.use_nodes = True
    mesh.materials.append(source)
    nodes, links = source.node_tree.nodes, source.node_tree.links
    emit = nodes.new('ShaderNodeEmission')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs["Scale"].default_value = 7 if wood else 13
    noise.inputs["Detail"].default_value = 6
    noise.inputs["Roughness"].default_value = .68
    geom = nodes.new("ShaderNodeNewGeometry")
    links.new(geom.outputs['Position'], noise.inputs['Vector'])
    links.new(noise.outputs['Fac'], emit.inputs['Color'])
    links.new(emit.outputs[0], nodes.get("Material Output").inputs[0])

    def bake(kind):
        image = bpy.data.images.new(kind, SIZE, SIZE, float_buffer=True, is_data=True)
        tex.image = image
        bpy.ops.object.bake(type=kind)
        field = np.empty((SIZE, SIZE, 4), np.float32)
        image.pixels.foreach_get(field.ravel())
        print(kind, field[:, :, :3].mean((0, 1)), flush=True)
        return field

    normal = bake('NORMAL')
    ao = bake('AO')[:, :, 0]
    stain = bake('EMIT')[:, :, 0]
    assert normal[:, :, 2].mean() > .85 and ao.mean() > .3 and stain.std() > .01
    # Fade noise to its mean on the tile boundary.
    d = np.linspace(0, 1, SIZE)
    edge = np.minimum(1, 14*np.minimum(d, 1-d))
    stain = (stain-.5)*edge[None, :]*edge[:, None]
    wear = np.clip((1-normal[:, :, 2])*4, 0, 1)
    albedo = .55+stain*.83-.26*wear
    rough = (.78 if wood else .43) + stain*.78 + wear*.17
    metallic = np.zeros_like(ao) if wood else .69-stain*1.7+.21*wear
    packed = np.stack((albedo, rough, metallic, ao), axis=-1)
    return normal.copy(), packed


if __name__ == "__main__":
    sky(sys.argv[-1])
    wood, metal = tile(True), tile(False)
    for i, name in enumerate(("grain", "wear")):
        pixels = np.stack([wood[i], metal[i]])
        np.rint(np.clip(pixels, 0, 1)*255).astype("u1").tofile(OUT/(name+".rgba"))

