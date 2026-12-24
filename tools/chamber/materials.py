# Packed, tileable pigment fields. UVs follow the longest grain of each board.
import numpy as np
Y,X=np.mgrid[0:1024,0:1024]/1024.
rnd=np.random.default_rng(741)
def wave(f):return np.sin(2*pi*f)
def noise():return rnd.standard_normal(X.shape)
z=Y+.014*wave(2*X+wave(Y)*.3)+.004*wave(5*X-2*Y)
burl=1+.10*wave(37*z+.55*wave(z*13+X))+.053*wave(143*z+.8*wave(2*X))+.043*noise()+.09*wave(6*z+wave(X))
loom=1+.052*wave(302*X)+.051*wave(338*Y)+.061*noise()+.019*wave(X*8+wave(Y))
plaster_grain=1+.026*noise()+.021*wave(2*X+.5*wave(4*Y)+.1*wave(5*X-3*Y))
def pigment(name,arr):
    image=bpy.data.images.new(name,width=1024,height=1024)
    rgba=np.ones((1024,1024,4),dtype=np.float32)
    rgba[:,:,:3]=np.clip(.904*arr[:,:,None],.12,1)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    return image
for kinds,image in [(('Parquet','Burr','Rosewood','Spruce','Walnut','Moulding','Stiles','Umber'),pigment('Walnut fibre',burl)),
                    (('Gauze','Linen','Oatmeal','Sage','Buckram','Grosgrain','Binding'),pigment('Flax',loom)),
                    (('Limewash','Stucco'),pigment('Lime plaster',plaster_grain))]:
    for mat in bpy.data.materials:
        if not mat.name.startswith(kinds):continue
        tex=mat.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image=image
        tex.location=(-750,340)
        tint=mat.node_tree.nodes.new('ShaderNodeMix')
        tint.location=(-380,360)
        tint.data_type='RGBA'
        tint.blend_type='MULTIPLY'
        tint.inputs[0].default_value=1.
        tint.inputs[7].default_value=mat.diffuse_color
        mat.node_tree.links.new(tex.outputs['Color'],tint.inputs[6])
        mat.node_tree.links.new(tint.outputs[2],mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    for obj in bpy.context.scene.objects:
        if obj.type!='MESH' or not obj.data.materials[0].name.startswith(kinds):continue
        geo=obj.data
        if geo.uv_layers:continue
        tex=geo.uv_layers.new()
        for face in geo.polygons:
            a,b,c=map(abs,face.normal)
            for j in face.loop_indices:
                x,y,h=geo.vertices[geo.loops[j].vertex_index].co
                uv=(x,y*3) if c>max(a,b) else ((y,h*2) if a>b else (x,h*2))
                tex.data[j].uv=uv
# The interior surfaces of cloth, leaves and the canopy are visible from the window.
for mat in bpy.data.materials:
    if mat.name.startswith(('Gauze','Linen','Olive','Oatmeal','Canopy','Grosgrain')):mat.use_backface_culling=False
