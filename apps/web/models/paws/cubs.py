"""blender -b --factory-startup --python-exit-code 1 -P models/paws/cubs.py

Create editable, weighted lion and cheetah armatures and actions. Use the existing scan as
a topology and UV donor. Game units are metres, +Y up, +Z forward. Export the
evaluated Blender tracks in the compact format consumed by real/model.ts.
"""
import json
from math import pi, sin, cos
from pathlib import Path
import struct
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from bones import ORDER, PARENT
from body import Body, INDEX, LEGS, turn
from gait import GAITS, TRUNK, gait
import wild
import pelts

OUT = HERE.parents[1] / "public/models/paws"
ZUP = Matrix.Rotation(pi / 2, 3, 'X')
SRC = (OUT / "cat.glb").read_bytes()
END = 20 + struct.unpack_from("<I", SRC, 12)[0]
DONOR = json.loads(SRC[20:END])
BASE = DONOR["extras"]
REST = np.array([j["at"] for j in BASE["joints"]])
assert ORDER == [j["name"] for j in BASE["joints"]]


def read(idx):
    a = DONOR["accessors"][idx]
    view = DONOR["bufferViews"][a["bufferView"]]
    dtype = {5121: "u1", 5122: "<i2", 5123: "<u2", 5126: "<f4"}[a["componentType"]]
    return np.frombuffer(SRC, dtype, offset=END + 8 + view["byteOffset"],
                         count=view["byteLength"] // np.dtype(dtype).itemsize).reshape(a["count"], -1)


def ramp(x, lo, hi):
    v = np.clip((x-lo)/(hi-lo), 0, 1)
    return v*v*(3-2*v)


def sculpt(points, lion):
    # Lengthen the limbs below the shoulder and separate the mass of the
    # rib cage from the flank. Leave the contact surface of each foot intact.
    x, y, z = points.T
    legs = ramp(y, .048, .392)
    body = ramp(y,.14,.35)*(1-ramp(y,.56,.70))
    flank = np.exp(-((z+.085)/.105)**2)
    ribs = np.exp(-((z-.105)/.114)**2)
    rump = np.exp(-((z+.23)/.1)**2)
    tail = (1-ramp(z,-.34,-.26))*ramp(y,.49,.61)
    foot = 1-ramp(y,.052,.137)
    neck = ramp(y,.36,.561)*ramp(z,.121,.245)
    # A lion carries a deep pectoral sling and heavily muscled shoulders.
    # The cheetah has a narrow pelvis and a pronounced abdominal tuck.
    if lion:
        bulk = .028 + .158*ribs - .121*flank + .044*rump
        growth = .057
        tuck = .041*flank - .029*ribs
        length = 1.246
    else:
        bulk = -.29 + .061*ribs - .113*flank + .049*rump
        growth = .14
        tuck = .082*flank - .027*ribs
        length = 1.314
    dx = x*(bulk*body*(1-neck) + neck*(.038 if lion else -.287))
    centre = np.sign(x)*np.where(z>0,.08,.104)
    dx += (x-centre)*foot*(.31 if lion else -.043)
    dx -= x*(1-body)*(1-foot)*(1-neck)*(0 if lion else .158)
    # Taper the distal limbs and fill the lion's forearms.
    lower = ramp(y,.053,.127)*(1-ramp(y,.203,.313))
    if not lion:
        dx -= (x - centre*.89)*.24*lower
    else:
        dx += (x - centre)*.17*lower
    dy = legs*growth + tuck*body*(1-ramp(y,.32,.506))
    dy += (.019*ribs+.009*rump)*ramp(y,.42,.569)
    dy += tail*(y-.48)*(.41 if lion else .78)
    dz = z*(length-1)+neck*(.062 if lion else .081)
    if not lion:
        dz -= .235*lower*(z-np.where(z>0,.181,-.272))
    dz += tail*(z+.305)*(.21 if lion else .37)
    # The scan terminates inside the new cranium. Contract the former face,
    # ears and whiskers into a smooth neck cap with no exposed duplicate face.
    cap = ramp(z,.238,.335)*ramp(y,.402,.536)
    end = np.array([0., .658 if lion else .726, .406 if lion else .484])
    p = points + np.column_stack((dx,dy,dz))
    return p*(1-cap[:,None])+cap[:,None]*(end + (points-[0,.606,.269])*.21)


def anatomy(lion):
    at = sculpt(REST, lion)
    skull = at[INDEX["head"]] = [0, .658 if lion else .726, .406 if lion else .484]
    at[INDEX["jaw"]] = skull + np.array([0,-.055,.083])*(1 if lion else .78)
    for ear, s in (("earL",1),("earR",-1)):
        at[INDEX[ear]] = skull + np.array([s*.109,.058,.011])*(1 if lion else .83)
    # Align the scapula above each upper arm, not the centre of the rib cage.
    for side, sign in (("L", 1), ("R", -1)):
        at[INDEX["front"+side+"Shoulder"]] += [sign*(.012 if lion else .004), .009, -.014]
        at[INDEX["hind"+side+"Lower"]] += [0, .002, .009 if lion else .021]
        at[INDEX["hind"+side+"Paw"]] += [0, .005 if lion else .025, -.012]
    names, parents, bind = [], [], []
    inserts = {"spine2": "lumbar"}
    if not lion:
        inserts["chest"] = "thoracic"
    for i, n in enumerate(ORDER[:27]):
        p = names.index(ORDER[PARENT[i]]) if i else -1
        if n in inserts:
            names.append(inserts[n])
            parents.append(p)
            bind.append((at[i]+at[PARENT[i]])/2)
            p = len(names)-1
        names.append(n)
        parents.append(p)
        bind.append(at[i])
    # Resample the caudal chain along arc length.
    count = 9 if lion else 11
    arc = np.r_[0., np.cumsum(np.linalg.norm(np.diff(at[27:], axis=0), axis=1))]
    arc /= arc[-1]
    for i, t in enumerate(np.linspace(0, 1, count)):
        parents.append(len(names)-1 if i else 0)
        names.append("tail"+str(i))
        bind.append([np.interp(t, arc, coord) for coord in at[27:].T])
    bind = np.asarray(bind)
    verts = sculpt(read(0).astype(float), lion)
    weights = np.zeros((len(verts), len(names)))
    donor = np.zeros((len(verts), len(ORDER)))
    rows = np.arange(len(verts))[:, None]
    np.add.at(donor, (rows, read(3)), read(4)/255.)
    for i, n in enumerate(ORDER[:27]):
        weights[:, names.index(n)] = donor[:, i]
    # The original scan has a closed mouth. Bind its chin to the new
    # mandible, feathering the transition into the cheeks below the lip.
    x, y, z = read(0).T
    mandible = ramp(z, .325, .426)*(1-ramp(y, .531, .572))*(1-ramp(abs(x), .044, .084))
    chin = .82*weights[:, names.index("head")]*mandible
    weights[:, names.index("head")] -= chin
    weights[:, names.index("jaw")] += chin
    for child, joint in inserts.items():
        j = names.index(joint)
        band = np.maximum(0, 1-np.abs(verts[:, 2]-bind[j, 2])/.105)*.82
        for k in (j-1, j+1):
            share = weights[:, k]*band
            weights[:, j] += share
            weights[:, k] -= share
    # Project the skin onto the nearest segment of the new rest curve.
    amount = donor[:, 27:].sum(axis=1)
    mask = np.flatnonzero(amount > 0)
    line = bind[-count:]
    edges = np.diff(line, axis=0)
    delta = verts[mask, None, :] - line[:-1]
    along = np.clip((delta*edges).sum(2)/(edges*edges).sum(1), 0, 1)
    near = np.linalg.norm(delta-along[:, :, None]*edges, axis=2).argmin(1)
    t = near + along[np.arange(len(mask)), near]
    # Slim the tail across its cross-section, leaving a brush at the tip.
    centre = line[near] + (t-near)[:, None]*edges[near]
    tangent = edges[near]/np.linalg.norm(edges[near], axis=1)[:, None]
    radial = verts[mask]-centre
    radial -= tangent*(tangent*radial).sum(axis=1)[:, None]
    shrink = (.59 if lion else .49)*ramp(t, 0, 1.6)
    if lion:
        shrink *= 1-1.17*ramp(t, count-2.45, count-1)
    verts[mask] -= radial*(shrink*amount[mask])[:, None]
    falloff = np.maximum(0, 1.4-np.abs(t[:, None]-np.arange(count)))**2
    weights[mask, -count:] = falloff / falloff.sum(1)[:, None] * amount[mask, None]
    idx = np.argsort(-weights, axis=1)[:, :4]
    w = weights[rows, idx]
    w = np.rint(255*w/w.sum(1)[:, None]).astype(int)
    w[:, 0] += 255-w.sum(1)
    assert w.min() >= 0 and w.max() <= 255
    return at, names, parents, bind, verts, idx.astype("u1"), w.astype("u1")


def locomotion(kind):
    # Duration in Blender matches a complete cycle at the listed body speed.
    # Runtime advances phase by actual distance / stride, including on slopes.
    lion = kind == "lion"
    specs = [
        # gait, stride, stance (rear, front), ipsilateral delay, clearance, track
        ("amble", .54, (.70, .685), .257, (.033, .041), (.085, .075)),
        ("walk", .82, (.625, .61), .235, (.052, .061), (.074, .062)),
        ("trot", 1.08, (.455, .445), .525, (.076, .087), (.059, .051)),
        ("run", 1.99, (.245, .24), .565, (.145, .139), (.073, .057)),
    ] if lion else [
        ("amble", .64, (.65, .66), .22, (.038, .046), (.062, .045)),
        ("walk", .934, (.565, .565), .204, (.055, .064), (.052, .038)),
        ("trot", 1.26, (.395, .40), .512, (.086, .096), (.046, .036)),
        ("run", 2.61, (.171, .168), .557, (.167, .15), (.065, .039)),
    ]
    GAITS[kind], TRUNK[kind] = {}, {}
    for name, stride, down, delay, high, wide in specs:
        trunk = dict(TRUNK["cat"][name])
        lands = dict(hindL=0., hindR=.5, frontL=delay, frontR=(delay+.5)%1)
        if name == "run":
            # Rotatory gallop. The cheetah has two longer flights per cycle.
            lands.update(hindR=.116 if lion else .084, frontR=.446 if lion else .466)
            trunk.update(low=.055 if lion else .061, pitch=.092 if lion else .119,
                         fold=.246 if lion else .465, straight=.027 if lion else .071,
                         neck=-.51 if lion else -.665, bob=.016 if lion else .022)
        else:
            trunk["roll"] *= 1.3 if lion else .83
            trunk["sway"] *= 1.43 if lion else .9
            trunk["low"] += .008 if lion else .003
            trunk["neck"] += .075 if lion else -.038
            trunk["nod"] *= 1.6 if lion else .68
        GAITS[kind][name] = dict(frames=32, stride=stride, down=down, lands=lands, high=high, wide=wide)
        TRUNK[kind][name] = trunk


def performance(kind, action, at):
    if action in GAITS[kind]:
        return gait(kind, action, at)[0]
    # Retarget the project's gestures at the wrists and ankles. Re-solve the
    # limb triangles after moving the pelvis and shoulder fulcrums.
    lion = kind == "lion"
    original, target = Body(REST), Body(at)
    motion = BASE["moves"][action]
    keys = read(motion["turns"]).reshape(-1, BASE["stored"], 4)/32767.
    hips = read(motion["hips"])
    frames = {"rise": 9, "fall": 9, "swim": 28 if lion else 22, "paw": 104 if lion else 82,
              "stand": 120 if lion else 96, "nap": 52 if lion else 43}.get(action, len(keys))
    worlds, roots = [], []
    for f in range(frames):
        phase = f/frames
        u = phase*len(keys)
        a, b = int(u), (int(u)+1)%len(keys)
        alpha = u-a
        w = np.tile(np.eye(3), (len(ORDER), 1, 1))
        for j, q in enumerate(keys[a]):
            qa = Quaternion(q[[3, 0, 1, 2]]).normalized()
            qb = Quaternion(keys[b, j, [3, 0, 1, 2]]).normalized()
            m = np.asarray(qa.slerp(qb, alpha).to_matrix())
            w[j] = w[PARENT[j]] @ m if j else m
        shift = hips[a]*(1-alpha)+hips[b]*alpha
        old = original.places(w, REST[0]+shift)
        root = at[0] + shift*[1.1, at[0, 1]/REST[0, 1], 1.246 if lion else 1.314]
        beat = sin(2*pi*phase)
        flight = f/max(1, frames-1)
        if action in ("rise", "fall"):
            # Hind legs leave last. During descent the wrists unfold before
            # the hind feet, preparing the front pads to absorb the landing.
            gathering = flight if action == "rise" else 1-flight
            w[INDEX["chest"]] = turn([1, 0, 0], gathering*.075) @ w[INDEX["chest"]]
            w[INDEX["neck"]] = turn([1, 0, 0], -gathering*.055) @ w[INDEX["neck"]]
        if action == "stand":
            root += [beat*(.008 if lion else .004), 0, .005*cos(2*pi*phase)]
            w[INDEX["neck"]] = turn([1, 0, 0], .065 if lion else .147) @ w[INDEX["neck"]]
        if action == "swim":
            root += [.014*beat, .012*cos(4*pi*phase), 0]
            w[INDEX["chest"]] = turn([0, 1, 0], .075*beat) @ w[INDEX["chest"]]
        if action in ("rise", "fall", "crouch"):
            load = {"rise": .11, "fall": -.084, "crouch": .067}[action]
            w[1] = turn([1, 0, 0], -load*(.62 if lion else 1.22)) @ w[1]
            w[2] = turn([1, 0, 0], load) @ w[2]
        for leg in LEGS:
            front, side = leg.startswith("front"), 1 if leg.endswith("L") else -1
            paw = INDEX[leg+"Paw"]
            goal = old[paw] * [1.12 if lion else .92, 1., 1.246 if lion else 1.314]
            goal[1] += (old[paw, 1] - REST[paw, 1])*(.04 if lion else .14) + at[paw, 1]-REST[paw, 1]
            if action == "swim":
                stroke = side*(1 if front else -1)
                goal += [side*.022, .032*beat*stroke, .061*cos(2*pi*phase)*stroke]
            if action in ("rise", "fall"):
                goal[2] += (.023 if lion else .053)*(1 if front else -1)
                goal[1] += gathering*(.033 if front else .067)
                goal[2] += gathering*(-.04 if front else .08)
                if front:
                    w[paw] = turn([1, 0, 0], gathering*.36) @ w[paw]
            if action == "paw" and old[paw, 1] > .19:
                goal[2] += .028*(1+beat)
            bend = w[INDEX[leg+"Upper"]] @ np.array([.11*side, 0, -1 if front else 1])
            target.reach(w, root, leg, goal, bend)
        worlds.append(w)
        roots.append(root)
    return np.asarray(worlds), np.asarray(roots)


def rotations(kind, move, at, names, parents, bind):
    worlds, roots = performance(kind, move, at)
    start = names.index("tail0")
    for f, world in enumerate(worlds):
        q = {n: Matrix(w).to_quaternion() for n, w in zip(ORDER, world)}
        q["lumbar"] = q["spine1"].slerp(q["spine2"], .5)
        q["thoracic"] = q["spine2"].slerp(q["chest"], .5)
        phase = 2*pi*f/len(worlds)
        for i in range(start, len(names)):
            frac = (i-start)/(len(names)-start-1)
            pitch = -.83 + frac*(.97 if kind == "lion" else .88)
            yaw = .2*sin(phase-frac*3)*(.3+frac)
            if move in ("run", "rise", "fall"):
                pitch = -.04 + .14*sin(phase-frac*3)
            elif move == "swim":
                pitch = .055
            elif move in ("sit", "lie", "nap", "paw", "eat", "crouch", "stretch"):
                pitch = -.1 + .1*frac
                yaw += .45+1.65*frac
            k = min(i, len(names)-2)
            rest = Vector(bind[k+1]-bind[k])
            target = Vector((-sin(yaw)*cos(pitch), sin(pitch), -cos(yaw)*cos(pitch)))
            q[names[i]] = rest.rotation_difference(target)
        local = [q[names[p]].inverted() @ q[n] if p >= 0 else q[n] for n, p in zip(names, parents)]
        yield roots[f]-bind[0], local


def groom(rig, names, verts, joints, weights, skull):
    """Comb layered locks from the skin. Root weights keep the hair attached in every pose."""
    rng = np.random.default_rng(1478)
    faces = read(BASE["levels"][0]).reshape(-1, 3)
    faces = np.vstack((faces, skull["index"][:(124*160 + 53*84)*6].astype(np.int32).reshape(-1,3)+len(verts)))
    verts = np.vstack((verts,skull["position"]))
    joints = np.vstack((joints,skull["skinIndex"]))
    weights = np.vstack((weights,skull["skinWeight"]))
    triangles = verts[faces]
    assert np.max(np.linalg.norm(triangles[:,0]-triangles[:,1],axis=1)) < .25
    a, b, c = triangles.transpose(1, 0, 2)
    area = np.linalg.norm(np.cross(b-a, c-a), axis=1)
    x, y, z = triangles.mean(axis=1).T
    # Preserve the face, whiskers, and ear tips. Wrap the ruff beneath the lower jaw.
    front = .409 + .114*ramp(abs(x), .071, .141) + .163*ramp(y,.689,.775)
    front += .19*(1-ramp(y, .538, .598))
    density = ramp(z, -.07, .134) * (1-ramp(z, front-.044, front))
    density *= ramp(y, .341, .471)*(1-ramp(y, .803, .85))
    density *= 1 + 1.7*ramp(y,.683,.754)
    density *= 1 + 2.2*ramp(z,.36,.44)*(1-ramp(y,.51,.627))
    density *= 1 - .84*ramp(abs(x),.089,.139)*ramp(y,.697,.759)
    count = 8000
    pick = rng.choice(len(faces), count, p=area*density/(area*density).sum())
    bary = rng.dirichlet(np.ones(3), count)
    root = (triangles[pick]*bary[:, :, None]).sum(1)
    base = faces[pick, bary.argmax(1)]
    indices, skin = joints[base].copy(), weights[base].copy()
    for ear in ("earL", "earR"):
        indices[indices == names.index(ear)] = names.index("head")
    x, y, z = root.T
    nape = ramp(y, .525, .68)
    crown = ramp(y, .651, .744)
    cheek = ramp(abs(x), .045, .105)*ramp(z, .245, .355)
    throat = (1-ramp(y, .42, .565))*ramp(z, .184, .32)
    # Roots grow out of the skin, then curl under gravity and stream back.
    def norm(v):
        return v/np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1.e-8)
    normal = norm(np.column_stack((x*1.09, (y-.51-.085*ramp(z, .19, .33))*.93,
                                   .078*throat-.05*(1-ramp(z, .15, .26)))))
    length = (.161 + .009*throat + .01*cheek - .057*crown)*(.53 + .47*ramp(z, -.04, .17))
    length *= rng.uniform(.69, 1.125, count)
    length *= .18 + .82*ramp(y, .349, .541)
    length *= 1-.35*ramp(abs(x), .075, .14)*crown
    length *= 1-.64*ramp(z,.45,.559)*ramp(y,.594,.73)
    flow = norm(np.column_stack((x*.75, -.93+.61*crown, -.4-.38*nape+.47*throat)))
    axis = norm(np.cross(normal, rng.normal(size=root.shape)))
    stray = rng.normal(0, .093, root.shape)
    curl = rng.uniform(0, 6.28, count)
    # Coarse, overlapping underlayer stays in all three LODs.
    inner = np.arange(count)<2200
    length[inner] *= .8
    width = rng.uniform(.65, 1.4, count)*np.where(inner, .0062, .00191)
    shade = np.clip(.368 + .22*nape + .17*cheek + rng.normal(0, .164, count), 0, 1)
    shade *= np.where(inner, .74, 1.)
    pigment = np.array([.088, .034, .013]) + shade[:, None]**1.6*np.array([.461, .226, .082])
    points, normals, colors = [], [], []
    for t in (0., .33, .7, 1.):
        centre = root + normal*(length*(1.24*t-.57*t*t)-.009)[:, None]
        centre += (flow*(t*t*.76) + stray*t + axis*(.097*t*np.sin(8*t+curl))[:, None])*length[:, None]
        wide = norm(axis + flow*(.33*t))*(width*(1-.984*t**1.55))[:, None]
        for side in (-1, 1):
            points.append(centre+side*wide)
            normals.append(norm(normal + side*.21*axis + .3*t*flow))
            colors.append(pigment*(.44+.72*t)*(1+.12*side))
    pos = np.stack(points, 1).reshape(-1, 3).astype("<f4")
    rgb = np.stack(colors, 1).reshape(-1, 3)
    normal = np.stack(normals, 1).reshape(-1, 3)
    faces = (np.arange(count)[:, None, None]*8 + np.arange(3)[None, :, None]*2 +
             np.array([0, 1, 2, 2, 1, 3])).reshape(-1, 3).astype("<u2")
    mesh = bpy.data.meshes.new("Combed locks")
    mesh.from_pydata((pos @ np.asarray(ZUP).T).tolist(), [], faces.tolist())
    mesh.update()
    mesh.polygons.foreach_set("use_smooth", np.ones(len(faces), dtype=bool))
    mesh.normals_split_custom_set_from_vertices((normal @ np.asarray(ZUP).T).tolist())
    colour = mesh.color_attributes.new(name="Pigment", type='FLOAT_COLOR', domain='POINT')
    colour.data.foreach_set("color", np.column_stack((rgb, np.ones(len(pos)))).astype("f4").ravel())
    mane = bpy.data.objects.new("Lion mane", mesh)
    bpy.context.collection.objects.link(mane)
    mane.parent = rig
    mane.modifiers.new("Follow neck and shoulders", 'ARMATURE').object = rig
    groups = [mane.vertex_groups.new(name=n) for n in names]
    for i in range(count):
        for j, w in zip(indices[i], skin[i]):
            if w:
                groups[j].add(list(range(8*i, 8*i+8)), int(w)/255., 'REPLACE')
    mat = bpy.data.materials.new("Chestnut and ochre guard hair")
    mat.use_nodes = True
    tint = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "Pigment"
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = .82
    mat.node_tree.links.new(tint.outputs[0], bsdf.inputs["Base Color"])
    mesh.materials.append(mat)
    return (pos, np.rint(127*normal).astype("i1"), np.rint(255*rgb).clip(0,255).astype("u1"),
            indices.repeat(8, axis=0), skin.repeat(8, axis=0), faces.ravel())


