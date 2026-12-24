"""Blender -b --factory-startup -P tools/chamber/make.py. Dimensions in metres."""
import bpy
from math import sin, cos, pi, atan2, hypot
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
root = Path(__file__).resolve().parents[2]
def finish(name, rgb, gloss, metal=0):
    material=bpy.data.materials.new(name)
    material.diffuse_color=(*rgb,1)
    material.roughness=gloss
    material.metallic=metal
    material.use_nodes=True
    shader=material.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*rgb,1)
    shader.inputs['Metallic'].default_value=metal
    shader.inputs['Roughness'].default_value=gloss
    return material
black=finish('FrenchPolish',(.009,.006,.006),.17,.12)
nut=finish('Burr',(.136,.038,.012),.34)
dark=finish('Umber',(.036,.011,.005),.26)
brass=finish('Brushed',(.374,.247,.129),.34,.78)
trim=finish('Patina',(.21,.096,.029),.34,.74)
pearl=finish('Opal',(.96,.79,.55),.38)
paper=finish('Ivory',(.81,.68,.48),.75)
crimson=finish('Laque',(.23,.01,.004),.27)
def node(name,xyz,parent=None):
    obj=bpy.data.objects.new(name,None)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent=parent
    x,y,z=xyz
    obj.location=(x,-z,y)
    return obj
def mesh(group,m,v,f,bevel=0,smooth=False):
    data=bpy.data.meshes.new(m.name)
    data.from_pydata([(x,-z,y) for x,y,z in v],[],f)
    data.update()
    ob=bpy.data.objects.new(m.name,data)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent=group
    ob.data.materials.append(m)
    if smooth:
        for p in data.polygons: p.use_smooth=True
    if bevel:
        b=ob.modifiers.new('Roundover','BEVEL')
        b.width,b.segments,b.harden_normals=bevel,(1 if bevel<=.0015 else 3),True
        ob.modifiers.new('Normals','WEIGHTED_NORMAL')
    return ob
def block(group,m,pos,size,bevel=.001, taper=1):
    x,y,z=pos
    a,b,c=[l*.5 for l in size]
    v=[(x+u*a*r,y+t*b,z+w*c*r) for t,r in [(-1,1),(1,taper)] for u,w in [(-1,-1),(-1,1),(1,1),(1,-1)]]
    return mesh(group,m,v,[(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)],bevel)
def turned(g,m,x,z,points,n=48,ribs=0,depth=0):
    v=[];f=[]
    for j,(h,r) in enumerate(points):
        for i in range(n):
            a=2*pi*i/n
            rad=max(.00001,r)*(1+depth*cos(ribs*a))
            v.append((x+rad*cos(a),h,z+rad*sin(a)))
            k=j*n+i; l=j*n+(i+1)%n
            if j: f.append((k-n,k,l,l-n))
    return mesh(g,m,v,f,0,True)
def band(g,m,x,z,h,r,d=.004):
    turned(g,m,x,z,[(h,0),(h,r-d*.3),(h+d*.2,r),(h+d*.8,r),(h+d,r-d*.3),(h+d,0)])
# Fluted Sheraton legs, rolling brass shoes, polished key cheek mouldings.
case=node('Cabinet',(0,0,0))
for x,z in [(-.668,1.007),(.668,1.007),(-.305,-1.11)]:
    block(case,black,(x,.551,z),(.125,.124,.125),.005)
    for h in [.501,.585]: block(case,trim,(x,h,z),(.127,.004,.127))
    turned(case,black,x,z,[(.102,.03),(.16,.031),(.444,.049),(.47,.049)],80,16,.06)
    turned(case,black,x,z,[(.075,.024),(.094,.038),(.105,.039),(.12,.034),(.137,.031),(.15,.034),(.158,.034)],48)
    turned(case,black,x,z,[(.434,.05),(.44,.053),(.452,.05),(.46,.047),(.472,.053),(.477,.059),(.493,.06)])
    for h,r,d in [(.073,.033,.018),(.113,.037,.005),(.151,.035,.004),(.445,.054,.005),(.477,.06,.005)]:
        band(case,brass,x,z,h,r,d)
    for i in [-1,1]:
        wheel=node('Caster',(x+i*.025,.039,z),case)
        wheel.rotation_euler[1]=pi/2
        band(wheel,trim,0,0,-.01,.039,.02)
        band(wheel,brass,0,0,-.011,.026,.022)
        band(wheel,black,0,0,-.012,.014,.024)
        band(wheel,brass,0,0,-.013,.006,.026)
