import bpy as b, os,sys,math, time
from math import pi,sin,cos,exp
from mathutils import Vector as V, Euler
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
args=sys.argv[sys.argv.index('--')+1:]
size=int(args[0]);samp=int(args[1]);detail=size>=700
def color(srgb):
 return tuple(((v/255+.055)/1.055)**2.4 for v in bytes.fromhex(srgb))+(1,)
def mat(name,c,rough=.55,grain=0):
 m=b.data.materials.new(name);m.diffuse_color=color(c);m.use_nodes=True
 nt=m.node_tree; p=nt.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=color(c)
 p.inputs['Roughness'].default_value=rough;p.inputs['Specular IOR Level'].default_value=.29
 p.inputs['Sheen Weight'].default_value=.13
 if grain:
  tex=nt.nodes.new('ShaderNodeTexNoise');tex.inputs['Scale'].default_value=grain;tex.inputs['Detail'].default_value=2
  xyz=nt.nodes.new('ShaderNodeTexCoord');nt.links.new(xyz.outputs['Object'],tex.inputs[0])
  bump=nt.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value= .33;bump.inputs['Distance'].default_value=.019
  nt.links.new(tex.outputs['Fac'],bump.inputs['Height']);nt.links.new(bump.outputs[0],p.inputs['Normal'])
 return m
ivory=mat("Skin • honey & rose","eeb694",.50,80)
nt=ivory.node_tree;p=nt.nodes['Principled BSDF']
p.inputs['Subsurface Weight'].default_value=.098
p.inputs['Subsurface Radius'].default_value=(.23,.082,.04)
p.inputs['Sheen Weight'].default_value=.017
p.inputs['Specular IOR Level'].default_value=.225
vc=nt.nodes.new('ShaderNodeVertexColor');vc.layer_name='Pigment';nt.links.new(vc.outputs[0],p.inputs['Base Color'])
pink=mat('Rose quartz • nail','d49382',.295,0)
pearl=mat('Translucent • free edge','f5ceaf',.34,0)
skin=mat('Lunula','eeb799',.38,0)
def mesh(name,verts,faces,m=ivory):
 data=b.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update()
 o=b.data.objects.new(name,data);col.objects.link(o);o.data.materials.append(m)
 for p in data.polygons:p.use_smooth=True
 return o
def focus(o):
 b.ops.object.select_all(action='DESELECT');b.context.view_layer.objects.active=o;o.select_set(True)
def apply(o,mod):
 focus(o);b.ops.object.modifier_apply(modifier=mod.name)
def smooth(o,it,f):
 mod=o.modifiers.new("Tension",'SMOOTH');mod.factor=f;mod.iterations=it; apply(o,mod)
def sub(o,n=1):
 mod=o.modifiers.new("Silk",'SUBSURF');mod.levels=n;mod.render_levels=n
def loft(name,rings,m=ivory,closed=False):
 vs=[v for row in rings for v in row];faces=[];n=len(rings[0]);l=len(rings)
 for j in range(l if closed else l-1):
  for i in range(n):
   a=n*j;c=n*((j+1)%l)
   faces.append([a+i,c+i,c+(i+1)%n,a+(i+1)%n])
 if not closed: faces.extend([list(range(n)),list(range(len(vs)-1,len(vs)-n-1,-1))])
 return mesh(name,vs,faces,m)
def interp(pts,n):
 p=[V(t) for t in pts];tmp=[p[0]]+p+[p[-1]];out=[]
 for i in range(len(p)-1):
  a,b,c,d=tmp[i:i+4]
  for j in range(n):
   t=j/n;out.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t))
 return out+[p[-1]]
