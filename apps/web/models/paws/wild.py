"""Skinned wild-felid heads for the island, in the game's Y-up bind space.

The horizontal skull sections define width, occiput, cheek and muzzle depth.
The face atlas supplies pigment. The profile, brow, orbit, rhinarium, jaw,
ear cups and whiskers are geometry, including in the editable Blender file.
"""
from math import pi
import bpy
import numpy as np


def ramp(x, lo, hi):
    t = np.clip((x-lo)/(hi-lo), 0, 1)
    return t*t*(3-2*t)


def norm(v):
    return v / np.maximum(1.e-10, np.linalg.norm(v, axis=-1, keepdims=True))


def section(keys, y):
    # Cubic Hermite interpolation, with horizontal tangents at extrema.
    values = np.asarray(keys, float)
    t, v = values[:, 0], values[:, 1:]
    slope = np.diff(v, axis=0)/np.diff(t)[:, None]
    deriv = np.zeros_like(v)
    deriv[1:-1] = np.where(slope[1:]*slope[:-1] > 0, (slope[1:]+slope[:-1])*.5, 0)
    i = np.clip(np.searchsorted(t, y)-1, 0, len(t)-2)
    d = (t[i+1]-t[i])[:, None]
    u = (y-t[i])[:, None]/d
    return (v[i]+(v[i+1]-v[i])*u*u*(3-2*u)
            + d*u*(1-u)*((1-u)*deriv[i]-u*deriv[i+1])).T


# Atlas row, half breadth, posterior extent, facial plane and central projection in mm.
LION = [
    (-158, 1, 4, 6, 6), (-128, 70, -59, 74, 79),
    (-50, 116, -92, 119, 127), (78, 147, -111, 145, 153),
    (185, 149, -118, 159, 171), (245, 149, -116, 156, 174),
    (330, 154, -106, 150, 186), (415, 146, -85, 137, 219),
    (490, 132, -62, 128, 250), (550, 119, -45, 131, 245),
    (612, 108, -12, 144, 234), (680, 94, 25, 153, 220),
    (740, 79, 61, 157, 213), (805, 62, 100, 155, 202),
    (865, 43, 134, 161, 188), (892, 1, 161, 162, 162)]
CHEETAH = [
    (-180, 1, 0, 1, 1), (-134, 60, -51, 69, 74),
    (-40, 90, -76, 99, 105), (80, 108, -91, 121, 127),
    (190, 111, -96, 127, 135), (250, 111, -94, 125, 136),
    (350, 110, -81, 120, 143), (422, 103, -72, 109, 158),
    (505, 93, -56, 104, 183), (567, 85, -31, 104, 179),
    (634, 74, -10, 110, 169), (691, 64, 14, 109, 159),
    (750, 51, 39, 113, 153), (813, 34, 79, 114, 139),
    (858, 1, 111, 112, 112)]


