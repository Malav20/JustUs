"""Takes a downloaded car apart and puts it into the shape the game needs.

    blender -b --python car.py -- <porsche | bmw> <folder with scene.gltf> <folder for the result>

It closes doors, straightens wheels, brings the car to its real size, takes out the wheels, the
brakes and the steering wheel (they move), sorts everything by how it looks, and has Cycles measure
how much of the sky each spot sees. The result is raw; car-pack.mjs makes the files for the game.

In the game x points to the car's left, y up and z ahead. The origin is on the ground, halfway
between the axles.
"""
import json
import math
import sys

import bpy
import numpy as np

WHICH, SOURCE, TARGET = sys.argv[sys.argv.index("--") + 1:][:3]


# ── the two cars ──────────────────────────────────────────────────────────────

def turn(axis, degrees):
    a, m = math.radians(degrees), np.eye(3)
    i, j = {"x": (1, 2), "y": (2, 0), "z": (0, 1)}[axis]
    m[i, i] = m[j, j] = math.cos(a)
    m[i, j], m[j, i] = -math.sin(a), math.sin(a)
    return m


PORSCHE = {
    # From Blender's directions in the source to the game's
    "axes": np.array([[0, 1, 0], [0, 0, 1], [1, 0, 0]]), "middle": (-2.2639, 0, -0.156), "scale": 1,
    "hubs": {"front": (0.7785, 0.345, 1.2256), "rear": (0.7848, 0.3496, -1.2256)}, "radius": {"front": 0.3362, "rear": 0.3535},
    "steering": {"at": (0.34, 0.798, 0.219), "tilt": 17.5, "reach": 0.21, "from": -0.075, "to": 0.09},
    "paint": ["body_main"], "glass": ["windows"], "lens": ["lights", "monitor", "headlights_pattern"], "tail": ["red_light_main"],
    # Turns with the wheel, stands still in it, and what is one or the other depending on its place
    "turning": ["tires", "rim_black", "Discs"], "still": ["brakes"], "either": ["LOGO1", "black_metal", "rim_chrome", "chrom_int"],
    "cabin": ["bl_pl_M_int", "pl_leather_int", "leather_int", "leather_seam", "leather_perforated", "upholstery", "rug_interior", "belts", "carbon_int", "dynamics", "chrom_int", "interior_grid"],
    # name: (which materials, colour picture, slope picture, set of UVs)
    "pictures": {
        "leather": (["pl_leather_int"], None, "pl_leather_int_normal.png", 1), "leather2": (["leather_int"], None, "pl_leather_int_normal.png", 0),
        "perforated": (["leather_perforated"], None, "leather_perforated_normal.png", 0), "seam": (["leather_seam"], None, "leather_seam_normal.png", 0),
        "cloth": (["upholstery"], None, "upholstery_normal.png", 0), "rug": (["rug_interior"], None, "rug_interior_normal.png", 0),
        "belt": (["belts"], None, "belts_normal.png", 0), "speaker": (["dynamics"], "dynamics_baseColor.jpeg", "dynamics_normal.png", 0),
        "carbon": (["carbon_int"], "carbon_int_metallicRoughness.png", None, 0), "tyre": (["tires"], None, "tires_normal.png", 1),
        "reflector": (["reflectors"], "reflectors_baseColor.jpeg", "reflectors_normal.png", 0), "lampgrid": (["hedlights_grid"], None, "hedlights_grid_normal.png", 0),
        "tail": (["red_light_main"], "red_light_main_emissive.jpeg", None, 0),
    },
    "looks": {
        "belts": {"color": (0.02, 0.02, 0.022)}, "brakes": {"color": (0.6, 0.38, 0.01), "rough": 0.35}, "tires": {"color": (0.014, 0.014, 0.015), "rough": 0.82},
        "rim_black": {"color": (0.05, 0.05, 0.055), "rough": 0.22}, "windows_dots": {"color": (0.004, 0.004, 0.004)}, "black_metal": {"rough": 0.45},
    },
}