def palm():
 p=[(.101,-2.112,-.216,.096,.067),(.101,-2.064,-.182,.294,.18),(.1,-1.976,-.130,.466,.296),(.099,-1.887,-.091,.548,.349),(.091,-1.798,-.077,.591,.372),(.063,-1.716,-.07,.609,.381),(.038,-1.518,-.042,.65,.389),(.011,-1.335,-.028,.677,.394),(-.019,-1.091,-.012,.758,.421),(-.016,-.75,-.007,.913,.445),(-.004,-.38,0,.99,.407),(-.003,-.07,0,1.033,.359),(-.021,.141,0,1.021,.314),(-.061,.318,.003,.929,.254),(-.097,.455,.007,.75,.196),(-.16,.535,.005,.518,.119),(-.165,.573,.008,.246,.064)]
 rings=[]
 for x,y,z,w,h in interp(p,5):
  row=[]
  for i in range(80):
   a=2*pi*i/80;u=cos(a);v=sin(a)
   xx=w*math.copysign(abs(u)**.79,u)
   zv=h*math.copysign(abs(v)**.78,v)
   zz=z+zv-.118*xx*xx-.032*xx
   yy=y-.242*max(0,xx)**2*max(0,min(1,(y+.58)*1.8))
   if y<-1.47: yy+=(-.17*xx+.21*zz+.105*xx*xx)*min(1,(-y-1.47)/.44)
   row.append((x+xx,yy,zz))
  rings.append(row)
 return loft('Palm',rings)
def tube(name,points,ratio=.93,hint=(1,0,0)):
 rows=[];p=interp(points,5)
 U=V(hint)
 for i,q in enumerate(p):
  y=(p[min(i+1,len(p)-1)].xyz-p[max(i-1,0)].xyz).normalized()
  z=U.cross(y).normalized();U=y.cross(z).normalized()
  rows.append([q.xyz+(U*cos(a*2*pi/40)+z*ratio*sin(a*2*pi/40))*q.w for a in range(40)])
 return loft(name,rows)
starts=[(-.737,.361,.004),(-.216,.479,.039),(.303,.408,.008),(.79,.174,-.079)]
widths=[.246,.25,.226,.203]
def alloy(name,hex,rgh,metal=.94):
 m=mat(name,hex,rgh)
 sh=m.node_tree.nodes['Principled BSDF']
 sh.inputs['Metallic'].default_value=metal;sh.inputs['Sheen Weight'].default_value=0
 return m