def armature(kind, names, parents, bind, verts, idx, weights):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm = bpy.data.armatures.new(kind.title()+" anatomy")
    rig = bpy.data.objects.new("Male lion" if kind == "lion" else "Cheetah", arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for i, name in enumerate(names):
        bone = arm.edit_bones.new(name)
        bone.head = ZUP @ Vector(bind[i])
        nxt = next((j for j, p in enumerate(parents) if p == i), None)
        direction = bind[nxt]-bind[i] if nxt is not None else bind[i]-bind[parents[i]]
        if name in ("jaw", "head"):
            direction = [0, 0, .115]
        elif name.startswith("ear"):
            direction = [.018 if name.endswith("L") else -.018, .047, 0.]
        bone.tail = bone.head + ZUP @ Vector(direction)
        if i:
            bone.parent = arm.edit_bones[names[parents[i]]]
    bpy.ops.object.mode_set(mode='OBJECT')
    arm.display_type = 'OCTAHEDRAL'
    mesh = bpy.data.meshes.new(kind+" coat")
    mesh.from_pydata((verts @ np.asarray(ZUP).T).tolist(), [], read(BASE["levels"][0]).reshape(-1, 3).tolist())
    mesh.update()
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=bool))
    skin = bpy.data.objects.new(kind+" skin", mesh)
    bpy.context.collection.objects.link(skin)
    skin.parent = rig
    skin.modifiers.new("Weighted skin", 'ARMATURE').object = rig
    groups = [skin.vertex_groups.new(name=n) for n in names]
    for i in range(len(verts)):
        for j, w in zip(idx[i], weights[i]):
            if w:
                groups[j].add([i], int(w)/255., 'REPLACE')
    uv = read(2).astype("f4")/65535
    uv[:, 1] = 1-uv[:, 1]
    mesh.uv_layers.new().data.foreach_set("uv", uv[read(BASE["levels"][0]).ravel()].ravel())
    pelts.coat(kind,skin,verts,OUT)
    return rig


