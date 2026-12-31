"""blender -b --factory-startup --python-exit-code 1 -P models/spring.py
Metres, Z up. Match the collision dimensions in village.ts.
"""
from math import sin, cos, tau, pi
from pathlib import Path
from random import Random
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
rnd = Random(451)
verts, faces, tones = [], [], []
stone = (.44,.36,.26)
patina = (.076,.128,.111)

def lathe(profile, base=stone, n=80, start=0, span=tau, grooves=0):
    off = len(verts)
    closed = span == tau
    size = len(profile)
    for i in range(n + (not closed)):
        angle = start + i * span / n
        for row in profile:
            r, z = row[:2]
            r += (row[2] if len(row)>2 else 0) * cos(angle * grooves)
            verts.append((r*cos(angle), r*sin(angle), z))
    for i in range(n):
        for j in range(size-1):
            a = off+i*size+j
            b = off+((i+1)%n if closed else i+1)*size+j
            faces.append((a,b,b+1,a+1))
            shade = .99 + rnd.uniform(-.018,.018)
            if profile[j+1][0] > profile[j][0]+.016: shade *= .58
            tones.append(tuple(k*shade for k in base))
    if not closed:
        for i in [0,n]:
            ids = list(range(off+i*size, off+(i+1)*size))
            faces.append(ids if i else ids[::-1])
            tones.append(tuple(k*.58 for k in base))

# Radial voussoirs, recessed mortar, chamfered coping with a worn outer lip.
lathe([(2.46,-.06),(2.46,.55),(2.19,.55),(2.19,.0)],(.115,.095,.066))
for i in range(32):
    shade = rnd.uniform(.84,1.1)
    lathe([(2.19,-.04),(2.56,-.04),(2.56,.08),(2.55,.1),(2.51,.125),
           (2.51,.15),(2.48,.17),(2.48,.436),(2.5,.451),(2.5,.471),
           (2.54,.497),(2.57,.536),(2.57,.595),(2.545,.62),(2.168,.62),
           (2.14,.6),(2.14,.53),(2.17,.497),(2.17,.08)],
           tuple(k*shade for k in stone), 5, tau*i/32+.002, tau/32-.004)

lathe([(.5,.24),(.5,.41),(.47,.45),(.43,.46),(.43,.51),(.39,.535),
       (.34,.54),(.32,.59),(.30,.625,.016),(.25,1.05,.013),(.275,1.09),
       (.32,1.11),(.32,1.15),(.29,1.17),(.33,1.21),(.41,1.24),
       (.44,1.29),(.52,1.30,.018),(.82,1.39,.027),(.934,1.49,.018),
       (.975,1.5),(1,1.515),(1,1.54),(1.045,1.56),(1.045,1.602),
       (1.034,1.614),(.94,1.614),(.914,1.59),(.855,1.49),(.01,1.44)],
       n=144,grooves=24)
# Turned bronze finial, clustered scales of a pine cone.
lathe([(.25,1.5),(.25,1.68),(.226,1.706),(.15,1.72),(.122,1.79),
       (.195,1.84),(.207,1.88),(.15,1.91),(.14,2.13),(.008,2.33)],patina)
for j in range(8):
    t=j/8
    r=.16*(1-t**2)**.7
    for i in range(12):
        a=(i+j*.5)*tau/12
        offset=len(verts)
        for k in range(7):
            u=pi*k/6
            for b in range(8):
                v=tau*b/8
                x=r+.04*cos(u)+.046*sin(u)*cos(v)
                y=r*.3*sin(u)*sin(v)
                verts.append((x*cos(a)-y*sin(a),x*sin(a)+y*cos(a),1.93+.049*j+.064*cos(u)))
        for k in range(6):
            for b in range(8):
                p=offset+k*8+b
                q=offset+k*8+(b+1)%8
                faces.append((p,p+8,q+8,q))
                tones.append((.20,.155,.075) if k<2 else patina)
mesh=bpy.data.meshes.new('Carved limestone')
mesh.from_pydata(verts,[],faces)
mesh.update()
col=mesh.color_attributes.new(name='Color',type='BYTE_COLOR',domain='CORNER')
for poly, tone in zip(mesh.polygons,tones):
    for i in poly.loop_indices:
        col.data[i].color=(*tone,1)
obj=bpy.data.objects.new('Spring',mesh)
bpy.context.collection.objects.link(obj)
bpy.context.view_layer.objects.active=obj
obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(Path(__file__).resolve().parents[1]/'public/models/world/spring.glb'), export_vertex_color='ACTIVE')
