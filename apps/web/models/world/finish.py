"""Blender 5.3, run with -b --factory-startup -P models/world/finish.py.

Project a displaced surface to a single quad in Cycles, once for each of oak,
bronze, plaster and stone. grain.webp has how each leans (red, green) and how
much light its hollows get (blue); wear.webp has its brightness, roughness and
metalness. The four squares lie below each other.
"""
from pathlib import Path
from random import Random
import bpy
import numpy as np

OUT = Path(__file__).resolve().parents[2] / "public/models/world"
SIZE = 512
KINDS = ("oak", "bronze", "plaster", "stone")


def relief(kind, x, y, rng):
    """Periodic height field. Long split fibres on oak, shallow pits and tool
    marks on cast metal, strokes of a trowel and chips on plaster, and the
    furrows of a chisel on stone. The thin scratches become normals."""
    wood = kind == "oak"
    height = np.zeros_like(x)
    if kind in ("oak", "bronze"):
        for k in range(42):
            a = rng.randrange(3, 92)
            b = rng.randrange(1, 6 if wood else 83)
            warp = .0025*np.sin(4*np.pi*y) + .003*np.cos(2*np.pi*(x+y))
            height += .00055*np.sin(2*np.pi*((x+warp)*a+y*b+rng.random())) / np.sqrt(a+b)
        for i in range(65):
            u, v = rng.random(), rng.random()
            along = (y-v+.5)%1-.5
            across = (x-u+.5)%1-.5
            groove = across+along*rng.gauss(0, .02 if wood else .47)
            height -= .0014*np.exp(-(groove/.0028)**2-(along/(.16 if wood else .039))**2)
        return height
    for k in range(60):
        a, b = rng.randrange(-40, 41), rng.randrange(-40, 41)
        height += (.0005 if kind == "plaster" else .0007)*np.sin(2*np.pi*(x*a+y*b+rng.random())) / np.sqrt(1+abs(a)+abs(b))
    for i in range(90 if kind == "plaster" else 210):
        u, v = rng.random(), rng.random()
        turn = rng.uniform(0, np.pi) if kind == "plaster" else rng.gauss(.8, .16)
        dx, dy = (x-u+.5)%1-.5, (y-v+.5)%1-.5
        along, across = dx*np.cos(turn)+dy*np.sin(turn), dy*np.cos(turn)-dx*np.sin(turn)
        if kind == "plaster":
            across += 1.6*along**2*rng.choice((-1, 1))
            height += .0011*np.tanh(across/.004)*np.exp(-(across/.03)**2-(along/.13)**2)
        else:
            height -= .0024*np.exp(-(across/.0055)**2-(along/rng.uniform(.03, .07))**4)
    for i in range(14 if kind == "plaster" else 70):
        u, v = rng.random(), rng.random()
        wide = rng.uniform(.008, .035) if kind == "plaster" else rng.uniform(.003, .011)
        dx, dy = (x-u+.5)%1-.5, (y-v+.5)%1-.5
        around = np.arctan2(dy, dx)
        edge = wide*(1+.28*np.sin(3*around+u*9)+.18*np.sin(7*around+v*9))
        height -= (.0028 if kind == "plaster" else .003)/(1+np.exp((np.hypot(dx, dy)-edge)/(.22*wide)))
    return height


def tile(kind):
    wood = kind == "oak"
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
    n = 256 if kind in ("oak", "bronze") else 384
    y, x = np.mgrid[:n+1, :n+1]/n
    rng = Random(kind)
    height = relief(kind, x, y, rng)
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
    noise.inputs["Scale"].default_value = {"oak": 7, "bronze": 13, "plaster": 4, "stone": 9}[kind]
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
    metallic = .69-stain*1.7+.21*wear if kind == "bronze" else np.zeros_like(ao)
    if kind in ("plaster", "stone"):
        albedo = .55+stain*.5-.2*wear
        rough = .88+stain*.35+wear*.05
    return np.stack((normal[:, :, 0], normal[:, :, 1], ao), -1), np.stack((albedo, rough, metallic), -1)


def save(name, sheets):
    """The first square on top, each with v = 0 in its top row, as the graphics card counts. Blender starts at the bottom."""
    pixels = np.ones((SIZE*len(sheets), SIZE, 4), np.float32)
    pixels[:, :, :3] = np.clip(np.concatenate(sheets), 0, 1)[::-1]
    image = bpy.data.images.new(name, SIZE, SIZE*len(sheets), is_data=True)
    image.pixels.foreach_set(pixels.ravel())
    image.file_format = "WEBP"
    image.save(filepath=str(OUT/(name+".webp")), quality=90)


if __name__ == "__main__":
    tiles = [tile(kind) for kind in KINDS]
    for i, name in enumerate(("grain", "wear")):
        save(name, [each[i] for each in tiles])