def bake(rig, kind, anatomy):
    at, names, parents, bind = anatomy[:4]
    scene = bpy.context.scene
    scene.render.fps = 24
    data = rig.animation_data_create()
    bones = [rig.pose.bones[n] for n in names]
    basis = [(ZUP.inverted() @ bone.bone.matrix_local.to_3x3()).to_quaternion() for bone in bones]
    out = {}
    for move in BASE["moves"]:
        action = bpy.data.actions.new(kind.title()+" | "+move)
        action.use_fake_user = True
        data.action = action
        prev = {}
        for frame, (offset, local) in enumerate(rotations(kind, move, at, names, parents, bind), 1):
            bones[0].location = basis[0].inverted() @ Vector(offset)
            bones[0].keyframe_insert(data_path="location", frame=frame)
            for i, (bone, q, axis) in enumerate(zip(bones, local, basis)):
                rot = axis.inverted() @ q @ axis
                if i in prev and prev[i].dot(rot) < 0:
                    rot.negate()
                prev[i] = rot
                bone.rotation_quaternion = rot
                bone.keyframe_insert(data_path="rotation_quaternion", frame=frame, group=bone.name)
        # Read back the keyed pose, not the source solver. The web rig has
        # translation-only bind matrices, so remove Blender bone roll here.
        track, hips = [], []
        for f in range(1, frame+1):
            scene.frame_set(f)
            hips.append(tuple(basis[0] @ bones[0].location))
            for bone, axis in zip(bones, basis):
                q = (axis @ bone.rotation_quaternion @ axis.inverted()).normalized()
                track.append([q.x, q.y, q.z, q.w])
        out[move] = (np.asarray(track), np.asarray(hips))
        print(kind, move, frame, flush=True)
    data.action = bpy.data.actions[kind.title()+" | run"]
    data.action_slot = data.action.slots[0]
    scene.frame_start, scene.frame_end = 1, len(out["run"][1])
    scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/(kind+".blend")), compress=True)
    return out