def head(lion, names, bind):
    rng = np.random.default_rng(812 if lion else 352)
    h = names.index("head")
    pivot = bind[h]
    keys = LION if lion else CHEETAH
    sx, sy = (.000337, .000304) if lion else (.00024, .000225)
    cy = 340 if lion else 371
    cols, rows = 160, 125
    line = np.linspace(keys[0][0], keys[-1][0], rows)
    a = np.arange(cols)*2*pi/cols
    width, back, cheek, front = section(keys, line)[:, :, None]/1000
    x = width*np.sin(a)
    y = np.broadcast_to(line[:, None], x.shape)
    az = np.broadcast_to(np.cos(a), x.shape)
    u = np.abs(x)/sx
    # A wide bridge on the lion tapers into paired whisker pads.
    bridge = 123 if lion else 109
    span = bridge + (90 if lion else 81)*ramp(y, 330, 601) - 51*ramp(y, 690, 855)
    depth = np.exp(-(u/span)**2.65)
    centre = back*.37 + cheek*.63
    z = centre + (np.where(az >= 0, cheek, back)-centre)*np.abs(az)
    z += (front-cheek)*depth*ramp(az, .03, .62)
    # Bring the sides of the pads forward so the nose does not end in a point.
    z += (.024 if lion else .016)*ramp(y,329,525)*(1-ramp(y,700,841))*ramp(u,69,185)*ramp(az,.1,.66)
    def blob(cx, row, w, height):
        return np.exp(-((u-cx)/w)**2-((y-row)/height)**2)
    ex, ey = (184, 241) if lion else (193, 251)
    orbit = blob(ex, ey, 86, 70)
    relief = .007*blob(ex, ey-68, 103, 57) - .009*orbit + .006*blob(ex, ey, 46, 41)
    relief += .008*blob(249, 332, 101, 92) + .009*blob(51, 357, 92, 127)
    relief += .009*blob(0, 503, 125, 66) - .007*blob(90, 519, 36, 26)
    relief += .013*blob(119, 605, 102, 74) - .008*blob(0, 628, 19, 79)
    lip = 680 + (63 if lion else 35)*ramp(u, 0, 175)
    relief -= .013*blob(78, lip, 157, 14)
    relief += .011*blob(0, 762, 160, 69)
    z += relief*ramp(az, .3, .82)*(.94 if lion else .72)
    # Keep the mask aligned to the curved upper lip and the two orbital rims.
    uvx = (466 if lion else 1334) + x/sx
    uvy = y + (.025 if lion else .012)*x/sx
    uvy += 79*(1-ramp(y,-70,140))
    low, high = (9, 879) if lion else (895, 1766)
    uv = np.stack((np.clip(uvx, low, high)/1774, np.clip(uvy, 6, 881)/887), axis=-1)
    cover = ramp(az, .08, .53)*ramp(y, -73, 19)*(1-ramp(y, 814 if lion else 756, 872 if lion else 820))
    cover *= 1-ramp(u, 287 if lion else 331, 402 if lion else 422)
    eye = blob(ex, ey, 54 if lion else 64, 41 if lion else 48)*cover
    nose = blob(0, 520, 121, 63)*cover
    pigment = np.broadcast_to([.373, .188, .073] if lion else [.46, .287, .128], (*x.shape,3)).copy()
    pigment *= (1 + rng.normal(0, .052, x.shape))[..., None]
    pale = ramp(y, 530, 784)*ramp(az, -.51, .25)
    pigment += pale[..., None]*[.32, .32, .31]
    if lion:
        # Blend the fine temple coat into the guard hairs of the mane.
        pigment *= (1-.51*ramp(y,-21,65)*(1-ramp(az,-.1,.75)))[...,None]
    if not lion:
        # Scatter spots in 3D so they continue round the sides of the skull.
        # Use actual points on the curved surface so spots extend over the crown.
        p = np.stack((x,(cy-y)*sy,z),axis=-1)
        field = p[(cover<.98) & (y<605)]
        centres = []
        for q in field[rng.integers(len(field),size=1600)]:
            if centres and np.min(np.linalg.norm(np.array(centres)-q,axis=1))<.015:
                continue
            centres.append(q)
            radius = rng.uniform(.0035,.0085)
            d = np.linalg.norm(p-q,axis=-1)
            pigment *= (1-.968*(1-ramp(d, radius*.48, radius*1.24)))[...,None]
    data = np.stack((cover, eye, nose, np.zeros_like(y)), axis=-1)
    pos = np.stack((x, (cy-y)*sy, z), axis=-1) + pivot
    jaw = ramp(y, lip-26, lip+64)*ramp(az, -.08, .54)
    # Rows run from crown to chin. Wind the strip outward.
    def grid(m, n):
        i = np.arange((m-1)*n)
        j = i//n*n+(i+1)%n
        return np.stack((i,i+n,j,j,i+n,j+n),axis=-1).reshape(-1,3)
    faces = grid(rows,cols)
    pos = pos.reshape(-1,3)
    uv, pigment, data = uv.reshape(-1,2), pigment.reshape(-1,3), data.reshape(-1,4)
    bones = np.tile([h,names.index("jaw"),0,0],(len(pos),1))
    weights = np.zeros_like(bones)
    weights[:,1] = np.rint(jaw.ravel()*191)
    weights[:,0] = 255-weights[:,1]
    def attach(p, f, colour, bone, kind=0):
        nonlocal pos, faces, uv, pigment, data, bones, weights
        p = p.reshape(-1,3)
        faces = np.vstack((faces, f+len(pos)))
        pos = np.vstack((pos,p+pivot))
        uv = np.vstack((uv,np.zeros((len(p),2))))
        data = np.vstack((data,np.tile([0,0,0,kind],(len(p),1))))
        pigment = np.vstack((pigment,np.broadcast_to(colour,(len(p),3))))
        bones = np.vstack((bones,np.tile([bone,0,0,0],(len(p),1))))
        weights = np.vstack((weights,np.tile([255,0,0,0],(len(p),1))))

    # A flexible nape bridges the shoulders to the base of the skull. Blend
    # the top ring to the head so turning and lowering it never opens a gap.
    neck = names.index("neck")
    base = bind[neck]-pivot
    toward = norm(-base)
    up = norm(np.cross(toward,[1,0,0]))
    t = np.linspace(-.42,1.16,54)[:,None,None]
    ang = np.arange(84)[None,:,None]*2*pi/84.
    radius = (.132 if lion else .093)*(1.09-.11*t)*(1-.32*ramp(t,.87,1.16))
    tube = base*(1-t) + radius*(np.sin(ang)*[1,0,0]+np.cos(ang)*up*1.08)
    pigment_neck = np.broadcast_to([.12,.058,.024] if lion else [.464,.279,.114],tube.shape).copy()
    pigment_neck += ramp(-np.cos(ang),.62,.89)*([.024,.01,.005] if lion else [.27,.32,.34])
    pigment_neck *= rng.uniform(.91,1.08,(*tube.shape[:2],1))
    if not lion:
        for q in tube[rng.integers(0,54,186),rng.integers(0,84,186)]:
            d = np.linalg.norm(tube-q,axis=-1)
            pigment_neck *= (1-.975*(1-ramp(d,.006,.012)))[...,None]
    begin = len(pos)
    attach(tube,grid(54,84),pigment_neck.reshape(-1,3),neck)
    bones[begin:,1] = h
    weights[begin:,1] = np.repeat(np.rint(255*ramp(t,.42,1.095)),84)
    weights[begin:,0] = 255-weights[begin:,1]
    for side, name in ((1,"earL"),(-1,"earR")):
        # Rounded pinnae with recessed inner shell, pale folded helix and dark backs.
        ang = np.arange(40)*2*pi/40
        t = np.linspace(0,pi,22)[:,None]
        r = np.sin(t)
        shift = r*np.cos(ang)
        lift = r*np.sin(ang)
        scale = 1 if lion else .76
        ear = np.stack((side*(.118+.049*shift+.009*lift),
                        .098+.046*lift,
                        .043-.02*shift+.024*np.cos(t)-.027*np.exp(-(t/.99)**4)+0*shift),axis=-1)*scale
        inner = ramp(t, .03, 1.29)
        colour = np.broadcast_to([.033,.017,.011]+inner[...,None]*[.255,.142,.062],ear.shape).copy()
        colour += np.exp(-((t-1.32)/.15)**2)[...,None]*[.29,.25,.185]
        colour *= 1-.92*ramp(t,1.44,1.8)[...,None]
        colour += .32*np.exp(-((t-2.75)/.38)**2)[...,None]
        colour *= rng.uniform(.78,1.14,(*ear.shape[:2],1))
        f = grid(22,40)
        attach(ear, f[:,::-1] if side<0 else f, colour.reshape(-1,3), names.index(name))
    # Tapered whiskers anchored to the surface of each vibrissa pad.
    count = 24 if lion else 17
    strand = np.linspace(0,1,7)[None,:,None]
    for side in (-1,1):
        start = np.zeros((count,3))
        for i in range(count):
            row = np.abs(line-rng.uniform(535,652)).argmin()
            col = np.abs(x[row]-side*sx*rng.uniform(96,183))
            k = np.argmin(col + (az[row]<0))
            start[i] = pos[row*cols+k]-pivot
        way = rng.uniform([.068,-.028,.024],[.112,.022,.059],(count,3))
        way[:,0] *= side
        bow = rng.uniform([-.009,-.053,-.026],[.009,-.016,-.005],(count,3))
        path = start[:,None,:] + (strand*way[:,None,:] + strand**2*bow[:,None,:])*(1 if lion else .74)
        phi = np.arange(3)*2*pi/3
        cross = np.stack((np.zeros(3),np.sin(phi),np.cos(phi)),axis=-1)
        hairs = path[:,:,None,:]+cross*(.000438-.00037*strand[:,:,:,None])
        index = grid(7,3)[None,:,:]+21*np.arange(count)[:,None,None]
        colour = np.repeat(rng.uniform(.34,.83,(count,1))*[1,.92,.76],21,axis=0)
        attach(hairs,index.reshape(-1,3),colour,h,1)
    normals = np.zeros_like(pos)
    a,b,c = pos[faces].transpose(1,0,2)
    cross = np.cross(b-a,c-a)
    for k in range(3):
        np.add.at(normals,faces[:,k],cross)
    # Scatter fine guard hairs in the direction the coat lies. Keep the atlas
    # coordinates and the underlying joint weights on each tapered triangle.
    surface = norm(normals)
    eligible = faces[:(124*160 + 53*84 + 2*21*40)*2]
    a,b,c = pos[eligible].transpose(1,0,2)
    area = np.linalg.norm(np.cross(b-a,c-a),axis=1)
    mask = data[eligible,0].mean(axis=1)
    density = area*(.94-.91*mask)*(1-ramp(data[eligible,1:3].max(axis=(1,2)),.01,.26))
    strands = 4600
    tri = eligible[rng.choice(len(eligible),strands,p=density/density.sum())]
    bary = rng.dirichlet(np.ones(3),strands)
    def interpolate(values):
        return (values[tri]*bary[:,:,None]).sum(1)
    n = norm(interpolate(surface))
    root = interpolate(pos)-n*.0006
    direction = norm(n*.56+[0,-.46,-.79]+rng.normal(0,.18,n.shape))
    width = norm(np.cross(direction,n+rng.normal(0,.21,n.shape)))*rng.uniform(.00045,.00135,(strands,1))
    length = rng.uniform(.005,.016,(strands,1))*(1 if lion else .71)
    tips = root+direction*length+n*.0019
    hair = np.stack((root-width,root+width,tips),axis=1)
    f = np.arange(strands*3).reshape(-1,3)+len(pos)
    faces = np.vstack((faces,f,f[:,::-1]))
    pos = np.vstack((pos,hair.reshape(-1,3)))
    normals = np.vstack((normals,n.repeat(3,axis=0)))
    uv = np.vstack((uv,interpolate(uv).repeat(3,axis=0)))
    data = np.vstack((data,interpolate(data).repeat(3,axis=0)))
    shade = interpolate(pigment)*rng.uniform(.63,1.16,(strands,1))
    pigment = np.vstack((pigment,shade.repeat(3,axis=0)))
    nearest = tri[np.arange(strands),bary.argmax(axis=1)]
    bones = np.vstack((bones,bones[nearest].repeat(3,axis=0)))
    weights = np.vstack((weights,weights[nearest].repeat(3,axis=0)))
    # Use every other ring and every fourth sector in the distance.
    def reduced(m,n,stride,offset):
        ids = np.arange(m*n).reshape(m,n)[::2,::stride] + offset
        if m%2 == 0:
            ids = np.vstack((ids,np.arange((m-1)*n,m*n,stride)+offset))
        return ids.ravel()[grid(*ids.shape)]
    near_ear = rows*cols+54*84
    distant = np.vstack((reduced(rows,cols,4,0),reduced(54,84,2,rows*cols),
                         reduced(22,40,2,near_ear),reduced(22,40,2,near_ear+880)[:,::-1]))
    assert len(pos)<65536 and np.all(np.isfinite(pos))
    return dict(distant=distant.ravel().astype("<u2"),position=pos.astype("<f4"),normal=norm(normals).astype("<f4"),uv=uv.astype("<f4"),
                color=np.rint(pigment.clip(0,1)*255).astype("u1"),
                detail=np.rint(data.clip(0,1)*255).astype("u1"),skinIndex=bones.astype("u1"),
                skinWeight=weights.astype("u1"),index=faces.ravel().astype("<u2"))