M4 = 2.857 / 3.9331
BMW = {
    "axes": np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]]), "middle": (0.0, -0.17725, 0.0), "scale": M4,
    "hubs": {"front": (1.1154 * M4, 0.4701 * M4, 1.4283), "rear": (1.1154 * M4, 0.4701 * M4, -1.4283)}, "radius": {"front": 0.4712 * M4, "rear": 0.4712 * M4},
    "steering": None,
    "paint": ["Material_692"], "glass": ["Material_699"], "lens": ["Material_775", "Material_718"], "tail": ["Material_739", "Material_740"], "lamp": ["Material_161", "Material_716"],
    "turning": [], "still": [], "either": [], "cabin": [],
    "cabin things": ["seats", "InteriorAlcntr", "Steering", "Dashboard", "Box003", "rearseats", "Plane003", "rear_seat", "seatbelt", "interior_mirror", "sunvisors", "plds"],
    "pictures": {
        "carbon": (["Material_698"], "Material_698_baseColor.jpeg", None, 0), "seat": (["Material_847"], "Material_847_baseColor.jpeg", None, 0), "seat2": (["Material_848"], "Material_848_baseColor.png", None, 0),
        "disc": (["Material_408"], "Material_408_baseColor.jpeg", None, 0), "roundel": (["Material_362", "Material_538", "Material_574", "Material_1063"], "Material_362_baseColor.png", None, 0),
        "plate": (["Material_826"], "Material_826_baseColor.jpeg", None, 0), "taillight": (["Material_279"], "Material_279_baseColor.png", None, 0),
        "map": (["Material_1522"], "Material_1522_baseColor.png", None, 0), "dials": (["Material_1548"], "Material_1548_baseColor.png", None, 0),
        "signs1": (["Material_1824"], "Material_1824_baseColor.png", None, 0), "signs2": (["Material_1001"], "Material_1001_baseColor.png", None, 0), "signs3": (["Material_1860"], "Material_1860_baseColor.png", None, 0),
    },
    "looks": {
        "Material_751": {"color": (0.014, 0.014, 0.015), "rough": 0.82, "metal": 0}, "Material_752": {"color": (0.016, 0.016, 0.017), "rough": 0.9, "metal": 0},
        "Material_753": {"color": (0.075, 0.077, 0.082), "rough": 0.3, "metal": 0.9}, "Material_694": {"color": (0.012, 0.012, 0.013), "rough": 0.42, "metal": 0},
        "Material_697": {"color": (0.004, 0.004, 0.004), "metal": 0}, "Material_706": {"metal": 0, "color": (0.022, 0.022, 0.024), "rough": 0.62}, "Material_849": {"color": (0.42, 0.41, 0.4), "metal": 0, "rough": 0.55},
        "Material_850": {"color": (0.012, 0.012, 0.013), "metal": 0, "rough": 0.9}, "Material_776": {"color": (0.55, 0.56, 0.58), "metal": 0.9, "rough": 0.2}, "Material_773": {"color": (0.42, 0.012, 0.014), "metal": 0.1},
        "Material_408": {"rough": 0.38}, "Material_738": {"color": (0.22, 0.004, 0.004), "metal": 0, "rough": 0.15}, "Material_707": {"metal": 0.2, "rough": 0.4},
        "Material_698": {"metal": 0, "rough": 0.35}, "Material_1015": {"color": (0.03, 0.03, 0.03)},
    },
}
CAR = {"porsche": PORSCHE, "bmw": BMW}[WHICH]


# ── reading ───────────────────────────────────────────────────────────────────

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f"{SOURCE}/scene.gltf")
bpy.context.view_layer.update()
gltf = json.load(open(f"{SOURCE}/scene.gltf", encoding="utf8"))
pictures = {}


def picture(name):
    """Rows from the bottom up, values as stored."""
    if name not in pictures:
        image = bpy.data.images.load(f"{SOURCE}/textures/{name}")
        image.colorspace_settings.name = "Non-Color"
        data = np.empty(len(image.pixels), np.float32)
        image.pixels.foreach_get(data)
        pictures[name] = data.reshape(image.size[1], image.size[0], -1)
    return pictures[name]


def sample(name, uv):
    p = picture(name)
    h, w = p.shape[:2]
    return p[(np.floor(uv[:, 1] * h).astype(int)) % h, (np.floor(uv[:, 0] * w).astype(int)) % w]


light = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
file_of = lambda info: gltf["images"][gltf["textures"][info["index"]]["source"]]["uri"].split("/")[-1]