for s in [-1,1]:
    for i in range(3):
        block(case,black,(s*.704,.633+i*.013,1.135),(.092,.012,.019),.004)
    for z in [.961,1.074]:
        band(case,trim,s*.68,z,.755,.006,.0018)
        block(case,black,(s*.68,.757,z),(.008,.0006,.001),0)
block(case,black,(0,.615,1.127),(1.502,.016,.023),.005)
block(case,black,(0,.682,1.136),(1.499,.012,.01),.004)
block(case,trim,(0,.694,1.131),(1.491,.002,.006))
desk=node('MusicDesk',(0,0,0))
block(desk,dark,(0,1.055,.714),(1.51,.042,.33),.009)
block(desk,trim,(0,1.049,.879),(1.496,.002,.002))
block(desk,nut,(0,1.089,.838),(.853,.03,.068),.008)
block(desk,brass,(0,1.091,.873),(.84,.002,.002))
# Pleated opaline glass, a rolled brass hem, turned column, pull chain.
lamp=node('Lamp',(.692,1.078,.686),desk)
turned(lamp,trim,0,0,[(0,.089),(.005,.096),(.011,.096),(.015,.09),(.021,.088),(.025,.072),(.029,.065),(.031,.064),(.037,.049),(.039,.032),(.047,.026),(.054,.022),(.068,.017),(.40,.013)])
for y,r in [(.012,.093),(.025,.075),(.047,.028),(.068,.019),(.085,.016),(.31,.017),(.327,.022),(.346,.027)]:
    band(lamp,brass,0,0,y,r)
turned(lamp,brass,0,0,[(.09,.013),(.305,.014)],64,16,.038)
turned(lamp,brass,0,0,[(.332,.012),(.349,.028),(.366,.031),(.383,.024),(.406,.012),(.45,.009)])
turned(lamp,pearl,0,0,[(.379,.151),(.375,.15),(.376,.146),(.402,.132),(.451,.106),(.491,.09),(.502,.087),(.503,0)],192,48,.017)
for h,r in [(.376,.153),(.383,.149),(.5,.091),(.505,.088)]:band(lamp,brass,0,0,h,r,.003)
turned(lamp,trim,0,0,[(.505,.089),(.512,.075),(.516,.044),(.522,.03),(.53,.009),(.538,.012),(.55,.003),(.55,0)])
chain=node('Pull',(.095,.4,.048),lamp)
for i in range(30): band(chain,brass,0,0,-.005*i,.0021,.004)
turned(chain,brass,0,0,[(-.19,0),(-.18,.009),(-.17,.006),(-.15,.003)])
# Pyramid escapement and movable pendulum.
met=node('Tempo',(.505,1.077,.79),desk)
met.rotation_euler[2]=-.22
for x in [-.064,.064]:
    for z in [-.041,.041]:band(met,trim,x,z,0,.012,.012)
block(met,dark,(0,.022,0),(.177,.021,.128),.004)
block(met,brass,(0,.033,0),(.17,.003,.124))
block(met,nut,(0,.172,0),(.169,.28,.121),.005,.31)
block(met,dark,(0,.314,0),(.055,.01,.041),.003)
block(met,trim,(0,.32,0),(.048,.003,.035))
face=node('Escapement',(0,.087,.053),met)
face.rotation_euler[0]=.146
block(face,trim,(0,.105,0),(.111,.21,.007),.002,.38)
block(face,black,(0,.105,.004),(.099,.202,.006),.002,.36)
block(face,paper,(0,.112,.008),(.029,.178,.002))
for i in range(43):
    block(face,trim,(0,.03+i*.00393,.0092),(.026 if i%4==0 else .017,.00074,.0006),0)