def install(rig, names, attributes, zup, texture):
    mesh = bpy.data.meshes.new("Skull, muzzle, pinnae and vibrissae")
    triangles = attributes["index"].reshape(-1,3)
    mesh.from_pydata((attributes["position"] @ np.asarray(zup).T).tolist(), [], triangles.tolist())
    mesh.update()
    mesh.polygons.foreach_set("use_smooth", np.ones(len(triangles), dtype=bool))
    mesh.normals_split_custom_set_from_vertices((attributes["normal"] @ np.asarray(zup).T).tolist())
    obj = bpy.data.objects.new("Wild head",mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = rig
    obj.modifiers.new("Follow head, mandible and ears",'ARMATURE').object = rig
    for i,n in enumerate(names):
        group = obj.vertex_groups.new(name=n)
        for ch in range(2):
            mask = (attributes["skinIndex"][:,ch]==i)
            for w in np.unique(attributes["skinWeight"][mask,ch]):
                if w:
                    group.add(np.flatnonzero(mask & (attributes["skinWeight"][:,ch]==w)).tolist(),int(w)/255.,'REPLACE')
    uv = attributes["uv"].copy()
    uv[:,1] = 1-uv[:,1]
    mesh.uv_layers.new().data.foreach_set("uv",uv[attributes["index"]].ravel())
    pigment = mesh.color_attributes.new(name="Face tint", type="FLOAT_COLOR",domain="POINT")
    rgba = np.column_stack((attributes["color"],attributes["detail"][:,0])).astype("f4")/255.
    pigment.data.foreach_set("color",rgba.ravel())
    mat = bpy.data.materials.new("Wild facial coat")
    mat.use_nodes = True
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(texture))
    tex.image.pack()
    tint = nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "Face tint"
    mix = nodes.new("ShaderNodeMixRGB")
    link(tint.outputs["Alpha"],mix.inputs[0])
    link(tint.outputs[0],mix.inputs[1])
    link(tex.outputs[0],mix.inputs[2])
    bsdf = nodes.get("Principled BSDF")
    link(mix.outputs[0],bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value=.73
    mesh.materials.append(mat)