def look(name):
    """Colour, roughness, metal and shade of a material, at each corner."""
    m = next(m for m in gltf["materials"] if m["name"] == name)
    p, own = m.get("pbrMetallicRoughness", {}), CAR["looks"].get(name, {})
    occlusion = m.get("occlusionTexture")
    base, mix = p.get("baseColorTexture"), p.get("metallicRoughnessTexture")

    def at(uvs, count):
        color = np.tile(np.array(own.get("color", p.get("baseColorFactor", [1, 1, 1, 1])[:3]), np.float32), (count, 1))
        if base and "color" not in own:
            color = color * light(sample(file_of(base), uvs[base.get("texCoord", 0)])[:, :3])
        rough, metal = p.get("roughnessFactor", 1), p.get("metallicFactor", 1)
        if mix:
            average = picture(file_of(mix)).mean((0, 1))
            rough, metal = rough * average[1], metal * average[2]
        shade = sample(file_of(occlusion), uvs[occlusion.get("texCoord", 0)])[:, 0] if occlusion else np.ones(count)
        return color, float(np.clip(own.get("rough", rough), 0.06, 1)), float(own.get("metal", metal)), shade
    return at


def read(thing):
    """One corner after the other, three for a triangle, in the game's directions."""
    mesh = thing.data
    mesh.calc_loop_triangles()
    count = len(mesh.loop_triangles) * 3
    loops, corners = np.empty(count, np.int32), np.empty(len(mesh.loops), np.int32)
    mesh.loop_triangles.foreach_get("loops", loops)
    mesh.loops.foreach_get("vertex_index", corners)
    points, normals = np.empty(len(mesh.vertices) * 3, np.float32), np.empty(len(mesh.loops) * 3, np.float32)
    mesh.vertices.foreach_get("co", points)
    mesh.corner_normals.foreach_get("vector", normals)
    matrix = np.array(thing.matrix_world, np.float64)
    at = points.reshape(-1, 3)[corners[loops]] @ matrix[:3, :3].T + matrix[:3, 3]
    way = normals.reshape(-1, 3)[loops] @ np.linalg.inv(matrix[:3, :3])
    if np.linalg.det(matrix[:3, :3]) < 0:
        at, way, loops = (a.reshape(-1, 3, *a.shape[1:])[:, ::-1].reshape(a.shape) for a in (at, way, loops))
    uvs = []
    for layer in mesh.uv_layers:
        uv = np.empty(len(mesh.loops) * 2, np.float32)
        layer.uv.foreach_get("vector", uv)
        uvs.append(uv.reshape(-1, 2)[loops])
    if not uvs:
        uvs = [np.zeros((count, 2), np.float32)]
    uvs.append(uvs[-1])
    return at, way, uvs


def pieces(at):
    """Numbers the pieces that hang together, for each triangle."""
    _, spot = np.unique(at.round(5), axis=0, return_inverse=True)
    spot = spot.reshape(-1, 3)
    edges = np.concatenate([spot[:, [0, 1]], spot[:, [1, 2]]])
    label = np.arange(spot.max() + 1)
    while True:
        low = np.minimum(label[edges[:, 0]], label[edges[:, 1]])
        new = label.copy()
        np.minimum.at(new, edges[:, 0], low)
        np.minimum.at(new, edges[:, 1], low)
        new = new[new]
        if (new == label).all():
            return np.unique(label[spot[:, 0]], return_inverse=True)[1]
        label = new


def to_game(at, way):
    way = way @ CAR["axes"].T
    return (at - np.array(CAR["middle"])) @ CAR["axes"].T * CAR["scale"], way / np.maximum(1e-9, np.linalg.norm(way, axis=1, keepdims=True))


steer_axis = steer_at = None
if CAR["steering"]:
    steer_axis = turn("x", CAR["steering"]["tilt"]) @ np.array([0, 0, -1.0])  # towards the driver
    steer_at = np.array(CAR["steering"]["at"])


