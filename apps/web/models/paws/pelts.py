"""Cycles albedo bake for the wild felids. All pattern dimensions are in bind space."""
import bpy
import numpy as np


def coat(kind, skin, verts, folder):
    lion = kind == "lion"
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    scene.render.bake.margin = 12
    scene.render.bake.use_selected_to_active = False
    mat = bpy.data.materials.new(kind+" pelt")
    mat.use_nodes = True
    skin.data.materials.append(mat)
    tree = mat.node_tree
    link = tree.links.new
    nodes = tree.nodes
    def node(name, x, y):
        n = nodes.new("ShaderNode"+name)
        n.location = (x,y)
        return n
    def attribute(name, values, row):
        attr = skin.data.attributes.new(name,"FLOAT","POINT")
        attr.data.foreach_set("value",np.asarray(values,dtype="f4"))
        read = node("Attribute",-1760,row)
        read.attribute_name=name
        return read.outputs["Fac"]
    def plug(src, target):
        if isinstance(src,bpy.types.NodeSocket):
            link(src,target)
        else:
            target.default_value=src
    def math(op,a,b,x,y):
        n=node("Math",x,y)
        n.operation=op
        plug(a,n.inputs[0])
        plug(b,n.inputs[1])
        return n.outputs[0]
    def mix(t,a,b,x,y):
        n=node("MixRGB",x,y)
        for i,src in enumerate((t,a,b)):
            plug(src,n.inputs[i])
        return n.outputs[0]
    def ramp(t,a,b):
        v=np.clip((t-a)/(b-a),0,1)
        return v*v*(3-2*v)
    x,y,z=verts.T
    bib = ramp(z,.242,.375)*ramp(y,.285,.438)*(1-ramp(y,.465,.634))*(1-ramp(abs(x),.033,.112))
    belly = (1-ramp(y,.34 if lion else .41,.424 if lion else .496))*ramp(y,.199,.278)
    belly *= 1-ramp(abs(x),.044,.128 if lion else .097)
    pale = attribute("Countershading",np.maximum(bib,belly),440)
    tail = ramp(y,.665,.752)*(1-ramp(z,-.418,-.336))
    if lion:
        marks = attribute("Tail brush",ramp(y,.981,1.081)*tail,-120)
        base = mix(pale,(.372,.194,.081,1),(.68,.50,.319,1),-910,430)
        pattern=mix(marks,base,(.037,.016,.008,1),-610,380)
    else:
        # Gradually merge the last spots into irregular dark rings.
        end = ramp(y,.91,.993)*tail
        ring = ramp(np.cos(y*55 + .37*np.sin(y*33) + x*9 + z*5),-.07,.16)
        ring = np.maximum(ring,ramp(y,1.245,1.28))
        bands = attribute("Terminal bands",ring*end,-310)
        expose = attribute("Spotted region",(1-end)*ramp(y,.038,.116),-90)
        pigment = mix(pale,(.465,.268,.106,1),(.662,.549,.365,1),-915,560)
        geom=node("NewGeometry",-2140,1120).outputs["Position"]
        jitter=node("TexNoise",-1880,1200)
        link(geom,jitter.inputs["Vector"])
        jitter.inputs["Scale"].default_value=78
        jitter.inputs["Detail"].default_value=3
        warp=node("VectorMath",-1610,1170)
        warp.operation="SCALE"
        link(jitter.outputs["Color"],warp.inputs[0])
        warp.inputs["Scale"].default_value=.008
        point=node("VectorMath",-1370,1180)
        point.operation="ADD"
        link(geom,point.inputs[0])
        link(warp.outputs[0],point.inputs[1])
        spots=node("TexVoronoi",-1120,1170)
        spots.inputs["Scale"].default_value=28.9
        link(point.outputs[0],spots.inputs["Vector"])
        radius=math("MULTIPLY",spots.outputs["Color"],.123,-920,1060)
        radius=math("ADD",radius,.31,-737,1060)
        edge=math("SUBTRACT",radius,spots.outputs["Distance"],-548,1080)
        dots=math("MULTIPLY_ADD",edge,17.,-349,1060)
        dots.node.inputs[2].default_value=.46
        dots.node.use_clamp=True
        dots=math("MULTIPLY",dots,expose,-131,1050)
        mask=math("ADD",dots,bands,64,1040)
        # Keep the underside cream and the feet ochre.
        mask=math("MULTIPLY",mask,math("SUBTRACT",1.,pale,-385,680),244,1040)
        pattern=mix(mask,pigment,(.009,.005,.003,1),439,595)
    # Variations in pigment and fine undercoat, with no baked-in lighting.
    point=node("NewGeometry",-1600,-550)
    for i,(size,amount) in enumerate(((9,.53),(290,1.38))):
        noise=node("TexNoise",-1330+i*785,-575)
        link(point.outputs["Position"],noise.inputs["Vector"])
        noise.inputs["Scale"].default_value=size
        noise.inputs["Detail"].default_value=3
        gain=math("MULTIPLY_ADD",noise.outputs[0],amount,-1110+i*785,-570)
        gain.node.inputs[2].default_value=1-.5*amount
        m=node("MixRGB",698+i*246,425)
        m.blend_type='MULTIPLY'
        m.inputs[0].default_value=1
        link(pattern,m.inputs[1])
        link(gain,m.inputs[2])
        pattern=m.outputs[0]
    out=nodes.get("Material Output")
    emit=node("Emission",1180,431)
    link(pattern,emit.inputs[0])
    link(emit.outputs[0],out.inputs[0])
    tex=node("TexImage",704,40)
    image=bpy.data.images.new(kind+" albedo",2048,2048,alpha=False)
    tex.image=image
    nodes.active=tex
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active=skin
    skin.select_set(True)
    bpy.ops.object.bake(type="EMIT")
    image.file_format="WEBP"
    image.filepath_raw=str(folder/(kind+"-wild.webp"))
    image.save()
    small=image.copy()
    small.scale(1024,1024)
    small.file_format="WEBP"
    small.filepath_raw=str(folder/(kind+"-wild-small.webp"))
    small.save()
    bpy.data.images.remove(small)
    image.pack()
    bsdf=nodes.get("Principled BSDF")
    bsdf.location=(1034,20)
    bsdf.inputs["Roughness"].default_value=.79
    link(tex.outputs[0],bsdf.inputs["Base Color"])
    out.location=(1470,109)
    link(bsdf.outputs[0],out.inputs[0])
    skin.select_set(False)

