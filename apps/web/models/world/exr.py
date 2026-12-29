# blender -b --disable-autoexec -P exr.py -- in.exr out.npy width height
import bpy, sys, numpy as np
a=sys.argv[sys.argv.index("--")+1:]
for i in range(0,len(a),4):
    src,out,w,h=a[i],a[i+1],int(a[i+2]),int(a[i+3])
    im=bpy.data.images.load(src); im.colorspace_settings.name="Non-Color"
    W,H=im.size; p=np.empty(W*H*4,np.float32); im.pixels.foreach_get(p); p=p.reshape(H,W,4)[::-1,:,:3]
    p=p.reshape(h,H//h,w,W//w,3).mean((1,3)); np.save(out,p.astype(np.float32)); print("OK",src,W,H,p.max()); bpy.data.images.remove(im)