def places(thing, material, at):
    """Where each triangle belongs: body, cabin, steering, or turning or still in a front or rear wheel."""
    count = len(at) // 3
    place = np.full(count, "body", object)
    name = thing.name
    if material in CAR["cabin"] or any(name.startswith(key) for key in CAR.get("cabin things", [])):
        place[:] = "cabin"
    if WHICH == "bmw":
        base = name.split("_")[0]
        if base == "Steering Wheel":
            place[:] = "steering"
        for number, base_names in {"front": ("tire07", "Rim", "tire06", "brake disc", "Brake"), "rear": ("tire009", "Rim001", "tire008", "brake disc001", "Brake001")}.items():
            if base in base_names:
                place[:] = f"{'still' if base.startswith('Brake') else 'turn'}-{number}"
        if base.startswith(("tire", "Rim", "brake disc", "Brake")) and place[0] in ("body", "cabin"):
            place[:] = "gone"  # the wheels on the right are made from those on the left
        return place
    part = pieces(at)
    middles = at.reshape(-1, 3, 3).mean(1)
    low, high = np.full((part.max() + 1, 3), 1e9), np.full((part.max() + 1, 3), -1e9)
    np.minimum.at(low, part, at.reshape(-1, 3, 3).min(1))
    np.maximum.at(high, part, at.reshape(-1, 3, 3).max(1))
    middle = ((low + high) / 2)
    if material in CAR["turning"] + CAR["still"] + CAR["either"]:
        for end, hub in CAR["hubs"].items():
            for side in (1, -1):
                away = np.hypot(middle[:, 1] - hub[1], middle[:, 2] - hub[2])
                reach = np.maximum(high[:, 1] - hub[1], hub[1] - low[:, 1])
                inside = (away < 0.3) & (reach < CAR["radius"][end] + 0.01) & (middle[:, 0] * side > 0.55)
                turns = np.ones(len(away), bool) if material in CAR["turning"] else np.zeros(len(away), bool) if material in CAR["still"] else (away < 0.09) & (middle[:, 0] * side > hub[0] - 0.12)
                if material in ("black_metal", "chrom_int") :
                    inside &= reach < 0.27
                for kind, chosen in (("turn", inside & turns), ("still", inside & ~turns)):
                    place[chosen[part]] = f"{kind}-{end}" if side > 0 else "gone"
    if CAR["steering"] and (material in CAR["cabin"] or material in ("LOGO1", "bl_pl__GL_int_ext")):
        s = CAR["steering"]
        off = at.reshape(-1, 3, 3).reshape(-1, 3) - steer_at
        along = off @ steer_axis
        around = np.linalg.norm(off - along[:, None] * steer_axis, axis=1).reshape(-1, 3).max(1)
        far = np.zeros(part.max() + 1)
        np.maximum.at(far, part, around)
        center = (middle - steer_at) @ steer_axis
        # Between the hands and the dials there are the levers, which stay where they are
        place[((far < s["reach"]) & (center > s["from"]) & (center < s["to"]))[part]] = "steering"
    return place


things = [thing for thing in bpy.context.scene.objects if thing.type == "MESH"]
closed = None
if WHICH == "porsche":  # the left door stands open
    is_left = lambda thing: "door_2" in thing.name or "Ext_3" in thing.name
    closed = turn("z", 45)
    left = np.concatenate([read(thing)[0] @ closed.T for thing in things if is_left(thing) and "body" in thing.name])
    right = np.concatenate([read(thing)[0] for thing in things if thing.name.startswith("body__door_1")])
    shift = np.array([right[:, 0].min(), -right[:, 1].max(), right[:, 2].min()]) - left.min(0)

found = {}
for thing in things:
    material = thing.data.materials[0].name.split(".")[0]
    if WHICH == "porsche" and thing.name.startswith("body_circles") and material == "invisible_all":
        continue
    at, way, uvs = read(thing)
    if closed is not None and is_left(thing):
        at, way = at @ closed.T + shift, way @ closed.T
    if WHICH == "bmw" and thing.name.split("_")[0] in ("tire07", "Rim", "tire06", "brake disc", "Brake"):
        # The front wheels are turned to one side
        middle = np.array([1.0985, -2.1249, 0.4701])
        at, way = (at - middle) @ turn("z", 20).T + np.array([1.1154, -2.1435, 0.4701]), way @ turn("z", 20).T
    at, way = to_game(at, way)
    count = len(at)
    color, rough, metal, shade = look(material)(uvs, count)
    kind, uv = "trim", uvs[0]
    for key in ("paint", "glass", "lens", "tail", "lamp"):
        if material in CAR.get(key, []):
            kind = key
    if thing.name.startswith("headlights_flash"):
        kind = "lamp"
    for key, (names, _, _, number) in CAR["pictures"].items():
        if material in names:
            kind, uv = key if kind == "trim" else kind, uvs[number]
    place = np.repeat(places(thing, material, at), 3)
    for where in np.unique(place.astype(str)):
        if where == "gone":
            continue
        k = place == where
        found.setdefault((where, kind), []).append(np.concatenate([at[k], way[k], np.stack([uv[k][:, 0], 1 - uv[k][:, 1]], 1), color[k], shade[k][:, None], np.full((k.sum(), 1), rough), np.full((k.sum(), 1), metal)], 1).astype(np.float32))