silver=alloy('Argent • burnished edges','f9f6f1',.206)
band=alloy('Argent • satin','ded8d0',.318,.89)
aged=alloy('Argent • oxidised etching','312827',.51,.59)
grey=alloy('Argent • spine shadow','888481',.30)
def jewel(index,setup):
 origin,axis,r=setup
 z=V((1,0,0)).cross(axis).normalized()
 x=axis.cross(z).normalized()
 def polar(a,d,h):
  return origin+axis*d+(x*sin(a)+z*cos(a))*(h-.069*d)
 def wrap(name,profile,mat):
  rows=[]
  for j in range(128):
   rows.append([polar(j*pi/64,v,h) for v,h in profile])
  n=len(profile);faces=[]
  for j in range(128):
   for k in range(n):
    a=j*n;c=((j+1)%128)*n;l=(k+1)%n
    faces.append([a+k,c+k,c+l,a+l])
  ob=mesh(name,[pt for row in rows for pt in row],faces,mat)
  return ob
 def rail(name,coords,w,metal):
  cu=b.data.curves.new(name,'CURVE');cu.dimensions='3D';cu.bevel_depth=w;cu.bevel_resolution=3;cu.use_fill_caps=True
  sp=cu.splines.new('POLY');sp.points.add(len(coords)-1)
  for p,q in zip(sp.points,coords):p.co=(*polar(*q[:3]),1);p.radius=q[3] if len(q)>3 else 1
  ob=b.data.objects.new(name,cu);col.objects.link(ob);ob.data.materials.append(metal)
 def rim(d,h,radius,m):
  wrap("Rolled silver",[(d+radius*sin(j*pi/10),h+radius*cos(j*pi/10)) for j in range(20)],m)
 if index==2:
  R=r+.031
  wrap('Inscribed band',[(-.092,R-.013),(-.089,R-.005),(-.084,R),(-.073,R+.002),(.073,R+.002),(.084,R),(.089,R-.005),(.092,R-.013),(.087,r-.016),(-.087,r-.016)],band)
  for sign in [-1,1]:rim(sign*.08,R,.005,silver)
  # Shallow marks only. The full inscription isn't visible in the photographs.
  for a in [-1.35,-.19,1.0]:
   for sign in [-1,1]:
    rail('Chased ornament',[(a+sign*u,d,R+.0015) for u,d in [(.105,.052),(.06,.042),(.036,.014),(.09,-.006),(.054,-.034),(.103,-.05)]],.005,grey)
  for j in [-1.04,-.83,-.61,.18,.35,.56,.72]:
   rail('Hairline etch',[(j+.1*t+.042*sin(t*5),-.041+.073*t,R+.0016) for t in [0,.18,.34,.48,.75,1]],.0036,grey)
  return
 R=r+.021
 wrap('Wrap • recessed silver',[(-.145,r-.009),(-.145,R-.009),(-.119,R),(.136,R),(.151,R-.01),(.14,r-.014)],grey)
 rim(.143,R+.001,.014,silver)
 for sign in [1,-1]:
  def feather(t,u):
   a=sign*(1.73-2.59*t)-.25
   span=(.038+.043*sin(pi*t)**.68)*min(1,.041+(1-t)*4.4)
   d=sign*(.059+.026*sin(pi*(t-.17))+.004*t)+span*u
   lift=.012+.010*(1-u*u)+.008*t
   return a,d,R+lift
  # Hammered feather with a raised silver spine, recessed barbs and a curled tip.
  cols=15
  verts=[polar(*feather(j/96,2*k/(cols-1)-1)) for j in range(97) for k in range(cols)]
  faces=[(j*cols+k,(j+1)*cols+k,(j+1)*cols+k+1,j*cols+k+1) for j in range(96) for k in range(cols-1)]
  if sign==1: faces=[f[::-1] for f in faces]
  obj=mesh("Feather",verts,faces,band)
  mod=obj.modifiers.new("Forged","SOLIDIFY");mod.thickness=.017
  for edge in [-1,1]:
   rail('Lip',[feather(t/96,edge) for t in range(97)],.0045,silver)
   for n in range(16):
    ts=.055+n*.055
    line=[]
    for j in range(11):
     t=ts+.056*(j/10)**1.18
     a,d,h=feather(t,edge*(.1+.83*j/10))
     line.append((a,d,h,.37+.62*sin(pi*j/10)))
    rail('Barb • engraved',line,.0052,aged)
    rail('Barb • glint',[(a+.024,d,h,q) for a,d,h,q in line],.0032,silver)
  rail('Spine • shadow',[(*feather(j/96,0),.3+.7*sin(pi*j/96)**.52) for j in range(97)],.015,grey)
  rail('Spine',[(a,d,h+.011,.16+.84*sin(pi*j/96)**.56) for j in range(97) for a,d,h in [feather(j/96,0)]],.0135,silver)
  rail('Round wire',[(sign*(1.48+3.7*t/80)-.25,sign*(.068-.032*t/80),R-.008) for t in range(81)],.023,silver)

def finger(i,pose):
 base=V(starts[i]);r=widths[i];L=[2.137,2.313,2.19,1.661][i]
 # direction to a key, flexion at knuckle and two interphalangeal joints
 keys={'open':[(-.311,-.048,.266,.674),(-.076,-.095,.305,.708),(.167,-.014,.369,.864),(.447,.036,.484,1.178)],
 'point':[(-.109,-.062,.152,.375),(.026,.791,1.951,2.661),(.082,.801,2.02,2.784),(.147,.912,2.16,2.854)],
 'closed':[(-.007,1.086,2.28,3.381),(.031,1.207,2.34,3.52),(.011,1.147,2.42,3.48),(.018,1.285,2.47,3.52)]}
 yaw,a,bend,c=keys[pose][i]
 L*=1.068 if pose!='closed' else 1.
 if pose=='closed':
  base+=V((0,[0,.016,.088,.159][i],[0,0,.03,.071][i]))
  a-=.085*max(0,i-1)
  yaw-=[.025,.01,.005,-.018][i]
 def axis(theta,scale):
  return V((sin(yaw)*scale,cos(theta)*cos(yaw),-sin(theta))).normalized()
 A=axis(a,1);B=axis(bend,.72);C=axis(c,.43)
 p=base+A*L*.434;d=p+B*L*.277;end=d+C*L*.289
 if i in [0,2]:
  rings[i]=(base+A*(.467 if i==0 else .456),A,r*(.885 if i==0 else .90))
 samples=[(base+V((0,-.52,-.02)),1.13),(base+V((0,-.135,.001)),1.135),(base,1.127),(base+A*.146,1.045),(base.lerp(p,.61),.882),(p-A*.202,.89),(p-A*.10,.944),(p-.041*(A-B),.959),(p+B*.105,.915),(p.lerp(d,.45),.797),(d-B*.142,.737),(d-.034*(B-C),.795),(d+C*.113,.776),(d.lerp(end,.51),.727),(end-C*.155,.729),(end-C*.082,.62),(end-C*.036,.458),(end-C*.012,.275),(end,.05)]
 N=V((1,0,0)).cross(C).normalized()
 U=C.cross(N).normalized()
 nail_end=end-.023*C+.004*N
 nails.append((nail_end,C,N,U,r))
 folds.extend([(p,A.lerp(B,.45).normalized(),r,.941),(d,B.lerp(C,.5).normalized(),r,.792)])
 tips.extend([p,d,end])
 return tube('Digit', [(*pt,rr*r) for pt,rr in samples],1.01)