swing=node('Pendulum',(0,.008,.012),face)
block(swing,brass,(0,.089,0),(.005,.206,.004))
block(swing,crimson,(0,.19,0),(.006,.012,.005))
block(swing,trim,(0,.004,.002),(.032,.024,.005),.005)
block(swing,brass,(0,.004,.005),(.019,.012,.003),.003)
slide=node('Weight',(0,.113,0),swing)
block(slide,brass,(0,0,.005),(.032,.02,.013),.002,.77)
block(slide,trim,(0,-.004,.012),(.029,.002,.001))
# Hexagonal sharpened cedar pencil resting on the lip.
p=node('Pencil',(.236,1.111,.854),desk)
p.rotation_euler[1]=pi/2
turned(p,crimson,0,0,[(-.104,.006),(.087,.006)],6)
band(p,brass,0,0,-.109,.006,.013)
turned(p,paper,0,0,[(.087,.006),(.104,.001)],6)
turned(p,black,0,0,[(.102,.0016),(.108,0)],12)

# Sand-cast frame. The crown and the web narrow independently between the two bosses.
bronze=finish('Cast bronze',(.295,.154,.064),.41,.68)
satin=finish('Warm nickel',(.40,.348,.285),.31,.88)
wool=finish('Damper felt',(.126,.017,.012),.97)
for x,z,end in [(-.614,-1.091,-.554),(-.281,-.937,-.016),(.012,-.734,.179),(.299,-.258,.315),(.526,.072,.487)]:
    rib=node('Brace',(x,.921,.73),case)
    rib.rotation_euler[2]=-atan2(end-x,.73-z)
    length=hypot(end-x,.73-z)
    for mat,height,width,thickness in [(bronze,-.006,.032,.032),(brass,.014,.023,.01),(bronze,.020,.010,.004)]:
        vs=[]; fs=[]
        for k,(t,scale) in enumerate([(0,1.35),(.04,1.34),(.09,.94),(.31,.69),(.72,.67),(.93,.83),(.99,1.23),(1,1.28)]):
            h=height+.005*sin(pi*t)
            for dx,dy in [(-1,-1),(1,-1),(1,1),(-1,1)]:
                vs.append((width*dx*scale,h+thickness*.5*dy,-length*t))
            if k:
                for j in range(4):
                    i=(k-1)*4+j
                    n=(k-1)*4+(j+1)%4
                    fs.append((i,i+4,n+4,n))
        mesh(rib,mat,vs,[(0,1,2,3),*fs,(-1+len(vs),-2+len(vs),-3+len(vs),-4+len(vs))],.0017)
    for loc in [0,-length]:
        for mat,h,r,t in [(bronze,-.038,.041,.05),(brass,.012,.036,.011),(trim,.023,.022,.003),(satin,.026,.011,.003)]:
            band(rib,mat,0,loc,h,r,t)
        block(rib,black,(0,.029,loc),(.014,.0005,.0016),0)
# One joined mesh per material for the tapered damper heads, pads and guide wires.
dampers=node('Dampers',(0,0,0),case)
def join_materials(parent):
    for material in {o.data.materials[0] for o in parent.children if o.type=='MESH'}:
        parts=[o for o in parent.children if o.type=='MESH' and o.data.materials[0]==material]
        if len(parts)<2:continue
        bpy.ops.object.select_all(action='DESELECT')
        for part in parts: part.select_set(True)
        bpy.context.view_layer.objects.active=parts[0]
        bpy.ops.object.join()
for i in range(66):
    x=-.606+i*.0142
    if min(abs(x-x0) for x0 in [-.61,-.256,.033,.30])<.027:continue
    z=.546+.028*sin(i*pi/62)
    y=.934 if i<24 else .904
    length=.126-i*.0008
    block(dampers,wool,(x,y-.01,z),(.011,.017,length-.006),.001)
    block(dampers,black,(x,y+.004,z),(.013,.017,length),.002)
    block(dampers,trim,(x,y+.013,z-.023),(.012,.001,.0025),0)
join_materials(dampers)
# Perforated gallery below the shade, shade wires, finial and socket.
turned(lamp,trim,0,0,[(.354,.018),(.36,.028),(.372,.028),(.377,.024),(.391,.017)])
for h in [.36,.365,.37,.375]:band(lamp,brass,0,0,h,.029,.0016)
for h,r in [(.387,.145),(.494,.092),(.514,.067),(.531,.011)]:band(lamp,trim,0,0,h,r,.0019)
gallery=node('Gallery',(0,0,0),lamp)
for i in range(48):
    a=pi*i/24
    band(gallery,trim,.148*cos(a),.148*sin(a),.378,.00175,.004)
    if i%6==0:
        block(gallery,brass,(.086*cos(a),.504,.086*sin(a)),(.007,.012,.006),.001)