parts = {key: np.concatenate(rows) for key, rows in found.items()}
if WHICH == "bmw":
    rim = np.concatenate([rows[:, :3] for (where, _), rows in parts.items() if where == "steering"])
    # The wheel is a flat ring: the direction in which it is thinnest is its axis
    ring = rim[np.abs(rim[:, 0] - np.median(rim[:, 0])) > 0.12]
    steer_at = (np.quantile(rim, 0.02, axis=0) + np.quantile(rim, 0.98, axis=0)) / 2
    steer_axis = np.linalg.svd(ring - ring.mean(0), full_matrices=False)[2][2]
    steer_axis *= -np.sign(steer_axis[2])


# ── how much of the sky each spot sees ────────────────────────────────────────

def measure(keys, blockers, has_ground):
    """Shade for each corner, from Cycles."""
    for thing in list(bpy.data.objects):
        bpy.data.objects.remove(thing)
    rows = np.concatenate([parts[key] for key in keys + blockers])
    count, own = len(rows), sum(len(parts[key]) for key in keys)
    mesh = bpy.data.meshes.new("all")
    mesh.vertices.add(count)
    mesh.loops.add(count)
    mesh.polygons.add(count // 3)
    mesh.vertices.foreach_set("co", rows[:, :3].ravel())
    mesh.loops.foreach_set("vertex_index", np.arange(count, dtype=np.int32))
    mesh.polygons.foreach_set("loop_start", np.arange(0, count, 3, dtype=np.int32))
    mesh.update()
    mesh.normals_split_custom_set(rows[:, 3:6])
    layer = mesh.color_attributes.new("shade", "FLOAT_COLOR", "POINT")
    mesh.color_attributes.active_color = layer
    mesh.materials.append(bpy.data.materials.new("plain"))
    thing = bpy.data.objects.new("all", mesh)
    scene = bpy.context.scene
    scene.collection.objects.link(thing)
    if has_ground:
        bpy.ops.mesh.primitive_plane_add(size=20, rotation=(-math.pi / 2, 0, 0))
    bpy.ops.object.select_all(action="DESELECT")
    thing.select_set(True)
    bpy.context.view_layer.objects.active = thing
    scene.render.engine = "CYCLES"
    chosen = bpy.context.preferences.addons["cycles"].preferences
    chosen.compute_device_type = "OPTIX"
    chosen.get_devices()
    for device in chosen.devices:
        device.use = device.type == "OPTIX"
    scene.cycles.device = "GPU"
    scene.cycles.samples = 48
    scene.world = scene.world or bpy.data.worlds.new("w")
    scene.world.light_settings.distance = 0.9
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    result = np.empty(count * 4, np.float32)
    layer.data.foreach_get("color", result)
    result = result.reshape(-1, 4)[:own, 0]
    # Neighbouring triangles share what they measured where they meet smoothly
    _, spot = np.unique(np.concatenate([rows[:own, :3].round(4), rows[:own, 3:6].round(1)], 1), axis=0, return_inverse=True)
    spot = spot.reshape(-1)
    total = np.bincount(spot, result) / np.bincount(spot)
    start = 0
    for key in keys:
        n = len(parts[key])
        parts[key][:, 11] *= total[spot[start:start + n]]
        start += n


clear = ("glass", "lens")
measure([key for key in parts if key[0] in ("body", "cabin", "steering") and key[1] not in clear], [], True)
for end in ("front", "rear"):
    measure([key for key in parts if key[0].endswith(end)], [], False)

# ── writing ───────────────────────────────────────────────────────────────────

listing, start = [], 0
with open(f"{TARGET}/{WHICH}.bin", "wb") as file:
    for (where, kind), rows in sorted(parts.items()):
        if where.startswith(("turn", "still")):
            rows[:, :3] -= np.array(CAR["hubs"][where.split("-")[1]], np.float32)
        elif where == "steering":
            rows[:, :3] -= steer_at.astype(np.float32)
        file.write(rows.tobytes())
        listing.append({"place": where, "kind": kind, "start": start, "corners": len(rows)})
        start += rows.size * 4
        print("PART", where, kind, len(rows) // 3, "shade", rows[:, 11].mean().round(2), rows[:, :3].min(0).round(2), rows[:, :3].max(0).round(2))
info = {"parts": listing, "hubs": CAR["hubs"], "radius": CAR["radius"], "steering": {"at": steer_at.tolist(), "axis": steer_axis.tolist()}, "pictures": {key: {"color": color, "slope": slope} for key, (_, color, slope, _) in CAR["pictures"].items()}}
json.dump(info, open(f"{TARGET}/{WHICH}.json", "w"), indent=1)
print("STEERING", info["steering"])