def export(kind, anatomy, actions, mane, skull):
    at, names, parents, bind, verts, idx, weights = anatomy
    lion = kind == "lion"
    meta = json.loads(SRC[20:END])
    meta["asset"]["generator"] = "Paw Island / Blender cubs"
    meta["nodes"][0]["name"] = kind
    extra = meta["extras"]
    extra["rig"] = kind
    extra["stored"] = len(bind)
    extra["joints"] = [dict(name=n, parent=p, at=v.tolist()) for n, p, v in zip(names, parents, bind)]
    pivot = bind[names.index("head")]
    extra["eyes"] = [(pivot+[s*(.056 if lion else .044), .028, .15 if lion else .119]).tolist() for s in (-1,1)]
    extra["nose"] = (pivot+[0,-.05 if lion else -.034,.258 if lion else .19]).tolist()
    extra["eyeSize"] = .015 if lion else .014
    fit = extra["fit"]
    fit["crown"] = (pivot+[0,.139 if lion else .117,.015]).tolist()
    fit["eye"] = (pivot+[0,.028,.166 if lion else .13]).tolist()
    fit["neck"] = sculpt(np.array([fit["neck"]]),lion)[0].tolist()
    for field in ("neckDepth", "neckSides", "neckOutline"):
        fit[field] = (np.asarray(fit[field])*(1.09 if lion else .79)).tolist()
    # Normal and fibre directions follow the local deformation gradient.
    points = read(0).astype(float)
    jac = np.stack([(sculpt(points+axis, lion)-sculpt(points-axis, lion))/.0002
                    for axis in np.eye(3)*.0001], axis=-1)
    def unit(v):
        return v/np.maximum(1.e-9, np.linalg.norm(v, axis=1, keepdims=True))
    def normal(v):
        return unit(np.linalg.solve(jac.transpose(0, 2, 1), v[..., None])[..., 0])
    normals = normal(read(1))
    hair = np.fromfile(OUT/"cat-fur.bin", dtype="i1").reshape(-1, 8)
    hair[:, :3] = np.rint(127*unit(np.einsum("vij,vj->vi", jac, hair[:, :3])))
    hair[:, 4:7] = np.rint(127*normal(hair[:, 4:7]))
    x, y, z = points.T
    if lion:
        ruff = ramp(z, .045, .18)*(1-ramp(z, .246, .365))*ramp(y, .26, .52)
        length = .77 + .92*ruff + 2.8*ramp(y, .858, .943)*(z < -.32)
    else:
        mantle = ramp(y, .47, .6)*ramp(z, -.33, -.15)*(1-ramp(z, .145, .305))
        length = .49 + .43*mantle
    length *= 1-.29*ramp(y, .55, .7)*(z < -.3)
    length *= 1-ramp(z,.225,.315)*ramp(y,.43,.505)
    hair[:, 3] = np.clip(np.rint(hair[:, 3]*length), -127, 127)
    hair.tofile(OUT/(kind+"-fur.bin"))
    # Copy the donor UVs, normal/roughness maps and three index sets only.
    first = min(m["turns"] for m in BASE["moves"].values())
    views = meta["bufferViews"]
    cut = meta["accessors"][first]["bufferView"]
    binary = bytearray(SRC[END+8:END+8+views[cut]["byteOffset"]])
    del views[cut:]
    del meta["accessors"][first:]
    for i, arr in [(0, verts.astype("<f4")), (1, normals.astype("<f4")), (3, idx), (4, weights)]:
        a = meta["accessors"][i]
        v = views[a["bufferView"]]
        assert arr.nbytes == v["byteLength"]
        binary[v["byteOffset"]:v["byteOffset"]+arr.nbytes] = arr.tobytes()
        if i == 0:
            a.update(min=arr.min(0).tolist(), max=arr.max(0).tolist())

    def add(values, **attrs):
        views.append(dict(buffer=0, byteLength=values.nbytes, byteOffset=len(binary)))
        binary.extend(values.tobytes())
        meta["accessors"].append(dict(bufferView=len(views)-1, count=len(values), **attrs))
        return len(meta["accessors"])-1

    extra["wildHead"] = {}
    for key, array in skull.items():
        pad = (-len(binary)) % 4
        binary.extend(bytes(pad))
        attrs = dict(componentType={"u1":5121,"u2":5123,"f4":5126}[array.dtype.str[1:]],
                     type="SCALAR" if key in ("index","distant") else "VEC"+str(array.shape[1]))
        if key in ("detail","skinWeight","color"):
            attrs["normalized"] = True
        if key=="position":
            attrs.update(min=array.min(0).tolist(),max=array.max(0).tolist())
        extra["wildHead"][key] = add(np.ascontiguousarray(array),**attrs)
    binary.extend(bytes((-len(binary)) % 4))
    if mane is not None:
        pos, normal, colour, bones, weight, faces = mane
        extra["mane"] = dict(
            position=add(pos, componentType=5126, type="VEC3", min=pos.min(0).tolist(), max=pos.max(0).tolist()),
            normal=add(normal, componentType=5120, type="VEC3", normalized=True),
            color=add(colour, componentType=5121, type="VEC3", normalized=True),
            skinIndex=add(bones.astype("u1"), componentType=5121, type="VEC4"),
            skinWeight=add(weight.astype("u1"), componentType=5121, type="VEC4", normalized=True),
            index=add(faces, componentType=5123, type="SCALAR"))

    for name, (track, hips) in actions.items():
        clip = dict(frames=len(hips),
                    turns=add(np.rint(track*32767).astype("<i2"), componentType=5122, type="VEC4", normalized=True),
                    hips=add(hips.astype("<f4"), componentType=5126, type="VEC3"))
        if name in GAITS[kind]:
            g = GAITS[kind][name]
            clip["stride"] = g["stride"]
            clip["steps"] = {leg: [t, g["down"][leg.startswith("front")]] for leg, t in g["lands"].items()}
        extra["moves"][name] = clip
    meta["buffers"][0]["byteLength"] = len(binary)
    desc = json.dumps(meta, separators=(",", ":"), allow_nan=False).encode()
    desc += b" "*(-len(desc)%4)
    header = struct.pack("<4sIII4s", b"glTF", 2, 28+len(desc)+len(binary), len(desc), b"JSON")
    (OUT/(kind+".glb")).write_bytes(header + desc + struct.pack("<II", len(binary), 0x004E4942) + binary)


if __name__ == "__main__":
    for kind in ("lion", "cheetah"):
        locomotion(kind)
        parts = anatomy(kind == "lion")
        rig = armature(kind, *parts[1:])
        skull = wild.head(kind=="lion",parts[1],parts[3])
        wild.install(rig, parts[1], skull, ZUP, OUT/"wild-faces.png")
        mane = groom(rig, parts[1], *parts[4:], skull) if kind == "lion" else None
        export(kind, parts, bake(rig, kind, parts), mane, skull)