def thumb(pose):
 root=[(-.493,-1.089,-.129,.27),(-.738,-.792,-.219,.352),(-.913,-.51,-.212,.338)]
 if pose=='open':
  kn=V((-1.213,-.202,-.135));ip=V((-1.627,.201,-.251));tip=V((-1.874,.706,-.594));N=V((-.9,.22,.25))
 elif pose=='point':
  kn=V((-1.159,-.26,-.201));ip=V((-1.363,.125,-.395));tip=V((-1.416,.444,-.862));N=V((-.97,.2,.23))
 else:
  kn=V((-1.131,-.298,-.141));ip=V((-1.195,.268,-.303));tip=V((-.94,.573,-.927));N=V((-.92,.415,-.18))
 D=(tip-ip).normalized();U=D.cross(N).normalized();N=U.cross(D).normalized()
 nails.append((tip-D*.035,D,N,U,.295))
 tips.extend([kn,ip,tip])
 ps=root+[(*kn,.266),(*kn.lerp(ip,.536),.211),(*ip,.231),(*ip.lerp(tip,.42),.202),(* (tip-D*.173),.204),(*(tip-D*.071),.169),(*(tip-D*.023),.106),(*tip,.018)]
 return tube('Thumb',ps,1,(.6,.84,0))
def manicure(o,num,pt,D,N,U,r):
 # Fit the nail plate to the fingertip surface.
 rows=[];W=r*.58;length=r*1.59
 for t,hw in [(.0,.18),(.015,.47),(.064,.82),(.145,.94),(.32,.978),(.56,1.01),(.84,.967),(.95,.921),(.976,.735),(.987,.601),(1,.235)]:
  row=[]
  for i in range(15):
   q=i/7-1;u=q*hw
   org=pt-D*length*(1.12-t)+U*(u*W)+N*r*1.17
   hit,loc,normal,ind=o.ray_cast(org,-N,distance=r*1.28)
   if not hit:loc=org-N*r*.6
   row.append(loc+N*(.003+.023*(1-q*q)*sin(pi*t)**.5+.011*t**6))
  rows.append(row)
 # point columns follow U and rows D
 vs=[v for row in rows for v in row]
 faces=[(i,i+1,i+16,i+15) for j in range(len(rows)-1) for i in range(15*j,15*j+14)]
 n=mesh('Nail '+str(num),vs,faces,pink)
 n.data.materials.append(pearl);n.data.materials.append(skin)
 for f in n.data.polygons:
  if f.index>=7*14:f.material_index=1
  if f.index<2*14:f.material_index=2
 sub(n,2)
 sol=n.modifiers.new('Shell','SOLIDIFY');sol.thickness=.012