join_materials(gallery)
# Metronome winding arbor and twin key loops.
winder=node('Winder',(.081,.067,.017),met)
winder.rotation_euler[1]=pi/2
turned(winder,trim,0,0,[(0,.012),(.007,.012),(.008,.005),(.031,.005)])
band(winder,brass,0,0,.006,.011,.002)
for z in [-.01,.01]:
    turned(winder,brass,0,z,[(.026,.006),(.026,.011),(.031,.011),(.031,.006),(.026,.006)],32)
block(met,trim,(0,.057,.06),(.073,.029,.005),.004)
block(met,brass,(0,.057,.063),(.068,.025,.002),.003)
block(met,dark,(0,.057,.064),(.062,.02,.001),.002)
for x in [-.027,.027]:block(met,brass,(x,.057,.065),(.003,.003,.001))
for h in [.036,.04,.311]:block(met,trim,(0,h,0),(.17 if h<.1 else .056,.002,.124 if h<.1 else .045))
join_materials(chain)
join_materials(face)
join_materials(lamp)
join_materials(met)
join_materials(case)
chair=node('Rocker',(1.64,0,-1.58))
chair.rotation_euler[2]=-.63
linen=finish('Sage velvet',(.126,.19,.146),.94)
wool_throw=finish('Oatmeal boucle',(.63,.48,.32),.96)
block(chair,nut,(0,.383,0),(.643,.06,.622),.026)
block(chair,linen,(0,.451,.016),(.625,.117,.601),.055)
back=node('Back',(0,.409,-.237),chair)
back.rotation_euler[0]=-.204
block(back,nut,(0,.674,0),(.682,.115,.044),.021)
for x in range(-5,6):
    turned(back,nut,x*.052,0,[(0,.013),(.15,.012),(.42,.009),(.66,.012)],16)
for x in [-.32,.32]:
    turned(back,nut,x,0,[(0,.022),(.13,.021),(.61,.022),(.698,.025),(.74,.016)])
    for z in (-.216,.218):
        turned(chair,nut,x,z,[(.038,.024),(.19,.022),(.36,.021),(.45,.017),(.624,.021)],32)
    block(chair,nut,(x,.636,.008),(.068,.044,.629),.019)
    vertices=[]
    faces=[]
    for j in range(33):
        z=(j-16)*.033
        for dx,dy in [(-1,-1),(1,-1),(1,1),(-1,1)]:
            vertices.append((x+dx*.022,.025+dy*.022+.34*z*z,z))
        if j:
            for i in range(4):
                k=4*j+i
                l=4*j+(i+1)%4
                faces.append((k-4,l-4,l,k))
    mesh(chair,nut,vertices,faces,.006)
throw=node('Shawl',(0,0,0),chair)
v=[];f=[]
path=[(.083,.52),(.154,.518),(.221,.539),(.269,.63),(.30,.67),(.343,.669),(.37,.645),(.382,.56),(.399,.43),(.394,.32),(.411,.208)]
for j,(x,h) in enumerate(path):
    for i in range(57):
        z=(i-28)*.0066
        a=.012*sin(i*.58+j*.12)+.005*sin(i*.31)
        v.append((x+a,h+.012*cos(i*.42+j*.4),z+.014*sin(j*.66)))
        n=len(v)-1
        if i and j:f.append((n-58,n-57,n,n-1))
mesh(throw,wool_throw,v,f,0,True)
join_materials(back)
join_materials(chair)
for stage in ['instrument','apartment','materials']:
    script=Path(__file__).with_name(stage+'.py')
    exec(compile(script.read_text(),str(script),'exec'))
bpy.ops.wm.save_as_mainfile(filepath=str(Path(__file__).with_name('Chamber.blend')),compress=True)
bpy.ops.export_scene.gltf(filepath=str(root/'assets/chamber/furniture.glb'),export_format='GLB',export_apply=True)