def body(pose):
 parts=[palm(),thumb(pose)]+[finger(i,pose) for i in range(4)]
 o=parts[0];focus(o)
 for t in parts:t.select_set(True)
 b.ops.object.join();o.name=pose+' • Sculpt'
 o.data.remesh_voxel_size=.0128 if detail else .021
 b.ops.object.voxel_remesh()
 smooth(o,8 if detail else 5,.62)
 g=o.vertex_groups.new(name='Webs')
 for v in o.data.vertices:
  x,y,z=v.co
  if y<.632 and y>-1.56:
   g.add([v.index],min(1,(.64-y)*3.8,(y+1.56)*3),'REPLACE')
 mod=o.modifiers.new('Webbing','SMOOTH')
 mod.factor=.858;mod.iterations=102 if detail else 39;mod.vertex_group=g.name;apply(o,mod)
 for f in o.data.polygons:f.use_smooth=True
 paint=o.data.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
 def rgb(hexval):return V(color(hexval)[:3])
 rgb2=rgb("eec9a7");warm=rgb('bf8c6e');joint=rgb('99644d');blush=rgb('dcaa97');light=rgb('dfad8c')
 for v in o.data.vertices:
  x,y,z=v.co;clr=warm.lerp(light,.45*exp(-((y+.75)/1.16)**2))
  if y> -1.39:
   dist=min((v.co-t).length_squared for t in tips)
   clr=clr.lerp(blush,.553*exp(-dist*5.05))
   for orig,tan,r,w in folds:
    dv=v.co-orig
    if dv.length_squared>.15:continue
    u=tan.dot(dv)
    if abs(u)>.202:continue
    out=dv-u*tan
    if out.length>1.14*r:continue
    offs=u+.37*out.x*out.x+.029*out.x+.009*sin(26*out.x+y*3)
    groove=.006*exp(-((offs+.043+.085*out.x)/.017)**2)+.01*exp(-((offs-.021)/.019)**2)+.005*exp(-((offs-.066-.09*out.x)/.016)**2)
    groove*=1.11*min(1,max(0,V((1,0,0)).cross(tan).dot(out)*5))
    v.co-=groove*out.normalized()
    clr=clr.lerp(joint,min(.4,groove*30))
  if z>0:
   f=max(0.,min(1.,(y+1.74)/2.18))
   bump=0
   for k,(xx,yy,zz) in enumerate(starts):
    diff=x-xx
    bend=exp(-21*diff*diff-29*(y-yy+.073)**2)
    bump+=.057*bend
    clr=clr.lerp(joint,.34*bend)
    line=x-(xx*(.57+.414*f)+.093*(1-f))
    bump+=sin(pi*f)**.68*(.035*exp(-66*line*line)-.015*exp(-53*(line-.14)**2))
   bump+=.018*exp(-((y+1.415)/.2)**2)*sin(x*11+y*1.3)
   v.co.z+=bump*min(1,z/.19)
  clr=clr.lerp(rgb2,min(.42,max(0,x-.152)*.28)*min(1,max(0,y+.35)))
  paint.data[v.index].color=(*clr,1)
 smooth(o,2,.37);o.data.update()
 for num,t in enumerate(nails):
  if (num==0 and pose!='closed') or (num==1 and pose=='point') or pose=='open':
   manicure(o,num,*t)
 sub(o)
 return o
def camera(name,point,target,span):
 data=b.data.cameras.new(name);c=b.data.objects.new(name,data);s.collection.objects.link(c)
 data.type='ORTHO';data.ortho_scale=span;c.location=point;c.rotation_euler=(V(target)-c.location).to_track_quat('-Z','Y').to_euler()
 return c
def softbox(name,power,rgb,place,w):
 lamp=b.data.lights.new(name,'AREA');lamp.energy=power;lamp.color=rgb;lamp.shape='DISK';lamp.size=w
 ob=b.data.objects.new(name,lamp);s.collection.objects.link(ob);ob.location=place
 ob.rotation_euler=(V((0,0,0))-ob.location).to_track_quat('-Z','Y').to_euler()
softbox("Bounce",58,(.79,.89,1),(4,4,-.4),2.4)
world=s.world=b.data.worlds.new("Umber");world.use_nodes=True;world.node_tree.nodes['Background'].inputs[0].default_value=(.222,.152,.145,1)
softbox('Silk key',788,(1,.96,.905),(-5.3,2.55,3.8),3.1)
softbox('Stripbox',70,(.83,.925,1),(2,-3.2,3.6),1.05)
softbox('Fill',268,(.754,.862,1),(4,2.1,5.2),4.6)
softbox('Edge',822,(1,.839,.718),(4,1,-3.6),3.1)
s.render.engine='CYCLES';s.cycles.samples=samp;s.cycles.use_denoising=True;s.cycles.max_bounces=2;s.cycles.use_adaptive_sampling=True;s.cycles.adaptive_threshold=.03
s.render.film_transparent=True;s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGBA'
s.render.resolution_x=s.render.resolution_y=size
s.render.resolution_percentage=100
s.view_settings.view_transform='AgX';s.view_settings.look='AgX - High Contrast'
s.view_settings.exposure=.05
s.render.threads_mode='FIXED';s.render.threads=10
def render(label):
 import json
 from bpy_extras.object_utils import world_to_camera_view
 b.context.view_layer.update()
 if label!='side':
  result=[]
  for i,(origin,axis,r) in rings.items():
   z=V((1,0,0)).cross(axis).normalized()
   x=axis.cross(z).normalized()
   def screen(angle):
    pt=origin+(x*sin(angle)+z*cos(angle))*(r+(.057 if i==0 else .031))
    pp=world_to_camera_view(s,s.camera,Euler((.205,.197,.34),'XYZ').to_matrix()@pt+next(q for q in col.objects if q.name.startswith("Rolled silver")).location)
    return [pp.x*280,(1-pp.y)*280]
   result.append([screen(j*.10-.23) for j in range(-11,12)])
  with open(label+'.json','w') as f: json.dump(result,f)
 s.render.filepath=os.path.join(os.getcwd(),label+'.png')
 b.ops.render.render(write_still=True)
def flex_preview():
 # Reuse the same camera and lights. Keys 1 to 6 cover the quick downstroke.
 col=b.data.collections['point']
 o=next(a for a in col.objects if a.name.endswith('Sculpt'))
 s.render.fps=60
 s.frame_start=1; s.frame_end=21
 inv=o.rotation_euler.to_matrix().inverted()
 delta=V((-.081,.207,-.049))
 o.shape_key_add(name='Rest')
 k=o.shape_key_add(name='Press with fingertip anchored')
 for pt in k.data:
  x,y,z=pt.co
  u=min(1,max(0,(y-1.067)/1.117)) if x<-.509 else 0
  a=sin(pi*u)
  pt.co+=inv@(delta*(1-u*u*(3-2*u))+V((.019*a*a,-.014*a*a,.315*a*a)))
 for t,h in [(1,0),(6,1),(14,1),(21,0)]:
  k.value=h;k.keyframe_insert(data_path='value',frame=t)
  for a in col.objects:
   if a==o or a.name.startswith('Nail 1'):continue
   a.location=delta*h
   a.keyframe_insert(data_path='location',frame=t)
 old=s.cycles.samples;res=s.render.resolution_x
 s.render.resolution_x=s.render.resolution_y=608
 s.cycles.samples=16
 for t in [6,3,4,5,2]:
  s.frame_set(t);render('press'+str(t-1))
 s.frame_set(1)
 s.cycles.samples=old;s.render.resolution_x=s.render.resolution_y=res
 return o
groups=[]
for i,pose in enumerate(['point','open','closed']):
 col=b.data.collections.new(pose);s.collection.children.link(col);groups.append(col)
 nails=[];folds=[];tips=[];rings={};o=body(pose)
 for iRing,geom in rings.items(): jewel(iRing,geom)
 for a in col.objects:
  a.rotation_euler=Euler((.205,.197,.34),'XYZ')
 for c in groups:c.hide_render=c!=col
 s.camera=camera('Front',(-.09,.34,14),(-.09,.34,0),5.34)
 render(pose)
 if pose=='point' and detail: flex_preview()
 if pose=='closed':
  s.camera=camera('Profile',(-11,3,3),(0,-.32,-.15),4.75)
  render('side')
for i,c in enumerate(groups):
 c.hide_render=False
 for a in c.objects:a.delta_location.x=(i-1)*5.1
s.camera=camera('Collection',(0,.34,17),(0,.34,0),16.02)
s.render.resolution_x=size*3
s.render.resolution_y=size
b.ops.object.select_all(action='DESELECT')
if detail:b.ops.wm.save_as_mainfile(filepath=os.path.join(os.getcwd(),'Cantabile-Signature.blend'))



